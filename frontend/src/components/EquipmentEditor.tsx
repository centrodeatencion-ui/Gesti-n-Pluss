import type { Equipment } from "../api/types";

/**
 * Tabla editable de equipos instalados: equipo, marca, modelo, número de serie, cantidad y ubicación.
 * En pantallas pequeñas cada equipo se muestra como una tarjeta (los técnicos la llenan desde el teléfono).
 */
export function EquipmentEditor({
  value,
  onChange,
  suggestions = [],
  disabled,
  compact,
}: {
  value: Equipment[];
  onChange: (next: Equipment[]) => void;
  /** Equipos típicos de la plantilla: se ofrecen como botones para agregarlos de un toque. */
  suggestions?: Equipment[];
  disabled?: boolean;
  /** Sin la columna de ubicación (reporte diario en el teléfono). */
  compact?: boolean;
}) {
  const set = (i: number, patch: Partial<Equipment>) => onChange(value.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = (e: Equipment = { name: "", brand: "", model: "", serial: "", quantity: 1 }) => onChange([...value, { ...e }]);
  const missing = suggestions.filter((s) => !value.some((v) => v.name.trim().toLowerCase() === s.name.trim().toLowerCase()));

  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="text-xs text-slate-400">Sin equipos registrados.</p>}
      {value.map((e, i) => (
        <div key={i} className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
            <input
              className="input col-span-2 sm:col-span-3"
              placeholder="Equipo (p. ej. Router MikroTik)"
              value={e.name}
              disabled={disabled}
              onChange={(ev) => set(i, { name: ev.target.value })}
            />
            <input className="input sm:col-span-2" placeholder="Marca" value={e.brand ?? ""} disabled={disabled} onChange={(ev) => set(i, { brand: ev.target.value })} />
            <input className="input sm:col-span-2" placeholder="Modelo" value={e.model ?? ""} disabled={disabled} onChange={(ev) => set(i, { model: ev.target.value })} />
            <input
              className="input col-span-2 font-mono sm:col-span-3"
              placeholder="No. de serie"
              value={e.serial ?? ""}
              disabled={disabled}
              autoCapitalize="characters"
              onChange={(ev) => set(i, { serial: ev.target.value })}
            />
            <div className="col-span-2 flex items-center gap-2 sm:col-span-2">
              <input
                type="number"
                min={0}
                className="input w-20"
                title="Cantidad"
                value={e.quantity ?? 1}
                disabled={disabled}
                onChange={(ev) => set(i, { quantity: Number(ev.target.value) })}
              />
              {!disabled && (
                <button type="button" className="ml-auto text-xs text-red-600 hover:underline" onClick={() => remove(i)}>
                  Quitar
                </button>
              )}
            </div>
            {!compact && (
              <input
                className="input col-span-2 sm:col-span-12"
                placeholder="Ubicación (opcional, p. ej. Techo, gabinete principal)"
                value={e.location ?? ""}
                disabled={disabled}
                onChange={(ev) => set(i, { location: ev.target.value })}
              />
            )}
          </div>
        </div>
      ))}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn-secondary text-xs" onClick={() => add()}>
            + Agregar equipo
          </button>
          {missing.map((s) => (
            <button
              type="button"
              key={s.name}
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-brand-500"
              onClick={() => add({ ...s, serial: "" })}
            >
              + {s.name}
              {s.model ? ` (${s.model})` : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Filas a guardar: sin las vacías (sin nombre). */
export function cleanEquipment(list: Equipment[]): Equipment[] {
  return list
    .map((e) => ({ ...e, name: e.name.trim(), brand: e.brand?.trim() ?? "", model: e.model?.trim() ?? "", serial: e.serial?.trim() ?? "", location: e.location?.trim() ?? "" }))
    .filter((e) => e.name);
}
