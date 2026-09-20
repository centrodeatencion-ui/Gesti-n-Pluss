import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { AccessTokenPayload } from "../../utils/jwt";

/**
 * Verifica que el usuario tenga acceso al proyecto.
 * - ADMIN y MANAGER: acceso total.
 * - TECHNICIAN: solo si tiene (o tuvo) una asignación en el proyecto,
 *   como responsable o como apoyo. Esto permite que un técnico que releva
 *   a otro consulte el historial completo, pero un técnico nunca puede
 *   ver un proyecto ajeno cambiando el ID en la URL (control anti-IDOR).
 */
export async function assertProjectAccess(user: AccessTokenPayload, projectId: string): Promise<void> {
  if (user.role === "ADMIN" || user.role === "MANAGER") return;

  const assignment = await prisma.projectAssignment.findFirst({
    where: { projectId, userId: user.sub },
    select: { id: true },
  });

  if (!assignment) {
    throw HttpError.forbidden("No tiene acceso a este proyecto.");
  }
}

export async function isCurrentlyAssigned(userId: string, projectId: string): Promise<boolean> {
  const assignment = await prisma.projectAssignment.findFirst({
    where: { projectId, userId, active: true },
    select: { id: true },
  });
  return !!assignment;
}

export async function accessibleProjectIdsForUser(userId: string): Promise<string[]> {
  const assignments = await prisma.projectAssignment.findMany({
    where: { userId },
    select: { projectId: true },
    distinct: ["projectId"],
  });
  return assignments.map((a) => a.projectId);
}
