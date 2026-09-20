export type SemaphoreColor = "GREEN" | "YELLOW" | "RED";

export interface SemaphoreThresholds {
  /** Diferencia (puntos %) entre avance esperado y real a partir de la cual se marca AMARILLO */
  progressGapYellow: number;
  /** Diferencia (puntos %) a partir de la cual se marca ROJO */
  progressGapRed: number;
  /** Cantidad de obstáculos abiertos que marca AMARILLO */
  openObstaclesYellow: number;
  openObstaclesRed: number;
  /** Días hábiles sin reporte que marcan AMARILLO / ROJO */
  missingReportDaysYellow: number;
  missingReportDaysRed: number;
  /** Cantidad de fases retrasadas (fecha estimada vencida y no completadas) */
  delayedPhasesYellow: number;
  delayedPhasesRed: number;
}

export const DEFAULT_SEMAPHORE_THRESHOLDS: SemaphoreThresholds = {
  progressGapYellow: 10,
  progressGapRed: 20,
  openObstaclesYellow: 1,
  openObstaclesRed: 3,
  missingReportDaysYellow: 1,
  missingReportDaysRed: 3,
  delayedPhasesYellow: 1,
  delayedPhasesRed: 2,
};

export interface SemaphoreInput {
  status: string;
  accumulatedProgressPercent: number;
  estimatedStartDate: Date | null;
  estimatedEndDate: Date | null;
  openObstaclesCount: number;
  consecutiveMissingReportDays: number;
  delayedPhasesCount: number;
  now?: Date;
}

export interface SemaphoreResult {
  color: SemaphoreColor | null;
  expectedProgressPercent: number | null;
  progressGap: number | null;
  reasons: string[];
}

function expectedProgress(start: Date | null, end: Date | null, now: Date): number | null {
  if (!start || !end) return null;
  const total = end.getTime() - start.getTime();
  if (total <= 0) return null;
  const elapsed = now.getTime() - start.getTime();
  const ratio = Math.min(Math.max(elapsed / total, 0), 1);
  return Math.round(ratio * 10000) / 100;
}

/**
 * Calcula el semáforo del proyecto. Solo aplica a proyectos ACTIVOS;
 * el resto de estados se muestran con su propia insignia en la UI.
 */
export function computeProjectSemaphore(
  input: SemaphoreInput,
  thresholds: SemaphoreThresholds = DEFAULT_SEMAPHORE_THRESHOLDS
): SemaphoreResult {
  if (input.status !== "ACTIVE") {
    return { color: null, expectedProgressPercent: null, progressGap: null, reasons: [] };
  }

  const now = input.now ?? new Date();
  const expected = expectedProgress(input.estimatedStartDate, input.estimatedEndDate, now);
  const gap = expected === null ? null : Math.round((expected - input.accumulatedProgressPercent) * 100) / 100;

  let color: SemaphoreColor = "GREEN";
  const reasons: string[] = [];

  if (gap !== null) {
    if (gap >= thresholds.progressGapRed) {
      color = "RED";
      reasons.push(
        `Avance real ${input.accumulatedProgressPercent}% vs esperado ${expected}% (retraso de ${gap.toFixed(1)} puntos).`
      );
    } else if (gap >= thresholds.progressGapYellow) {
      color = escalate(color, "YELLOW");
      reasons.push(
        `Avance real ${input.accumulatedProgressPercent}% vs esperado ${expected}% (retraso de ${gap.toFixed(1)} puntos).`
      );
    }
  }

  if (input.openObstaclesCount >= thresholds.openObstaclesRed) {
    color = "RED";
    reasons.push(`${input.openObstaclesCount} obstáculos abiertos sin resolver.`);
  } else if (input.openObstaclesCount >= thresholds.openObstaclesYellow) {
    color = escalate(color, "YELLOW");
    reasons.push(`${input.openObstaclesCount} obstáculo(s) abierto(s).`);
  }

  if (input.consecutiveMissingReportDays >= thresholds.missingReportDaysRed) {
    color = "RED";
    reasons.push(`${input.consecutiveMissingReportDays} días hábiles consecutivos sin reporte.`);
  } else if (input.consecutiveMissingReportDays >= thresholds.missingReportDaysYellow) {
    color = escalate(color, "YELLOW");
    reasons.push(`${input.consecutiveMissingReportDays} día(s) hábil(es) sin reporte.`);
  }

  if (input.delayedPhasesCount >= thresholds.delayedPhasesRed) {
    color = "RED";
    reasons.push(`${input.delayedPhasesCount} fases retrasadas respecto a su fecha estimada.`);
  } else if (input.delayedPhasesCount >= thresholds.delayedPhasesYellow) {
    color = escalate(color, "YELLOW");
    reasons.push(`${input.delayedPhasesCount} fase(s) retrasada(s).`);
  }

  if (reasons.length === 0) {
    reasons.push("Avance conforme a lo planificado, sin obstáculos ni reportes pendientes.");
  }

  return { color, expectedProgressPercent: expected, progressGap: gap, reasons };
}

function escalate(current: SemaphoreColor, candidate: SemaphoreColor): SemaphoreColor {
  const order: Record<SemaphoreColor, number> = { GREEN: 0, YELLOW: 1, RED: 2 };
  return order[candidate] > order[current] ? candidate : current;
}
