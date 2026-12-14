import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { logger } from "../../lib/logger";
import { HttpError } from "../../utils/httpError";
import { absolutePath, projectDir, safeFileName, toRelative } from "../../lib/storage";
import { enhanceTexts, ImproveKind } from "../gemini/gemini.service";
import { equipmentListSchema, mergeEquipment, readEquipment } from "../../lib/equipment";

// ---------------------------------------------------------------------------
// Validación (lista blanca: lo que no está aquí no se guarda)
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional().nullable().transform((v) => (v ? v : null));
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD).")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

const baseFields = {
  title: text(200).min(3, "El título es obligatorio."),
  site: optionalText(200),
  serviceName: optionalText(200),
  // ID de servicio: lo escribe el administrador; pasa al Anexo I y a la hoja de entrega.
  serviceId: optionalText(120),
  leaderName: optionalText(120),
  leaderArea: optionalText(120),
  contractor: text(120).optional(),
  startDate: dateOnly,
  endDate: dateOnly.optional().nullable(),
  worksDone: text(5000).min(1, "Indique al menos un trabajo realizado."),
  referenceTitle: optionalText(200),
  referenceText: optionalText(12000),
  observations: optionalText(6000),
  conclusions: optionalText(6000),
  staff: z
    .array(z.object({ name: text(120).min(1), role: text(120).optional().default("") }).strict())
    .max(40)
    .optional(),
  templateKey: optionalText(60),
  // Detalle técnico de la instalación (tabla del PDF). Se guardan también las filas aún sin valor
  // (con su sugerencia) para que el técnico/administrador las complete; el PDF solo muestra las llenas.
  technicalData: z
    .array(z.object({ label: text(120), value: text(400).optional().default(""), hint: text(160).optional() }).strict())
    .max(40)
    .optional()
    .transform((rows) => rows?.filter((r) => r.label)),
  // Esquema de la solución: niveles (de arriba hacia abajo) con uno o varios bloques cada uno.
  architecture: z
    .array(z.array(z.object({ title: text(80).min(1), detail: text(160).optional().default("") }).strict()).min(1).max(6))
    .max(6)
    .optional(),
  // Equipos instalados con modelo y número de serie (tabla "Equipos instalados" del PDF).
  equipment: equipmentListSchema.optional(),
};

export const improveTextSchema = z
  .object({
    kind: z.enum(["observations", "worksDone", "reference", "captions", "generic"]),
    texts: z.array(z.string().max(8000)).min(1).max(80),
  })
  .strict();

export const createWorkReportSchema = z.object(baseFields).strict();
export const updateWorkReportSchema = z
  .object({ ...baseFields, status: z.enum(["DRAFT", "FINAL"]) })
  .partial()
  .strict();

export const PHOTO_CATEGORIES = ["ANTES", "DURANTE", "DESPUES"] as const;
export const photoMetaSchema = z
  .object({
    category: z.enum(PHOTO_CATEGORIES).default("DURANTE"),
    caption: optionalText(300),
  })
  .strict();
export const updatePhotoSchema = z
  .object({ category: z.enum(PHOTO_CATEGORIES).optional(), caption: optionalText(300), sortOrder: z.number().int().min(0).max(10000).optional() })
  .strict();
export const importDailyPhotosSchema = z
  .object({ photoIds: z.array(z.string().min(1)).min(1).max(50), category: z.enum(PHOTO_CATEGORIES).default("DURANTE") })
  .strict();

type CreateInput = z.infer<typeof createWorkReportSchema>;
type UpdateInput = z.infer<typeof updateWorkReportSchema>;

