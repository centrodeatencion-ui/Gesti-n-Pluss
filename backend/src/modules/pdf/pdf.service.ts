import sharp from "sharp";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { absolutePath } from "../../lib/storage";
import { renderHtmlToPdf } from "../../lib/pdfRenderer";
import { logger } from "../../lib/logger";
import { getProjectSemaphore } from "../projects/runtime.service";
import { generateExecutiveSummary } from "../gemini/gemini.service";
import {
  dailyReportTemplate,
  executiveReportTemplate,
  historicalReportTemplate,
  pdfFooterTemplate,
  PDF_TIME_ZONE,
} from "./pdf.templates";
import { formatBusinessDate, businessDateKey } from "../../utils/businessDate";
import { sendEmail } from "../email/email.service";
import { clientReportEmail } from "../email/email.templates";
import { recordAudit } from "../audit/audit.service";

// reportDate es una columna de solo fecha (medianoche UTC): se formatea en UTC. Con la zona
// local (UTC-6) se imprimía el día anterior.
export { formatBusinessDate };

function formatTime(d?: Date | null): string {
  return d ? d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit", timeZone: PDF_TIME_ZONE }) : "—";
}

function formatDateTime(d?: Date | null): string | null {
  return d ? d.toLocaleString("es-GT", { timeZone: PDF_TIME_ZONE, dateStyle: "short", timeStyle: "short" }) : null;
}

