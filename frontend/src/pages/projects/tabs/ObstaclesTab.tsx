import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ObstaclesApi } from "../../../api/resources";
import { useAuth } from "../../../auth/AuthContext";

const PRIORITY_CLASSES: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-blue-100 text-blue-700",
  HIGH: "bg-orange-100 text-orange-700",
  CRITICAL: "bg-red-100 text-red-700",
};

const STATUS_OPTIONS = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const STATUS_LABEL: Record<string, string> = { OPEN: "Abierto", IN_PROGRESS: "En atención", RESOLVED: "Resuelto", CLOSED: "Cerrado" };

export function ObstaclesTab({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canManage = user?.role === "ADMIN" || user?.role === "MANAGER";
  const { data: obstacles } = useQuery({ queryKey: ["obstacles", projectId], queryFn: () => ObstaclesApi.list(projectId) });

  async function updateStatus(id: string, status: string) {
    await ObstaclesApi.update(projectId, id, { status });
    qc.invalidateQueries({ queryKey: ["obstacles", projectId] });
  }

  return (
    <div className="space-y-3">
      {obstacles?.map((o) => (
        <div key={o.id} className="card">
          <div className="flex items-center justify-between">
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${PRIORITY_CLASSES[o.priority]}`}>{o.priority}</span>
            {canManage ? (
              <select className="input w-auto" value={o.status} onChange={(e) => updateStatus(o.id, e.target.value)}>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-slate-500">{STATUS_LABEL[o.status]}</span>
            )}
          </div>
          <p className="mt-2 text-sm text-slate-700">{o.description}</p>
          <div className="mt-1 text-xs text-slate-400">
            {o.type} · {o.technician?.name} · {new Date(o.createdAt).toLocaleDateString("es-GT")}
          </div>
        </div>
      ))}
      {obstacles?.length === 0 && <p className="text-slate-400">No hay obstáculos registrados en este proyecto.</p>}
    </div>
  );
}
