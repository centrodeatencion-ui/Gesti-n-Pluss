import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const PROJECT_TYPES = [
  { code: "SIS", name: "Sistemas tecnológicos", description: "Implementaciones y soluciones de sistemas en general." },
  { code: "CCTV", name: "CCTV", description: "Circuito cerrado de televisión / videovigilancia." },
  { code: "RED", name: "Red / Networking", description: "Redes de datos, switching y wifi." },
  { code: "FIBRA", name: "Fibra óptica", description: "Tendido, fusión y certificación de fibra óptica." },
  { code: "CABL", name: "Cableado estructurado", description: "Cableado estructurado de datos y telefonía." },
  { code: "ELEC", name: "Sistema eléctrico", description: "Instalaciones y proyectos eléctricos." },
  { code: "STARLINK", name: "Internet Starlink", description: "Provisión de internet satelital Starlink." },
  { code: "MANT", name: "Mantenimiento", description: "Mantenimiento preventivo/correctivo de sistemas instalados." },
  { code: "OTRO", name: "Otro", description: "Otros proyectos no clasificados." },
];

const PHASE_TEMPLATES: Record<string, { name: string; order: number; defaultPercent: number }[]> = {
  CCTV: [
    { name: "Levantamiento", order: 1, defaultPercent: 10 },
    { name: "Diseño", order: 2, defaultPercent: 10 },
    { name: "Aprobación", order: 3, defaultPercent: 10 },
    { name: "Compra de materiales", order: 4, defaultPercent: 15 },
    { name: "Instalación", order: 5, defaultPercent: 30 },
    { name: "Configuración", order: 6, defaultPercent: 10 },
    { name: "Pruebas", order: 7, defaultPercent: 5 },
    { name: "Capacitación", order: 8, defaultPercent: 5 },
    { name: "Entrega", order: 9, defaultPercent: 5 },
  ],
  RED: [
    { name: "Levantamiento", order: 1, defaultPercent: 15 },
    { name: "Diseño", order: 2, defaultPercent: 15 },
    { name: "Materiales", order: 3, defaultPercent: 15 },
    { name: "Instalación", order: 4, defaultPercent: 30 },
    { name: "Configuración", order: 5, defaultPercent: 15 },
    { name: "Certificación", order: 6, defaultPercent: 5 },
    { name: "Entrega", order: 7, defaultPercent: 5 },
  ],
  FIBRA: [
    { name: "Levantamiento", order: 1, defaultPercent: 15 },
    { name: "Tendido", order: 2, defaultPercent: 30 },
    { name: "Fusión", order: 3, defaultPercent: 20 },
    { name: "Medición", order: 4, defaultPercent: 15 },
    { name: "Certificación", order: 5, defaultPercent: 10 },
    { name: "Documentación", order: 6, defaultPercent: 5 },
    { name: "Entrega", order: 7, defaultPercent: 5 },
  ],
};

async function main() {
  console.log("Sembrando tipos de proyecto...");
  const typeMap = new Map<string, string>();
  for (const type of PROJECT_TYPES) {
    const created = await prisma.projectType.upsert({
      where: { code: type.code },
      create: type,
      update: { name: type.name, description: type.description },
    });
    typeMap.set(type.code, created.id);
  }

  console.log("Sembrando plantillas de fases...");
  for (const [code, items] of Object.entries(PHASE_TEMPLATES)) {
    const projectTypeId = typeMap.get(code);
    const existing = await prisma.phaseTemplate.findFirst({ where: { name: `Plantilla estándar ${code}` } });
    if (!existing) {
      await prisma.phaseTemplate.create({
        data: {
          name: `Plantilla estándar ${code}`,
          projectTypeId,
          description: `Fases estándar para proyectos de tipo ${code}.`,
          items: { create: items },
        },
      });
    }
  }

  console.log("Verificando usuario administrador inicial...");
  const anyUser = await prisma.user.findFirst();
  if (!anyUser) {
    const adminEmail = (process.env.ADMIN_EMAIL ?? "centrodeatencion@plusservicegt.com").toLowerCase();
    const adminPassword = process.env.ADMIN_INITIAL_PASSWORD;
    if (!adminPassword) {
      console.warn("ADMIN_INITIAL_PASSWORD no está definido; no se creará el administrador inicial en el seed.");
    } else {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await prisma.user.create({
        data: {
          email: adminEmail,
          name: process.env.ADMIN_NAME ?? "Administrador",
          role: "ADMIN",
          passwordHash,
          mustChangePassword: true,
        },
      });
      console.log(`Administrador inicial creado: ${adminEmail}`);
    }
  }

  console.log("Sembrando configuración por defecto...");
  await prisma.systemSetting.upsert({
    where: { key: "working_days" },
    create: { key: "working_days", value: [1, 2, 3, 4, 5], description: "Días laborales (0=domingo .. 6=sábado)." },
    update: {},
  });
  await prisma.systemSetting.upsert({
    where: { key: "semaphore_thresholds" },
    create: {
      key: "semaphore_thresholds",
      value: {
        progressGapYellow: 10,
        progressGapRed: 20,
        openObstaclesYellow: 1,
        openObstaclesRed: 3,
        missingReportDaysYellow: 1,
        missingReportDaysRed: 3,
        delayedPhasesYellow: 1,
        delayedPhasesRed: 2,
      },
      description: "Umbrales configurables del semáforo de proyectos.",
    },
    update: {},
  });

  console.log("Listo.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
