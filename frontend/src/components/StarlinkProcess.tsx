import type { ProcessStep, ProcessStepKey, ProjectProcess } from "../api/types";

/**
 * Proceso Starlink: 1 Instalación → 2 Informe técnico → 3 Anexo I → 4 Hoja de entrega firmada.
 * Versión grande (página del proyecto, cada paso abre su pestaña) y compacta (dashboard).
 */
const ICON: Record<ProcessStep["state"], string> = { done: "✔", current: "●", pending: "○" };

export function ProcessStepper({ process, onStep }: { process: ProjectProcess; onStep?: (key: ProcessStepKey) => void }) {
  return (
    <div className="card space-y-3 border-sky-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-sky-700">Proceso Starlink</div>
          <div className="text-sm text-slate-600">
            {process.completed ? (
              <b className="text-green-700">✔ Proceso completo: hoja de entrega firmada.</b>
            ) : (
              <>
                Paso actual: <b className="text-slate-800">{process.currentLabel}</b>
              </>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-sky-700">{process.processPercent} %</div>
          <div className="text-[11px] text-slate-400">avance del proceso</div>
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${process.processPercent}%` }} />
      </div>
      <ol className="grid gap-2 sm:grid-cols-4">
        {process.steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => onStep?.(s.key)}
              className={`flex h-full w-full items-start gap-2 rounded-lg border p-2.5 text-left transition hover:shadow-sm ${
                s.state === "done" ? "border-green-200 bg-green-50" : s.state === "current" ? "border-sky-400 bg-sky-50 ring-1 ring-sky-300" : "border-slate-200 bg-white"
              }`}
            >
              <span
                className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  s.state === "done" ? "bg-green-600 text-white" : s.state === "current" ? "bg-sky-600 text-white" : "bg-slate-200 text-slate-500"
                }`}
              >
                {s.state === "done" ? "✔" : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm font-semibold ${s.state === "pending" ? "text-slate-500" : "text-slate-800"}`}>{s.label}</span>
                <span className="block text-xs text-slate-500">{s.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Puntos de los 4 pasos para tablas (dashboard). */
export function ProcessDots({ steps }: { steps: ProcessStep[] }) {
  return (
    <div className="flex items-center gap-1">
      {steps.map((s, i) => (
        <span key={s.key} className="flex items-center gap-1" title={`${s.label}: ${s.detail}`}>
          <span
            className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${
              s.state === "done" ? "bg-green-600 text-white" : s.state === "current" ? "bg-sky-600 text-white ring-2 ring-sky-200" : "bg-slate-200 text-slate-500"
            }`}
          >
            {s.state === "done" ? ICON.done : i + 1}
          </span>
          {i < steps.length - 1 && <span className={`h-0.5 w-3 ${s.state === "done" ? "bg-green-500" : "bg-slate-200"}`} />}
        </span>
      ))}
    </div>
  );
}
