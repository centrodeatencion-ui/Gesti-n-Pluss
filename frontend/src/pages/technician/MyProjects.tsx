import { useQuery, useQueries } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ProjectsApi, ReportsApi } from "../../api/resources";
import { SemaphoreBadge, StatusBadge } from "../../components/Semaphore";
import { useAuth } from "../../auth/AuthContext";
import { DirectionsButtons } from "../../components/DirectionsButtons";
import type { Project } from "../../api/types";
import { formatDateOnly } from "../../utils/dates";

export function MyProjects() {
  const { user } = useAuth();
  const { data: projects, isLoading } = useQuery({ queryKey: ["my-projects"], queryFn: () => ProjectsApi.list() });

  const responsible = projects?.filter((p) => p.assignments.some((a) => a.user.id === user?.id && a.role === "RESPONSIBLE")) ?? [];
  const support = projects?.filter((p) => p.assignments.some((a) => a.user.id === user?.id && a.role === "SUPPORT")) ?? [];

  const activeResponsible = responsible.filter((p) => p.status === "ACTIVE");
  const todayChecks = useQueries({
    queries: activeResponsible.map((p) => ({
      queryKey: ["today-report-check", p.id],
      queryFn: () => ReportsApi.today(p.id),
    })),
  });
  // Pendiente = sin reporte o con el reporte aún en borrador (un borrador no cuenta como enviado).
  const pendingToday = activeResponsible.filter((_, i) => {
    const q = todayChecks[i];
    return q?.isSuccess && (q.data === null || q.data?.status === "DRAFT");
  });

  const { data: corrections } = useQuery({ queryKey: ["my-corrections"], queryFn: ReportsApi.myCorrections });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Mis proyectos</h1>
        <p className="text-sm text-slate-500">Selecciona un proyecto para registrar tu avance del día.</p>
      </div>

      {corrections && corrections.length > 0 && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4">
          <h2 className="mb-1 text-sm font-semibold text-red-900">✏️ Reportes por corregir ({corrections.length})</h2>
          <p className="mb-3 text-xs text-red-800">Administración te pidió corregir estos reportes. Ábrelos, corrige lo indicado y vuelve a enviarlos.</p>
          <ul className="space-y-2">
            {corrections.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 rounded-lg bg-white/70 p-2 text-sm text-red-900">
                <div>
                  <div className="font-medium">
                    {formatDateOnly(c.reportDate)} · {c.project.name} <span className="text-xs text-red-700">({c.project.code})</span>
                  </div>
                  {c.correctionComment && <div className="text-xs text-red-800">Motivo: {c.correctionComment}</div>}
                </div>
                <Link to={`/mis-proyectos/${c.projectId}/reportes/${c.id}/corregir`} className="btn-primary whitespace-nowrap px-3 py-1.5 text-xs">
                  Corregir
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pendingToday.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="mb-2 text-sm font-semibold text-amber-900">
            ⏰ Aún no envías el reporte de hoy — no lo dejes para después
          </h2>
          <ul className="space-y-2">
            {pendingToday.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 text-sm text-amber-900">
                <span>{p.name}</span>
                <Link to={`/mis-proyectos/${p.id}/avance`} className="btn-primary whitespace-nowrap px-3 py-1.5 text-xs">
                  Registrar ahora
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isLoading && <p className="text-slate-400">Cargando…</p>}

      <ProjectGroup title="Como responsable" projects={responsible} />
      <ProjectGroup title="Como apoyo" projects={support} />

      {!isLoading && responsible.length === 0 && support.length === 0 && (
        <p className="text-slate-400">Aún no tienes proyectos asignados. Contacta a tu administrador.</p>
      )}
    </div>
  );
}

function ProjectGroup({ title, projects }: { title: string; projects: Project[] }) {
  if (projects.length === 0) return null;
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {projects.map((p) => (
          <div key={p.id} className="card">
            <div className="mb-2 flex items-start justify-between">
              <div>
                <div className="font-semibold text-slate-800">{p.name}</div>
                <div className="text-xs text-slate-400">{p.client?.name}</div>
              </div>
              <SemaphoreBadge color={p.semaphore?.color} />
            </div>
            <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
              <StatusBadge status={p.status} />
              <span>{Number(p.accumulatedProgressPercent)}% avance</span>
            </div>
            {p.locationLat != null && p.locationLng != null && (
              <DirectionsButtons lat={p.locationLat} lng={p.locationLng} className="mb-2" />
            )}
            <div className="flex gap-2">
              <Link to={`/proyectos/${p.id}`} className="btn-secondary flex-1 text-center">
                Ver proyecto
              </Link>
              {p.status === "ACTIVE" && (
                <Link to={`/mis-proyectos/${p.id}/avance`} className="btn-primary flex-1 text-center">
                  Registrar avance
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
