import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { dispatchEvent } from "../notifications/notifications.service";
import type { z } from "zod";
import type { createPhaseTemplateSchema, createPhaseSchema, updatePhaseSchema } from "./phases.validators";

type CreateTemplateInput = z.infer<typeof createPhaseTemplateSchema>;
type CreatePhaseInput = z.infer<typeof createPhaseSchema>;
type UpdatePhaseInput = z.infer<typeof updatePhaseSchema>;

export async function listTemplates() {
  return prisma.phaseTemplate.findMany({
    where: { active: true },
    include: { items: { orderBy: { order: "asc" } }, projectType: true },
    orderBy: { name: "asc" },
  });
}

export async function createTemplate(input: CreateTemplateInput) {
  return prisma.phaseTemplate.create({
    data: {
      name: input.name,
      projectTypeId: input.projectTypeId,
      description: input.description,
      items: { create: input.items },
    },
    include: { items: true },
  });
}

export async function listProjectPhases(projectId: string) {
  return prisma.projectPhase.findMany({
    where: { projectId },
    include: { responsible: { select: { id: true, name: true } } },
    orderBy: { order: "asc" },
  });
}

export async function applyTemplate(projectId: string, templateId: string) {
  const template = await prisma.phaseTemplate.findUnique({ where: { id: templateId }, include: { items: true } });
  if (!template) throw HttpError.notFound("Plantilla de fases no encontrada.");

  const existingCount = await prisma.projectPhase.count({ where: { projectId } });
  if (existingCount > 0) {
    throw HttpError.conflict("El proyecto ya tiene fases. Elimine o complete las actuales antes de aplicar otra plantilla.");
  }

  return prisma.$transaction(
    template.items.map((item) =>
      prisma.projectPhase.create({
        data: {
          projectId,
          name: item.name,
          description: item.description,
          order: item.order,
          percent: item.defaultPercent,
          status: "PENDING",
        },
      })
    )
  );
}

export async function createPhase(projectId: string, input: CreatePhaseInput) {
  return prisma.projectPhase.create({
    data: {
      projectId,
      name: input.name,
      description: input.description,
      order: input.order,
      percent: input.percent,
      responsibleUserId: input.responsibleUserId,
      estimatedDate: input.estimatedDate,
    },
  });
}

export async function updatePhase(projectId: string, phaseId: string, input: UpdatePhaseInput) {
  const phase = await prisma.projectPhase.findUnique({ where: { id: phaseId } });
  if (!phase || phase.projectId !== projectId) throw HttpError.notFound("Fase no encontrada.");

  const updated = await prisma.projectPhase.update({
    where: { id: phaseId },
    data: {
      ...input,
      actualDate: input.status === "COMPLETED" && !input.actualDate ? new Date() : input.actualDate,
    },
  });

  if (input.status === "COMPLETED" && phase.status !== "COMPLETED") {
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
    await dispatchEvent({ key: "PHASE_COMPLETED", projectName: project.name, projectId, phaseName: updated.name });
  }

  return updated;
}

export async function deletePhase(projectId: string, phaseId: string) {
  const phase = await prisma.projectPhase.findUnique({ where: { id: phaseId } });
  if (!phase || phase.projectId !== projectId) throw HttpError.notFound("Fase no encontrada.");
  await prisma.projectPhase.delete({ where: { id: phaseId } });
}
