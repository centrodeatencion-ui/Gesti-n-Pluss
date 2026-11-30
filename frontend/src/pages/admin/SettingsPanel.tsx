import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SettingsApi } from "../../api/resources";
import { formatDateOnly } from "../../utils/dates";

const DAYS = [
  { value: 0, label: "Domingo" },
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
];

export function SettingsPanel() {
  const qc = useQueryClient();
  const { data: settings, refetch } = useQuery({ queryKey: ["settings"], queryFn: SettingsApi.list });
  const { data: holidays } = useQuery({ queryKey: ["holidays"], queryFn: SettingsApi.holidays });
  const [newHoliday, setNewHoliday] = useState({ date: "", description: "" });
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [thresholds, setThresholds] = useState({
    progressGapYellow: 10,
    progressGapRed: 20,
    openObstaclesYellow: 1,
    openObstaclesRed: 3,
    missingReportDaysYellow: 1,
    missingReportDaysRed: 3,
  });

  useEffect(() => {
    const wd = settings?.find((s: any) => s.key === "working_days");
    if (wd) setWorkingDays(wd.value);
    const th = settings?.find((s: any) => s.key === "semaphore_thresholds");
    if (th) setThresholds((s) => ({ ...s, ...th.value }));
  }, [settings]);

  function toggleDay(day: number) {
    setWorkingDays((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort()));
  }

  async function saveWorkingDays() {
    await SettingsApi.set("working_days", workingDays, "Días laborales");
    refetch();
  }

  async function saveThresholds() {
    await SettingsApi.set("semaphore_thresholds", thresholds, "Umbrales del semáforo");
    refetch();
  }

  async function addHoliday() {
    if (!newHoliday.date) return;
    await SettingsApi.addHoliday(newHoliday.date, newHoliday.description || undefined);
    setNewHoliday({ date: "", description: "" });
    qc.invalidateQueries({ queryKey: ["holidays"] });
  }

  async function removeHoliday(id: string) {
    await SettingsApi.removeHoliday(id);
    qc.invalidateQueries({ queryKey: ["holidays"] });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Días laborales</h3>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d.value} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${workingDays.includes(d.value) ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-500"}`}>
              <input type="checkbox" className="hidden" checked={workingDays.includes(d.value)} onChange={() => toggleDay(d.value)} />
              {d.label}
            </label>
          ))}
        </div>
        <button className="btn-primary" onClick={saveWorkingDays}>
          Guardar días laborales
        </button>
      </div>

      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Umbrales del semáforo</h3>
        {Object.entries(thresholds).map(([key, value]) => (
          <label key={key} className="flex items-center justify-between gap-2 text-sm">
            <span className="text-slate-600">{thresholdLabel(key)}</span>
            <input
              type="number"
              className="input w-24"
              value={value}
              onChange={(e) => setThresholds((s) => ({ ...s, [key]: Number(e.target.value) }))}
            />
          </label>
        ))}
        <button className="btn-primary" onClick={saveThresholds}>
          Guardar umbrales
        </button>
      </div>

      <div className="card">
        <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Días festivos / no laborales</h3>
        <div className="mb-2 flex flex-wrap gap-2">
          <input type="date" className="input w-auto" value={newHoliday.date} onChange={(e) => setNewHoliday((s) => ({ ...s, date: e.target.value }))} />
          <input className="input" placeholder="Descripción" value={newHoliday.description} onChange={(e) => setNewHoliday((s) => ({ ...s, description: e.target.value }))} />
          <button className="btn-secondary" onClick={addHoliday}>
            Agregar
          </button>
        </div>
        <ul className="space-y-1 text-sm">
          {holidays?.map((h: any) => (
            <li key={h.id} className="flex items-center justify-between">
              <span>
                {formatDateOnly(h.date)} {h.description ? `— ${h.description}` : ""}
              </span>
              <button className="text-xs text-red-600 hover:underline" onClick={() => removeHoliday(h.id)}>
                Eliminar
              </button>
            </li>
          ))}
          {holidays?.length === 0 && <li className="text-slate-400">Sin días festivos configurados.</li>}
        </ul>
      </div>

      <div className="card lg:col-span-2">
        <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Integraciones (Telegram, correo, Gemini)</h3>
        <p className="text-sm text-slate-500">
          Las credenciales de Telegram, SMTP y Google Gemini se configuran mediante variables de entorno en el servidor
          (<code>TELEGRAM_BOT_TOKEN</code>, <code>SMTP_HOST</code>, <code>GEMINI_API_KEY</code>, etc.) por motivos de seguridad y
          nunca se almacenan en la base de datos ni se exponen al navegador. Consulte el archivo <code>.env</code> del servidor.
        </p>
      </div>
    </div>
  );
}

function thresholdLabel(key: string) {
  return (
    {
      progressGapYellow: "Brecha de avance → Amarillo (pts %)",
      progressGapRed: "Brecha de avance → Rojo (pts %)",
      openObstaclesYellow: "Obstáculos abiertos → Amarillo",
      openObstaclesRed: "Obstáculos abiertos → Rojo",
      missingReportDaysYellow: "Días sin reporte → Amarillo",
      missingReportDaysRed: "Días sin reporte → Rojo",
    }[key] ?? key
  );
}
