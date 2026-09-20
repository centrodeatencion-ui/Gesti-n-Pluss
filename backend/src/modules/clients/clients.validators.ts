import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().min(2),
  position: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  isPrimary: z.boolean().optional(),
  notes: z.string().optional(),
});

export const createClientSchema = z.object({
  name: z.string().min(2),
  legalName: z.string().optional(),
  taxId: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  contacts: z.array(contactSchema).optional(),
});

export const updateClientSchema = createClientSchema.partial();
