import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { AccessTokenPayload } from "../../utils/jwt";
import { assertProjectAccess, accessibleProjectIdsForUser } from "./access";
import { getProjectSemaphore } from "./runtime.service";
import { dispatchEvent } from "../notifications/notifications.service";
import type { z } from "zod";
import type {
  createProjectSchema,
  updateProjectSchema,
  updateFinancialSchema,
  pauseProjectSchema,
  projectFiltersSchema,
} from "./projects.validators";

type CreateProjectInput = z.infer<typeof createProjectSchema>;
type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
type UpdateFinancialInput = z.infer<typeof updateFinancialSchema>;
type PauseProjectInput = z.infer<typeof pauseProjectSchema>;
type ProjectFilters = z.infer<typeof projectFiltersSchema>;

async function generateProjectCode(projectTypeId: string): Promise<string> {
  const type = await prisma.projectType.findUniqueOrThrow({ where: { id: projectTypeId } });
  const year = new Date().getFullYear();
  const count = await prisma.project.count({
    where: { projectTypeId, createdAt: { gte: new Date(`${year}-01-01`) } },
  });
  const seq = String(count + 1).padStart(3, "0");
  return `${type.code}-${year}-${seq}`;
}

export async function createProject(input: CreateProjectInput, createdById: string) {
  const code = await generateProjectCode(input.projectTypeId);

  const project = await prisma.project.create({
    data: {
      code,
      name: input.name,
      clientId: input.clientId,
      primaryContactId: input.primaryContactId,
      projectTypeId: input.projectTypeId,
      locationAddress: input.locationAddress,
      locationLat: input.locationLat,
      locationLng: input.locationLng,
      objective: input.objective,
      description: input.description,
      scope: input.scope,
      notes: input.notes,
      estimatedStartDate: input.estimatedStartDate,
      estimatedEndDate: input.estimatedEndDate,
      status: "DRAFT",
      createdById,
      financial: input.financial
        ? {
            create: {
              quotationNumber: input.financial.quotationNumber,
              quotedAmount: input.financial.quotedAmount,
              closedAmount: input.financial.closedAmount,
              advanceReceived: input.financial.advanceReceived,
              currency: input.financial.currency ?? "GTQ",
              financialStatus: input.financial.financialStatus,
              notes: input.financial.notes,
            },
          }
        : undefined,
      statusHistory: { create: { newStatus: "DRAFT", userId: createdById, comment: "Creación del proyecto." } },
    },
    include: { client: true, projectType: true, financial: true },
  });

  return project;
}

const PROJECT_INCLUDE = {
  client: { include: { contacts: true } },
  primaryContact: true,
  projectType: true,
  financial: true,
  assignments: { where: { active: true }, include: { user: { select: { id: true, name: true, email: true, phone: true } } } },
} satisfies Prisma.ProjectInclude;

function stripFinancialsIfNeeded<T extends { financial?: unknown }>(project: T, role: AccessTokenPayload["role"]): T {
  if (role === "TECHNICIAN") {
    return { ...project, financial: undefined };
  }
  return project;
}

export async function getProjectDetail(user: AccessTokenPayload, projectId: string) {
  await assertProjectAccess(user, projectId);

  // No se filtra por deletedAt: un proyecto archivado sigue siendo consultable
  // por quienes ya tenían acceso (solo se oculta de los listados activos).
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: PROJECT_INCLUDE });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");

  const semaphore = await getProjectSemaphore(projectId);

  return { ...stripFinancialsIfNeeded(project, user.role), semaphore };
}

export async function listProjects(user: AccessTokenPayload, filters: ProjectFilters) {
  const where: Prisma.ProjectWhereInput = {
    deletedAt: filters.includeArchived ? undefined : null,
    clientId: filters.clientId,
    primaryContactId: filters.contactId,
    projectTypeId: filters.projectTypeId,
    status: filters.status ? (filters.status as any) : undefined,
    OR: filters.q
      ? [
          { name: { contains: filters.q, mode: "insensitive" } },
          { code: { contains: filters.q, mode: "insensitive" } },
          { client: { name: { contains: filters.q, mode: "insensitive" } } },
        ]
      : undefined,
  };

  if (filters.technicianId) {
    where.assignments = { some: { userId: filters.technicianId, active: true } };
  }

  if (user.role === "TECHNICIAN") {
    const ids = await accessibleProjectIdsForUser(user.sub);
    where.id = { in: ids };
  }

  const projects = await prisma.project.findMany({ where, include: PROJECT_INCLUDE, orderBy: { updatedAt: "desc" } });

  const withSemaphore = await Promise.all(
    projects.map(async (p) => ({
      ...stripFinancialsIfNeeded(p, user.role),
      semaphore: await getProjectSemaphore(p.id),
    }))
  );

  if (filters.semaphore) {
    return withSemaphore.filter((p) => p.semaphore.color === filters.semaphore);
  }
  if (filters.minProgress !== undefined) {
    return withSemaphore.filter((p) => Number(p.accumulatedProgressPercent) >= filters.minProgress!);
  }
  if (filters.maxProgress !== undefined) {
    return withSemaphore.filter((p) => Number(p.accumulatedProgressPercent) <= filters.maxProgress!);
  }

  return withSemaphore;
}

