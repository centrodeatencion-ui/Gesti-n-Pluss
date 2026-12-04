import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../../lib/prisma";
import { syncProgressFromPhases } from "../phases/phases.service";
import { HttpError } from "../../utils/httpError";
import { isCurrentlyAssigned } from "../projects/access";
import { projectDir, safeFileName, toRelative } from "../../lib/storage";
import { dispatchEvent } from "../notifications/notifications.service";
import { computeReportScoreEvents, monthKeyOf, SCORE_WEIGHTS } from "../../utils/scoring";
import { toBusinessDate } from "../../utils/businessDate";
import { absolutePath } from "../../lib/storage";
import { logger } from "../../lib/logger";

const VALIDATED_REASON = "Reporte validado por administración/gerencia.";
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

/** ¿Hay reportes enviados de este proyecto con fecha posterior? (entonces este ya no es el "último"). */
async function hasNewerDeliveredReport(projectId: string, reportDate: Date): Promise<boolean> {
  const count = await prisma.dailyReport.count({
    where: { projectId, reportDate: { gt: reportDate }, status: { in: ["SUBMITTED", "VALIDATED", "CLOSED"] } },
  });
  return count > 0;
}

/** Avance acumulado del último reporte enviado ANTES de esa fecha (piso válido para una corrección). */
async function previousDeliveredProgress(projectId: string, reportDate: Date): Promise<number> {
  const prev = await prisma.dailyReport.findFirst({
    where: { projectId, reportDate: { lt: reportDate }, status: { in: ["SUBMITTED", "VALIDATED", "CLOSED"] } },
    orderBy: { reportDate: "desc" },
    select: { accumulatedProgressPercent: true },
  });
  return Number(prev?.accumulatedProgressPercent ?? 0);
}

/**
 * @param reportDateOverride Solo para uso interno: un valor de `reportDate` ya leído de la
 *   base de datos (por lo tanto ya es un marcador de solo-fecha correcto) que se usa tal cual.
 */
export async function saveDraft(projectId: string, technicianId: string, input: SaveDraftInput, reportDateOverride?: Date) {
  // input.reportDate ya llega como marcador de solo-fecha (ver validador); si falta, es hoy.
  const reportDate = reportDateOverride ?? input.reportDate ?? toBusinessDate(new Date());
  if (reportDate.getTime() > toBusinessDate(new Date()).getTime()) {
    throw HttpError.badRequest("No se puede registrar un reporte con fecha futura.");
  }

  const existing = await prisma.dailyReport.findUnique({
    where: { projectId_technicianId_reportDate: { projectId, technicianId, reportDate } },
  });
  if (existing) await assertEditableDraft(projectId, technicianId, existing.id);

  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  const isCorrection = !!existing?.correctionRequested;

  if (isCorrection) {
    // Corrección solicitada por administración: el técnico corrige SU reporte aunque ya no esté
    // asignado o el proyecto haya cambiado de estado; solo se bloquea si el proyecto fue archivado.
    if (project.deletedAt) throw HttpError.badRequest("El proyecto fue archivado; ya no admite correcciones.");
    const floor = await previousDeliveredProgress(projectId, reportDate);
    if (Number(input.accumulatedProgressPercent) < floor) {
      throw HttpError.badRequest(
        `El avance acumulado (${input.accumulatedProgressPercent}%) no puede ser menor al del reporte anterior (${floor}%).`
      );
    }
  } else {
    const assigned = await isCurrentlyAssigned(technicianId, projectId);
    if (!assigned) throw HttpError.forbidden("No está asignado actualmente a este proyecto.");
    if (project.status !== "ACTIVE") {
      throw HttpError.badRequest("Solo se pueden registrar avances en proyectos activos.");
    }
    if (Number(input.accumulatedProgressPercent) < Number(project.accumulatedProgressPercent)) {
      throw HttpError.badRequest(
        `El avance acumulado (${input.accumulatedProgressPercent}%) no puede ser menor al avance acumulado actual del proyecto (${project.accumulatedProgressPercent}%). Si es una corrección, contacte al administrador.`
      );
    }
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
    ...(input.equipment !== undefined ? { equipment: input.equipment } : {}),
    ...(input.completedPhaseIds !== undefined
      ? {
          // Solo fases de este proyecto (no se confía en los ids que manda el navegador).
          completedPhaseIds: (
            await prisma.projectPhase.findMany({ where: { projectId, id: { in: input.completedPhaseIds } }, select: { id: true } })
          ).map((ph) => ph.id),
        }
      : {}),
  };

  return prisma.dailyReport.upsert({
    where: { projectId_technicianId_reportDate: { projectId, technicianId, reportDate } },
    create: { projectId, technicianId, status: "DRAFT", ...data },
    update: data,
    include: REPORT_INCLUDE,
  });
}

/** Guarda cambios sobre un borrador concreto (se usa al corregir reportes de días anteriores). */
export async function updateDraft(projectId: string, technicianId: string, reportId: string, input: SaveDraftInput) {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  await assertEditableDraft(projectId, technicianId, reportId);
  return saveDraft(projectId, technicianId, input, report.reportDate);
}

