import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { PDFDocument, PDFName, PDFString, PDFArray, PDFRawStream, StandardFonts, decodePDFRawStream, rgb, PDFPage } from "pdf-lib";
import { prisma } from "../../lib/prisma";
import { logger } from "../../lib/logger";
import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";
import { absolutePath } from "../../lib/storage";
import { renderHtmlToPdf } from "../../lib/pdfRenderer";
import { PDF_TIME_ZONE } from "../pdf/pdf.templates";
import { esc } from "../pdf/pdf.templates";
import { informeTemplate, InformeData, InformeDay, InformeKind, PdfPhoto } from "./workReports.template";
import { filledEquipment, mergeEquipment, readEquipment } from "../../lib/equipment";
import { informeDocx } from "./workReports.docx";

// ---------------------------------------------------------------------------
// Formatos
// ---------------------------------------------------------------------------

/** "14-08-2026". Columnas de solo fecha (medianoche UTC): se leen en UTC. */
export function dateOnly(d: Date): string {
  return `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
}
/** Fecha de un instante (p. ej. cierre) en hora de Guatemala: "23-11-2026". No usar dateOnly con timestamps. */
export function dateInGT(d: Date): string {
  const [y, m, day] = d.toLocaleDateString("en-CA", { timeZone: PDF_TIME_ZONE }).split("-");
  return `${day}-${m}-${y}`;
}
export const longDateTime = (d: Date) => d.toLocaleString("es-GT", { dateStyle: "long", timeStyle: "short", timeZone: PDF_TIME_ZONE });
const shortDateTime = (d: Date) => d.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short", timeZone: PDF_TIME_ZONE });
const timeOnly = (d?: Date | null) => (d ? d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit", timeZone: PDF_TIME_ZONE }) : null);
const weekday = (d: Date) => {
  const w = d.toLocaleDateString("es-GT", { weekday: "long", timeZone: "UTC" });
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const lines = (t?: string | null) =>
  (t ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim())
    .filter(Boolean);

// ---------------------------------------------------------------------------
// Imágenes
// ---------------------------------------------------------------------------

/** Foto reducida para el PDF + huella SHA-256 del archivo original almacenado (trazabilidad). */
async function photo(filePath: string): Promise<{ url: string; sha: string } | null> {
  try {
    const original = await fs.readFile(absolutePath(filePath));
    const sha = createHash("sha256").update(original).digest("hex");
    const buf = await sharp(original).rotate().resize({ width: 1100, height: 1100, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 74 }).toBuffer();
    return { url: `data:image/jpeg;base64,${buf.toString("base64")}`, sha };
  } catch (err: any) {
    logger.warn("No se pudo incluir una foto en el PDF", { filePath, error: err?.message });
    return null;
  }
}

/**
 * Logo del cliente "auto acople": se recortan los márgenes vacíos (blancos o transparentes) que
 * traen muchos logos y que lo hacían ver diminuto; luego se escala para llenar el espacio.
 */
export async function trimmedLogo(input: Buffer | string, maxSize = 1400): Promise<Buffer> {
  const src = typeof input === "string" ? await fs.readFile(input) : input;
  try {
    return await sharp(src, { density: 300 }).trim({ threshold: 18 }).resize({ width: maxSize, height: maxSize, fit: "inside" }).png().toBuffer();
  } catch {
    // trim falla si la imagen es de un solo color: se usa sin recortar.
    return sharp(src, { density: 300 }).resize({ width: maxSize, height: maxSize, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  }
}

export async function logoUri(logoPath: string | null): Promise<string> {
  if (!logoPath) return "";
  try {
    return `data:image/png;base64,${(await trimmedLogo(absolutePath(logoPath), 1000)).toString("base64")}`;
  } catch (err: any) {
    logger.warn("No se pudo incluir el logo del cliente", { error: err?.message });
    return "";
  }
}

// ---------------------------------------------------------------------------
// Pie de página con enlaces + limpieza de páginas vacías
// ---------------------------------------------------------------------------

function pageIsEmpty(doc: PDFDocument, page: PDFPage): boolean {
  const contents = page.node.Contents();
  if (!contents) return true;
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  let size = 0;
  for (const s of streams) {
    if (s instanceof PDFRawStream) size += decodePDFRawStream(s).decode().length;
  }
  return size < 200;
}

function addLink(doc: PDFDocument, page: PDFPage, x: number, y: number, w: number, h: number, url: string) {
  const annot = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [x, y - 2, x + w, y + h],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  });
  page.node.addAnnot(doc.context.register(annot));
}

/**
 * Pie en todas las páginas menos la portada: marca · sitio web · WhatsApp · correo (todos con
 * enlace) a la izquierda, y "INF-000001 · Página n de N" a la derecha. Antes quita páginas finales
 * vacías (salvaguarda contra hojas en blanco al final del documento).
 */
export async function finishPdf(pdf: Buffer, docNumber: string, opts: { cover?: boolean } = {}): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  while (doc.getPageCount() > 1 && pageIsEmpty(doc, doc.getPage(doc.getPageCount() - 1))) {
    doc.removePage(doc.getPageCount() - 1);
  }
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const gray = rgb(0.38, 0.41, 0.46);
  const green = rgb(0.345, 0.51, 0.149);
  const lime = rgb(0.584, 0.757, 0.122);
  const size = 7.6;
  const c = env.company;
  const waDigits = c.whatsapp.replace(/\D/g, "");
  const site = c.website.replace(/^https?:\/\//, "");
  const segments: { text: string; url?: string; strong?: boolean }[] = [
    { text: c.brand, strong: true },
    { text: "  ·  " },
    { text: site, url: c.website },
    { text: "  ·  " },
    { text: `WhatsApp ${c.whatsapp}`, url: waDigits ? `https://wa.me/${waDigits}` : undefined },
    { text: "  ·  " },
    { text: c.email, url: `mailto:${c.email}` },
  ];

  const pages = doc.getPages();
  // Con portada (informes) la primera hoja no lleva pie ni cuenta; sin portada (acta) se numeran todas.
  const cover = opts.cover ?? true;
  const total = cover ? pages.length - 1 : pages.length;
  pages.forEach((page, idx) => {
    if (cover && idx === 0) return;
    const i = cover ? idx : idx + 1;
    const { width } = page.getSize();
    // Márgenes iguales a ambos lados: el pie queda centrado en la hoja.
    const left = 20 * 2.835;
    const right = width - 20 * 2.835;
    const y = 26;
    page.drawLine({ start: { x: left, y: y + 13 }, end: { x: right, y: y + 13 }, thickness: 0.9, color: lime });
    // Ambas líneas centradas respecto del área de contenido (entre los márgenes de la línea verde).
    const center = (left + right) / 2;
    const lineWidth = segments.reduce((w, s) => w + (s.strong ? bold : font).widthOfTextAtSize(s.text, size), 0);
    let x = center - lineWidth / 2;
    for (const s of segments) {
      const f = s.strong ? bold : font;
      const w = f.widthOfTextAtSize(s.text, size);
      page.drawText(s.text, { x, y, size, font: f, color: s.url ? green : gray });
      if (s.url) addLink(doc, page, x, y, w, size + 2, s.url);
      x += w;
    }
    // Segunda línea, centrada: razón social · documento · página (en su propia línea, no se encima
    // con los enlaces aunque el número de documento sea largo, p. ej. RD-CCTV-2026-001-20260918).
    const legal = `${c.legalName}  ·  `;
    const label = `${docNumber}  ·  Página ${i} de ${total}`;
    const legalW = font.widthOfTextAtSize(legal, 6.6);
    const labelW = bold.widthOfTextAtSize(label, 7);
    const x2 = center - (legalW + labelW) / 2;
    page.drawText(legal, { x: x2, y: y - 10, size: 6.6, font, color: rgb(0.55, 0.57, 0.6) });
    page.drawText(label, { x: x2 + legalW, y: y - 10, size: 7, font: bold, color: gray });
  });
  return Buffer.from(await doc.save());
}

