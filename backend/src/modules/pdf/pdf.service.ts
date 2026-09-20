import fs from "node:fs/promises";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { absolutePath } from "../../lib/storage";
import { renderHtmlToPdf } from "../../lib/pdfRenderer";
import { getProjectSemaphore } from "../projects/runtime.service";
import { generateExecutiveSummary } from "../gemini/gemini.service";
import { dailyReportTemplate, executiveReportTemplate, historicalReportTemplate } from "./pdf.templates";
import { sendEmail } from "../email/email.service";
import { clientReportEmail } from "../email/email.templates";
import { recordAudit } from "../audit/audit.service";

async function photoToDataUri(filePath: string): Promise<string> {
  try {
    const buffer = await fs.readFile(absolutePath(filePath));
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
}

export async function buildDailyReportPdf(projectId: string, reportId: string): Promise<Buffer> {
  const report = await prisma.dailyReport.findUnique({
    where: { id: reportId },
    include: {
      project: { include: { client: true } },
      technician: { select: { name: true } },
      obstacles: true,
      photos: true,
    },
  });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");

  const photos = await Promise.all(
    report.photos.map(async (p) => ({
      url: await photoToDataUri(p.filePath),
      description: p.description,
      category: p.category,
    }))
  );

  const html = dailyReportTemplate({
    project: { name: report.project.name, code: report.project.code, client: report.project.client.name },
    report: {
      reportDate: report.reportDate.toLocaleDateString("es-GT"),
      technician: report.technician.name,
      workStartAt: report.workStartAt.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" }),
      workEndAt: report.workEndAt ? report.workEndAt.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" }) : "-",
      dailyProgressPercent: Number(report.dailyProgressPercent),
      accumulatedProgressPercent: Number(report.accumulatedProgressPercent),
      activities: report.activities,
      notes: report.notes,
      nextDayObjective: report.nextDayObjective,
    },
    obstacles: report.obstacles.map((o) => ({ description: o.description, priority: o.priority, status: o.status })),
    photos: photos.filter((p) => p.url),
  });

  return renderHtmlToPdf(html);
}

async function gatherExecutiveReportData(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { client: true, financial: true, phases: { orderBy: { order: "asc" } } },
  });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");

  const semaphore = await getProjectSemaphore(projectId);

  const recentReports = await prisma.dailyReport.findMany({
    where: { projectId },
    include: { technician: { select: { name: true } } },
    orderBy: { reportDate: "desc" },
    take: 10,
  });

  const openObstacles = await prisma.obstacle.findMany({
    where: { projectId, status: { in: ["OPEN", "IN_PROGRESS"] } },
  });

  return { project, semaphore, recentReports, openObstacles };
}

async function generateSummaryFor(
  data: Awaited<ReturnType<typeof gatherExecutiveReportData>>,
  periodLabel: string
): Promise<string> {
  const { project, semaphore, recentReports, openObstacles } = data;
  return generateExecutiveSummary({
    projectName: project.name,
    clientName: project.client.name,
    status: project.status,
    accumulatedProgress: Number(project.accumulatedProgressPercent),
    expectedProgress: semaphore.expectedProgressPercent,
    phases: project.phases.map((p) => ({ name: p.name, status: p.status, percent: Number(p.percent) })),
    recentReports: recentReports.map((r) => ({
      date: r.reportDate.toISOString().slice(0, 10),
      technician: r.technician.name,
      progress: Number(r.dailyProgressPercent),
      activities: r.activities,
    })),
    openObstacles: openObstacles.map((o) => ({ description: o.description, priority: o.priority, createdAt: o.createdAt.toISOString() })),
    periodLabel,
  });
}

/** Genera (o recupera) el resumen ejecutivo con IA, para revisión previa a generar/enviar el PDF definitivo. */
export async function generateExecutiveSummaryPreview(projectId: string, periodLabel: string): Promise<string> {
  const data = await gatherExecutiveReportData(projectId);
  return generateSummaryFor(data, periodLabel);
}

