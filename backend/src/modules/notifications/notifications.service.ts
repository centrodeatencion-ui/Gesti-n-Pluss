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

function renderTelegramText(event: NotificationEvent): string {
  switch (event.key) {
    case "REPORT_SUBMITTED":
      return `✅ <b>${event.technicianName}</b> envió el reporte diario de <b>${event.projectName}</b> (avance acumulado ${event.progress}%).`;
    case "SUPPORT_REQUESTED":
      return `🚨 Solicitud de apoyo en <b>${event.projectName}</b>\nTécnico: ${event.technicianName}\nPrioridad: ${event.priority}\n${event.description}`;
    case "PROJECT_MISSING_REPORT":
      return `⚠️ <b>${event.projectName}</b> no tiene reporte del técnico ${event.technicianName} correspondiente al día de hoy.`;
    case "PROJECT_PAUSED":
      return `⏸️ Proyecto <b>${event.projectName}</b> fue pausado. Motivo: ${event.reason}`;
    case "PROJECT_RESUMED":
      return `▶️ Proyecto <b>${event.projectName}</b> fue reactivado.`;
    case "PHASE_COMPLETED":
      return `🏁 Fase "${event.phaseName}" completada en <b>${event.projectName}</b>.`;
    case "ASSIGNMENT_CHANGED":
      return `👷 ${event.technicianName} fue ${event.action} como técnico ${event.role === "RESPONSIBLE" ? "responsable" : "de apoyo"} en <b>${event.projectName}</b>.`;
  }
}

/**
 * Envía la notificación a Telegram y crea notificaciones internas para los
 * usuarios relevantes (administradores y gerenciales). El correo se dispara
 * puntualmente desde los módulos que lo requieren (ver email.service).
 */
export async function dispatchEvent(event: NotificationEvent) {
  const text = renderTelegramText(event);
  await sendTelegramMessage(text);

  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "MANAGER"] }, active: true },
    select: { id: true },
  });

  const relatedProjectId = "projectId" in event ? event.projectId : undefined;

  await prisma.notification.createMany({
    data: staff.map((u) => ({
      userId: u.id,
      type: event.key,
      title: titleFor(event.key),
      message: text.replace(/<[^>]+>/g, ""),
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
