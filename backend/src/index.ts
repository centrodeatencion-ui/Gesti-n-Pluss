import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { hashPassword } from "./utils/password";
import { scheduleMissingReportsAlert } from "./jobs/missingReportsAlert";
import { scheduleDailyAdminAlerts } from "./jobs/dailyAdminAlerts";
import { scheduleTechnicianReminders } from "./jobs/technicianReminders";

async function ensureInitialAdmin() {
  const anyUser = await prisma.user.findFirst();
  if (anyUser) return;

  if (!env.adminInitialPassword) {
    logger.warn("No existen usuarios y ADMIN_INITIAL_PASSWORD no está configurado. No se creó administrador inicial.");
    return;
  }

  const passwordHash = await hashPassword(env.adminInitialPassword);
  await prisma.user.create({
    data: {
      email: env.adminEmail.toLowerCase(),
      name: env.adminName,
      role: "ADMIN",
      passwordHash,
      mustChangePassword: true,
    },
  });
  logger.info(`Administrador inicial creado: ${env.adminEmail}. Debe cambiar la contraseña en el primer inicio de sesión.`);
}

async function main() {
  await ensureInitialAdmin();

  const app = createApp();
  app.listen(env.port, () => {
    logger.info(`${env.appName} backend escuchando en el puerto ${env.port} (${env.nodeEnv}).`);
  });

  scheduleMissingReportsAlert();
  scheduleDailyAdminAlerts();
  scheduleTechnicianReminders();
}

main().catch((err) => {
  logger.error("Error fatal al iniciar la aplicación", { error: err?.message ?? err });
  process.exit(1);
});
