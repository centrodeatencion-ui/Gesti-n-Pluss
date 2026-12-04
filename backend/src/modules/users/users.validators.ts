import { z } from "zod";

export const createUserSchema = z
  .object({
    email: z.string().email().optional(),
    name: z.string().min(2),
    phone: z.string().optional(),
    dpi: z.string().min(6).max(20).optional(),
    role: z.enum(["ADMIN", "TECHNICIAN", "MANAGER"]),
  })
  .refine((data) => !!data.email || !!data.dpi, {
    message: "Debe indicar al menos el correo electrónico o el número de DPI.",
    path: ["email"],
  });

export const updateUserSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  dpi: z.string().min(6).max(20).optional(),
  role: z.enum(["ADMIN", "TECHNICIAN", "MANAGER"]).optional(),
  active: z.boolean().optional(),
  isSuperAdmin: z.boolean().optional(),
});

export const userFiltersSchema = z.object({
  role: z.enum(["ADMIN", "TECHNICIAN", "MANAGER"]).optional(),
  active: z.enum(["true", "false"]).optional(),
  q: z.string().optional(),
});

/** Dominio usado para generar un correo temporal cuando aún no se cuenta con uno real. */
export const PENDING_EMAIL_DOMAIN = "pendiente.plusservicegt.com";
