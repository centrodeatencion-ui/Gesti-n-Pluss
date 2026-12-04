import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ConfirmDeleteDialog } from "../../components/ConfirmDeleteDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ProjectsApi } from "../../api/resources";
import { useAuth } from "../../auth/AuthContext";
import { StatusBadge } from "../../components/Semaphore";
import { OverviewTab } from "./tabs/OverviewTab";
import { ReportsTab } from "./tabs/ReportsTab";
import { PhasesTab } from "./tabs/PhasesTab";
import { DocumentsTab } from "./tabs/DocumentsTab";
import { TeamTab } from "./tabs/TeamTab";
import { ObstaclesTab } from "./tabs/ObstaclesTab";
import { FinanceTab } from "./tabs/FinanceTab";
import { HistoryTab } from "./tabs/HistoryTab";
import { PdfTab } from "./tabs/PdfTab";
import { WorkReportsTab } from "./tabs/WorkReportsTab";
import { DeliveryActsTab } from "./tabs/DeliveryActsTab";
import { AnnexTab } from "./tabs/AnnexTab";
import { ProcessStepper } from "../../components/StarlinkProcess";
import { isStarlinkProject } from "../../utils/starlink";
import type { ProcessStepKey } from "../../api/types";

const TABS = [
  "Resumen",
  "Avance",
  "Fases",
  "Documentos",
  "Planos",
  "Técnicos",
  "Obstáculos",
  "Finanzas",
  "Historial",
  "Informes",
  "Anexo I",
  "Entrega y aceptación",
  "Reportes PDF",
] as const;

// Cada paso del proceso Starlink abre su pestaña.
const STEP_TAB: Record<ProcessStepKey, (typeof TABS)[number]> = { install: "Fases", report: "Informes", annex: "Anexo I", act: "Entrega y aceptación" };