const INCLUDE = {
  photos: { orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.WorkReportInclude;

/** Máximo de fotos por informe: el PDF se manda por correo y debe seguir siendo manejable. */
const MAX_PHOTOS = 150;

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

async function assertProject(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, deletedAt: true } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
}

async function getOwned(projectId: string, reportId: string) {
  const report = await prisma.workReport.findUnique({ where: { id: reportId }, include: INCLUDE });
  // Mismo 404 si no existe o es de otro proyecto: no se revela su existencia.
  if (!report || report.projectId !== projectId || report.deletedAt) throw HttpError.notFound("Informe no encontrado.");
  return report;
}

export async function listWorkReports(projectId: string) {
  return prisma.workReport.findMany({
    where: { projectId, deletedAt: null },
    include: { createdBy: { select: { id: true, name: true } }, _count: { select: { photos: true } } },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
  });
}

export const getWorkReport = getOwned;

const ROLE_LABEL: Record<string, string> = { RESPONSIBLE: "Técnico responsable", SUPPORT: "Técnico de apoyo" };

/**
 * Personal sugerido: técnicos asignados al proyecto (activos primero, luego quienes ya rotaron),
 * sin repetir personas. Quien haya enviado reportes diarios también cuenta aunque ya no esté asignado.
 */
export async function staffOptions(projectId: string) {
  const [assignments, reporters] = await Promise.all([
    prisma.projectAssignment.findMany({
      where: { projectId },
      include: { user: { select: { id: true, name: true } } },
      orderBy: [{ active: "desc" }, { role: "asc" }, { startDate: "asc" }],
    }),
    prisma.dailyReport.findMany({
      where: { projectId, status: { not: "DRAFT" } },
      select: { technician: { select: { id: true, name: true } } },
      distinct: ["technicianId"],
    }),
  ]);
  const seen = new Map<string, { userId: string; name: string; role: string; active: boolean }>();
  for (const a of assignments) {
    if (!seen.has(a.userId)) seen.set(a.userId, { userId: a.userId, name: a.user.name, role: ROLE_LABEL[a.role] ?? "Técnico", active: a.active });
  }
  for (const r of reporters) {
    if (!seen.has(r.technician.id)) seen.set(r.technician.id, { userId: r.technician.id, name: r.technician.name, role: "Técnico", active: false });
  }
  return [...seen.values()];
}

/** Equipos (modelo y serie) que los técnicos registraron en sus reportes diarios del proyecto, sin repetir. */
export async function dailyEquipment(projectId: string) {
  const rows = await prisma.dailyReport.findMany({ where: { projectId }, select: { equipment: true }, orderBy: { reportDate: "asc" } });
  return mergeEquipment(...rows.map((r) => readEquipment(r.equipment)));
}

export async function createWorkReport(projectId: string, input: CreateInput, userId: string) {
  await assertProject(projectId);
  if (input.endDate && input.endDate < input.startDate) throw HttpError.badRequest("La fecha final no puede ser anterior a la inicial.");
  // Si no se indicó personal, se propone el que está asignado actualmente al proyecto.
  const staff = input.staff ?? (await staffOptions(projectId)).filter((s) => s.active).map(({ name, role }) => ({ name, role }));
  return prisma.workReport.create({
    data: { ...input, staff, endDate: input.endDate ?? null, contractor: input.contractor || "PLUS SERVICE", projectId, createdById: userId },
    include: INCLUDE,
  });
}

export async function updateWorkReport(projectId: string, reportId: string, input: UpdateInput) {
  const current = await getOwned(projectId, reportId);
  const start = input.startDate ?? current.startDate;
  const end = input.endDate === undefined ? current.endDate : input.endDate;
  if (end && end < start) throw HttpError.badRequest("La fecha final no puede ser anterior a la inicial.");
  // "undefined" no toca el campo; solo se escribe lo que vino. Reabrir (DRAFT) borra la fecha de cierre.
  return prisma.workReport.update({
    where: { id: reportId },
    data: { ...input, ...(input.status === "DRAFT" ? { closedAt: null } : {}) },
    include: INCLUDE,
  });
}

export async function archiveWorkReport(projectId: string, reportId: string) {
  await getOwned(projectId, reportId);
  await prisma.workReport.update({ where: { id: reportId }, data: { deletedAt: new Date() } });
}

/**
 * Eliminación DEFINITIVA de un informe (solo super administrador): exige escribir su título
 * exacto; borra sus fotos del disco. Los reportes diarios de los técnicos no se tocan.
 */
export async function deleteWorkReport(projectId: string, reportId: string, confirmName: string) {
  const report = await prisma.workReport.findUnique({ where: { id: reportId }, include: { photos: { select: { filePath: true } } } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Informe no encontrado.");
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (norm(confirmName) !== norm(report.title)) throw HttpError.badRequest("El nombre escrito no coincide con el del informe.");
  await prisma.workReport.delete({ where: { id: reportId } });
  for (const ph of report.photos) {
    await fs.unlink(absolutePath(ph.filePath)).catch((err) => logger.warn("No se pudo borrar el archivo de la foto", { error: err?.message, reportId }));
  }
  return { id: report.id, number: report.number, title: report.title };
}

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------

async function nextSortOrder(reportId: string) {
  const last = await prisma.workReportPhoto.aggregate({ where: { workReportId: reportId }, _max: { sortOrder: true } });
  return (last._max.sortOrder ?? -1) + 1;
}

async function assertPhotoRoom(reportId: string, adding: number) {
  const count = await prisma.workReportPhoto.count({ where: { workReportId: reportId } });
  if (count + adding > MAX_PHOTOS) throw HttpError.badRequest(`Un informe admite hasta ${MAX_PHOTOS} fotografías (ya tiene ${count}).`);
}

/** Guarda una imagen normalizada (orientación EXIF, máx. 1920 px, JPG) en la carpeta del proyecto. */
async function storeImage(projectId: string, source: Buffer | string, originalName: string) {
  const dir = projectDir(projectId, "photos");
  const finalPath = path.join(dir, safeFileName(originalName).replace(/\.[^.]*$/, "") + ".jpg");
  await sharp(source).rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(finalPath);
  const stat = await fs.stat(finalPath);
  return { filePath: toRelative(finalPath), sizeBytes: stat.size };
}

export async function uploadPhotos(projectId: string, reportId: string, files: Express.Multer.File[], meta: z.infer<typeof photoMetaSchema>, userId: string) {
  await getOwned(projectId, reportId);
  if (!files.length) throw HttpError.badRequest("No se recibieron archivos.");
  await assertPhotoRoom(reportId, files.length);

  let order = await nextSortOrder(reportId);
  const created = [];
  for (const file of files) {
    let stored;
    try {
      stored = await storeImage(projectId, file.buffer, file.originalname);
    } catch (err: any) {
      logger.warn("Imagen no procesable", { fileName: file.originalname, error: err?.message });
      throw HttpError.badRequest(`No se pudo procesar la imagen "${file.originalname}".`);
    }
    created.push(
      await prisma.workReportPhoto.create({
        data: { workReportId: reportId, ...stored, fileName: file.originalname, category: meta.category, caption: meta.caption, sortOrder: order++, uploadedById: userId },
      })
    );
  }
  return created;
}

/**
 * Copia al informe fotos que los técnicos ya subieron en sus reportes diarios del mismo proyecto.
 * Se copia el archivo (no se referencia) para que el informe no cambie si luego se borra el original.
 */
export async function importDailyPhotos(projectId: string, reportId: string, input: z.infer<typeof importDailyPhotosSchema>, userId: string) {
  await getOwned(projectId, reportId);
  const sources = await prisma.dailyReportPhoto.findMany({ where: { id: { in: input.photoIds }, projectId } });
  if (sources.length === 0) throw HttpError.badRequest("Ninguna de las fotos seleccionadas pertenece a este proyecto.");
  await assertPhotoRoom(reportId, sources.length);

  let order = await nextSortOrder(reportId);
  const created = [];
  for (const src of sources) {
    const stored = await storeImage(projectId, absolutePath(src.filePath), src.fileName);
    created.push(
      await prisma.workReportPhoto.create({
        data: {
          workReportId: reportId,
          ...stored,
          fileName: src.fileName,
          category: input.category,
          caption: src.description,
          sortOrder: order++,
          uploadedById: userId,
        },
      })
    );
  }
  return created;
}

async function getOwnedPhoto(projectId: string, reportId: string, photoId: string) {
  await getOwned(projectId, reportId);
  const photo = await prisma.workReportPhoto.findUnique({ where: { id: photoId } });
  if (!photo || photo.workReportId !== reportId) throw HttpError.notFound("Fotografía no encontrada.");
  return photo;
}

export const getPhoto = getOwnedPhoto;

export async function updatePhoto(projectId: string, reportId: string, photoId: string, input: z.infer<typeof updatePhotoSchema>) {
  await getOwnedPhoto(projectId, reportId, photoId);
  return prisma.workReportPhoto.update({ where: { id: photoId }, data: input });
}

export async function deletePhoto(projectId: string, reportId: string, photoId: string) {
  const photo = await getOwnedPhoto(projectId, reportId, photoId);
  await prisma.workReportPhoto.delete({ where: { id: photoId } });
  await fs.unlink(absolutePath(photo.filePath)).catch((err) => logger.warn("No se pudo borrar el archivo de la foto", { error: err?.message, photoId }));
}

/** Fotos de los reportes diarios del proyecto (ya enviados), para elegir cuáles copiar al informe. */
export async function listDailyPhotos(projectId: string) {
  return prisma.dailyReportPhoto.findMany({
    where: { projectId, dailyReport: { status: { not: "DRAFT" } } },
    select: {
      id: true,
      category: true,
      description: true,
      createdAt: true,
      dailyReport: { select: { reportDate: true, technician: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}


// ---------------------------------------------------------------------------
// Informes del día (son los reportes diarios de los técnicos, vistos en formato de informe)
// ---------------------------------------------------------------------------

/**
 * Informes diarios del proyecto. Administración y gerencia ven todos; un técnico solo los suyos.
 * Los borradores se listan (para saber que el técnico ya empezó) pero el PDF los marca como tal.
 */
export async function listDailyInformes(projectId: string, user: { sub: string; role: string }) {
  return prisma.dailyReport.findMany({
    where: { projectId, ...(user.role === "TECHNICIAN" ? { technicianId: user.sub } : {}) },
    select: {
      id: true,
      reportDate: true,
      status: true,
      dailyProgressPercent: true,
      accumulatedProgressPercent: true,
      activities: true,
      submittedAt: true,
      technician: { select: { id: true, name: true } },
      _count: { select: { photos: true } },
    },
    orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
  });
}

/**
 * Cierre formal: el informe pasa a FINAL y queda la fecha de cierre (idempotente: conserva la primera).
 * Con concludeProject ("Finalizar reporte"), además concluye el proyecto: estado Finalizado, fecha
 * real de cierre, avance 100 % y registro en el historial de estados.
 */
export async function finalizeWorkReport(projectId: string, reportId: string, opts: { concludeProject?: boolean; userId?: string } = {}) {
  const report = await getOwned(projectId, reportId);
  // El informe debe llevar el número de presupuesto (elegido de Odoo o escrito) para cerrarse.
  const fin = await prisma.projectFinancial.findUnique({ where: { projectId }, select: { quotationNumber: true } });
  if (!fin?.quotationNumber?.trim()) {
    throw HttpError.badRequest("Falta el número de presupuesto del informe. Selecciónelo de Odoo (o escríbalo) en el informe antes de finalizarlo.");
  }
  const closedAt = report.closedAt ?? new Date();
  if (!opts.concludeProject) {
    return prisma.workReport.update({ where: { id: reportId }, data: { status: "FINAL", closedAt }, include: INCLUDE });
  }
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  if (project.status === "PAUSED") throw HttpError.badRequest("El proyecto está pausado. Reactívelo antes de finalizarlo.");
  if (project.status === "CANCELLED") throw HttpError.badRequest("El proyecto está cancelado; no se puede finalizar.");
  return prisma.$transaction(async (tx) => {
    if (project.status !== "FINISHED") {
      await tx.project.update({
        where: { id: projectId },
        data: { status: "FINISHED", actualEndDate: closedAt, accumulatedProgressPercent: 100 },
      });
      await tx.projectStatusHistory.create({
        data: { projectId, previousStatus: project.status, newStatus: "FINISHED", userId: opts.userId!, comment: `Proyecto concluido al finalizar el informe INF-${String(report.number).padStart(6, "0")}.` },
      });
    }
    return tx.workReport.update({ where: { id: reportId }, data: { status: "FINAL", closedAt }, include: INCLUDE });
  });
}

/**
 * "Mejorar con Gemini": reescribe trabajos, observaciones, conclusiones y descripciones de fotos con
 * redacción de técnico instalador (lenguaje técnico y normativo) y lo GUARDA directamente, como pidió
 * el usuario. Si la IA no responde, no se toca nada y se avisa.
 */
export async function enhanceWorkReport(projectId: string, reportId: string) {
  const report = await getOwned(projectId, reportId);
  const captions = report.photos.filter((p) => p.caption?.trim());
  const fields: { key: "worksDone" | "observations" | "conclusions"; kind: ImproveKind }[] = [
    { key: "worksDone", kind: "worksDone" },
    { key: "observations", kind: "observations" },
    { key: "conclusions", kind: "generic" },
  ];
  const present = fields.filter((f) => report[f.key]?.trim());

  const changed: string[] = [];
  const data: Record<string, string> = {};
  const ctx = { title: report.title, service: report.serviceName };
  // En paralelo: una llamada por campo (cada uno con sus reglas) más una para las fotos.
  const [fieldResults, captionResult] = await Promise.all([
    Promise.all(present.map((f) => enhanceTexts(f.kind, [report[f.key] as string], ctx))),
    captions.length ? enhanceTexts("captions", captions.map((p) => p.caption as string), ctx) : Promise.resolve(null),
  ]);
  if (fieldResults.some((r) => !r.ai)) {
    throw new HttpError(503, "Gemini está saturado o no respondió (se reintentó varias veces). No se modificó el informe; intente de nuevo en unos minutos.", {
      code: "AI_UNAVAILABLE",
    });
  }
  present.forEach((f, i) => {
    const next = fieldResults[i].texts[0];
    if (next && next !== report[f.key]) {
      data[f.key] = next;
      changed.push(f.key);
    }
  });
  if (captionResult) {
    const r = captionResult;
    if (r.ai) {
      for (let i = 0; i < captions.length; i++) {
        const next = r.texts[i]?.trim();
        if (next && next !== captions[i].caption) {
          await prisma.workReportPhoto.update({ where: { id: captions[i].id }, data: { caption: next } });
          if (!changed.includes("captions")) changed.push("captions");
        }
      }
    }
  }
  const updated = Object.keys(data).length
    ? await prisma.workReport.update({ where: { id: reportId }, data, include: INCLUDE })
    : await getOwned(projectId, reportId);
  return { workReport: updated, changed };
}