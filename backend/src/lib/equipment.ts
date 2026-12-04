import { z } from "zod";

/**
 * Equipos instalados con marca, modelo y número de serie. El mismo formato se usa en el reporte
 * diario del técnico, el informe general y el acta de entrega y aceptación.
 */
const text = (max: number) => z.string().trim().max(max);

export const equipmentItemSchema = z
  .object({
    name: text(120),
    brand: text(80).optional().default(""),
    model: text(120).optional().default(""),
    serial: text(160).optional().default(""),
    quantity: z.coerce.number().int().min(0).max(100000).optional().default(1),
    location: text(160).optional().default(""),
  })
  .strict();

export type EquipmentItem = z.infer<typeof equipmentItemSchema>;

/** Lista de equipos: descarta filas sin nombre. */
export const equipmentListSchema = z
  .array(equipmentItemSchema)
  .max(120)
  .transform((rows) => rows.filter((r) => r.name));

/** Lee el JSON guardado sin confiar en su forma (filas corruptas o antiguas se ignoran). */
export function readEquipment(value: unknown): EquipmentItem[] {
  if (!Array.isArray(value)) return [];
  const out: EquipmentItem[] = [];
  for (const row of value) {
    const parsed = equipmentItemSchema.safeParse(row);
    if (parsed.success && parsed.data.name) out.push(parsed.data);
  }
  return out;
}

/** Une listas sin repetir: misma serie, o mismo equipo/modelo sin serie. */
export function mergeEquipment(...lists: EquipmentItem[][]): EquipmentItem[] {
  const out: EquipmentItem[] = [];
  const key = (e: EquipmentItem) => (e.serial ? `s:${e.serial.toLowerCase()}` : `n:${e.name.toLowerCase()}|${(e.model ?? "").toLowerCase()}`);
  for (const list of lists) {
    for (const e of list) {
      const k = key(e);
      const i = out.findIndex((o) => key(o) === k);
      if (i === -1) out.push({ ...e });
      else out[i] = { ...out[i], ...Object.fromEntries(Object.entries(e).filter(([, v]) => v !== "" && v != null)) };
    }
  }
  return out;
}

/**
 * Pasa al documento (acta o anexo) los equipos registrados en el informe / reportes del técnico,
 * sin borrar ni pisar lo que ya se escribió a mano:
 *  - misma serie → ya está;
 *  - mismo equipo sin serie en el documento → se completan serie, marca y modelo;
 *  - si no existe → se agrega.
 * Devuelve la lista y si cambió algo.
 */
export function syncEquipment(current: EquipmentItem[], source: EquipmentItem[]): { list: EquipmentItem[]; changed: boolean } {
  const list = current.map((e) => ({ ...e }));
  let changed = false;
  const norm = (s?: string) => (s ?? "").trim().toLowerCase();
  for (const src of source) {
    if (src.serial && list.some((e) => norm(e.serial) === norm(src.serial))) continue;
    const slot = list.find((e) => !e.serial && norm(e.name) === norm(src.name));
    if (slot) {
      if (!src.serial && !src.model && !src.brand) continue;
      for (const k of ["serial", "model", "brand", "location"] as const) {
        if (!slot[k] && src[k]) {
          slot[k] = src[k];
          changed = true;
        }
      }
      continue;
    }
    if (!src.serial && list.some((e) => norm(e.name) === norm(src.name) && norm(e.model) === norm(src.model))) continue;
    list.push({ ...src });
    changed = true;
  }
  return { list, changed };
}

/** Solo los equipos con algún dato útil más allá del nombre (para no imprimir filas vacías de plantilla). */
export function filledEquipment(list: EquipmentItem[]): EquipmentItem[] {
  return list.filter((e) => e.serial || e.model || e.brand);
}
