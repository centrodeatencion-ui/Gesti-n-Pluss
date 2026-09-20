/**
 * Reglas de puntuación de técnicos (sección 24 del alcance).
 * Los puntos se calculan a partir de la CALIDAD y CUMPLIMIENTO del reporte,
 * no de la cantidad de elementos subidos, para evitar que el ranking premie
 * "subir muchas cosas".
 */

export const SCORE_WEIGHTS = {
  REPORT_SUBMITTED_ON_TIME: 10,
  REPORT_SUBMITTED_LATE: 3,
  REPORT_HAS_PHOTOS: 5,
  REPORT_HAS_NEXT_DAY_OBJECTIVE: 3,
  REPORT_OBSTACLE_DOCUMENTED: 3,
  REPORT_VALIDATED_BY_REVIEWER: 5,
  REPORT_CORRECTION_REQUESTED: -4,
  MISSING_REPORT_PENALTY: -5,
};

export interface ReportScoringInput {
  submittedOnTime: boolean;
  photosCount: number;
  hasNextDayObjective: boolean;
  obstaclesDocumented: number;
}

export interface ScoreEventDraft {
  points: number;
  reason: string;
}

export function computeReportScoreEvents(input: ReportScoringInput): ScoreEventDraft[] {
  const events: ScoreEventDraft[] = [];

  events.push({
    points: input.submittedOnTime ? SCORE_WEIGHTS.REPORT_SUBMITTED_ON_TIME : SCORE_WEIGHTS.REPORT_SUBMITTED_LATE,
    reason: input.submittedOnTime
      ? "Reporte enviado dentro del horario laboral del día."
      : "Reporte enviado fuera de horario (tarde).",
  });

  if (input.photosCount > 0) {
    events.push({
      points: SCORE_WEIGHTS.REPORT_HAS_PHOTOS,
      reason: `Reporte con evidencia fotográfica (${input.photosCount} foto(s)).`,
    });
  }

  if (input.hasNextDayObjective) {
    events.push({
      points: SCORE_WEIGHTS.REPORT_HAS_NEXT_DAY_OBJECTIVE,
      reason: "Objetivo del siguiente día documentado.",
    });
  }

  if (input.obstaclesDocumented > 0) {
    events.push({
      points: SCORE_WEIGHTS.REPORT_OBSTACLE_DOCUMENTED * Math.min(input.obstaclesDocumented, 2),
      reason: "Obstáculos documentados correctamente.",
    });
  }

  return events;
}

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
