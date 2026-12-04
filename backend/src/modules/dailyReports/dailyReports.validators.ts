import { z } from "zod";
import { equipmentListSchema } from "../../lib/equipment";

export const obstacleInputSchema = z.object({
  type: z.string().min(2),
  description: z.string().min(3),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  relatedArea: z.string().optional(),
});

export const saveDraftSchema = z.object({
  // "YYYY-MM-DD" → marcador de solo-fecha (medianoche UTC). Con z.coerce.date() + toBusinessDate
  // la fecha se corría un día hacia atrás en la zona horaria de Guatemala.
  reportDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (use AAAA-MM-DD).")
    .transform((s) => new Date(`${s}T00:00:00.000Z`))
    .optional(),
  arrivalAt: z.coerce.date().optional(),
  workStartAt: z.coerce.date(),
  workEndAt: z.coerce.date().optional(),
  departureAt: z.coerce.date().optional(),
  dailyProgressPercent: z.number().min(0).max(100),
  accumulatedProgressPercent: z.number().min(0).max(100),
  activities: z.string().min(3),
  notes: z.string().optional(),
  needsSupport: z.boolean().default(false),
  obstacle: obstacleInputSchema.optional(),
  nextDayObjective: z.string().optional(),
  additionalComments: z.string().optional(),
  // Equipos instalados (modelo y número de serie) y fases que el técnico marcó como completadas.
  equipment: equipmentListSchema.optional(),
  completedPhaseIds: z.array(z.string().min(1).max(40)).max(60).optional(),
});

export const submitReportSchema = saveDraftSchema
  .extend({ workEndAt: z.coerce.date() })
  .refine((data) => data.workEndAt > data.workStartAt, {
    message: "La hora de finalización debe ser posterior a la hora de inicio.",
    path: ["workEndAt"],
  })
  .refine((data) => !data.needsSupport || !!data.obstacle, {
    message: "Debe describir el obstáculo cuando solicita apoyo.",
    path: ["obstacle"],
  });

export const requestCorrectionSchema = z.object({
  comment: z.string().min(3),
});

export const photoMetaSchema = z.object({
  category: z.enum(["ANTES", "DURANTE", "DESPUES", "EVIDENCIA", "PROBLEMA", "INSTALACION", "MATERIAL", "OTRO"]).default("OTRO"),
  description: z.string().optional(),
});
