import { prisma } from "../../lib/prisma";
import { getProjectSemaphore, isWorkingDay, loadSemaphoreContext, DELIVERED_REPORT_STATUSES } from "../projects/runtime.service";
import { toBusinessDate, addBusinessDays, businessDateKey } from "../../utils/businessDate";

export async function getSummary() {
  const [total, active, paused, finished, cancelled, openObstacles, activeTechnicians] = await Promise.all([
    prisma.project.count({ where: { deletedAt: null } }),
    prisma.project.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    prisma.project.count({ where: { deletedAt: null, status: "PAUSED" } }),
    prisma.project.count({ where: { deletedAt: null, status: "FINISHED" } }),
    prisma.project.count({ where: { deletedAt: null, status: "CANCELLED" } }),
    prisma.obstacle.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] }, project: { deletedAt: null } } }),
    prisma.user.count({ where: { role: "TECHNICIAN", active: true, deletedAt: null } }),
  ]);

  const activeProjects = await prisma.project.findMany({ where: { deletedAt: null, status: "ACTIVE" }, select: { id: true, accumulatedProgressPercent: true } });

  const semaphoreContext = await loadSemaphoreContext();
  let redCount = 0;
  let yellowCount = 0;
  let progressSum = 0;
  for (const p of activeProjects) {
    const semaphore = await getProjectSemaphore(p.id, semaphoreContext);
    if (semaphore.color === "RED") redCount += 1;
    if (semaphore.color === "YELLOW") yellowCount += 1;
    progressSum += Number(p.accumulatedProgressPercent);
  }

  const missingToday = await getMissingReportsToday();

  return {
    totalProjects: total,
    activeProjects: active,
    pausedProjects: paused,
    finishedProjects: finished,
    cancelledProjects: cancelled,
    criticalProjects: redCount,
    warningProjects: yellowCount,
    openSupportRequests: openObstacles,
    averageProgress: activeProjects.length ? Math.round((progressSum / activeProjects.length) * 100) / 100 : 0,
    activeTechnicians,
    pendingReportsToday: missingToday.length,
  };
}

/**
 * Detecta proyectos activos, con técnico responsable asignado, en día laboral,
 * que no cuentan con reporte diario ENVIADO para hoy (un borrador no cuenta: antes
 * bastaba con guardar un borrador para evitar la alerta y la penalización).
 * No incluye proyectos pausados.
 */
export async function getMissingReportsToday() {
  const dateOnly = toBusinessDate(new Date());
  if (!(await isWorkingDay(dateOnly))) return [];

  const activeProjects = await prisma.project.findMany({
    where: { deletedAt: null, status: "ACTIVE" },
    include: {
      assignments: { where: { active: true, role: "RESPONSIBLE" }, include: { user: { select: { id: true, name: true } } } },
    },
  });

  const results: { projectId: string; projectName: string; projectCode: string; technicianId: string; technicianName: string }[] = [];

  for (const project of activeProjects) {
    const responsible = project.assignments[0];
    if (!responsible) continue;

    const report = await prisma.dailyReport.findUnique({
      where: {
        projectId_technicianId_reportDate: { projectId: project.id, technicianId: responsible.userId, reportDate: dateOnly },
      },
      select: { status: true },
    });

    if (!report || !(DELIVERED_REPORT_STATUSES as readonly string[]).includes(report.status)) {
      results.push({
        projectId: project.id,
        projectName: project.name,
        projectCode: project.code,
        technicianId: responsible.userId,
        technicianName: responsible.user.name,
      });
    }
  }

  return results;
}