/** Reportes del técnico devueltos para corrección (de cualquier fecha y proyecto). */
export async function listMyPendingCorrections(technicianId: string) {
  return prisma.dailyReport.findMany({
    where: { technicianId, status: "DRAFT", correctionRequested: true, project: { deletedAt: null } },
    select: {
      id: true,
      projectId: true,
      reportDate: true,
      correctionComment: true,
      updatedAt: true,
      project: { select: { id: true, name: true, code: true } },
    },
    orderBy: { reportDate: "asc" },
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

  // "A tiempo" = enviado el mismo día que reporta (antes se miraba la hora de fin de labores
  // declarada, lo que permitía enviar días después y recibir puntos de envío puntual).
  const submittedOnTime = toBusinessDate(new Date()).getTime() === existingReport.reportDate.getTime();
  // Un reporte devuelto para corrección ya puntuó en su primer envío: reenviarlo no vuelve a sumar puntos.
  const isResubmission = !!existingReport.submittedAt;
  // Corregir un reporte viejo no debe pisar el avance del proyecto que ya fijaron reportes posteriores.
  const newerExists = await hasNewerDeliveredReport(projectId, existingReport.reportDate);
  const completedNow: string[] = [];

  const report = await prisma.$transaction(async (tx) => {
    const updated = await tx.dailyReport.update({
      where: { id: reportId },
      // Se conserva la fecha del primer envío (la puntualidad se mide contra ella).
      data: { status: "SUBMITTED", submittedAt: existingReport.submittedAt ?? new Date() },
      include: REPORT_INCLUDE,
    });

    const isResponsible = await tx.projectAssignment.findFirst({
      where: { projectId, userId: technicianId, role: "RESPONSIBLE", active: true },
    });
    if (isResponsible && !newerExists) {
      await tx.project.update({ where: { id: projectId }, data: { accumulatedProgressPercent: input.accumulatedProgressPercent } });
    }

    // Tareas (fases) que el técnico tachó como completadas en este reporte.
    const phaseIds = Array.isArray(updated.completedPhaseIds) ? (updated.completedPhaseIds as string[]) : [];
    if (phaseIds.length) {
      const toComplete = await tx.projectPhase.findMany({ where: { projectId, id: { in: phaseIds }, status: { not: "COMPLETED" } }, select: { id: true, name: true } });
      if (toComplete.length) {
        await tx.projectPhase.updateMany({ where: { id: { in: toComplete.map((ph) => ph.id) } }, data: { status: "COMPLETED", actualDate: new Date() } });
        completedNow.push(...toComplete.map((ph) => ph.name));
        if (!newerExists) await syncProgressFromPhases(projectId, "raise", tx);
      }
    }

    let obstacle = null;
    if (input.needsSupport && obstacleInput && updated.obstacles.length === 0) {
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

    const scoreEvents = isResubmission
      ? []
      : computeReportScoreEvents({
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

  for (const phaseName of completedNow) {
    await dispatchEvent({ key: "PHASE_COMPLETED", projectName: project.name, projectId, phaseName });
  }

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
    // Los puntos por validación se otorgan una sola vez por reporte (aunque se corrija y se vuelva a validar).
    const alreadyAwarded = await tx.technicianScoreEvent.count({ where: { dailyReportId: reportId, reason: VALIDATED_REASON } });
    if (!alreadyAwarded) {
      await tx.technicianScoreEvent.create({
        data: {
          userId: report.technicianId,
          projectId,
          dailyReportId: reportId,
          points: SCORE_WEIGHTS.REPORT_VALIDATED_BY_REVIEWER,
          reason: VALIDATED_REASON,
          monthKey: monthKeyOf(new Date()),
        },
      });
    }
    return u;
  });

  return updated;
}

export async function requestCorrection(projectId: string, reportId: string, comment: string, requestedById: string) {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId } });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");
  if (report.status === "DRAFT") throw HttpError.badRequest("El reporte aún está en borrador.");

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.dailyReport.update({
      where: { id: reportId },
      data: { status: "DRAFT", correctionRequested: true, correctionComment: comment },
      include: REPORT_INCLUDE,
    });
    // La penalización por corrección estaba definida en SCORE_WEIGHTS pero nunca se aplicaba.
    await tx.technicianScoreEvent.create({
      data: {
        userId: report.technicianId,
        projectId,
        dailyReportId: reportId,
        points: SCORE_WEIGHTS.REPORT_CORRECTION_REQUESTED,
        reason: `Corrección solicitada: ${comment}`.slice(0, 500),
        monthKey: monthKeyOf(new Date()),
      },
    });
    return u;
  });

  return { previousSnapshot: report, updated };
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
  // Antes el archivo quedaba huérfano en disco.
  await fs.unlink(absolutePath(photo.filePath)).catch((err) => logger.warn("No se pudo borrar el archivo de la foto", { error: err?.message, photoId }));
}
