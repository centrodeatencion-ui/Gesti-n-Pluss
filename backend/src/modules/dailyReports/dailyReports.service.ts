import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { isCurrentlyAssigned } from "../projects/access";
import { projectDir, safeFileName, toRelative } from "../../lib/storage";
import { dispatchEvent } from "../notifications/notifications.service";
import { computeReportScoreEvents } from "../../utils/scoring";
import { monthKeyOf } from "../../utils/scoring";
import { toBusinessDate } from "../../utils/businessDate";
import type { z } from "zod";
import type { saveDraftSchema, submitReportSchema, obstacleInputSchema } from "./dailyReports.validators";

type SaveDraftInput = z.infer<typeof saveDraftSchema>;
type SubmitReportInput = z.infer<typeof submitReportSchema>;

const REPORT_INCLUDE = {
  photos: true,
  obstacles: true,
  technician: { select: { id: true, name: true, email: true } },
  validatedBy: { select: { id: true, name: true } },
} as const;

export async function listReports(projectId: string, filters: { technicianId?: string; from?: string; to?: string }) {
  return prisma.dailyReport.findMany({
    where: {
      projectId,
      technicianId: filters.technicianId,
      reportDate: {
        gte: filters.from ? new Date(filters.from) : undefined,
        lte: filters.to ? new Date(filters.to) : undefined,
      },
    },
    include: REPORT_INCLUDE,
    orderBy: { reportDate: "desc" },
  });
}

export async function getReport(projectId: string, reportId: string) {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId }, include: REPORT_INCLUDE });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  return report;
}

export async function getMyReportForDate(projectId: string, technicianId: string, date: Date) {
  return prisma.dailyReport.findUnique({
    where: { projectId_technicianId_reportDate: { projectId, technicianId, reportDate: toBusinessDate(date) } },
    include: REPORT_INCLUDE,
  });
}

async function assertEditableDraft(projectId: string, technicianId: string, reportId?: string) {
  if (!reportId) return;
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  if (report.technicianId !== technicianId) throw HttpError.forbidden("No puede editar el reporte de otro técnico.");
  if (report.status !== "DRAFT") throw HttpError.badRequest("El reporte ya fue enviado y no puede modificarse. Solicite una corrección.");
}

/**
 * @param reportDateOverride Solo para uso interno de `submitReport`: un valor de
 *   `reportDate` ya leído de la base de datos (por lo tanto ya es un marcador de
 *   solo-fecha correcto) que se usa tal cual, sin volver a normalizarlo — nunca
 *   pasar aquí una fecha "fresca" sin normalizar.
 */
export async function saveDraft(projectId: string, technicianId: string, input: SaveDraftInput, reportDateOverride?: Date) {
  const assigned = await isCurrentlyAssigned(technicianId, projectId);
  if (!assigned) throw HttpError.forbidden("No está asignado actualmente a este proyecto.");

  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  if (project.status !== "ACTIVE") {
    throw HttpError.badRequest("Solo se pueden registrar avances en proyectos activos.");
  }

  const reportDate = reportDateOverride ?? toBusinessDate(input.reportDate ?? new Date());

  const existing = await prisma.dailyReport.findUnique({
    where: { projectId_technicianId_reportDate: { projectId, technicianId, reportDate } },
  });
  if (existing) await assertEditableDraft(projectId, technicianId, existing.id);

  if (Number(input.accumulatedProgressPercent) < Number(project.accumulatedProgressPercent)) {
    throw HttpError.badRequest(
      `El avance acumulado (${input.accumulatedProgressPercent}%) no puede ser menor al avance acumulado actual del proyecto (${project.accumulatedProgressPercent}%). Si es una corrección, contacte al administrador.`
    );
  }

  const data = {
    reportDate,
    arrivalAt: input.arrivalAt,
    workStartAt: input.workStartAt,
    workEndAt: input.workEndAt,
    departureAt: input.departureAt,
    dailyProgressPercent: input.dailyProgressPercent,
    accumulatedProgressPercent: input.accumulatedProgressPercent,
    activities: input.activities,
    notes: input.notes,
    needsSupport: input.needsSupport,
    nextDayObjective: input.nextDayObjective,
    additionalComments: input.additionalComments,
  };

  return prisma.dailyReport.upsert({
    where: { projectId_technicianId_reportDate: { projectId, technicianId, reportDate } },
    create: { projectId, technicianId, status: "DRAFT", ...data },
    update: data,
    include: REPORT_INCLUDE,
  });
}