// ---------------------------------------------------------------------------
// Datos comunes
// ---------------------------------------------------------------------------

export async function loadProject(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      client: { include: { contacts: true } },
      primaryContact: true,
      projectType: true,
      financial: true,
      phases: { orderBy: { order: "asc" } },
      assignments: { include: { user: { select: { name: true } } }, orderBy: [{ active: "desc" }, { role: "asc" }] },
    },
  });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");
  return project;
}
type ProjectCtx = Awaited<ReturnType<typeof loadProject>>;

/** Contacto del cliente que firma de recibido: el del proyecto, si no el principal, si no el primero. */
export function clientContact(project: ProjectCtx) {
  return project.primaryContact ?? project.client.contacts.find((c) => c.isPrimary) ?? project.client.contacts[0] ?? null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function siteText(site: string | null, project: ProjectCtx): string {
  // La dirección del proyecto solo se agrega si aporta algo distinto del nombre del sitio.
  const address = project.locationAddress && (!site || norm(project.locationAddress) !== norm(site)) ? project.locationAddress : null;
  // Una sola coordenada: si el sitio o la dirección ya traen una, no se repite la del mapa del proyecto.
  const isCoords = (s: string) => /^\s*-?\d{1,3}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?\s*$/.test(s);
  const parts: string[] = [];
  for (const p of [site, address]) {
    if (!p) continue;
    if (isCoords(p) && parts.some(isCoords)) continue;
    parts.push(p);
  }
  if (project.locationLat != null && project.locationLng != null && !parts.some(isCoords)) {
    parts.push(`${project.locationLat.toFixed(6)}, ${project.locationLng.toFixed(6)}`);
  }
  return parts.join("\n") || "—";
}

const DAILY_STATUS: Record<string, string> = { DRAFT: "Borrador", SUBMITTED: "Enviado", VALIDATED: "Validado", CLOSED: "Cerrado" };

async function dailyToDay(r: {
  reportDate: Date;
  status: string;
  arrivalAt: Date | null;
  workStartAt: Date;
  workEndAt: Date | null;
  departureAt: Date | null;
  dailyProgressPercent: unknown;
  accumulatedProgressPercent: unknown;
  activities: string;
  notes: string | null;
  additionalComments: string | null;
  nextDayObjective: string | null;
  technician: { name: string };
  photos: { filePath: string; category: string; description: string | null; createdAt: Date }[];
  obstacles: { description: string; type: string }[];
  equipment: unknown;
  completedPhaseIds: unknown;
}, phaseNames: Map<string, string> = new Map()): Promise<InformeDay> {
  const photos: PdfPhoto[] = [];
  for (const p of r.photos) {
    const ph = await photo(p.filePath);
    if (ph) photos.push({ ...ph, caption: p.description, category: p.category, takenAt: shortDateTime(p.createdAt), author: r.technician.name });
  }
  const start = timeOnly(r.workStartAt);
  const end = timeOnly(r.workEndAt);
  const observations = [
    ...lines(r.notes),
    ...lines(r.additionalComments),
    ...r.obstacles.map((o) => `Obstáculo (${o.type}): ${o.description}`),
    ...(r.nextDayObjective?.trim() ? [`Siguiente objetivo: ${r.nextDayObjective.trim()}`] : []),
  ];
  return {
    date: `${weekday(r.reportDate)} ${dateOnly(r.reportDate)}`,
    technician: r.technician.name,
    status: DAILY_STATUS[r.status] ?? r.status,
    schedule: start ? `Jornada: ${start}${end ? ` – ${end}` : ""}` : null,
    progress: `Avance del día ${Number(r.dailyProgressPercent)} % · acumulado ${Number(r.accumulatedProgressPercent)} %`,
    works: lines(r.activities),
    tasksDone: (Array.isArray(r.completedPhaseIds) ? (r.completedPhaseIds as string[]) : []).map((id) => phaseNames.get(id)).filter((n): n is string => !!n),
    equipment: filledEquipment(readEquipment(r.equipment)),
    observations,
    photos,
  };
}

const DAILY_INCLUDE = {
  technician: { select: { name: true } },
  photos: { orderBy: { createdAt: "asc" } },
  obstacles: { orderBy: { createdAt: "asc" } },
} as const;

function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

// ---------------------------------------------------------------------------
// Informe general / de avance / final
// ---------------------------------------------------------------------------

export type WorkReportMode = "INFORME" | "AVANCE" | "FINAL";

export type ExportFormat = "pdf" | "docx";

export async function buildWorkReportPdf(
  projectId: string,
  reportId: string,
  mode: WorkReportMode,
  issuedBy: string,
  format: ExportFormat = "pdf"
): Promise<{ buffer: Buffer; fileName: string }> {
  const report = await prisma.workReport.findUnique({
    where: { id: reportId },
    include: { photos: { orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] }, createdBy: { select: { name: true } } },
  });
  if (!report || report.projectId !== projectId || report.deletedAt) throw HttpError.notFound("Informe no encontrado.");
  const project = await loadProject(projectId);
  const now = new Date();
  const docNumber = `INF-${String(report.number).padStart(6, "0")}${mode === "AVANCE" ? "-AV" : mode === "FINAL" ? "-F" : ""}`;

  // Fotos propias del informe (antes / durante / después).
  const photos: PdfPhoto[] = [];
  for (const p of report.photos) {
    const ph = await photo(p.filePath);
    if (ph) photos.push({ ...ph, caption: p.caption, category: p.category, takenAt: shortDateTime(p.createdAt) });
  }

  // Bitácora: informes diarios enviados desde el inicio del informe (avance: hasta hoy).
  const days: InformeDay[] = [];
  const dailyRows =
    mode === "INFORME"
      ? []
      : await prisma.dailyReport.findMany({
          where: {
            projectId,
            status: { not: "DRAFT" },
            reportDate: { gte: report.startDate, ...(report.endDate && mode === "FINAL" ? { lte: report.endDate } : {}) },
          },
          include: DAILY_INCLUDE,
          orderBy: { reportDate: "asc" },
        });
  const phaseNames = new Map(project.phases.map((ph) => [ph.id, ph.name]));
  for (const r of dailyRows) days.push(await dailyToDay(r, phaseNames));

  // Personal: el del informe + técnicos que aparecen en la bitácora, con días en sitio.
  const daysByName = new Map<string, number>();
  for (const r of dailyRows) daysByName.set(r.technician.name, (daysByName.get(r.technician.name) ?? 0) + 1);
  const staff = (Array.isArray(report.staff) ? (report.staff as { name: string; role?: string }[]) : []).filter((s) => s?.name);
  for (const name of daysByName.keys()) if (!staff.some((s) => s.name.toLowerCase() === name.toLowerCase())) staff.push({ name, role: "Técnico" });
  const staffRows = staff.map((s) => ({ ...s, ...(mode === "INFORME" ? {} : { days: daysByName.get(s.name) ?? 0 }) }));

  // Un informe cerrado ("Finalizar reporte" o informe final) aparece como FINALIZADO en cualquier
  // modo y certifica la conclusión de los trabajos: avance general 100 %.
  const isClosed = mode === "FINAL" || report.status === "FINAL";
  const progress = isClosed ? 100 : Number(project.accumulatedProgressPercent);
  const contact = clientContact(project);
  const closed = isClosed ? report.closedAt ?? now : null;
  const closedText = closed ? dateInGT(closed) : null;
  const endText = report.endDate && report.endDate.getTime() !== report.startDate.getTime() ? report.endDate : null;
  const dates = `${dateOnly(report.startDate)}${endText ? ` / ${dateOnly(endText)}` : closedText && closedText !== dateOnly(report.startDate) ? ` / ${closedText}` : ""}`;
  const leader = [report.leaderName, report.leaderArea].filter(Boolean).join(" | ");
  const responsible = project.assignments.filter((a) => a.active && a.role === "RESPONSIBLE").map((a) => a.user.name);

  const general: [string, string][] = [
    ["Cliente", `${project.client.name}${contact ? `\nAtención: ${contact.name}${contact.position ? `, ${contact.position}` : ""}` : ""}`],
    ["Sitio de trabajo", siteText(report.site, project)],
    ...(report.serviceName ? ([["Servicio", report.serviceName]] as [string, string][]) : []),
    ...(report.serviceId ? ([["ID de servicio", report.serviceId]] as [string, string][]) : []),
    ["Proyecto", `${project.name} (${project.code})`],
    ...(leader ? ([["Líder del proyecto", leader]] as [string, string][]) : []),
    ...(responsible.length ? ([["Técnico responsable", responsible.join(", ")]] as [string, string][]) : []),
    ["Empresa contratada", `${report.contractor} — ${env.company.legalName}`],
    ...(project.financial?.quotationNumber ? ([["Presupuesto", project.financial.quotationNumber]] as [string, string][]) : []),
    ["Inicio", dateOnly(report.startDate)],
    ["Cierre", closed ? closedText! : endText ? dateOnly(endText) : "En ejecución"],
    ["Estado", closed ? `Finalizado el ${closedText!}${project.status === "FINISHED" ? " · proyecto concluido" : ""}` : "En ejecución"],
  ];

  const technical = (Array.isArray(report.technicalData) ? (report.technicalData as { label?: string; value?: string }[]) : [])
    .filter((r) => r?.label && r?.value)
    .map((r) => [r.label!, r.value!] as [string, string]);
  const architecture = (Array.isArray(report.architecture) ? (report.architecture as { title?: string; detail?: string }[][]) : [])
    .filter((level) => Array.isArray(level) && level.length)
    .map((level) => level.filter((n) => n?.title).map((n) => ({ title: n.title!, detail: n.detail ?? "" })))
    .filter((level) => level.length);
  // Equipos: los del informe; si aún no se cargaron, los que registraron los técnicos en la bitácora.
  const ownEquipment = filledEquipment(readEquipment(report.equipment));
  const equipment = ownEquipment.length ? ownEquipment : mergeEquipment(...days.map((d) => d.equipment));

  const banner =
    mode === "AVANCE"
      ? { tone: "progress" as const, text: `<b>Documento de avance</b> al ${esc(longDateTime(now))}: avance general de <b>${Math.round(progress)} %</b>. El trabajo continúa en ejecución; las actividades pendientes se completarán en el informe final.` }
      : mode === "FINAL"
        ? { tone: "final" as const, text: `<b>Informe final</b>: trabajos concluidos el ${esc(closedText!)}, con un avance general de <b>${Math.round(progress)} %</b>. Este documento consolida la bitácora diaria y el registro fotográfico del proyecto.` }
        : closed
          ? { tone: "final" as const, text: `<b>Trabajo finalizado</b> el ${esc(closedText!)}. El servicio quedó instalado, verificado y entregado al cliente.` }
          : null;

  const evidence = photos.length + days.reduce((n, d) => n + d.photos.length, 0);
  const trace: [string, string][] = [
    ["Inicio y cierre", `${dateOnly(report.startDate)} · ${closed ? `cerrado el ${closedText!}` : "en ejecución"}`],
    ...(mode === "INFORME" ? [] : ([["Informes diarios", days.length ? `${days.length} informe(s) del ${days[0].date.split(" ").pop()} al ${days[days.length - 1].date.split(" ").pop()}` : "Sin informes diarios enviados en el periodo"]] as [string, string][])),
    ["Evidencias", `${evidence} fotografía(s), cada una con fecha, hora y huella SHA-256.`],
    ["Documento", `${docNumber} · emitido el ${longDateTime(now)} por ${issuedBy}`],
  ];

  const data: InformeData = {
    kind: mode,
    docNumber,
    issuedAt: longDateTime(now),
    title: report.title,
    site: report.site,
    serviceName: report.serviceName,
    banner,
    general,
    technical,
    architecture,
    equipment,
    finishedOn: closedText,
    progressPercent: mode === "INFORME" ? null : progress,
    phases: mode === "INFORME" ? [] : project.phases.map((p) => ({ name: p.name, status: p.status, percent: Number(p.percent) })),
    staff: staffRows,
    referenceTitle: report.referenceTitle,
    referenceText: report.referenceText,
    worksDone: lines(report.worksDone),
    photos,
    days,
    observations: lines(report.observations),
    conclusions: report.conclusions,
    trace,
    signatures: {
      leftName: report.leaderName || report.createdBy.name,
      leftRole: `Elaborado por · Líder del proyecto · ${env.company.brand}`,
      rightName: contact?.name ?? "Nombre y firma",
      rightRole: `Recibido por · ${contact?.position ? `${contact.position} · ` : ""}${project.client.name}`,
    },
    clientName: project.client.name,
    clientLogo: await logoUri(project.client.logoPath),
    dates,
  };

  const prefix = mode === "AVANCE" ? "Avance-" : mode === "FINAL" ? "Final-" : "";
  const base = `${docNumber}-${prefix}${slug(`${report.title} ${report.site ?? ""}`) || "informe"}`;
  if (format === "docx") return { buffer: await informeDocx(data), fileName: `${base}.docx` };
  const buffer = await finishPdf(await renderHtmlToPdf(informeTemplate(data), { cssPageMargins: true }), docNumber);
  return { buffer, fileName: `${base}.pdf` };
}

