import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PhasesApi, ProjectsApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import { resolveTemplate, templateLabel } from "./workReportTemplates";
import { useAuth } from "../../../auth/AuthContext";
import type { Phase } from "../../../api/types";

/** Avance por tareas: suma del peso de las fases completadas sobre el total. */
function ProgressSummary({ phases }: { phases: Phase[] }) {
  const total = phases.reduce((s, p) => s + Number(p.percent), 0);
  const done = phases.filter((p) => p.status === "COMPLETED").reduce((s, p) => s + Number(p.percent), 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const count = phases.filter((p) => p.status === "COMPLETED").length;
  return (
    <div className="card">
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium text-slate-700">
          Tareas completadas: {count} de {phases.length}
        </span>
        <span className="text-lg font-bold text-green-700">{pct} %</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-400">
        Marque cada fase al terminarla: el avance del proyecto sube con el peso de las fases completadas{total !== 100 ? ` (las fases suman ${total} %)` : ""}.
      </p>
    </div>
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const STATUS_OPTIONS =["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"];
const STATUS_LABEL: Record<string, string> = { PENDING: "Pendiente", IN_PROGRESS: "En proceso", COMPLETED: "Completada", BLOCKED: "Bloqueada" };

export function PhasesTab({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canManage = user?.role === "ADMIN" || user?.role === "MANAGER";
  const { data: phases } = useQuery({ queryKey: ["phases", projectId], queryFn: () => PhasesApi.list(projectId) });
  const { data: templates } = useQuery({ queryKey: ["phase-templates"], queryFn: PhasesApi.templates, enabled: canManage });
  const [newPhase, setNewPhase] = useState({ name: "", percent: 0 });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: project } = useQuery({ queryKey: ["project", projectId], queryFn: () => ProjectsApi.get(projectId) });
  // Fases sugeridas por la plantilla de informe del proyecto (p. ej. Starlink, con o sin UCG).
  const suggested = project ? resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions) : null;
  const suggestedLabel = project ? templateLabel(project.reportTemplateKey, project.reportTemplateOptions) : null;

  async function createSuggested() {
    if (!suggested?.phases.length) return;
    setCreating(true);
    setError(null);
    try {
      for (const [i, p] of suggested.phases.entries()) await PhasesApi.create(projectId, { name: p.name, percent: p.percent, order: i + 1 });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setCreating(false);
      qc.invalidateQueries({ queryKey: ["phases", projectId] });
    }
  }

  async function applyTemplate(templateId: string) {
    if (!templateId) return;
    await PhasesApi.applyTemplate(projectId, templateId);
    qc.invalidateQueries({ queryKey: ["phases", projectId] });
  }

  async function updateStatus(phaseId: string, status: string) {
    await PhasesApi.update(projectId, phaseId, { status });
    qc.invalidateQueries({ queryKey: ["phases", projectId] });
    // Completar o desmarcar una fase recalcula el avance del proyecto.
    qc.invalidateQueries({ queryKey: ["project", projectId] });
  }

  const currentTotal = (phases ?? []).reduce((s, p) => s + Number(p.percent), 0);

  async function addPhase() {
    if (!newPhase.name.trim()) return;
    const percent = Number(newPhase.percent) || 0;
    let rebalance = false;
    if (currentTotal + percent > 100.0001) {
      rebalance = window.confirm(
        `Las fases ya suman ${round2(currentTotal)} %. Para agregar esta fase con ${percent} %, las demás se reducirán ` +
          `proporcionalmente hasta sumar ${round2(100 - percent)} %. Después puede ajustar cada una con «Editar %». ¿Continuar?`
      );
      if (!rebalance) return;
    }
    setError(null);
    try {
      await PhasesApi.create(projectId, { name: newPhase.name.trim(), percent, order: (phases?.length ?? 0) + 1, rebalance });
      setNewPhase({ name: "", percent: 0 });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      qc.invalidateQueries({ queryKey: ["phases", projectId] });
      qc.invalidateQueries({ queryKey: ["project", projectId] });
    }
  }

  async function removePhase(p: Phase) {
    if (!window.confirm(`¿Eliminar la fase «${p.name}» (${Number(p.percent)} %)? Su porcentaje queda libre para otra fase.`)) return;
    setError(null);
    try {
      await PhasesApi.remove(projectId, p.id);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      qc.invalidateQueries({ queryKey: ["phases", projectId] });
      qc.invalidateQueries({ queryKey: ["project", projectId] });
    }
  }

  // Edición de porcentajes: se cambian todas las fases a la vez y se guarda junto.
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const editTotal = editing ? Object.values(editing).reduce((s, v) => s + (Number(v) || 0), 0) : 0;

  function startEditing() {
    setError(null);
    setEditing(Object.fromEntries((phases ?? []).map((p) => [p.id, String(Number(p.percent))])));
  }

  async function savePercents() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await PhasesApi.setPercents(projectId, Object.entries(editing).map(([id, v]) => ({ id, percent: Number(v) || 0 })));
      setEditing(null);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
      qc.invalidateQueries({ queryKey: ["phases", projectId] });
      qc.invalidateQueries({ queryKey: ["project", projectId] });
    }
  }

  return (
    <div className="space-y-4">
      {canManage && phases?.length === 0 && !!suggested?.phases.length && (
        <div className="card space-y-2 border-2 border-green-300 bg-green-50/60">
          <div className="text-sm font-semibold text-slate-800">Fases sugeridas para {suggestedLabel ?? "la plantilla del proyecto"}</div>
          <ol className="list-decimal space-y-0.5 pl-5 text-sm text-slate-700">
            {suggested.phases.map((p) => (
              <li key={p.name}>
                {p.name} <span className="text-xs text-slate-400">· {p.percent} %</span>
              </li>
            ))}
          </ol>
          <button className="btn-primary" disabled={creating} onClick={createSuggested}>
            {creating ? "Creando fases…" : `✔ Crear estas ${suggested.phases.length} fases`}
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      )}

      {canManage && phases?.length === 0 && (
        <div className="card flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Aplicar plantilla de fases:</span>
          <select className="input max-w-xs" onChange={(e) => applyTemplate(e.target.value)}>
            <option value="">Seleccione plantilla…</option>
            {templates?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!!phases?.length && <ProgressSummary phases={phases} />}

      {canManage && !!phases?.length && (
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <span className={`text-sm font-medium ${editTotal > 100.0001 ? "text-red-600" : "text-slate-700"}`}>
                Total: {round2(editTotal)} % {editTotal > 100.0001 ? "· no puede pasar del 100 %" : editTotal < 99.9999 ? `· faltan ${round2(100 - editTotal)} %` : "✔"}
              </span>
              <button className="btn-primary" disabled={saving || editTotal > 100.0001} onClick={savePercents}>
                {saving ? "Guardando…" : "Guardar porcentajes"}
              </button>
              <button className="btn-secondary" disabled={saving} onClick={() => { setEditing(null); setError(null); }}>
                Cancelar
              </button>
            </>
          ) : (
            <button className="btn-secondary" onClick={startEditing}>
              ✎ Editar %
            </button>
          )}
        </div>
      )}
      {error && !(phases?.length === 0 && suggested?.phases.length) && <p className="text-sm text-red-600">{error}</p>}

      <div className="space-y-2">
        {phases?.map((p) => (
          <div key={p.id} className={`card ${p.status === "COMPLETED" ? "bg-green-50/50" : ""}`}>
            <div className="flex items-center justify-between gap-3">
              <label className={`flex min-w-0 flex-1 items-center gap-3 ${canManage ? "cursor-pointer" : ""}`}>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-green-600"
                  checked={p.status === "COMPLETED"}
                  disabled={!canManage}
                  onChange={(e) => updateStatus(p.id, e.target.checked ? "COMPLETED" : "IN_PROGRESS")}
                  aria-label={`Marcar ${p.name} como completada`}
                />
                <div className="min-w-0">
                  <div className={`font-medium ${p.status === "COMPLETED" ? "text-slate-400 line-through" : "text-slate-800"}`}>{p.name}</div>
                  <div className="text-xs text-slate-400">
                    {editing ? (
                      <span className="inline-flex items-center gap-1" onClick={(e) => e.preventDefault()}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          className="input h-7 w-20 px-2 py-0 text-xs"
                          value={editing[p.id] ?? ""}
                          onChange={(e) => setEditing((s) => ({ ...(s ?? {}), [p.id]: e.target.value }))}
                          aria-label={`Porcentaje de ${p.name}`}
                        />
                        % del proyecto
                      </span>
                    ) : (
                      <>{Number(p.percent)}% del proyecto</>
                    )}
                    {p.status === "COMPLETED" && p.actualDate ? ` · completada el ${new Date(p.actualDate).toLocaleDateString("es-GT")}` : ""}
                  </div>
                </div>
              </label>
              {canManage ? (
                <div className="flex items-center gap-1">
                  <select value={p.status} onChange={(e) => updateStatus(p.id, e.target.value)} className="input w-auto">
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <button
                    className="rounded px-2 py-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                    title="Eliminar fase"
                    aria-label={`Eliminar ${p.name}`}
                    disabled={!!editing}
                    onClick={() => removePhase(p)}
                  >
                    🗑
                  </button>
                </div>
              ) : (
                <span className="text-xs font-medium text-slate-500">{STATUS_LABEL[p.status]}</span>
              )}
            </div>
          </div>
        ))}
        {phases?.length === 0 && <p className="text-slate-400">Aún no se han definido fases para este proyecto.</p>}
      </div>

      {canManage && (
        <div className="card flex flex-wrap items-end gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-slate-500">Nueva fase</label>
            <input className="input" value={newPhase.name} onChange={(e) => setNewPhase((s) => ({ ...s, name: e.target.value }))} />
          </div>
          <div className="w-28">
            <label className="mb-1 block text-xs font-medium text-slate-500">% </label>
            <input type="number" className="input" value={newPhase.percent} onChange={(e) => setNewPhase((s) => ({ ...s, percent: Number(e.target.value) }))} />
          </div>
          <button className="btn-primary" onClick={addPhase}>
            Agregar
          </button>
        </div>
      )}
    </div>
  );
}
