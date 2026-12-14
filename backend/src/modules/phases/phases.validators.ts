import { z } from "zod";

export const phaseTemplateItemSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  order: z.number().int().nonnegative(),
  defaultPercent: z.number().min(0).max(100),
});

export const createPhaseTemplateSchema = z.object({
  name: z.string().min(2),
  projectTypeId: z.string().optional(),
  description: z.string().optional(),
  items: z.array(phaseTemplateItemSchema).min(1),
});

export const applyTemplateSchema = z.object({
  templateId: z.string().min(1),
});

export const createPhaseSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  order: z.number().int().nonnegative().default(0),
  percent: z.number().min(0).max(100),
  responsibleUserId: z.string().optional(),
  estimatedDate: z.coerce.date().optional(),
  /** Si la suma pasaría del 100 %, reduce las demás fases proporcionalmente para dejar espacio. */
  rebalance: z.boolean().optional(),
});

/** Edita los porcentajes de varias fases a la vez (la suma final se valida en conjunto). */
export const setPercentsSchema = z.object({
  percents: z.array(z.object({ id: z.string().min(1), percent: z.number().min(0).max(100) })).min(1),
});

export const updatePhaseSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional(),
  order: z.number().int().nonnegative().optional(),
  percent: z.number().min(0).max(100).optional(),
  responsibleUserId: z.string().nullable().optional(),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"]).optional(),
  estimatedDate: z.coerce.date().nullable().optional(),
  actualDate: z.coerce.date().nullable().optional(),
  observations: z.string().optional(),
});
