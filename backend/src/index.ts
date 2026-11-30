import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { scheduleMissingReportsAlert } from "./jobs/missingReportsAlert";
import { scheduleDailyAdminAlerts } from "./jobs/dailyAdminAlerts";
import { scheduleTechnicianReminders } from "./jobs/technicianReminders";
import { scheduleOdooSync } from "./jobs/odooSync";

async function ensureInitialAdmin() {
  const anyUser = await prisma.user.findFirst();
  if (anyUser) return;

  // Sin contraseña: el acceso se autentica con Cloudflare Access usando este correo.
  await prisma.user.create({
    data: {
      email: env.adminEmail.toLowerCase(),
      name: env.adminName,
      role: "ADMIN",
      passwordHash: "",
      mustChangePassword: false,
    },
  });
  logger.info(`Administrador inicial creado: ${env.adminEmail} (acceso vía Cloudflare Access).`);
}

async function main() {
  await ensureInitialAdmin();

  const app = createApp();
  const server = app.listen(env.port, env.host, () => {
    logger.info(`${env.appName} backend escuchando en ${env.host}:${env.port} (${env.nodeEnv}).`);
  });

  scheduleMissingReportsAlert();
  scheduleDailyAdminAlerts();
  scheduleTechnicianReminders();
  scheduleOdooSync();

  // Cierre ordenado: deja terminar las peticiones en curso y libera las conexiones a Postgres.
  const shutdown = (signal: string) => {
    logger.info(`Recibido ${signal}; cerrando el servidor.`);
    server.close(() => {
      prisma.$disconnect().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error("Error fatal al iniciar la aplicación", { error: err?.message ?? err });
  process.exit(1);
});