function buildExecutiveHtml(data: Awaited<ReturnType<typeof gatherExecutiveReportData>>, periodLabel: string, aiSummary: string): string {
  const { project, semaphore } = data;
  return executiveReportTemplate({
    project: { name: project.name, code: project.code, client: project.client.name, status: project.status },
    semaphore: { color: semaphore.color, reasons: semaphore.reasons },
    progress: { accumulated: Number(project.accumulatedProgressPercent), expected: semaphore.expectedProgressPercent },
    phases: project.phases.map((p) => ({ name: p.name, status: p.status, percent: Number(p.percent) })),
    financial: project.financial
      ? {
          quotedAmount: project.financial.quotedAmount ? Number(project.financial.quotedAmount) : null,
          closedAmount: project.financial.closedAmount ? Number(project.financial.closedAmount) : null,
          advanceReceived: project.financial.advanceReceived ? Number(project.financial.advanceReceived) : null,
          currency: project.financial.currency,
        }
      : null,
    aiSummary,
    periodLabel,
  });
}

export async function buildExecutiveReportPdf(projectId: string, periodLabel: string, useAI: boolean): Promise<Buffer> {
  const data = await gatherExecutiveReportData(projectId);
  const aiSummary = useAI ? await generateSummaryFor(data, periodLabel) : data.semaphore.reasons.join(" ");
  return renderHtmlToPdf(buildExecutiveHtml(data, periodLabel, aiSummary));
}

/**
 * Genera el PDF ejecutivo usando un resumen YA revisado/aprobado por el usuario
 * (no vuelve a llamar a Gemini), para garantizar que lo enviado sea exactamente
 * lo que se revisó en pantalla.
 */
export async function buildExecutiveReportPdfWithSummary(projectId: string, periodLabel: string, approvedSummary: string): Promise<Buffer> {
  const data = await gatherExecutiveReportData(projectId);
  return renderHtmlToPdf(buildExecutiveHtml(data, periodLabel, approvedSummary));
}

/**
 * Envía el reporte ejecutivo (con el resumen ya aprobado) por correo a los
 * destinatarios indicados, adjuntando el PDF. Personaliza el saludo cuando el
 * correo coincide con un contacto guardado del cliente.
 */
export async function sendExecutiveReportToClient(
  projectId: string,
  periodLabel: string,
  approvedSummary: string,
  recipients: string[],
  sentById: string
): Promise<{ sentTo: string[] }> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { client: { include: { contacts: true } } },
  });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");
  if (recipients.length === 0) throw HttpError.badRequest("Debe indicar al menos un destinatario.");

  const pdfBuffer = await buildExecutiveReportPdfWithSummary(projectId, periodLabel, approvedSummary);
  const fileName = `reporte-${project.code}-${new Date().toISOString().slice(0, 10)}.pdf`;

  for (const to of recipients) {
    const matchedContact = project.client.contacts.find((c) => c.email?.toLowerCase() === to.toLowerCase());
    const { subject, html } = clientReportEmail({
      contactName: matchedContact?.name ?? "cliente",
      projectName: project.name,
      clientName: project.client.name,
      periodLabel,
      summaryText: approvedSummary,
    });
    await sendEmail({ to, subject, html, attachments: [{ filename: fileName, content: pdfBuffer }] });
  }

  await recordAudit({
    userId: sentById,
    action: "SEND_CLIENT_REPORT",
    resourceType: "Project",
    resourceId: projectId,
    metadata: { recipients, periodLabel },
  });

  return { sentTo: recipients };
}

export async function buildHistoricalReportPdf(projectId: string, from: Date, to: Date, periodLabel: string): Promise<Buffer> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { client: true } });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");

  const reports = await prisma.dailyReport.findMany({
    where: { projectId, reportDate: { gte: from, lte: to } },
    include: { technician: { select: { name: true } } },
    orderBy: { reportDate: "asc" },
  });

  const html = historicalReportTemplate({
    project: { name: project.name, code: project.code, client: project.client.name },
    periodLabel,
    reports: reports.map((r) => ({
      date: r.reportDate.toLocaleDateString("es-GT"),
      technician: r.technician.name,
      dailyProgress: Number(r.dailyProgressPercent),
      accumulatedProgress: Number(r.accumulatedProgressPercent),
      activities: r.activities,
    })),
  });

  return renderHtmlToPdf(html);
}
