import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { dispatchEvent } from "../notifications/notifications.service";

export async function listAssignments(projectId: string) {
  return prisma.projectAssignment.findMany({
    where: { projectId },
    include: { user: { select: { id: true, name: true, email: true, phone: true, role: true } } },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
  });
}

export async function assignTechnician(
  projectId: string,
  targetUserId: string,
  role: "RESPONSIBLE" | "SUPPORT",
  assignedById: string
) {
  const [project, targetUser] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.user.findUnique({ where: { id: targetUserId } }),
  ]);

  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  if (!targetUser || !targetUser.active) throw HttpError.notFound("Técnico no encontrado o inactivo.");
  if (targetUser.role !== "TECHNICIAN") throw HttpError.badRequest("Solo se pueden asignar usuarios con rol Técnico.");

  const existingActiveSame = await prisma.projectAssignment.findFirst({
    where: { projectId, userId: targetUserId, role, active: true },
  });
  if (existingActiveSame) throw HttpError.conflict("El técnico ya tiene ese rol activo en el proyecto.");

  if (role === "SUPPORT") {
    const isResponsible = await prisma.projectAssignment.findFirst({
      where: { projectId, userId: targetUserId, role: "RESPONSIBLE", active: true },
    });
    if (isResponsible) throw HttpError.conflict("El técnico ya es el responsable del proyecto; no puede ser también de apoyo.");
  }

  const assignment = await prisma.$transaction(async (tx) => {
    if (role === "RESPONSIBLE") {
      // Sale el responsable anterior y, si el nuevo responsable estaba como apoyo, deja de estarlo.
      const toClose = await tx.projectAssignment.findMany({
        where: {
          projectId,
          active: true,
          OR: [{ role: "RESPONSIBLE" }, { role: "SUPPORT", userId: targetUserId }],
        },
      });
      for (const current of toClose) {
        await tx.projectAssignment.update({
          where: { id: current.id },
          data: { active: false, endDate: new Date(), unassignedById: assignedById },
        });
      }
    }

    return tx.projectAssignment.create({
      data: { projectId, userId: targetUserId, role, assignedById },
      include: { user: { select: { name: true } } },
    });
  });

  await dispatchEvent({
    key: "ASSIGNMENT_CHANGED",
    projectName: project.name,
    projectId,
    technicianName: assignment.user.name,
    role,
    action: "ASIGNADO",
  });

  return assignment;
}

export async function unassignTechnician(projectId: string, assignmentId: string, unassignedById: string) {
  const assignment = await prisma.projectAssignment.findUnique({
    where: { id: assignmentId },
    include: { user: { select: { name: true } }, project: { select: { name: true } } },
  });
  if (!assignment || assignment.projectId !== projectId) throw HttpError.notFound("Asignación no encontrada.");
  if (!assignment.active) throw HttpError.badRequest("La asignación ya está inactiva.");

  await prisma.projectAssignment.update({
    where: { id: assignmentId },
    data: { active: false, endDate: new Date(), unassignedById },
  });

  await dispatchEvent({
    key: "ASSIGNMENT_CHANGED",
    projectName: assignment.project.name,
    projectId,
    technicianName: assignment.user.name,
    role: assignment.role,
    action: "DESASIGNADO",
  });
}
