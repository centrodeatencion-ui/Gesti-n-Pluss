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

/** Límite de días hacia atrás al contar días sin reporte (evita recorrer años de calendario). */
const MAX_MISSING_DAYS_LOOKBACK = 120;

/** Un reporte cuenta como entregado solo si fue enviado (un borrador no cuenta). */
export const DELIVERED_REPORT_STATUSES = ["SUBMITTED", "VALIDATED", "CLOSED"] as const;

export async function getWorkingDays(): Promise<number[]> {
  const value = await getSetting<number[]>("working_days");
  return Array.isArray(value) ? value : DEFAULT_WORKING_DAYS;
}

export async function getSemaphoreThresholds(): Promise<SemaphoreThresholds> {
  const value = await getSetting<Partial<SemaphoreThresholds>>("semaphore_thresholds");
  return { ...DEFAULT_SEMAPHORE_THRESHOLDS, ...(value && typeof value === "object" ? value : {}) };
}

/** Calendario laboral precargado (días laborables + feriados) para no consultar la base por cada día. */
export interface WorkCalendar {
  workingDays: number[];
  holidays: Set<number>;
}

export async function loadWorkCalendar(): Promise<WorkCalendar> {
  const [workingDays, holidays] = await Promise.all([getWorkingDays(), prisma.holiday.findMany({ select: { date: true } })]);
  return { workingDays, holidays: new Set(holidays.map((h) => h.date.getTime())) };
}

function isWorkingDayIn(calendar: WorkCalendar, businessDate: Date): boolean {
  return calendar.workingDays.includes(businessWeekday(businessDate)) && !calendar.holidays.has(businessDate.getTime());
}

/** `businessDate` debe ser ya un marcador de solo-fecha (ver utils/businessDate.ts). */
export async function isWorkingDay(businessDate: Date, calendar?: WorkCalendar): Promise<boolean> {
  return isWorkingDayIn(calendar ?? (await loadWorkCalendar()), businessDate);
}

/**
 * Cuenta días hábiles consecutivos, previos a hoy, sin ningún reporte diario
 * enviado en el proyecto. Se detiene al encontrar un día con reporte.
 * No penaliza proyectos pausados ni sin fecha real de inicio.
 */
export async function countConsecutiveMissingReportDays(projectId: string, calendar?: WorkCalendar): Promise<number> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { status: true, actualStartDate: true, estimatedStartDate: true },
  });
  if (!project || project.status !== "ACTIVE") return 0;

  const cal = calendar ?? (await loadWorkCalendar());
  const today = toBusinessDate(new Date());
  const lookbackLimit = addBusinessDays(today, -MAX_MISSING_DAYS_LOOKBACK);
  const projectStart = toBusinessDate(project.actualStartDate ?? project.estimatedStartDate ?? new Date());
  const startBoundary = projectStart.getTime() > lookbackLimit.getTime() ? projectStart : lookbackLimit;

  const reports = await prisma.dailyReport.findMany({
    where: { projectId, status: { in: [...DELIVERED_REPORT_STATUSES] }, reportDate: { gte: startBoundary } },
    select: { reportDate: true },
  });
  // reportDate ya es un marcador de solo-fecha (medianoche UTC); se usa tal cual, sin transformar.
  const reportedDates = new Set(reports.map((r) => r.reportDate.getTime()));

  let count = 0;
  let cursor = addBusinessDays(today, -1); // empezar ayer; hoy aún puede reportarse

  while (cursor.getTime() >= startBoundary.getTime()) {
    if (isWorkingDayIn(cal, cursor)) {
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

/** Datos compartidos al calcular el semáforo de muchos proyectos seguidos (listados, dashboard, jobs). */
export interface SemaphoreContext {
  calendar: WorkCalendar;
  thresholds: SemaphoreThresholds;
}

export async function loadSemaphoreContext(): Promise<SemaphoreContext> {
  const [calendar, thresholds] = await Promise.all([loadWorkCalendar(), getSemaphoreThresholds()]);
  return { calendar, thresholds };
}

export async function getProjectSemaphore(projectId: string, context?: SemaphoreContext): Promise<SemaphoreResult> {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { status: true, accumulatedProgressPercent: true, estimatedStartDate: true, estimatedEndDate: true },
  });

  // Los proyectos no activos no llevan semáforo: no hace falta consultar nada más.
  if (project.status !== "ACTIVE") {
    return { color: null, expectedProgressPercent: null, progressGap: null, reasons: [] };
  }

  const ctx = context ?? (await loadSemaphoreContext());
  const [openObstaclesCount, consecutiveMissingReportDays, delayedPhasesCount] = await Promise.all([
    countOpenObstacles(projectId),
    countConsecutiveMissingReportDays(projectId, ctx.calendar),
    countDelayedPhases(projectId),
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
    ctx.thresholds
  );
}
