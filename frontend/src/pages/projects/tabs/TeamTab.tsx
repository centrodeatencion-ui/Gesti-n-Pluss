import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ProjectsApi, UsersApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";

export function TeamTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const { data: assignments } = useQuery({ queryKey: ["assignments", projectId], queryFn: () => ProjectsApi.assignments(projectId) });
  const { data: technicians } = useQuery({ queryKey: ["technicians"], queryFn: () => UsersApi.list({ role: "TECHNICIAN", active: "true" }) });
  const [selected, setSelected] = useState("");
  const [role, setRole] = useState<"RESPONSIBLE" | "SUPPORT">("SUPPORT");
  const [error, setError] = useState<string | null>(null);

  const active = assignments?.filter((a: any) => a.active) ?? [];
  const history = assignments?.filter((a: any) => !a.active) ?? [];

  async function assign() {
    if (!selected) return;
    setError(null);
    try {
      await ProjectsApi.assign(projectId, selected, role);
      qc.invalidateQueries({ queryKey: ["assignments", projectId] });
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      setSelected("");
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function unassign(assignmentId: string) {
    await ProjectsApi.unassign(projectId, assignmentId);
    qc.invalidateQueries({ queryKey: ["assignments", projectId] });
    qc.invalidateQueries({ queryKey: ["project", projectId] });
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Asignar técnico</h3>
        <div className="flex flex-wrap gap-2">
          <select className="input max-w-xs" value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">Seleccione técnico…</option>
            {technicians?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select className="input w-auto" value={role} onChange={(e) => setRole(e.target.value as any)}>
            <option value="RESPONSIBLE">Responsable</option>
            <option value="SUPPORT">Apoyo</option>
          </select>
          <button className="btn-primary" onClick={assign}>
            Asignar
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <p className="text-xs text-slate-400">Al asignar un nuevo responsable, el anterior queda desasignado automáticamente (se conserva su historial).</p>
      </div>

      <div className="card">
        <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Equipo actual</h3>
        <ul className="divide-y">
          {active.map((a: any) => (
            <li key={a.id} className="flex items-center justify-between py-2 text-sm">
              <div>
                <span className="font-medium">{a.user.name}</span>{" "}
                <span className="text-xs text-slate-400">({a.role === "RESPONSIBLE" ? "Responsable" : "Apoyo"})</span>
              </div>
              <button className="text-xs font-medium text-red-600 hover:underline" onClick={() => unassign(a.id)}>
                Desasignar
              </button>
            </li>
          ))}
          {active.length === 0 && <li className="py-2 text-slate-400">Sin técnicos asignados actualmente.</li>}
        </ul>
      </div>

      {history.length > 0 && (
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">Historial de asignaciones</h3>
          <ul className="divide-y text-sm text-slate-500">
            {history.map((a: any) => (
              <li key={a.id} className="py-2">
                {a.user.name} — {a.role === "RESPONSIBLE" ? "Responsable" : "Apoyo"} — {new Date(a.startDate).toLocaleDateString("es-GT")} a{" "}
                {a.endDate ? new Date(a.endDate).toLocaleDateString("es-GT") : "—"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