export async function getRecentActivity(limit = 30) {
  return prisma.auditLog.findMany({
    take: limit,
    orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true } } },
  });
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Datos agregados para las gráficas del dashboard administrativo/gerencial. */
export async function getAnalytics(reportsTimelineDays = 14) {
  const [statusGroups, projects, vehicles, reportRows, scoreTotals, scoreMonth, technicians] = await Promise.all([
    prisma.project.groupBy({ by: ["status"], where: { deletedAt: null }, _count: { _all: true } }),
    prisma.project.findMany({
      where: { deletedAt: null },
      select: { id: true, status: true, accumulatedProgressPercent: true, projectType: { select: { name: true } } },
    }),
    prisma.vehicle.findMany({
      where: { deletedAt: null },
      select: { status: true, assignments: { where: { active: true }, select: { id: true } } },
    }),
    prisma.dailyReport.findMany({
      where: {
        status: { not: "DRAFT" },
        reportDate: { gte: addBusinessDays(toBusinessDate(new Date()), -(reportsTimelineDays - 1)) },
      },
      select: { reportDate: true, technicianId: true, dailyProgressPercent: true, submittedAt: true },
    }),
    prisma.technicianScoreEvent.groupBy({ by: ["userId"], _sum: { points: true } }),
    prisma.technicianScoreEvent.groupBy({ by: ["userId"], where: { monthKey: monthKeyOf(new Date()) }, _sum: { points: true } }),
    prisma.user.findMany({ where: { role: "TECHNICIAN", active: true, deletedAt: null }, select: { id: true, name: true } }),
  ]);

  // Proyectos por estado
  const projectsByStatus = statusGroups.map((g) => ({ status: g.status, count: g._count._all }));

  // Semáforo de proyectos activos
  const activeProjects = projects.filter((p) => p.status === "ACTIVE");
  const semaphoreCounts = { GREEN: 0, YELLOW: 0, RED: 0 };
  const semaphoreContext = await loadSemaphoreContext();
  for (const p of activeProjects) {
    const semaphore = await getProjectSemaphore(p.id, semaphoreContext);
    if (semaphore.color) semaphoreCounts[semaphore.color] += 1;
  }
  const semaphoreDistribution = [
    { color: "GREEN", label: "Verde", count: semaphoreCounts.GREEN },
    { color: "YELLOW", label: "Amarillo", count: semaphoreCounts.YELLOW },
    { color: "RED", label: "Rojo", count: semaphoreCounts.RED },
  ];

  // Avance promedio por tipo de proyecto
  const byType = new Map<string, { sum: number; count: number }>();
  for (const p of projects) {
    const key = p.projectType.name;
    const acc = byType.get(key) ?? { sum: 0, count: 0 };
    acc.sum += Number(p.accumulatedProgressPercent);
    acc.count += 1;
    byType.set(key, acc);
  }
  const progressByType = Array.from(byType.entries())
    .map(([type, { sum, count }]) => ({ type, avgProgress: Math.round((sum / count) * 100) / 100, count }))
    .sort((a, b) => b.count - a.count);

  // Reportes enviados por día (últimos N días, con relleno de días sin reportes)
  const dayBuckets = new Map<string, number>();
  const todayMarker = toBusinessDate(new Date());
  for (let i = reportsTimelineDays - 1; i >= 0; i--) {
    dayBuckets.set(businessDateKey(addBusinessDays(todayMarker, -i)), 0);
  }
  for (const r of reportRows) {
    // reportDate ya es un marcador de solo-fecha (medianoche UTC); se usa tal cual, sin transformar.
    const key = businessDateKey(r.reportDate);
    if (dayBuckets.has(key)) dayBuckets.set(key, (dayBuckets.get(key) ?? 0) + 1);
  }
  const reportsTimeline = Array.from(dayBuckets.entries()).map(([date, count]) => ({ date, count }));

  // Desempeño de técnicos
  const totalPointsMap = new Map(scoreTotals.map((s) => [s.userId, s._sum.points ?? 0]));
  const monthPointsMap = new Map(scoreMonth.map((s) => [s.userId, s._sum.points ?? 0]));
  const technicianPerformance = technicians.map((t) => {
    const reports = reportRows.filter((r) => r.technicianId === t.id);
    const avgDailyProgress = reports.length
      ? Math.round((reports.reduce((sum, r) => sum + Number(r.dailyProgressPercent), 0) / reports.length) * 100) / 100
      : 0;
    // Mismo criterio que la puntuación: enviado el mismo día que reporta.
    const onTime = reports.filter((r) => r.submittedAt && toBusinessDate(r.submittedAt).getTime() === r.reportDate.getTime()).length;
    const onTimeRate = reports.length ? Math.round((onTime / reports.length) * 100) : 0;
    return {
      technicianId: t.id,
      name: t.name,
      reportsCount: reports.length,
      avgDailyProgress,
      onTimeRate,
      totalPoints: totalPointsMap.get(t.id) ?? 0,
      monthPoints: monthPointsMap.get(t.id) ?? 0,
    };
  });
  technicianPerformance.sort((a, b) => b.monthPoints - a.monthPoints);

  // Utilización de vehículos
  const vehicleStatusCounts = { ACTIVE: 0, MAINTENANCE: 0, INACTIVE: 0 };
  let vehiclesAssigned = 0;
  for (const v of vehicles) {
    vehicleStatusCounts[v.status] += 1;
    if (v.status === "ACTIVE" && v.assignments.length > 0) vehiclesAssigned += 1;
  }
  const activeVehicleCount = vehicleStatusCounts.ACTIVE;
  const vehicleUtilization = {
    byStatus: [
      { status: "ACTIVE", label: "Activo", count: vehicleStatusCounts.ACTIVE },
      { status: "MAINTENANCE", label: "Mantenimiento", count: vehicleStatusCounts.MAINTENANCE },
      { status: "INACTIVE", label: "Inactivo", count: vehicleStatusCounts.INACTIVE },
    ],
    assigned: vehiclesAssigned,
    available: activeVehicleCount - vehiclesAssigned,
  };

  return {
    projectsByStatus,
    semaphoreDistribution,
    progressByType,
    reportsTimeline,
    technicianPerformance,
    vehicleUtilization,
  };
}
