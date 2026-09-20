import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ProjectsApi } from "../../api/resources";
import { SemaphoreBadge, StatusBadge } from "../../components/Semaphore";
import { useAuth } from "../../auth/AuthContext";

export function ProjectsList() {
  const { user } = useAuth();
  const [showArchived, setShowArchived] = useState(false);
  const { data: projects, isLoading } = useQuery({
    queryKey: ["projects", showArchived],
    queryFn: () => ProjectsApi.list(showArchived ? { includeArchived: "true" } : undefined),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Proyectos</h1>
        {user?.role === "ADMIN" && (
          <Link to="/proyectos/nuevo" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            + Nuevo proyecto
          </Link>
        )}
      </div>

      {user?.role === "ADMIN" && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Mostrar proyectos archivados
        </label>
      )}

      {isLoading && <p className="text-slate-400">Cargando…</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {projects?.map((p) => {
          const isArchived = !!p.deletedAt;
          return (
            <Link
              key={p.id}
              to={`/proyectos/${p.id}`}
              className={`rounded-xl border bg-white p-4 shadow-sm transition hover:shadow-md ${isArchived ? "opacity-60" : ""}`}
            >
              <div className="mb-2 flex items-start justify-between">
                <div>
                  <div className="font-semibold text-slate-800">
                    {p.name} {isArchived && <span className="ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600">Archivado</span>}
                  </div>
                  <div className="text-xs text-slate-400">
                    {p.code} · {p.client?.name}
                  </div>
                </div>
                <SemaphoreBadge color={p.semaphore?.color} title={p.semaphore?.reasons.join(" ")} />
              </div>
              <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                <StatusBadge status={p.status} />
                <span>{p.projectType?.name}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-brand-600" style={{ width: `${Number(p.accumulatedProgressPercent)}%` }} />
              </div>
              <div className="mt-1 text-right text-xs text-slate-500">{Number(p.accumulatedProgressPercent)}% de avance</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
