import fs from "node:fs";
import path from "node:path";
import { env } from "../../config/env";

const BRAND_GREEN = "#588226";
const BRAND_LIME = "#95c11f";
const INK = "#1f2937";
const MUTED = "#64748b";
const LINE = "#e2e8f0";

/** Zona horaria de la operación (Guatemala, UTC-6 sin horario de verano) para horas y fechas impresas. */
export const PDF_TIME_ZONE = "America/Guatemala";

export const COMPANY_NAME = "Plusservice";

/**
 * Logotipo oficial: PLUSS.jpg en la raíz del proyecto (C:\Reportes). Si no está disponible
 * (p. ej. dentro del contenedor Docker), se usa la copia de src/assets.
 */
const LOGO_DATA_URI = (() => {
  const candidates = [path.resolve(__dirname, "../../../../PLUSS.jpg"), path.join(__dirname, "../../assets/logo.jpg")];
  for (const file of candidates) {
    try {
      return `data:image/jpeg;base64,${fs.readFileSync(file).toString("base64")}`;
    } catch {
      // probar el siguiente
    }
  }
  return "";
})();

/**
 * Escapa texto libre (actividades, notas, nombres, descripciones) antes de insertarlo en el HTML
 * que renderiza Chromium: sin esto, un "<" en un reporte rompía el PDF y permitía inyectar HTML.
 */
export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---------------------------------------------------------------------------
// Etiquetas en español
// ---------------------------------------------------------------------------

const PROJECT_STATUS: Record<string, string> = {
  DRAFT: "Borrador",
  PLANNED: "Planificado",
  ACTIVE: "Activo",
  PAUSED: "Pausado",
  ON_HOLD: "En espera",
  FINISHED: "Finalizado",
  CANCELLED: "Cancelado",
};
const REPORT_STATUS: Record<string, string> = { DRAFT: "Borrador", SUBMITTED: "Enviado", VALIDATED: "Validado", CLOSED: "Cerrado" };
const PHASE_STATUS: Record<string, string> = { PENDING: "Pendiente", IN_PROGRESS: "En progreso", COMPLETED: "Completada", BLOCKED: "Bloqueada" };
const PRIORITY: Record<string, string> = { LOW: "Baja", MEDIUM: "Media", HIGH: "Alta", CRITICAL: "Crítica" };
const OBSTACLE_STATUS: Record<string, string> = { OPEN: "Abierto", IN_PROGRESS: "En atención", RESOLVED: "Resuelto", CLOSED: "Cerrado" };
const PHOTO_CATEGORY: Record<string, string> = {
  ANTES: "Antes",
  DURANTE: "Durante",
  DESPUES: "Después",
  EVIDENCIA: "Evidencia",
  PROBLEMA: "Problema",
  INSTALACION: "Instalación",
  MATERIAL: "Material",
  OTRO: "Otro",
};
const SEMAPHORE: Record<string, string> = { GREEN: "Verde — en tiempo", YELLOW: "Amarillo — atención", RED: "Rojo — crítico" };

const label = (map: Record<string, string>, key: string | null | undefined) => esc(key ? map[key] ?? key : "—");

// ---------------------------------------------------------------------------
// Estilos y estructura común
// ---------------------------------------------------------------------------