export async function updateProject(id: string, input: UpdateProjectInput, userId: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");

  return prisma.project.update({ where: { id }, data: input, include: PROJECT_INCLUDE });
}

export async function upsertFinancial(id: string, input: UpdateFinancialInput) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");

  return prisma.projectFinancial.upsert({
    where: { projectId: id },
    create: { projectId: id, currency: "GTQ", ...input },
    update: input,
  });
}

export async function changeStatus(id: string, newStatus: string, comment: string | undefined, userId: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  if (project.status === "PAUSED") {
    throw HttpError.badRequest("El proyecto está pausado. Reactívelo antes de cambiar su estado.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.project.update({
      where: { id },
      data: {
        status: newStatus as any,
        actualStartDate: newStatus === "ACTIVE" && !project.actualStartDate ? new Date() : undefined,
        actualEndDate: newStatus === "FINISHED" ? new Date() : undefined,
      },
    });
    await tx.projectStatusHistory.create({
      data: { projectId: id, previousStatus: project.status, newStatus: newStatus as any, userId, comment },
    });
    return u;
  });

  return updated;
}

export async function pauseProject(id: string, input: PauseProjectInput, userId: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  if (project.status === "PAUSED") throw HttpError.badRequest("El proyecto ya está pausado.");
  if (project.status === "FINISHED" || project.status === "CANCELLED") {
    throw HttpError.badRequest("No se puede pausar un proyecto finalizado o cancelado.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id }, data: { status: "PAUSED" } });
    await tx.projectStatusHistory.create({
      data: { projectId: id, previousStatus: project.status, newStatus: "PAUSED", userId, comment: input.reason },
    });
    await tx.projectPause.create({
      data: {
        projectId: id,
        reason: input.reason,
        startDate: input.startDate,
        expectedResumeDate: input.expectedResumeDate,
        comment: input.comment,
        createdById: userId,
      },
    });
  });

  await dispatchEvent({ key: "PROJECT_PAUSED", projectName: project.name, projectId: id, reason: input.reason });
}

export async function resumeProject(id: string, userId: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
  if (project.status !== "PAUSED") throw HttpError.badRequest("El proyecto no está pausado.");

  const openPause = await prisma.projectPause.findFirst({
    where: { projectId: id, actualResumeDate: null },
    orderBy: { createdAt: "desc" },
  });

  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id }, data: { status: "ACTIVE" } });
    await tx.projectStatusHistory.create({
      data: { projectId: id, previousStatus: "PAUSED", newStatus: "ACTIVE", userId, comment: "Proyecto reactivado." },
    });
    if (openPause) {
      await tx.projectPause.update({ where: { id: openPause.id }, data: { actualResumeDate: new Date(), resumedById: userId } });
    }
  });

  await dispatchEvent({ key: "PROJECT_RESUMED", projectName: project.name, projectId: id });
}

export async function archiveProject(id: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");
  if (project.deletedAt) throw HttpError.badRequest("El proyecto ya está archivado.");
  return prisma.project.update({ where: { id }, data: { deletedAt: new Date() }, include: PROJECT_INCLUDE });
}

export async function unarchiveProject(id: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw HttpError.notFound("Proyecto no encontrado.");
  if (!project.deletedAt) throw HttpError.badRequest("El proyecto no está archivado.");
  return prisma.project.update({ where: { id }, data: { deletedAt: null }, include: PROJECT_INCLUDE });
}

export async function getProjectHistory(projectId: string) {
  const [statusHistory, pauses, assignmentHistory] = await Promise.all([
    prisma.projectStatusHistory.findMany({ where: { projectId }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.projectPause.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    prisma.projectAssignment.findMany({
      where: { projectId },
      include: { user: { select: { name: true } }, assignedBy: { select: { name: true } }, unassignedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return { statusHistory, pauses, assignmentHistory };
}
