import cron from "node-cron";
import { logger } from "../lib/logger";
import { getMissingReportsToday } from "../modules/dashboard/dashboard.service";
import { sendEmail } from "../modules/email/email.service";
import { technicianReminderEmail } from "../modules/email/email.templates";
import { prisma } from "../lib/prisma";
import { isPendingEmail } from "../modules/users/users.service";

export async function runTechnicianRemindersOnce(): Promise<{ remindersSent: number }> {
  const missing = await getMissingReportsToday();
  if (missing.length === 0) {
    logger.info("Recordatorio de técnicos: todos los responsables ya reportaron.");
    return { remindersSent: 0 };
  }

  let sent = 0;
  for (const item of missing) {
    const technician = await prisma.user.findUnique({ where: { id: item.technicianId }, select: { email: true, active: true, deletedAt: true } });
    if (!technician || !technician.active || technician.deletedAt || isPendingEmail(technician.email)) continue;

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
 * Corre todos los días a las 17:30: recuerda por correo a cada técnico
 * responsable que aún no ha enviado su reporte diario. Debe ejecutarse ANTES
 * de la verificación de las 19:00 que penaliza el reporte faltante (antes se
 * enviaba a las 20:00, cuando la penalización ya estaba aplicada).
 */
export function scheduleTechnicianReminders() {
  cron.schedule("30 17 * * *", async () => {
    try {
      await runTechnicianRemindersOnce();
    } catch (err) {
      logger.error("Error en el job de recordatorios a técnicos", { error: (err as Error).message });
    }
  });
}
