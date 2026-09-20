import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { DashboardApi, ClientsApi, UsersApi, ProjectTypesApi } from "../api/resources";
import { StatCard } from "../components/StatCard";
import { SemaphoreBadge, StatusBadge } from "../components/Semaphore";
import {
  ProjectsByStatusChart,
  SemaphoreDonutChart,
  ProgressByTypeChart,
  ReportsTimelineChart,
  TechnicianComplianceChart,
  TechnicianRankingChart,
  VehicleStatusChart,
} from "../components/charts/DashboardCharts";
import { ProjectsMap } from "../components/ProjectsMap";

export function Dashboard() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [timelineDays, setTimelineDays] = useState(14);
  const [view, setView] = useState<"charts" | "table" | "map">("charts");

  const { data: summary } = useQuery({ queryKey: ["dashboard-summary"], queryFn: DashboardApi.summary });
  const { data: analytics } = useQuery({
    queryKey: ["dashboard-analytics", timelineDays],
    queryFn: () => DashboardApi.analytics(timelineDays),
  });
  const { data: clients } = useQuery({ queryKey: ["clients"], queryFn: () => ClientsApi.list() });
  const { data: technicians } = useQuery({ queryKey: ["technicians"], queryFn: () => UsersApi.list({ role: "TECHNICIAN" }) });
  const { data: projectTypes } = useQuery({ queryKey: ["project-types"], queryFn: ProjectTypesApi.list });
  const { data: projects, isLoading } = useQuery({
    queryKey: ["dashboard-board", filters],
    queryFn: () => DashboardApi.board(filters),
  });
  const { data: missing } = useQuery({ queryKey: ["missing-reports"], queryFn: DashboardApi.missingReports });

  function setFilter(key: string, value: string) {
    setFilters((f) => ({ ...f, [key]: value || undefined } as any));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Dashboard</h1>
        <p className="text-sm text-slate-500">Visión general de proyectos, avances y alertas.</p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          <StatCard label="Activos" value={summary.activeProjects} accent="green" />
          <StatCard label="Pausados" value={summary.pausedProjects} accent="slate" />
          <StatCard label="Críticos" value={summary.criticalProjects} accent="red" />
          <StatCard label="Atención" value={summary.warningProjects} accent="yellow" />
          <StatCard label="Reportes pendientes hoy" value={summary.pendingReportsToday} accent="blue" />
          <StatCard label="Apoyo abierto" value={summary.openSupportRequests} accent="red" />
        </div>
      )}

      {missing && missing.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="mb-2 text-sm font-semibold text-amber-800">⚠️ Reportes pendientes de hoy</h2>
          <ul className="space-y-1 text-sm text-amber-800">
            {missing.map((m: any) => (
              <li key={m.projectId}>
                <Link to={`/proyectos/${m.projectId}`} className="underline">
                  {m.projectName} ({m.projectCode})
                </Link>{" "}
                — técnico responsable: {m.technicianName}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg border bg-white p-1">
          <button
            onClick={() => setView("charts")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === "charts" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            📊 Gráficas
          </button>
          <button
            onClick={() => setView("table")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === "table" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            📋 Tabla
          </button>
          <button
            onClick={() => setView("map")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === "map" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            🗺️ Mapa
          </button>
        </div>
        {view === "charts" && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Periodo de reportes:
            <select className="rounded-lg border-slate-300 text-sm" value={timelineDays} onChange={(e) => setTimelineDays(Number(e.target.value))}>
              <option value={7}>Últimos 7 días</option>
              <option value={14}>Últimos 14 días</option>
              <option value={30}>Últimos 30 días</option>
            </select>
          </label>
        )}
      </div>

      {view === "charts" && analytics && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ProjectsByStatusChart data={analytics.projectsByStatus} />
          <SemaphoreDonutChart data={analytics.semaphoreDistribution} />
          <div className="sm:col-span-2">
            <ReportsTimelineChart data={analytics.reportsTimeline} />
          </div>
          <ProgressByTypeChart data={analytics.progressByType} />
          <VehicleStatusChart data={analytics.vehicleUtilization} />
          <TechnicianComplianceChart data={analytics.technicianPerformance} />
          <TechnicianRankingChart data={analytics.technicianPerformance} />
        </div>
      )}

      {view === "map" && (
        <div className="space-y-2">
          {projects && projects.filter((p) => p.locationLat != null).length === 0 ? (
            <p className="rounded-xl border bg-white p-6 text-center text-slate-400">
              Ningún proyecto tiene coordenadas guardadas todavía. Agrégalas desde la pestaña "Resumen" de cada proyecto.
            </p>
          ) : (
            <>
              <p className="text-xs text-slate-400">
                {projects?.filter((p) => p.locationLat != null).length ?? 0} de {projects?.length ?? 0} proyecto(s) con ubicación registrada. Haz clic en un
                punto o grupo para ver el detalle o acercar el zoom.
              </p>
              <div className="overflow-hidden rounded-xl border" style={{ height: "600px" }}>
                <ProjectsMap projects={projects ?? []} />
              </div>
            </>
          )}
        </div>
      )}

      {view === "table" && (
      <>
      <div className="flex flex-wrap gap-2 rounded-xl border bg-white p-3">
        <select className="rounded-lg border-slate-300 text-sm" onChange={(e) => setFilter("clientId", e.target.value)}>
          <option value="">Todos los clientes</option>
          {clients?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="rounded-lg border-slate-300 text-sm" onChange={(e) => setFilter("technicianId", e.target.value)}>
          <option value="">Todos los técnicos</option>
          {technicians?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select className="rounded-lg border-slate-300 text-sm" onChange={(e) => setFilter("projectTypeId", e.target.value)}>
          <option value="">Todos los tipos</option>
          {projectTypes?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select className="rounded-lg border-slate-300 text-sm" onChange={(e) => setFilter("status", e.target.value)}>
          <option value="">Todos los estados</option>
          {["DRAFT", "PLANNED", "ACTIVE", "PAUSED", "ON_HOLD", "FINISHED", "CANCELLED"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="rounded-lg border-slate-300 text-sm" onChange={(e) => setFilter("semaphore", e.target.value)}>
          <option value="">Todos los semáforos</option>
          <option value="GREEN">Verde</option>
          <option value="YELLOW">Amarillo</option>
          <option value="RED">Rojo</option>
        </select>
        <input
          placeholder="Buscar proyecto…"
          className="rounded-lg border-slate-300 text-sm"
          onChange={(e) => setFilter("q", e.target.value)}
        />
      </div>

      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Proyecto</th>
              <th className="px-4 py-2">Cliente</th>
              <th className="px-4 py-2">Estado</th>
              <th className="px-4 py-2">Avance</th>
              <th className="px-4 py-2">Semáforo</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  Cargando…
                </td>
              </tr>
            )}
            {projects?.map((p) => (
              <tr key={p.id} className="border-t hover:bg-slate-50">
                <td className="px-4 py-2">
                  <Link to={`/proyectos/${p.id}`} className="font-medium text-brand-700 hover:underline">
                    {p.name}
                  </Link>
                  <div className="text-xs text-slate-400">{p.code}</div>
                </td>
                <td className="px-4 py-2">{p.client?.name}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={p.status} />
                </td>
                <td className="px-4 py-2">{Number(p.accumulatedProgressPercent)}%</td>
                <td className="px-4 py-2">
                  <SemaphoreBadge color={p.semaphore?.color} title={p.semaphore?.reasons.join(" ")} />
                </td>
              </tr>
            ))}
            {projects && projects.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  No hay proyectos con los filtros seleccionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}
