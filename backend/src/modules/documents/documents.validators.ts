import { z } from "zod";

export const documentTypeEnum = z.enum([
  "PLANO",
  "COTIZACION",
  "ORDEN_COMPRA",
  "CONTRATO",
  "ESPECIFICACION",
  "MANUAL",
  "ACTA",
  "OTRO",
]);

export const createDocumentSchema = z.object({
  type: documentTypeEnum,
  name: z.string().min(2),
  description: z.string().optional(),
});

export const updateVersionStatusSchema = z.object({
  status: z.enum(["BORRADOR", "EN_REVISION", "APROBADO", "OBSOLETO"]),
  notes: z.string().optional(),
});

/** Tipos de documento que contienen información comercial y se ocultan a los técnicos. */
export const FINANCIAL_DOCUMENT_TYPES = new Set(["COTIZACION", "ORDEN_COMPRA", "CONTRATO"]);
