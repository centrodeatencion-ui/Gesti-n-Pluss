import cron from "node-cron";
import { logger } from "../lib/logger";
import { odooConfigured } from "../modules/odoo/odoo.client";
import { syncLinked } from "../modules/odoo/odoo.service";

/**
 * Refresca cada hora (de 6:00 a 20:00, hora de Guatemala) monto y estado de los presupuestos de
 * Odoo vinculados a proyectos. Si Odoo no responde, solo se registra en el log: el resto de la
 * aplicación no se ve afectado.
 */
export function scheduleOdooSync() {
  if (!odooConfigured()) {
    logger.info("Integración con Odoo desactivada (ODOO_ENABLED=false o faltan ODOO_DB/ODOO_API_KEY).");
    return;
  }
  cron.schedule(
    "15 6-20 * * *",
    async () => {
      try {
        const r = await syncLinked();
        if (r.updated || r.missing.length) logger.info("Sincronización con Odoo", r);
      } catch (err: any) {
        logger.error("Falló la sincronización con Odoo", { error: err?.message });
      }
    },
    { timezone: "America/Guatemala" }
  );
}
