import cron from "node-cron";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";
import { getMissingReportsToday } from "../modules/dashboard/dashboard.service";
import { getProjectSemaphore, loadSemaphoreContext } from "../modules/projects/runtime.service";
import { sendEmail } from "../modules/email/email.service";
import { dailyAdminAlertEmail } from "../modules/email/email.templates";

async function getRedProjects() {
  const activeProjects = await prisma.project.findMany({
    where: { deletedAt: null, status: "ACTIVE" },
    select: { id: true, name: true, code: true },
  });

  const redProjects: { projectId: string; projectName: string; projectCode: string; reasons: string[] }[] = [];
  const semaphoreContext = await loadSemaphoreContext();
  for (const project of activeProjects) {
    const semaphore = await getProjectSemaphore(project.id, semaphoreContext);
    if (semaphore.color === "RED") {
      redProjects.push({ projectId: project.id, projectName: project.name, projectCode: project.code, reasons: semaphore.reasons });
    }
  }
  return redProjects;
}

export async function runDailyAdminAlertsOnce(): Promise<{ staffNotified: number; missing: number; red: number }> {
  const [missing, redProjects] = await Promise.all([getMissingReportsToday(), getRedProjects()]);
  if (missing.length === 0 && redProjects.length === 0) {
    logger.info("Alertas diarias: sin novedades, no se envían correos.");
    return { staffNotified: 0, missing: 0, red: 0 };
  }

  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "MANAGER"] }, active: true, deletedAt: null },
    select: { id: true, name: true, email: true },
  });

  for (const user of staff) {
    const { subject, html } = dailyAdminAlertEmail({ recipientName: user.name, missingReports: missing, redProjects });
    await sendEmail({ to: user.email, subject, html });
  }

  logger.info(`Alertas diarias enviadas a ${staff.length} administrador(es)/gerencial(es).`, {
    missing: missing.length,
    red: redProjects.length,
  });
  return { staffNotified: staff.length, missing: missing.length, red: redProjects.length };
}

/**
 * Corre todos los días a las 19:00: envía un correo de alertas diarias
 * (reportes pendientes + proyectos en rojo) a administradores y gerenciales.
 */
export function scheduleDailyAdminAlerts() {
  cron.schedule("0 19 * * *", async () => {
    try {
      await runDailyAdminAlertsOnce();
    } catch (err) {
      logger.error("Error en el job de alertas diarias", { error: (err as Error).message });
    }
  });
}
