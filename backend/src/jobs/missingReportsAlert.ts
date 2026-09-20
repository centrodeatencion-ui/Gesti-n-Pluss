import cron from "node-cron";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";
import { getMissingReportsToday } from "../modules/dashboard/dashboard.service";
import { dispatchEvent } from "../modules/notifications/notifications.service";
import { monthKeyOf, SCORE_WEIGHTS } from "../utils/scoring";

/**
 * Corre todos los días a las 19:00 (hora del servidor): detecta proyectos
 * activos sin reporte del técnico responsable y notifica + penaliza puntos.
 */
export function scheduleMissingReportsAlert() {
  cron.schedule("0 19 * * *", async () => {
    try {
      const missing = await getMissingReportsToday();
      for (const item of missing) {
        await dispatchEvent({
          key: "PROJECT_MISSING_REPORT",
          projectName: item.projectName,
          technicianName: item.technicianName,
          projectId: item.projectId,
        });
        await prisma.technicianScoreEvent.create({
          data: {
            userId: item.technicianId,
            projectId: item.projectId,
            points: SCORE_WEIGHTS.MISSING_REPORT_PENALTY,
            reason: `Sin reporte diario en ${item.projectName} (${item.projectCode}).`,
            monthKey: monthKeyOf(new Date()),
          },
        });
      }
      logger.info(`Verificación de reportes faltantes completada: ${missing.length} alerta(s).`);
    } catch (err) {
      logger.error("Error en el job de reportes faltantes", { error: (err as Error).message });
    }
  });
}
