import { prisma } from "../../lib/prisma";
import { monthKeyOf } from "../../utils/scoring";

export async function getMyScore(userId: string) {
  const currentMonth = monthKeyOf(new Date());

  const [totalAgg, monthAgg, reportsCount] = await Promise.all([
    prisma.technicianScoreEvent.aggregate({ where: { userId }, _sum: { points: true } }),
    prisma.technicianScoreEvent.aggregate({ where: { userId, monthKey: currentMonth }, _sum: { points: true } }),
    prisma.dailyReport.count({ where: { technicianId: userId, status: { in: ["SUBMITTED", "VALIDATED"] } } }),
  ]);

  return {
    totalPoints: totalAgg._sum.points ?? 0,
    monthPoints: monthAgg._sum.points ?? 0,
    monthKey: currentMonth,
    totalReports: reportsCount,
  };
}

export async function getMyScoreEvents(userId: string, monthKey?: string) {
  return prisma.technicianScoreEvent.findMany({
    where: { userId, monthKey },
    include: { project: { select: { name: true, code: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function getMonthlyRanking(monthKey: string = monthKeyOf(new Date())) {
  const grouped = await prisma.technicianScoreEvent.groupBy({
    by: ["userId"],
    where: { monthKey },
    _sum: { points: true },
    orderBy: { _sum: { points: "desc" } },
  });

  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((g) => g.userId) } },
    select: { id: true, name: true, email: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  return grouped.map((g, index) => ({
    rank: index + 1,
    userId: g.userId,
    name: userMap.get(g.userId)?.name ?? "—",
    points: g._sum.points ?? 0,
  }));
}
