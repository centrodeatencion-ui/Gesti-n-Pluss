import cron from "node-cron";
import { logger } from "../lib/logger";
import { getMissingReportsToday } from "../modules/dashboard/dashboard.service";
import { sendEmail } from "../modules/email/email.service";
import { technicianReminderEmail } from "../modules/email/email.templates";
import { prisma } from "../lib/prisma";

export async function runTechnicianRemindersOnce(): Promise<{ remindersSent: number }> {
  const missing = await getMissingReportsToday();
  if (missing.length === 0) {
    logger.info("Recordatorio de técnicos: todos los responsables ya reportaron.");
    return { remindersSent: 0 };
  }

  let sent = 0;
  for (const item of missing) {
    const technician = await prisma.user.findUnique({ where: { id: item.technicianId }, select: { email: true, active: true } });
    if (!technician || !technician.active) continue;

    const { subject, html } = technicianReminderEmail({
      technicianName: item.technicianName,
      projectName: item.projectName,
      projectCode: item.projectCode,
      projectId: item.projectId,
    });
    await sendEmail({ to: technician.email, subject, html });
    sent += 1;
  }

  logger.info(`Recordatorios de reporte enviados a ${sent} técnico(s).`);
  return { remindersSent: sent };
}

/**
 * Corre todos los días a las 20:00: recuerda por correo a cada técnico
 * responsable que aún no ha enviado su reporte diario.
 */
export function scheduleTechnicianReminders() {
  cron.schedule("0 20 * * *", async () => {
    try {
      await runTechnicianRemindersOnce();
    } catch (err) {
      logger.error("Error en el job de recordatorios a técnicos", { error: (err as Error).message });
    }
  });
}