const BASE_STYLES = `
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: ${INK}; font-size: 10.5px; line-height: 1.45; margin: 0; }
  .doc-header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; }
  .doc-header img { height: 64px; width: auto; }
  .doc-title { text-align: right; }
  .doc-title .kind { font-size: 17px; font-weight: 700; letter-spacing: .5px; color: ${BRAND_GREEN}; text-transform: uppercase; }
  .doc-title .sub { font-size: 12px; font-weight: 600; color: ${INK}; margin-top: 2px; }
  .doc-title .meta { font-size: 9.5px; color: ${MUTED}; margin-top: 4px; }
  .brand-bar { height: 4px; background: linear-gradient(90deg, ${BRAND_GREEN} 0%, ${BRAND_LIME} 100%); border-radius: 2px; margin-bottom: 14px; }
  h2 { font-size: 11.5px; text-transform: uppercase; letter-spacing: .6px; color: ${BRAND_GREEN}; margin: 18px 0 7px; padding-bottom: 4px; border-bottom: 1.5px solid ${LINE}; break-after: avoid; }
  .info { width: 100%; border-collapse: collapse; }
  .info td { padding: 5px 8px; border: 1px solid ${LINE}; vertical-align: top; }
  .draft-banner { border: 1px dashed #d97706; background: #fffbeb; color: #92400e; border-radius: 6px; padding: 6px 10px; font-size: 10px; margin-bottom: 4px; }
  .info td.k { width: 20%; white-space: nowrap; background: #f6f9f1; color: ${MUTED}; font-weight: 600; font-size: 9.5px; text-transform: uppercase; }
  .kpis { display: flex; gap: 8px; margin-top: 4px; }
  .kpi { flex: 1; border: 1px solid ${LINE}; border-top: 3px solid ${BRAND_GREEN}; border-radius: 6px; padding: 8px 10px; }
  .kpi .v { font-size: 18px; font-weight: 700; color: ${INK}; }
  .kpi .l { font-size: 9px; text-transform: uppercase; color: ${MUTED}; letter-spacing: .4px; }
  .bar { height: 6px; background: #edf2e4; border-radius: 3px; margin-top: 5px; overflow: hidden; }
  .bar > div { height: 100%; background: ${BRAND_LIME}; }
  .text-block { border: 1px solid ${LINE}; border-left: 3px solid ${BRAND_LIME}; border-radius: 4px; padding: 8px 10px; white-space: pre-wrap; background: #fcfdfb; }
  table.grid { width: 100%; border-collapse: collapse; }
  table.grid th { background: ${BRAND_GREEN}; color: #fff; font-size: 9px; text-transform: uppercase; letter-spacing: .4px; text-align: left; padding: 5px 7px; }
  table.grid td { border-bottom: 1px solid ${LINE}; padding: 5px 7px; vertical-align: top; }
  table.grid tr:nth-child(even) td { background: #fafbf8; }
  tr, .kpi, .photo, .signatures { break-inside: avoid; }
  .pill { display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 9px; font-weight: 600; }
  .p-LOW { background: #e2e8f0; color: #334155; } .p-MEDIUM { background: #fef3c7; color: #92400e; }
  .p-HIGH { background: #fed7aa; color: #9a3412; } .p-CRITICAL { background: #fee2e2; color: #991b1b; }
  .s-GREEN { background: #dcfce7; color: #166534; } .s-YELLOW { background: #fef9c3; color: #854d0e; } .s-RED { background: #fee2e2; color: #991b1b; }
  .photos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .photo { border: 1px solid ${LINE}; border-radius: 6px; overflow: hidden; background: #fff; }
  .photo .img { height: 190px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; }
  .photo img { max-width: 100%; max-height: 190px; object-fit: contain; }
  .photo .cap { padding: 5px 8px; font-size: 9.5px; border-top: 1px solid ${LINE}; }
  .photo .cap b { color: ${BRAND_GREEN}; }
  .muted { color: ${MUTED}; }
  .empty { color: ${MUTED}; font-style: italic; }
  .signatures { display: flex; gap: 40px; margin-top: 26px; }
  .signatures > div { flex: 1; text-align: center; font-size: 9.5px; }
  .signatures .line { border-top: 1px solid ${INK}; margin-bottom: 4px; padding-top: 4px; font-weight: 600; font-size: 10.5px; }
`;

function formatNow(): string {
  return new Date().toLocaleString("es-GT", { timeZone: PDF_TIME_ZONE, dateStyle: "short", timeStyle: "short" });
}