export async function submitReport(
  projectId: string,
  technicianId: string,
  reportId: string,
  input: SubmitReportInput,
  obstacleInput: z.infer<typeof obstacleInputSchema> | undefined
) {
  const existingReport = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!existingReport || existingReport.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  await assertEditableDraft(projectId, technicianId, reportId);
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });

  // El envío no puede cambiar la fecha del reporte; se conserva la del borrador original
  // (existingReport.reportDate ya es un marcador de solo-fecha válido, se pasa sin transformar).
  await saveDraft(projectId, technicianId, input, existingReport.reportDate);

  const workingDayEndHour = 18; // fin de jornada de referencia para "a tiempo"
  const submittedOnTime = input.workEndAt.getHours() <= workingDayEndHour;

  const report = await prisma.$transaction(async (tx) => {
    const updated = await tx.dailyReport.update({
      where: { id: reportId },
      data: { status: "SUBMITTED", submittedAt: new Date() },
      include: REPORT_INCLUDE,
    });

    const isResponsible = await tx.projectAssignment.findFirst({
      where: { projectId, userId: technicianId, role: "RESPONSIBLE", active: true },
    });
    if (isResponsible) {
      await tx.project.update({ where: { id: projectId }, data: { accumulatedProgressPercent: input.accumulatedProgressPercent } });
    }

    let obstacle = null;
    if (input.needsSupport && obstacleInput) {
      obstacle = await tx.obstacle.create({
        data: {
          projectId,
          dailyReportId: reportId,
          technicianId,
          type: obstacleInput.type,
          description: obstacleInput.description,
          priority: obstacleInput.priority,
          relatedArea: obstacleInput.relatedArea,
        },
      });
    }

    const scoreEvents = computeReportScoreEvents({
      submittedOnTime,
      photosCount: updated.photos.length,
      hasNextDayObjective: !!input.nextDayObjective,
      obstaclesDocumented: obstacle ? 1 : 0,
    });
    if (scoreEvents.length) {
      await tx.technicianScoreEvent.createMany({
        data: scoreEvents.map((e) => ({
          userId: technicianId,
          projectId,
          dailyReportId: reportId,
          points: e.points,
          reason: e.reason,
          monthKey: monthKeyOf(new Date()),
        })),
      });
    }

    return { ...updated, obstacle };
  });

  await dispatchEvent({
    key: "REPORT_SUBMITTED",
    projectName: project.name,
    technicianName: report.technician.name,
    projectId,
    progress: Number(input.accumulatedProgressPercent),
  });

  if (report.obstacle) {
    await dispatchEvent({
      key: "SUPPORT_REQUESTED",
      projectName: project.name,
      technicianName: report.technician.name,
      projectId,
      description: report.obstacle.description,
      priority: report.obstacle.priority,
    });
  }

  return report;
}

export async function validateReport(projectId: string, reportId: string, validatorId: string) {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  if (report.status !== "SUBMITTED") throw HttpError.badRequest("Solo se pueden validar reportes enviados.");

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.dailyReport.update({
      where: { id: reportId },
      data: { status: "VALIDATED", validatedById: validatorId, validatedAt: new Date() },
      include: REPORT_INCLUDE,
    });
    await tx.technicianScoreEvent.create({
      data: {
        userId: report.technicianId,
        projectId,
        dailyReportId: reportId,
        points: 5,
        reason: "Reporte validado por administración/gerencia.",
        monthKey: monthKeyOf(new Date()),
      },
    });
    return u;
  });

  return updated;
}

export async function requestCorrection(projectId: string, reportId: string, comment: string, requestedById: string) {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  if (report.status === "DRAFT") throw HttpError.badRequest("El reporte aún está en borrador.");

  return { previousSnapshot: report, updated: await prisma.dailyReport.update({
    where: { id: reportId },
    data: { status: "DRAFT", correctionRequested: true, correctionComment: comment },
    include: REPORT_INCLUDE,
  }) };
}

export async function addPhotos(
  projectId: string,
  reportId: string,
  technicianId: string,
  files: Express.Multer.File[],
  meta: { category: string; description?: string }
) {
  await assertEditableDraft(projectId, technicianId, reportId);
  if (!files.length) throw HttpError.badRequest("No se recibieron archivos.");

  const dir = projectDir(projectId, "photos");
  const created = [];
  for (const file of files) {
    const fileName = safeFileName(file.originalname);
    const fullPath = path.join(dir, fileName);
    await sharp(file.buffer)
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toFile(fullPath.replace(path.extname(fullPath), ".jpg"));

    const finalPath = fullPath.replace(path.extname(fullPath), ".jpg");
    const stat = await fs.stat(finalPath);

    created.push(
      await prisma.dailyReportPhoto.create({
        data: {
          dailyReportId: reportId,
          projectId,
          filePath: toRelative(finalPath),
          fileName: file.originalname,
          mimeType: "image/jpeg",
          sizeBytes: stat.size,
          category: meta.category as any,
          description: meta.description,
          uploadedById: technicianId,
        },
      })
    );
  }
  return created;
}

export async function getPhotoFile(projectId: string, photoId: string) {
  const photo = await prisma.dailyReportPhoto.findUnique({ where: { id: photoId } });
  if (!photo || photo.projectId !== projectId) throw HttpError.notFound("Fotografía no encontrada.");
  return photo;
}

export async function deletePhoto(projectId: string, reportId: string, photoId: string, technicianId: string) {
  await assertEditableDraft(projectId, technicianId, reportId);
  const photo = await prisma.dailyReportPhoto.findUnique({ where: { id: photoId } });
  if (!photo || photo.dailyReportId !== reportId) throw HttpError.notFound("Fotografía no encontrada.");
  await prisma.dailyReportPhoto.delete({ where: { id: photoId } });
}
