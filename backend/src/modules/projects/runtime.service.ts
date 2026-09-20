import { prisma } from "../../lib/prisma";
import {
  computeProjectSemaphore,
  DEFAULT_SEMAPHORE_THRESHOLDS,
  SemaphoreThresholds,
  SemaphoreResult,
} from "../../utils/semaphore";
import { getSetting } from "../settings/settings.service";
import { toBusinessDate, addBusinessDays, businessWeekday } from "../../utils/businessDate";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5]; // Lunes a viernes

export async function getWorkingDays(): Promise<number[]> {
  const value = await getSetting<number[]>("working_days");
  return value ?? DEFAULT_WORKING_DAYS;
}

export async function getSemaphoreThresholds(): Promise<SemaphoreThresholds> {
  const value = await getSetting<Partial<SemaphoreThresholds>>("semaphore_thresholds");
  return { ...DEFAULT_SEMAPHORE_THRESHOLDS, ...(value ?? {}) };
}

/** `businessDate` debe ser ya un marcador de solo-fecha (ver utils/businessDate.ts). */
export async function isWorkingDay(businessDate: Date): Promise<boolean> {
  const workingDays = await getWorkingDays();
  if (!workingDays.includes(businessWeekday(businessDate))) return false;
  const holiday = await prisma.holiday.findUnique({ where: { date: businessDate } });
  return !holiday;
}

/**
 * Cuenta días hábiles consecutivos, previos a hoy, sin ningún reporte diario
 * registrado en el proyecto. Se detiene al encontrar un día con reporte.
 * No penaliza proyectos pausados ni sin fecha real de inicio.
 */
export async function countConsecutiveMissingReportDays(projectId: string): Promise<number> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { status: true, actualStartDate: true, estimatedStartDate: true },
  });
  if (!project || project.status !== "ACTIVE") return 0;

  const startBoundary = toBusinessDate(project.actualStartDate ?? project.estimatedStartDate ?? new Date());
  const reports = await prisma.dailyReport.findMany({
    where: { projectId },
    select: { reportDate: true },
  });
  // reportDate ya es un marcador de solo-fecha (medianoche UTC); se usa tal cual, sin transformar.
  const reportedDates = new Set(reports.map((r) => r.reportDate.getTime()));

  let count = 0;
  let cursor = addBusinessDays(toBusinessDate(new Date()), -1); // empezar ayer; hoy aún puede reportarse

  while (cursor.getTime() >= startBoundary.getTime()) {
    if (await isWorkingDay(cursor)) {
      if (reportedDates.has(cursor.getTime())) break;
      count += 1;
    }
    cursor = addBusinessDays(cursor, -1);
  }

  return count;
}

export async function countOpenObstacles(projectId: string): Promise<number> {
  return prisma.obstacle.count({ where: { projectId, status: { in: ["OPEN", "IN_PROGRESS"] } } });
}

export async function countDelayedPhases(projectId: string): Promise<number> {
  return prisma.projectPhase.count({
    where: {
      projectId,
      status: { in: ["PENDING", "IN_PROGRESS", "BLOCKED"] },
      estimatedDate: { lt: new Date() },
    },
  });
}

export async function getProjectSemaphore(projectId: string): Promise<SemaphoreResult> {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { status: true, accumulatedProgressPercent: true, estimatedStartDate: true, estimatedEndDate: true },
  });

  const [openObstaclesCount, consecutiveMissingReportDays, delayedPhasesCount, thresholds] = await Promise.all([
    countOpenObstacles(projectId),
    countConsecutiveMissingReportDays(projectId),
    countDelayedPhases(projectId),
    getSemaphoreThresholds(),
  ]);

  return computeProjectSemaphore(
    {
      status: project.status,
      accumulatedProgressPercent: Number(project.accumulatedProgressPercent),
      estimatedStartDate: project.estimatedStartDate,
      estimatedEndDate: project.estimatedEndDate,
      openObstaclesCount,
      consecutiveMissingReportDays,
      delayedPhasesCount,
    },
    thresholds
  );
}