export function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Resumen");
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const navigate = useNavigate();
  const isSuperAdmin = user?.role === "ADMIN" && !!user?.isSuperAdmin;

  const { data: project, isLoading } = useQuery({ queryKey: ["project", id], queryFn: () => ProjectsApi.get(id!), enabled: !!id });
  // Se refresca al cambiar de pestaña para reflejar lo hecho en informe, anexo o entrega.
  const { data: starlinkProcess } = useQuery({
    queryKey: ["project-process", id, tab],
    queryFn: () => ProjectsApi.process(id!),
    enabled: !!id && user?.role !== "TECHNICIAN",
  });

  if (isLoading || !project) return <p className="text-slate-400">Cargando proyecto…</p>;

  const canCoordinate = user?.role === "ADMIN" || user?.role === "MANAGER";
  // Finanzas es solo de administración y gerencia. En Informes el técnico solo ve y genera sus
  // informes del día (la pestaña se adapta al rol).
  const starlink = isStarlinkProject(project);
  const visibleTabs = TABS.filter(
    (t) => ((t !== "Finanzas" && t !== "Entrega y aceptación" && t !== "Anexo I") || user?.role !== "TECHNICIAN") && (t !== "Anexo I" || starlink)
  );

  const projectId = project.id;

  async function pause() {
    await ProjectsApi.pause(projectId, { reason: pauseReason });
    setPauseOpen(false);
    setPauseReason("");
    qc.invalidateQueries({ queryKey: ["project", id] });
  }

  async function resume() {
    await ProjectsApi.resume(projectId);
    qc.invalidateQueries({ queryKey: ["project", id] });
  }

  async function activate() {
    await ProjectsApi.changeStatus(projectId, "ACTIVE");
    qc.invalidateQueries({ queryKey: ["project", id] });
  }

  async function archive() {
    if (!confirm("¿Archivar este proyecto? No aparecerá en las listas activas, pero se conserva todo su historial, reportes y fotos. Se puede restaurar en cualquier momento.")) return;
    await ProjectsApi.archive(projectId);
    qc.invalidateQueries({ queryKey: ["project", id] });
  }

  async function unarchive() {
    await ProjectsApi.unarchive(projectId);
    qc.invalidateQueries({ queryKey: ["project", id] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">{project.name}</h1>
            <StatusBadge status={project.status} />
            {!!project.deletedAt && <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600">Archivado</span>}
          </div>
          <p className="text-sm text-slate-500">
            {project.code} · {project.client.name}
          </p>
        </div>
        {canCoordinate && !project.deletedAt && (
          <div className="flex gap-2">
            {project.status === "PLANNED" || project.status === "DRAFT" ? (
              <button className="btn-primary" onClick={activate}>
                Activar proyecto
              </button>
            ) : null}
            {project.status === "PAUSED" ? (
              <button className="btn-primary" onClick={resume}>
                ▶️ Reactivar
              </button>
            ) : project.status === "ACTIVE" ? (
              <button className="btn-secondary" onClick={() => setPauseOpen(true)}>
                ⏸️ Pausar
              </button>
            ) : null}
            {user?.role === "ADMIN" && (
              <button className="btn-secondary text-red-600" onClick={archive}>
                🗄️ Archivar
              </button>
            )}
          </div>
        )}
        {user?.role === "ADMIN" && !!project.deletedAt && (
          <button className="btn-primary" onClick={unarchive}>
            Restaurar proyecto
          </button>
        )}
        {isSuperAdmin && (
          <button
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-md ring-2 ring-red-200 hover:bg-red-700"
            onClick={() => setDeleteOpen(true)}
            title="Eliminar definitivamente este proyecto (solo super administrador)"
          >
            🗑️ Eliminar proyecto
          </button>
        )}
      </div>

      {deleteOpen && (
        <ConfirmDeleteDialog
          kind="proyecto"
          name={project.name}
          details="Se borran sus fases, reportes diarios, informes, actas de entrega, documentos y fotografías."
          onClose={() => setDeleteOpen(false)}
          onConfirm={async (typed) => {
            await ProjectsApi.remove(projectId, typed);
            qc.removeQueries({ queryKey: ["project", id] });
            qc.invalidateQueries({ queryKey: ["projects"] });
            navigate("/proyectos", { replace: true });
          }}
        />
      )}

      {pauseOpen && (
        <div className="card flex flex-wrap items-center gap-2">
          <input className="input" placeholder="Motivo de la pausa" value={pauseReason} onChange={(e) => setPauseReason(e.target.value)} />
          <button className="btn-primary" onClick={pause}>
            Confirmar pausa
          </button>
          <button className="btn-secondary" onClick={() => setPauseOpen(false)}>
            Cancelar
          </button>
        </div>
      )}

      {starlinkProcess && user?.role !== "TECHNICIAN" && <ProcessStepper process={starlinkProcess} onStep={(k) => setTab(STEP_TAB[k])} />}

      <div className="flex gap-1 overflow-x-auto border-b pb-1">
        {visibleTabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium ${
              tab === t ? "border-b-2 border-brand-600 text-brand-700" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Resumen" && <OverviewTab project={project} canEdit={user?.role === "ADMIN" && !project.deletedAt} />}
      {tab === "Avance" && <ReportsTab projectId={project.id} />}
      {tab === "Fases" && <PhasesTab projectId={project.id} />}
      {tab === "Documentos" && <DocumentsTab projectId={project.id} />}
      {tab === "Planos" && <DocumentsTab projectId={project.id} onlyPlanos />}
      {tab === "Técnicos" && <TeamTab projectId={project.id} />}
      {tab === "Obstáculos" && <ObstaclesTab projectId={project.id} />}
      {tab === "Finanzas" && <FinanceTab project={project} />}
      {tab === "Historial" && <HistoryTab projectId={project.id} />}
      {tab === "Informes" && <WorkReportsTab project={project} />}
      {tab === "Anexo I" && <AnnexTab project={project} />}
      {tab === "Entrega y aceptación" && <DeliveryActsTab project={project} />}
      {tab === "Reportes PDF" && <PdfTab project={project} />}
    </div>
  );
}
