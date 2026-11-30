import fs from "node:fs";
import path from "node:path";
import { env } from "../../config/env";

const BRAND_GREEN = "#588226";
const BRAND_GREEN_LIGHT = "#f4f9ec";

const LOGO_DATA_URI = (() => {
  try {
    const buffer = fs.readFileSync(path.join(__dirname, "../../assets/logo.jpg"));
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
})();

function shell(title: string, bodyHtml: string, cta?: { text: string; url: string }): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
        <tr>
          <td style="background:${BRAND_GREEN};padding:18px 24px;">
            <table role="presentation" width="100%"><tr>
              <td style="vertical-align:middle;">
                ${LOGO_DATA_URI ? `<img src="${LOGO_DATA_URI}" alt="${env.appName}" height="32" style="vertical-align:middle;border-radius:4px;background:#fff;padding:2px;" />` : ""}
                <span style="color:#ffffff;font-size:16px;font-weight:600;vertical-align:middle;margin-left:10px;">${env.appName}</span>
              </td>
            </tr></table>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 28px 8px 28px;color:#0f172a;font-size:14px;line-height:1.55;">
            ${bodyHtml}
          </td>
        </tr>
        ${
          cta
            ? `<tr><td style="padding:8px 28px 28px 28px;">
                <a href="${cta.url}" style="display:inline-block;background:${BRAND_GREEN};color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 20px;border-radius:8px;">${cta.text}</a>
              </td></tr>`
            : `<tr><td style="height:16px;"></td></tr>`
        }
        <tr>
          <td style="background:${BRAND_GREEN_LIGHT};padding:14px 28px;color:#64748b;font-size:11px;">
            Este es un mensaje automático de ${env.appName}. Por favor no respondas a este correo.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function projectLink(projectId: string): string {
  return `${env.appUrl}/proyectos/${projectId}`;
}

export function dailyAdminAlertEmail(params: {
  recipientName: string;
  missingReports: { projectId: string; projectName: string; projectCode: string; technicianName: string }[];
  redProjects: { projectId: string; projectName: string; projectCode: string; reasons: string[] }[];
}): { subject: string; html: string } {
  const parts: string[] = [`<p>Hola ${esc(params.recipientName)},</p>`, `<p>Este es el resumen de alertas del día:</p>`];

  if (params.redProjects.length) {
    parts.push(`<h3 style="color:#b91c1c;font-size:14px;margin:18px 0 8px;">🔴 Proyectos en estado crítico (${params.redProjects.length})</h3>`);
    parts.push(`<ul style="padding-left:18px;margin:0;">`);
    for (const p of params.redProjects) {
      parts.push(
        `<li style="margin-bottom:10px;"><a href="${projectLink(p.projectId)}" style="color:${BRAND_GREEN};font-weight:600;text-decoration:none;">${esc(p.projectName)}</a> (${esc(p.projectCode)})<br/><span style="color:#64748b;font-size:12px;">${esc(p.reasons.join(" "))}</span></li>`
      );
    }
    parts.push(`</ul>`);
  }

  if (params.missingReports.length) {
    parts.push(`<h3 style="color:#b45309;font-size:14px;margin:18px 0 8px;">⚠️ Proyectos sin reporte de hoy (${params.missingReports.length})</h3>`);
    parts.push(`<ul style="padding-left:18px;margin:0;">`);
    for (const m of params.missingReports) {
      parts.push(
        `<li style="margin-bottom:6px;"><a href="${projectLink(m.projectId)}" style="color:${BRAND_GREEN};font-weight:600;text-decoration:none;">${esc(m.projectName)}</a> (${esc(m.projectCode)}) — técnico responsable: ${esc(m.technicianName)}</li>`
      );
    }
    parts.push(`</ul>`);
  }

  parts.push(`<p style="margin-top:20px;">Puedes revisar el detalle completo en el dashboard.</p>`);

  const count = params.missingReports.length + params.redProjects.length;
  return {
    subject: `${count} alerta(s) pendientes en ${env.appName}`,
    html: shell("Alertas diarias", parts.join(""), { text: "Ver dashboard", url: `${env.appUrl}/dashboard` }),
  };
}

export function technicianReminderEmail(params: { technicianName: string; projectName: string; projectCode: string; projectId: string }): {
  subject: string;
  html: string;
} {
  const body = `
    <p>Hola ${esc(params.technicianName)},</p>
    <p>Notamos que aún no has enviado tu reporte de avance de hoy para el proyecto <b>${esc(params.projectName)}</b> (${esc(params.projectCode)}).</p>
    <p>Recuerda registrar tu avance del día antes de finalizar la jornada: horario efectivo de trabajo, actividades realizadas, avance y objetivo para mañana.</p>
  `;
  return {
    subject: `Recordatorio: reporte pendiente de ${params.projectName}`,
    html: shell("Recordatorio de reporte diario", body, { text: "Registrar avance ahora", url: `${env.appUrl}/mis-proyectos/${params.projectId}/avance` }),
  };
}

const ROLE_LABELS: Record<string, string> = { ADMIN: "Administrador", MANAGER: "Gerencial", TECHNICIAN: "Técnico" };

export function welcomeEmail(params: { name: string; email: string; role: string }): { subject: string; html: string } {
  const body = `
    <p>Hola ${esc(params.name)},</p>
    <p>Se creó tu acceso a ${env.appName} con el rol <b>${ROLE_LABELS[params.role] ?? esc(params.role)}</b>.</p>
    <p>Para ingresar abre el enlace de abajo y escribe tu correo <b>${esc(params.email)}</b>. Recibirás un código de verificación
    en ese mismo correo; no necesitas contraseña.</p>
  `;
  return {
    subject: `Acceso a ${env.appName}`,
    html: shell("Acceso a la plataforma", body, { text: "Ingresar", url: env.appUrl }),
  };
}

export function clientReportEmail(params: {
  contactName: string;
  projectName: string;
  clientName: string;
  periodLabel: string;
  summaryText: string;
}): { subject: string; html: string } {
  const body = `
    <p>Estimado(a) ${esc(params.contactName)},</p>
    <p>Adjunto encontrará el reporte de avance del proyecto <b>${esc(params.projectName)}</b> correspondiente a: <b>${esc(params.periodLabel)}</b>.</p>
    <div style="background:#f8fafc;border-left:4px solid ${BRAND_GREEN};padding:14px 16px;margin:16px 0;white-space:pre-wrap;font-size:13px;color:#1f2937;">${escapeHtml(
      params.summaryText
    )}</div>
    <p>Quedamos atentos a cualquier consulta sobre el contenido de este reporte.</p>
    <p>Saludos cordiales,<br/>${env.appName}</p>
  `;
  return {
    subject: `Reporte de avance — ${params.projectName} (${params.periodLabel})`,
    html: shell("Reporte de avance de proyecto", body),
  };
}

function escapeHtml(text: string): string {
  return esc(text).replace(/\n/g, "<br/>");
}

/** Escapa texto ingresado por usuarios (nombres, proyectos, motivos) antes de insertarlo en HTML. */
function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
