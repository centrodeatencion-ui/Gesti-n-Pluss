import { prisma } from "../../lib/prisma";
import { isStarlinkProject } from "./deliveryActs.service";

/**
 * Proceso Starlink: 1) Instalación (fases) → 2) Informe técnico → 3) Anexo I → 4) Hoja de entrega
 * firmada. Calcula en qué paso va cada proyecto y un avance del proceso completo para el dashboard.
 *
 * Avance del proceso = instalación 40 % (proporcional al avance por fases) + informe 20 %
 * + Anexo I 20 % + hoja de entrega 20 %; los pasos a medias suman parte de su peso.
 */

export type StepState = "done" | "current" | "pending";
export interface ProcessStep {
  key: "install" | "report" | "annex" | "act";
  label: string;
  state: StepState;
  detail: string;
}

const INCLUDE = {
  client: { select: { name: true } },
  projectType: { select: { code: true, name: true } },
  phases: { select: { status: true } },
  workReports: { where: { deletedAt: null }, select: { number: true, status: true }, orderBy: { createdAt: "desc" as const } },
  serviceAnnex: { select: { number: true, status: true } },
  deliveryActs: { where: { deletedAt: null }, select: { number: true, status: true }, orderBy: { createdAt: "desc" as const } },
} as const;

const pad = (n: number) => String(n).padStart(6, "0");

function compute(p: any) {
  const progress = Math.round(Number(p.accumulatedProgressPercent));
  const phasesDone = p.phases.filter((x: any) => x.status === "COMPLETED").length;
  const installDone = progress >= 100 || p.status === "FINISHED" || (p.phases.length > 0 && phasesDone === p.phases.length);

  const finalReport = p.workReports.find((r: any) => r.status === "FINAL");
  const anyReport = p.workReports[0];
  const reportDone = !!finalReport;

  const annex = p.serviceAnnex;
  const annexDone = annex?.status === "SIGNED";

  const signedAct = p.deliveryActs.find((a: any) => a.status === "SIGNED");
  const sentAct = p.deliveryActs.find((a: any) => a.status === "SENT");
  const anyAct = p.deliveryActs[0];
  const actDone = !!signedAct;

  const raw: Omit<ProcessStep, "state">[] = [
    { key: "install", label: "Instalación", detail: `${progress} % · ${phasesDone} de ${p.phases.length} fases` },
    {
      key: "report",
      label: "Informe técnico",
      detail: finalReport ? `INF-${pad(finalReport.number)} finalizado` : anyReport ? `INF-${pad(anyReport.number)} en borrador` : "Sin informe",
    },
    {
      key: "annex",
      label: "Anexo I",
      detail: !annex
        ? "Sin anexo"
        : `ANX-${pad(annex.number)} · ${{ DRAFT: "en llenado", COMPLETED: "listo para enviar", SENT: "esperando firma del cliente", SIGNED: "firmado" }[annex.status as string]}`,
    },
    {
      key: "act",
      label: "Hoja de entrega",
      detail: signedAct ? `ACT-${pad(signedAct.number)} firmada` : sentAct ? `ACT-${pad(sentAct.number)} esperando firma` : anyAct ? `ACT-${pad(anyAct.number)} en preparación` : "Sin hoja de entrega",
    },
  ];
  const done = [installDone, reportDone, annexDone, actDone];
  const current = done.findIndex((d) => !d);
  const steps: ProcessStep[] = raw.map((s, i) => ({ ...s, state: done[i] ? "done" : i === current ? "current" : "pending" }));

  const annexPart = { DRAFT: 5, COMPLETED: 10, SENT: 15, SIGNED: 20 }[annex?.status as string] ?? 0;
  const actPart = signedAct ? 20 : sentAct ? 15 : anyAct ? 5 : 0;
  const processPercent = Math.round((installDone ? 40 : (40 * Math.min(progress, 100)) / 100) + (reportDone ? 20 : anyReport ? 10 : 0) + annexPart + actPart);

  return {
    projectId: p.id,
    code: p.code,
    name: p.name,
    clientName: p.client.name,
    status: p.status,
    progress,
    processPercent,
    currentStep: current === -1 ? null : steps[current].key,
    currentLabel: current === -1 ? "Proceso completo" : steps[current].label,
    completed: current === -1,
    steps,
  };
}

export type ProjectProcess = ReturnType<typeof compute>;

export async function projectProcess(projectId: string): Promise<ProjectProcess | null> {
  const p = await prisma.project.findUnique({ where: { id: projectId }, include: INCLUDE });
  if (!p || !isStarlinkProject(p)) return null;
  return compute(p);
}

/** Todos los proyectos Starlink vigentes (sin cancelados ni archivados) para el dashboard. */
export async function starlinkBoard() {
  const projects = await prisma.project.findMany({
    where: { deletedAt: null, status: { not: "CANCELLED" }, OR: [{ reportTemplateKey: "starlink" }, { projectType: { code: "STARLINK" } }] },
    include: INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  const rows = projects.map(compute);
  const byStep = { install: 0, report: 0, annex: 0, act: 0, completed: 0 };
  for (const r of rows) {
    if (r.completed) byStep.completed += 1;
    else byStep[r.currentStep!] += 1;
  }
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.processPercent, 0) / rows.length) : 0;
  return { total: rows.length, averageProcess: avg, byStep, projects: rows };
}
