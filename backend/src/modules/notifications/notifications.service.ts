import { prisma } from "../../lib/prisma";
import { sendTelegramMessage } from "../telegram/telegram.service";
import { sendEmail } from "../email/email.service";

export type NotificationEvent =
  | { key: "REPORT_SUBMITTED"; projectName: string; technicianName: string; projectId: string; progress: number }
  | { key: "SUPPORT_REQUESTED"; projectName: string; technicianName: string; projectId: string; description: string; priority: string }
  | { key: "PROJECT_MISSING_REPORT"; projectName: string; technicianName: string; projectId: string }
  | { key: "PROJECT_PAUSED"; projectName: string; projectId: string; reason: string }
  | { key: "PROJECT_RESUMED"; projectName: string; projectId: string }
  | { key: "PHASE_COMPLETED"; projectName: string; projectId: string; phaseName: string }
  | { key: "ASSIGNMENT_CHANGED"; projectName: string; projectId: string; technicianName: string; role: string; action: "ASIGNADO" | "DESASIGNADO" };

type Format = { b: (s: string) => string; t: (s: string) => string };

// Telegram (parse_mode HTML) rechaza el mensaje completo si el texto libre trae "<" o "&" sin escapar.
const TELEGRAM_FORMAT: Format = {
  b: (s) => `<b>${escapeTelegramHtml(s)}</b>`,
  t: escapeTelegramHtml,
};
const PLAIN_FORMAT: Format = { b: (s) => s, t: (s) => s };

function escapeTelegramHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderText(event: NotificationEvent, { b, t }: Format): string {
  switch (event.key) {
    case "REPORT_SUBMITTED":
      return `✅ ${b(event.technicianName)} envió el reporte diario de ${b(event.projectName)} (avance acumulado ${event.progress}%).`;
    case "SUPPORT_REQUESTED":
      return `🚨 Solicitud de apoyo en ${b(event.projectName)}\nTécnico: ${t(event.technicianName)}\nPrioridad: ${t(event.priority)}\n${t(event.description)}`;
    case "PROJECT_MISSING_REPORT":
      return `⚠️ ${b(event.projectName)} no tiene reporte del técnico ${t(event.technicianName)} correspondiente al día de hoy.`;
    case "PROJECT_PAUSED":
      return `⏸️ Proyecto ${b(event.projectName)} fue pausado. Motivo: ${t(event.reason)}`;
    case "PROJECT_RESUMED":
      return `▶️ Proyecto ${b(event.projectName)} fue reactivado.`;
    case "PHASE_COMPLETED":
      return `🏁 Fase "${t(event.phaseName)}" completada en ${b(event.projectName)}.`;
    case "ASSIGNMENT_CHANGED":
      return `👷 ${t(event.technicianName)} fue ${event.action} como técnico ${event.role === "RESPONSIBLE" ? "responsable" : "de apoyo"} en ${b(event.projectName)}.`;
  }
}

/**
 * Envía la notificación a Telegram y crea notificaciones internas para los
 * usuarios relevantes (administradores y gerenciales). El correo se dispara
 * puntualmente desde los módulos que lo requieren (ver email.service).
 */
export async function dispatchEvent(event: NotificationEvent) {
  await sendTelegramMessage(renderText(event, TELEGRAM_FORMAT));

  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "MANAGER"] }, active: true, deletedAt: null },
    select: { id: true },
  });

  const relatedProjectId = "projectId" in event ? event.projectId : undefined;
  const message = renderText(event, PLAIN_FORMAT);

  await prisma.notification.createMany({
    data: staff.map((u) => ({
      userId: u.id,
      type: event.key,
      title: titleFor(event.key),
      message,
      relatedProjectId,
    })),
  });
}

function titleFor(key: NotificationEvent["key"]): string {
  const map: Record<NotificationEvent["key"], string> = {
    REPORT_SUBMITTED: "Reporte diario recibido",
    SUPPORT_REQUESTED: "Solicitud de apoyo",
    PROJECT_MISSING_REPORT: "Reporte pendiente",
    PROJECT_PAUSED: "Proyecto pausado",
    PROJECT_RESUMED: "Proyecto reactivado",
    PHASE_COMPLETED: "Fase completada",
    ASSIGNMENT_CHANGED: "Cambio de asignación",
  };
  return map[key];
}

export async function notifyUser(userId: string, title: string, message: string, relatedProjectId?: string) {
  await prisma.notification.create({
    data: { userId, type: "GENERIC", title, message, relatedProjectId },
  });
}

export { sendEmail };
