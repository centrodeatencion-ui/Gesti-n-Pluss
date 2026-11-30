import { z } from "zod";

export const createProjectSchema = z.object({
  name: z.string().min(3),
  clientId: z.string().min(1),
  primaryContactId: z.string().optional(),
  projectTypeId: z.string().min(1),
  locationAddress: z.string().optional(),
  locationLat: z.number().min(-90).max(90).optional(),
  locationLng: z.number().min(-180).max(180).optional(),
  objective: z.string().optional(),
  description: z.string().optional(),
  scope: z.string().optional(),
  notes: z.string().optional(),
  estimatedStartDate: z.coerce.date().optional(),
  estimatedEndDate: z.coerce.date().optional(),
  reportTemplateKey: z.string().max(60).nullable().optional(),
  reportTemplateOptions: z.record(z.boolean()).optional(),
  financial: z
    .object({
      quotationNumber: z.string().optional(),
      quotedAmount: z.number().nonnegative().optional(),
      closedAmount: z.number().nonnegative().optional(),
      advanceReceived: z.number().nonnegative().optional(),
      currency: z.string().default("GTQ").optional(),
      financialStatus: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
}).refine((d) => !d.estimatedStartDate || !d.estimatedEndDate || d.estimatedEndDate >= d.estimatedStartDate, {
  message: "La fecha fin estimada no puede ser anterior a la fecha de inicio estimada.",
  path: ["estimatedEndDate"],
});

export const updateProjectSchema = z.object({
  name: z.string().min(3).optional(),
  primaryContactId: z.string().nullable().optional(),
  projectTypeId: z.string().optional(),
  locationAddress: z.string().optional(),
  locationLat: z.number().min(-90).max(90).nullable().optional(),
  locationLng: z.number().min(-180).max(180).nullable().optional(),
  objective: z.string().optional(),
  description: z.string().optional(),
  scope: z.string().optional(),
  notes: z.string().optional(),
  estimatedStartDate: z.coerce.date().optional(),
  estimatedEndDate: z.coerce.date().optional(),
  actualStartDate: z.coerce.date().optional(),
  actualEndDate: z.coerce.date().optional(),
  reportTemplateKey: z.string().max(60).nullable().optional(),
  reportTemplateOptions: z.record(z.boolean()).optional(),
});

export const updateFinancialSchema = z.object({
  quotationNumber: z.string().optional(),
  quotedAmount: z.number().nonnegative().optional(),
  closedAmount: z.number().nonnegative().optional(),
  advanceReceived: z.number().nonnegative().optional(),
  currency: z.string().optional(),
  financialStatus: z.string().optional(),
  notes: z.string().optional(),
});

export const changeStatusSchema = z.object({
  status: z.enum(["DRAFT", "PLANNED", "ACTIVE", "ON_HOLD", "FINISHED", "CANCELLED"]),
  comment: z.string().optional(),
});

export const pauseProjectSchema = z.object({
  reason: z.string().min(3),
  startDate: z.coerce.date().default(() => new Date()),
  expectedResumeDate: z.coerce.date().optional(),
  comment: z.string().optional(),
});

export const assignTechnicianSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["RESPONSIBLE", "SUPPORT"]),
});

export const projectFiltersSchema = z.object({
  clientId: z.string().optional(),
  contactId: z.string().optional(),
  technicianId: z.string().optional(),
  projectTypeId: z.string().optional(),
  status: z.string().optional(),
  semaphore: z.enum(["GREEN", "YELLOW", "RED"]).optional(),
  q: z.string().optional(),
  minProgress: z.coerce.number().optional(),
  maxProgress: z.coerce.number().optional(),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
