import fs from "node:fs";
import path from "node:path";
import { env } from "../../config/env";

const BRAND_GREEN = "#588226";

const LOGO_DATA_URI = (() => {
  try {
    const buffer = fs.readFileSync(path.join(__dirname, "../../assets/logo.jpg"));
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
})();

const BASE_STYLES = `
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #1f2937; font-size: 12px; }
  h1 { font-size: 20px; margin-bottom: 2px; color: #0f172a; }
  h2 { font-size: 15px; margin-top: 22px; margin-bottom: 6px; color: #0f172a; border-bottom: 2px solid ${BRAND_GREEN}; padding-bottom: 4px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid ${BRAND_GREEN}; padding-bottom: 10px; margin-bottom: 14px; }
  .header-brand { display: flex; align-items: center; gap: 10px; }
  .header-brand img { height: 36px; width: auto; object-fit: contain; }
  .meta { color: #475569; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; font-size: 11px; vertical-align: top; }
  th { background: #f1f5f9; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 600; }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-yellow { background: #fef9c3; color: #854d0e; }
  .badge-red { background: #fee2e2; color: #991b1b; }
  .photos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .photos img { width: 140px; height: 105px; object-fit: cover; border-radius: 4px; border: 1px solid #e2e8f0; }
  .summary-box { background: #f8fafc; border-left: 4px solid ${BRAND_GREEN}; padding: 10px 14px; white-space: pre-wrap; }
  .footer { margin-top: 24px; font-size: 9px; color: #94a3b8; text-align: center; }
`;

function shell(title: string, body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE_STYLES}</style></head><body>
  <div class="header">
    <div class="header-brand">
      ${LOGO_DATA_URI ? `<img src="${LOGO_DATA_URI}" alt="${env.appName}" />` : ""}
      <div>
        <h1>${env.appName}</h1>
        <div class="meta">${title}</div>
      </div>
    </div>
    <div class="meta">Generado: ${new Date().toLocaleString("es-GT")}</div>
  </div>
  ${body}
  <div class="footer">Documento generado automáticamente por ${env.appName}. Uso interno.</div>
  </body></html>`;
}

export function dailyReportTemplate(data: {
  project: { name: string; code: string; client: string };
  report: {
    reportDate: string;
    technician: string;
    workStartAt: string;
    workEndAt: string;
    dailyProgressPercent: number;
    accumulatedProgressPercent: number;
    activities: string;
    notes?: string | null;
    nextDayObjective?: string | null;
  };
  obstacles: { description: string; priority: string; status: string }[];
  photos: { url: string; description?: string | null; category: string }[];
}): string {
  const body = `
    <h2>Reporte diario — ${data.report.reportDate}</h2>
    <table>
      <tr><th>Proyecto</th><td>${data.project.name} (${data.project.code})</td><th>Cliente</th><td>${data.project.client}</td></tr>
      <tr><th>Técnico</th><td>${data.report.technician}</td><th>Horario efectivo</th><td>${data.report.workStartAt} – ${data.report.workEndAt}</td></tr>
      <tr><th>Avance del día</th><td>${data.report.dailyProgressPercent}%</td><th>Avance acumulado</th><td>${data.report.accumulatedProgressPercent}%</td></tr>
    </table>
    <h2>Actividades realizadas</h2>
    <p>${data.report.activities}</p>
    ${data.report.notes ? `<h2>Notas</h2><p>${data.report.notes}</p>` : ""}
    ${data.obstacles.length ? `<h2>Obstáculos / solicitudes de apoyo</h2><table><tr><th>Descripción</th><th>Prioridad</th><th>Estado</th></tr>${data.obstacles.map((o) => `<tr><td>${o.description}</td><td>${o.priority}</td><td>${o.status}</td></tr>`).join("")}</table>` : ""}
    ${data.report.nextDayObjective ? `<h2>Objetivo del siguiente día</h2><p>${data.report.nextDayObjective}</p>` : ""}
    ${data.photos.length ? `<h2>Evidencia fotográfica</h2><div class="photos">${data.photos.map((p) => `<div><img src="${p.url}"/><div class="meta">${p.category}${p.description ? " — " + p.description : ""}</div></div>`).join("")}</div>` : ""}
  `;
  return shell(`Reporte diario — ${data.project.name}`, body);
}

export function executiveReportTemplate(data: {
  project: { name: string; code: string; client: string; status: string };
  semaphore: { color: string | null; reasons: string[] };
  progress: { accumulated: number; expected: number | null };
  phases: { name: string; status: string; percent: number }[];
  financial?: { quotedAmount?: number | null; closedAmount?: number | null; advanceReceived?: number | null; currency?: string | null } | null;
  aiSummary: string;
  periodLabel: string;
}): string {
  const badgeClass = data.semaphore.color === "RED" ? "badge-red" : data.semaphore.color === "YELLOW" ? "badge-yellow" : "badge-green";
  const body = `
    <h2>Resumen ejecutivo — ${data.periodLabel}</h2>
    <table>
      <tr><th>Proyecto</th><td>${data.project.name} (${data.project.code})</td><th>Cliente</th><td>${data.project.client}</td></tr>
      <tr><th>Estado</th><td>${data.project.status}</td><th>Semáforo</th><td><span class="badge ${badgeClass}">${data.semaphore.color ?? "N/A"}</span></td></tr>
      <tr><th>Avance real</th><td>${data.progress.accumulated}%</td><th>Avance esperado</th><td>${data.progress.expected ?? "N/A"}%</td></tr>
    </table>
    <h2>Resumen generado</h2>
    <div class="summary-box">${data.aiSummary}</div>
    <h2>Razones del semáforo</h2>
    <ul>${data.semaphore.reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
    <h2>Fases del proyecto</h2>
    <table><tr><th>Fase</th><th>% </th><th>Estado</th></tr>${data.phases.map((p) => `<tr><td>${p.name}</td><td>${p.percent}%</td><td>${p.status}</td></tr>`).join("")}</table>
    ${data.financial ? `<h2>Información financiera</h2><table><tr><th>Monto cotizado</th><td>${data.financial.quotedAmount ?? "-"} ${data.financial.currency ?? ""}</td></tr><tr><th>Monto cerrado</th><td>${data.financial.closedAmount ?? "-"} ${data.financial.currency ?? ""}</td></tr><tr><th>Anticipo recibido</th><td>${data.financial.advanceReceived ?? "-"} ${data.financial.currency ?? ""}</td></tr></table>` : ""}
  `;
  return shell(`Reporte ejecutivo — ${data.project.name}`, body);
}

export function historicalReportTemplate(data: {
  project: { name: string; code: string; client: string };
  periodLabel: string;
  reports: { date: string; technician: string; dailyProgress: number; accumulatedProgress: number; activities: string }[];
}): string {
  const body = `
    <h2>Historial de avances — ${data.periodLabel}</h2>
    <table>
      <tr><th>Fecha</th><th>Técnico</th><th>Avance del día</th><th>Avance acumulado</th><th>Actividades</th></tr>
      ${data.reports.map((r) => `<tr><td>${r.date}</td><td>${r.technician}</td><td>${r.dailyProgress}%</td><td>${r.accumulatedProgress}%</td><td>${r.activities}</td></tr>`).join("")}
    </table>
  `;
  return shell(`Historial de avances — ${data.project.name} (${data.project.code})`, body);
}