// ---------------------------------------------------------------------------
// Informe del día (reporte diario del técnico en formato de informe)
// ---------------------------------------------------------------------------

export async function buildDailyInformePdf(
  projectId: string,
  dailyReportId: string,
  issuedBy: string,
  format: ExportFormat = "pdf"
): Promise<{ buffer: Buffer; fileName: string }> {
  const r = await prisma.dailyReport.findUnique({ where: { id: dailyReportId }, include: DAILY_INCLUDE });
  if (!r || r.projectId !== projectId) throw HttpError.notFound("Informe del día no encontrado.");
  const project = await loadProject(projectId);
  // Encabezado: el del informe general más reciente del proyecto (título, sitio, servicio, líder).
  const general = await prisma.workReport.findFirst({ where: { projectId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  const now = new Date();
  const key = dateOnly(r.reportDate).split("-").reverse().join("");
  const docNumber = `RD-${project.code}-${key}`;
  const day = await dailyToDay(r, new Map(project.phases.map((ph) => [ph.id, ph.name])));
  const contact = clientContact(project);
  const leader = general ? [general.leaderName, general.leaderArea].filter(Boolean).join(" | ") : "";

  const data: InformeData = {
    kind: "DIARIO",
    docNumber,
    issuedAt: longDateTime(now),
    title: general?.title ?? project.name,
    site: general?.site ?? project.locationAddress ?? null,
    serviceName: general?.serviceName ?? project.projectType.name,
    banner: r.status === "DRAFT" ? { tone: "draft", text: "<b>Borrador:</b> el técnico aún no ha enviado este informe del día; su contenido puede cambiar." } : null,
    general: [
      ["Cliente", `${project.client.name}${contact ? `\nAtención: ${contact.name}${contact.position ? `, ${contact.position}` : ""}` : ""}`],
      ["Sitio de trabajo", siteText(general?.site ?? null, project)],
      ["Proyecto", `${project.name} (${project.code})`],
      ...(leader ? ([["Líder del proyecto", leader]] as [string, string][]) : []),
      ["Técnico", r.technician.name],
      ["Fecha", day.date],
      ...(day.schedule ? ([["Jornada", day.schedule.replace("Jornada: ", "")]] as [string, string][]) : []),
      ["Estado", day.status],
    ],
    technical: [],
    architecture: [],
    equipment: [],
    finishedOn: null,
    progressPercent: Number(r.accumulatedProgressPercent),
    phases: [],
    staff: [],
    referenceTitle: null,
    referenceText: null,
    worksDone: [],
    photos: [],
    days: [day],
    observations: [],
    conclusions: null,
    trace: [
      ["Enviado", r.submittedAt ? longDateTime(r.submittedAt) : "No enviado (borrador)"],
      ["Evidencias", `${day.photos.length} fotografía(s), cada una con fecha, hora y huella SHA-256.`],
      ["Documento", `${docNumber} · emitido el ${longDateTime(now)} por ${issuedBy}`],
    ],
    signatures: {
      leftName: r.technician.name,
      leftRole: `Técnico · ${env.company.brand}`,
      rightName: leader ? (general?.leaderName ?? "Supervisor") : "Supervisor",
      rightRole: `Revisado por · ${env.company.brand}`,
    },
    clientName: project.client.name,
    clientLogo: await logoUri(project.client.logoPath),
    dates: dateOnly(r.reportDate),
  };

  if (format === "docx") return { buffer: await informeDocx(data), fileName: `${docNumber}-${slug(r.technician.name)}.docx` };
  const buffer = await finishPdf(await renderHtmlToPdf(informeTemplate(data), { cssPageMargins: true }), docNumber);
  return { buffer, fileName: `${docNumber}-${slug(r.technician.name)}.pdf` };
}