function shell(opts: { kind: string; subtitle: string; meta: string[] }, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
  <title>${esc(opts.kind)} — ${esc(opts.subtitle)}</title><style>${BASE_STYLES}</style></head><body>
  <div class="doc-header">
    ${LOGO_DATA_URI ? `<img src="${LOGO_DATA_URI}" alt="${COMPANY_NAME}" />` : `<div class="kind">${COMPANY_NAME}</div>`}
    <div class="doc-title">
      <div class="kind">${esc(opts.kind)}</div>
      <div class="sub">${esc(opts.subtitle)}</div>
      <div class="meta">${opts.meta.map(esc).join(" &nbsp;·&nbsp; ")}</div>
    </div>
  </div>
  <div class="brand-bar"></div>
  ${body}
  </body></html>`;
}

/** Pie de página (lo dibuja Chromium en cada hoja): empresa, documento y "Página X de Y". */
export function pdfFooterTemplate(documentLabel: string): string {
  return `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:7.5px;color:${MUTED};width:100%;padding:0 12mm;display:flex;justify-content:space-between;">
    <span>${COMPANY_NAME} · ${esc(env.appName)} · ${esc(documentLabel)}</span>
    <span>Generado ${esc(formatNow())} · Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
  </div>`;
}

function infoTable(rows: [string, string][]): string {
  // Dos pares etiqueta/valor por fila.
  const cells: string[] = [];
  for (let i = 0; i < rows.length; i += 2) {
    const [k1, v1] = rows[i];
    const second = rows[i + 1];
    cells.push(
      `<tr><td class="k">${esc(k1)}</td><td>${v1}</td>${second ? `<td class="k">${esc(second[0])}</td><td>${second[1]}</td>` : `<td class="k"></td><td></td>`}</tr>`
    );
  }
  return `<table class="info">${cells.join("")}</table>`;
}

function textSection(title: string, text?: string | null): string {
  return text && text.trim() ? `<h2>${esc(title)}</h2><div class="text-block">${esc(text.trim())}</div>` : "";
}

function progressKpi(value: number, caption: string): string {
  const pct = Math.max(0, Math.min(100, value));
  return `<div class="kpi"><div class="v">${pct}%</div><div class="l">${esc(caption)}</div><div class="bar"><div style="width:${pct}%"></div></div></div>`;
}

export interface PdfPhoto {
  url: string;
  category: string;
  description?: string | null;
  /** Texto secundario del pie de foto (hora, o fecha y técnico). */
  takenAt: string;
}

function photoGrid(photos: PdfPhoto[], emptyText: string): string {
  if (!photos.length) return `<div class="empty">${esc(emptyText)}</div>`;
  return `<div class="photos">${photos
    .map(
      (p, i) => `<div class="photo"><div class="img"><img src="${p.url}" /></div>
        <div class="cap"><b>Foto ${i + 1} · ${label(PHOTO_CATEGORY, p.category)}</b> <span class="muted">${esc(p.takenAt)}</span>${p.description ? `<br/>${esc(p.description)}` : ""}</div></div>`
    )
    .join("")}</div>`;
}

function kpi(value: string, caption: string): string {
  return `<div class="kpi"><div class="v">${value}</div><div class="l">${esc(caption)}</div></div>`;
}

// ---------------------------------------------------------------------------
// Reporte diario
// ---------------------------------------------------------------------------

export interface DailyReportPdfData {
  documentNumber: string;
  project: { name: string; code: string; client: string; type: string; location?: string | null; status: string };
  report: {
    reportDate: string;
    technician: string;
    status: string;
    submittedAt?: string | null;
    validatedBy?: string | null;
    validatedAt?: string | null;
    arrivalAt: string;
    workStartAt: string;
    workEndAt: string;
    departureAt: string;
    effectiveHours: string;
    dailyProgressPercent: number;
    accumulatedProgressPercent: number;
    activities: string;
    notes?: string | null;
    nextDayObjective?: string | null;
    additionalComments?: string | null;
  };
  team: { name: string; role: string }[];
  obstacles: { type: string; description: string; priority: string; status: string; relatedArea?: string | null }[];
  photos: PdfPhoto[];
}

export function dailyReportTemplate(data: DailyReportPdfData): string {
  const r = data.report;
  const statusLine = r.validatedBy
    ? `${label(REPORT_STATUS, r.status)} por ${esc(r.validatedBy)}${r.validatedAt ? ` (${esc(r.validatedAt)})` : ""}`
    : `${label(REPORT_STATUS, r.status)}${r.submittedAt ? ` · enviado ${esc(r.submittedAt)}` : ""}`;

  const body = `
    ${
      r.status === "DRAFT"
        ? `<div class="draft-banner"><b>Documento preliminar:</b> este reporte aún no ha sido enviado por el técnico y puede cambiar.</div>`
        : ""
    }
    <h2>Datos del proyecto</h2>
    ${infoTable([
      ["Proyecto", esc(data.project.name)],
      ["Código", esc(data.project.code)],
      ["Cliente", esc(data.project.client)],
      ["Tipo", esc(data.project.type)],
      ["Ubicación", esc(data.project.location || "—")],
      ["Estado proyecto", label(PROJECT_STATUS, data.project.status)],
      ["Técnico", esc(r.technician)],
      ["Estado reporte", statusLine],
    ])}
    ${
      data.team.length
        ? `<div class="muted" style="margin-top:5px;font-size:9.5px">Equipo asignado: ${data.team.map((m) => `${esc(m.name)} (${esc(m.role)})`).join(" · ")}</div>`
        : ""
    }

    <h2>Resumen de la jornada</h2>
    <div class="kpis">
      ${progressKpi(r.dailyProgressPercent, "Avance del día")}
      ${progressKpi(r.accumulatedProgressPercent, "Avance acumulado del proyecto")}
      ${kpi(esc(r.effectiveHours), "Horas efectivas de trabajo")}
      ${kpi(String(data.photos.length), "Fotografías de evidencia")}
    </div>

    <h2>Horario de la jornada</h2>
    <table class="grid">
      <tr><th>Llegada al sitio</th><th>Inicio de labores</th><th>Fin de labores</th><th>Salida del sitio</th></tr>
      <tr><td>${esc(r.arrivalAt)}</td><td>${esc(r.workStartAt)}</td><td>${esc(r.workEndAt)}</td><td>${esc(r.departureAt)}</td></tr>
    </table>

    ${textSection("Actividades realizadas", r.activities)}
    ${textSection("Notas importantes", r.notes)}

    <h2>Obstáculos y solicitudes de apoyo</h2>
    ${
      data.obstacles.length
        ? `<table class="grid"><tr><th style="width:18%">Tipo</th><th>Descripción</th><th style="width:14%">Área</th><th style="width:11%">Prioridad</th><th style="width:12%">Estado</th></tr>
          ${data.obstacles
            .map(
              (o) =>
                `<tr><td>${esc(o.type)}</td><td>${esc(o.description)}</td><td>${esc(o.relatedArea || "—")}</td><td><span class="pill p-${esc(o.priority)}">${label(PRIORITY, o.priority)}</span></td><td>${label(OBSTACLE_STATUS, o.status)}</td></tr>`
            )
            .join("")}</table>`
        : `<div class="empty">Sin obstáculos reportados en la jornada.</div>`
    }

    ${textSection("Objetivo para el siguiente día", r.nextDayObjective)}
    ${textSection("Comentarios adicionales", r.additionalComments)}

    <h2>Evidencia fotográfica (${data.photos.length})</h2>
    ${photoGrid(data.photos, "No se adjuntaron fotografías en este reporte.")}

    <div class="signatures">
      <div><div class="line">${esc(r.technician)}</div>Elaborado por — Técnico</div>
      <div><div class="line">${r.validatedBy ? esc(r.validatedBy) : "&nbsp;"}</div>Revisado / validado por</div>
    </div>
  `;
  return shell(
    { kind: "Reporte diario de avance", subtitle: `${data.project.name} (${data.project.code})`, meta: [`No. ${data.documentNumber}`, `Fecha: ${r.reportDate}`] },
    body
  );
}

// ---------------------------------------------------------------------------
// Reporte ejecutivo
// ---------------------------------------------------------------------------

export function executiveReportTemplate(data: {
  project: { name: string; code: string; client: string; status: string };
  semaphore: { color: string | null; reasons: string[] };
  progress: { accumulated: number; expected: number | null };
  phases: { name: string; status: string; percent: number }[];
  financial?: { quotedAmount?: number | null; closedAmount?: number | null; advanceReceived?: number | null; currency?: string | null } | null;
  aiSummary: string;
  periodLabel: string;
  photos: PdfPhoto[];
  totalPhotos: number;
}): string {
  const money = (v?: number | null) =>
    v === null || v === undefined ? "—" : `${esc(data.financial?.currency ?? "")} ${v.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const sem = data.semaphore.color;

  const body = `
    <h2>Datos del proyecto</h2>
    ${infoTable([
      ["Proyecto", esc(data.project.name)],
      ["Código", esc(data.project.code)],
      ["Cliente", esc(data.project.client)],
      ["Estado", label(PROJECT_STATUS, data.project.status)],
      ["Periodo", esc(data.periodLabel)],
      ["Semáforo", sem ? `<span class="pill s-${esc(sem)}">${label(SEMAPHORE, sem)}</span>` : "No aplica"],
    ])}

    <h2>Indicadores</h2>
    <div class="kpis">
      ${progressKpi(data.progress.accumulated, "Avance real")}
      ${data.progress.expected === null ? kpi("N/A", "Avance esperado") : progressKpi(data.progress.expected, "Avance esperado a la fecha")}
      ${kpi(String(data.phases.filter((p) => p.status === "COMPLETED").length) + ` / ${data.phases.length}`, "Fases completadas")}
    </div>

    ${textSection("Resumen ejecutivo", data.aiSummary)}

    ${data.semaphore.reasons.length ? `<h2>Situación del proyecto</h2><ul>${data.semaphore.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}

    <h2>Fases del proyecto</h2>
    ${
      data.phases.length
        ? `<table class="grid"><tr><th>Fase</th><th style="width:12%">Peso</th><th style="width:18%">Estado</th></tr>${data.phases
            .map((p) => `<tr><td>${esc(p.name)}</td><td>${p.percent}%</td><td>${label(PHASE_STATUS, p.status)}</td></tr>`)
            .join("")}</table>`
        : `<div class="empty">El proyecto no tiene fases definidas.</div>`
    }

    ${
      data.financial
        ? `<h2>Información financiera</h2><table class="grid"><tr><th>Monto cotizado</th><th>Monto cerrado</th><th>Anticipo recibido</th></tr>
           <tr><td>${money(data.financial.quotedAmount)}</td><td>${money(data.financial.closedAmount)}</td><td>${money(data.financial.advanceReceived)}</td></tr></table>`
        : ""
    }

    <h2>Evidencia fotográfica reciente</h2>
    ${
      data.totalPhotos > data.photos.length
        ? `<div class="muted" style="margin-bottom:6px;font-size:9.5px">Se muestran las ${data.photos.length} fotografías más recientes de un total de ${data.totalPhotos} registradas en el proyecto.</div>`
        : ""
    }
    ${photoGrid(data.photos, "Aún no hay fotografías en los reportes enviados de este proyecto.")}
  `;
  return shell({ kind: "Reporte ejecutivo", subtitle: `${data.project.name} (${data.project.code})`, meta: [data.periodLabel] }, body);
}

// ---------------------------------------------------------------------------
// Historial de avances
// ---------------------------------------------------------------------------

export function historicalReportTemplate(data: {
  project: { name: string; code: string; client: string };
  periodLabel: string;
  reports: { date: string; technician: string; dailyProgress: number; accumulatedProgress: number; activities: string; photos: number }[];
}): string {
  const body = `
    <h2>Datos del proyecto</h2>
    ${infoTable([
      ["Proyecto", esc(data.project.name)],
      ["Código", esc(data.project.code)],
      ["Cliente", esc(data.project.client)],
      ["Periodo", esc(data.periodLabel)],
    ])}
    <h2>Reportes del periodo (${data.reports.length})</h2>
    ${
      data.reports.length
        ? `<table class="grid"><tr><th style="width:11%">Fecha</th><th style="width:17%">Técnico</th><th style="width:8%">Día</th><th style="width:10%">Acumulado</th><th>Actividades</th><th style="width:7%">Fotos</th></tr>
          ${data.reports
            .map(
              (r) =>
                `<tr><td>${esc(r.date)}</td><td>${esc(r.technician)}</td><td>${r.dailyProgress}%</td><td>${r.accumulatedProgress}%</td><td style="white-space:pre-wrap">${esc(r.activities)}</td><td>${r.photos}</td></tr>`
            )
            .join("")}</table>`
        : `<div class="empty">No hay reportes enviados en este periodo.</div>`
    }
  `;
  return shell({ kind: "Historial de avances", subtitle: `${data.project.name} (${data.project.code})`, meta: [data.periodLabel] }, body);
}