function effectiveHours(start: Date, end?: Date | null): string {
  if (!end || end <= start) return "—";
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/**
 * Foto reducida para el PDF (las originales llegan a 1920 px): mantiene buena calidad de
 * impresión en media página y evita PDFs de decenas de MB al enviarlos por correo.
 */
async function photoForPdf(filePath: string): Promise<string> {
  try {
    const buffer = await sharp(absolutePath(filePath)).rotate().resize({ width: 1100, height: 1100, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 76 }).toBuffer();
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch (err: any) {
    logger.warn("No se pudo incluir una foto en el PDF", { filePath, error: err?.message });
    return "";
  }
}

export async function buildDailyReportPdf(projectId: string, reportId: string): Promise<Buffer> {
  const report = await prisma.dailyReport.findUnique({
    where: { id: reportId },
    include: {
      project: {
        include: {
          client: true,
          projectType: true,
          assignments: { where: { active: true }, include: { user: { select: { name: true } } } },
        },
      },
      technician: { select: { name: true } },
      validatedBy: { select: { name: true } },
      obstacles: { orderBy: { createdAt: "asc" } },
      photos: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!report || report.projectId !== projectId) throw HttpError.notFound("Reporte no encontrado.");

  // Secuencial para no disparar el uso de memoria al procesar muchas fotos a la vez.
  const photos = [];
  for (const p of report.photos) {
    const url = await photoForPdf(p.filePath);
    if (url) photos.push({ url, description: p.description, category: p.category, takenAt: formatTime(p.createdAt) });
  }

  const documentNumber = `RD-${report.project.code}-${businessDateKey(report.reportDate).replace(/-/g, "")}`;
  const html = dailyReportTemplate({
    documentNumber,
    project: {
      name: report.project.name,
      code: report.project.code,
      client: report.project.client.name,
      type: report.project.projectType.name,
      location: report.project.locationAddress,
      status: report.project.status,
    },
    report: {
      reportDate: formatBusinessDate(report.reportDate),
      technician: report.technician.name,
      status: report.status,
      submittedAt: formatDateTime(report.submittedAt),
      validatedBy: report.validatedBy?.name ?? null,
      validatedAt: formatDateTime(report.validatedAt),
      arrivalAt: formatTime(report.arrivalAt),
      workStartAt: formatTime(report.workStartAt),
      workEndAt: formatTime(report.workEndAt),
      departureAt: formatTime(report.departureAt),
      effectiveHours: effectiveHours(report.workStartAt, report.workEndAt),
      dailyProgressPercent: Number(report.dailyProgressPercent),
      accumulatedProgressPercent: Number(report.accumulatedProgressPercent),
      activities: report.activities,
      notes: report.notes,
      nextDayObjective: report.nextDayObjective,
      additionalComments: report.additionalComments,
    },
    team: report.project.assignments.map((a) => ({ name: a.user.name, role: a.role === "RESPONSIBLE" ? "Responsable" : "Apoyo" })),
    obstacles: report.obstacles.map((o) => ({
      type: o.type,
      description: o.description,
      priority: o.priority,
      status: o.status,
      relatedArea: o.relatedArea,
    })),
    photos,
  });

  return renderHtmlToPdf(html, { footerTemplate: pdfFooterTemplate(`Reporte diario ${documentNumber}`) });
}

async function gatherExecutiveReportData(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { client: true, financial: true, phases: { orderBy: { order: "asc" } } },
  });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");

  const semaphore = await getProjectSemaphore(projectId);

  const recentReports = await prisma.dailyReport.findMany({
    // Los borradores no son información oficial: no deben aparecer en reportes al cliente.
    where: { projectId, status: { not: "DRAFT" } },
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

/** Máximo de fotos en el reporte ejecutivo: se envía por correo al cliente, debe seguir siendo liviano. */
const EXECUTIVE_PHOTO_LIMIT = 12;

/** Fotos más recientes de reportes ya enviados (nunca de borradores), en orden cronológico. */
async function loadExecutivePhotos(projectId: string) {
  const rows = await prisma.dailyReportPhoto.findMany({
    where: { projectId, dailyReport: { status: { not: "DRAFT" } } },
    include: { dailyReport: { select: { reportDate: true, technician: { select: { name: true } } } } },
    orderBy: [{ dailyReport: { reportDate: "desc" } }, { createdAt: "desc" }],
    take: EXECUTIVE_PHOTO_LIMIT,
  });
  const total = await prisma.dailyReportPhoto.count({ where: { projectId, dailyReport: { status: { not: "DRAFT" } } } });

  const photos = [];
  // Secuencial para no disparar el uso de memoria al procesar muchas fotos a la vez.
  for (const p of rows.reverse()) {
    const url = await photoForPdf(p.filePath);
    if (url) {
      photos.push({
        url,
        category: p.category,
        description: p.description,
        takenAt: `${formatBusinessDate(p.dailyReport.reportDate)} · ${p.dailyReport.technician.name}`,
      });
    }
  }
  return { photos, total };
}

async function buildExecutiveHtml(data: Awaited<ReturnType<typeof gatherExecutiveReportData>>, periodLabel: string, aiSummary: string): Promise<string> {
  const { project, semaphore } = data;
  const { photos, total } = await loadExecutivePhotos(project.id);
  return executiveReportTemplate({
    photos,
    totalPhotos: total,
    project: { name: project.name, code: project.code, client: project.client.name, status: project.status },
    semaphore: { color: semaphore.color, reasons: semaphore.reasons },
    progress: { accumulated: Number(project.accumulatedProgressPercent), expected: semaphore.expectedProgressPercent },
    phases: project.phases.map((p) => ({ name: p.name, status: p.status, percent: Number(p.percent) })),
    financial: project.financial
      ? {
          quotedAmount: project.financial.quotedAmount != null ? Number(project.financial.quotedAmount) : null,
          closedAmount: project.financial.closedAmount != null ? Number(project.financial.closedAmount) : null,
          advanceReceived: project.financial.advanceReceived != null ? Number(project.financial.advanceReceived) : null,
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
  return renderHtmlToPdf(await buildExecutiveHtml(data, periodLabel, aiSummary), { footerTemplate: pdfFooterTemplate(`Reporte ejecutivo ${data.project.code}`) });
}

/**
 * Genera el PDF ejecutivo usando un resumen YA revisado/aprobado por el usuario
 * (no vuelve a llamar a Gemini), para garantizar que lo enviado sea exactamente
 * lo que se revisó en pantalla.
 */
export async function buildExecutiveReportPdfWithSummary(projectId: string, periodLabel: string, approvedSummary: string): Promise<Buffer> {
  const data = await gatherExecutiveReportData(projectId);
  return renderHtmlToPdf(await buildExecutiveHtml(data, periodLabel, approvedSummary), {
    footerTemplate: pdfFooterTemplate(`Reporte ejecutivo ${data.project.code}`),
  });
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
    where: { projectId, status: { not: "DRAFT" }, reportDate: { gte: from, lte: to } },
    include: { technician: { select: { name: true } }, _count: { select: { photos: true } } },
    orderBy: { reportDate: "asc" },
  });

  const html = historicalReportTemplate({
    project: { name: project.name, code: project.code, client: project.client.name },
    periodLabel,
    reports: reports.map((r) => ({
      date: formatBusinessDate(r.reportDate),
      technician: r.technician.name,
      dailyProgress: Number(r.dailyProgressPercent),
      accumulatedProgress: Number(r.accumulatedProgressPercent),
      activities: r.activities,
      photos: r._count.photos,
    })),
  });

  return renderHtmlToPdf(html, { footerTemplate: pdfFooterTemplate(`Historial ${project.code}`) });
}
