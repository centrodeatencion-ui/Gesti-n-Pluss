import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { isCurrentlyAssigned } from "../projects/access";
import { dispatchEvent } from "../notifications/notifications.service";
import type { z } from "zod";
import type { createObstacleSchema, updateObstacleSchema } from "./obstacles.validators";

type CreateObstacleInput = z.infer<typeof createObstacleSchema>;
type UpdateObstacleInput = z.infer<typeof updateObstacleSchema>;

export async function listByProject(projectId: string, status?: string) {
  return prisma.obstacle.findMany({
    where: { projectId, status: status ? (status as any) : undefined },
    include: { technician: { select: { name: true } }, resolvedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function listOpenAcrossProjects() {
  return prisma.obstacle.findMany({
    where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
    include: {
      technician: { select: { name: true } },
      project: { select: { id: true, name: true, code: true } },
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
  });
}

export async function createObstacle(projectId: string, technicianId: string, input: CreateObstacleInput) {
  const assigned = await isCurrentlyAssigned(technicianId, projectId);
  if (!assigned) throw HttpError.forbidden("No está asignado actualmente a este proyecto.");

  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  const technician = await prisma.user.findUniqueOrThrow({ where: { id: technicianId } });

  const obstacle = await prisma.obstacle.create({
    data: { projectId, technicianId, ...input },
  });

  await dispatchEvent({
    key: "SUPPORT_REQUESTED",
    projectName: project.name,
    technicianName: technician.name,
    projectId,
    description: input.description,
    priority: input.priority,
  });

  return obstacle;
}

export async function updateObstacle(projectId: string, obstacleId: string, input: UpdateObstacleInput, resolvedById: string) {
  const obstacle = await prisma.obstacle.findUnique({ where: { id: obstacleId } });
  if (!obstacle || obstacle.projectId !== projectId) throw HttpError.notFound("Obstáculo no encontrado.");

  return prisma.obstacle.update({
    where: { id: obstacleId },
    data: {
      ...input,
      resolvedById: input.status === "RESOLVED" || input.status === "CLOSED" ? resolvedById : obstacle.resolvedById,
      resolvedAt: input.status === "RESOLVED" || input.status === "CLOSED" ? new Date() : obstacle.resolvedAt,
    },
  });
}
