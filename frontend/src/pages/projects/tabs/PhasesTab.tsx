import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PhasesApi } from "../../../api/resources";
import { useAuth } from "../../../auth/AuthContext";

const STATUS_OPTIONS = ["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"];
const STATUS_LABEL: Record<string, string> = { PENDING: "Pendiente", IN_PROGRESS: "En proceso", COMPLETED: "Completada", BLOCKED: "Bloqueada" };

export function PhasesTab({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canManage = user?.role === "ADMIN" || user?.role === "MANAGER";
  const { data: phases } = useQuery({ queryKey: ["phases", projectId], queryFn: () => PhasesApi.list(projectId) });
  const { data: templates } = useQuery({ queryKey: ["phase-templates"], queryFn: PhasesApi.templates, enabled: canManage });
  const [newPhase, setNewPhase] = useState({ name: "", percent: 0 });

  async function applyTemplate(templateId: string) {
    if (!templateId) return;
    await PhasesApi.applyTemplate(projectId, templateId);
    qc.invalidateQueries({ queryKey: ["phases", projectId] });
  }

  async function updateStatus(phaseId: string, status: string) {
    await PhasesApi.update(projectId, phaseId, { status });
    qc.invalidateQueries({ queryKey: ["phases", projectId] });
  }

  async function addPhase() {
    if (!newPhase.name) return;
    await PhasesApi.create(projectId, { name: newPhase.name, percent: Number(newPhase.percent), order: (phases?.length ?? 0) + 1 });
    setNewPhase({ name: "", percent: 0 });
    qc.invalidateQueries({ queryKey: ["phases", projectId] });
  }

  return (
    <div className="space-y-4">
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

      <div className="space-y-2">
        {phases?.map((p) => (
          <div key={p.id} className="card">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-slate-800">{p.name}</div>
                <div className="text-xs text-slate-400">{Number(p.percent)}% del proyecto</div>
              </div>
              {canManage ? (
                <select value={p.status} onChange={(e) => updateStatus(p.id, e.target.value)} className="input w-auto">
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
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
