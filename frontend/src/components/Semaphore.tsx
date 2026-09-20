import type { SemaphoreColor } from "../api/types";

const CONFIG: Record<SemaphoreColor, { label: string; classes: string; dot: string }> = {
  GREEN: { label: "Normal", classes: "bg-green-100 text-green-800", dot: "bg-green-500" },
  YELLOW: { label: "Atención", classes: "bg-yellow-100 text-yellow-800", dot: "bg-yellow-500" },
  RED: { label: "Crítico", classes: "bg-red-100 text-red-800", dot: "bg-red-500" },
};

export function SemaphoreBadge({ color, title }: { color: SemaphoreColor | null | undefined; title?: string }) {
  if (!color) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600" title={title}>
        <span className="h-2 w-2 rounded-full bg-slate-400" /> N/A
      </span>
    );
  }
  const cfg = CONFIG[color];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${cfg.classes}`} title={title}>
      <span className={`h-2 w-2 rounded-full ${cfg.dot}`} /> {cfg.label}
    </span>
  );
}

const STATUS_LABELS: Record<string, { label: string; classes: string }> = {
  DRAFT: { label: "Borrador", classes: "bg-slate-100 text-slate-700" },
  PLANNED: { label: "Planificado", classes: "bg-blue-100 text-blue-700" },
  ACTIVE: { label: "Activo", classes: "bg-green-100 text-green-700" },
  PAUSED: { label: "Pausado", classes: "bg-slate-200 text-slate-700" },
  ON_HOLD: { label: "En espera", classes: "bg-amber-100 text-amber-700" },
  FINISHED: { label: "Finalizado", classes: "bg-indigo-100 text-indigo-700" },
  CANCELLED: { label: "Cancelado", classes: "bg-red-100 text-red-700" },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_LABELS[status] ?? { label: status, classes: "bg-slate-100 text-slate-700" };
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${cfg.classes}`}>{cfg.label}</span>;
}

export const STATUS_LABEL_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(STATUS_LABELS).map(([key, v]) => [key, v.label])
);
