import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { dispatchEvent } from "../notifications/notifications.service";
import type { z } from "zod";
import type { createPhaseTemplateSchema, createPhaseSchema, updatePhaseSchema } from "./phases.validators";

type CreateTemplateInput = z.infer<typeof createPhaseTemplateSchema>;
type CreatePhaseInput = z.infer<typeof createPhaseSchema>;
type UpdatePhaseInput = z.infer<typeof updatePhaseSchema>;

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Avance del proyecto a partir de las fases (tareas) completadas: la suma de los pesos de las fases
 * marcadas como completadas. "raise" solo sube el avance (nunca borra avance reportado a mano);
 * "lower" se usa al desmarcar una fase y descuenta su peso sin bajar de lo que suman las completadas.
 * Un proyecto finalizado no se toca (queda en 100 %).
 */
export async function syncProgressFromPhases(projectId: string, mode: "raise" | "lower", db: Db = prisma, removedPercent = 0) {
  const project = await db.project.findUnique({ where: { id: projectId }, select: { status: true, accumulatedProgressPercent: true } });
  if (!project || project.status === "FINISHED") return;
  const phases = await db.projectPhase.findMany({ where: { projectId }, select: { percent: true, status: true } });
  const total = phases.reduce((s, ph) => s + Number(ph.percent), 0);
  if (total <= 0) return;
  const done = Math.min(100, phases.filter((ph) => ph.status === "COMPLETED").reduce((s, ph) => s + Number(ph.percent), 0));
  const current = Number(project.accumulatedProgressPercent);
  const next = mode === "raise" ? Math.max(current, done) : Math.min(current, Math.max(done, current - removedPercent));
  if (Math.abs(next - current) > 0.001) {
    await db.project.update({ where: { id: projectId }, data: { accumulatedProgressPercent: Math.round(next * 100) / 100 } });
  }
}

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
  await assertProjectExists(projectId);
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

/** La suma de los porcentajes de las fases de un proyecto no puede superar el 100 %. */
async function assertPercentBudget(projectId: string, newPercent: number, excludePhaseId?: string) {
  const agg = await prisma.projectPhase.aggregate({
    where: { projectId, id: excludePhaseId ? { not: excludePhaseId } : undefined },
    _sum: { percent: true },
  });
  const others = Number(agg._sum.percent ?? 0);
  if (others + newPercent > 100.0001) {
    throw HttpError.badRequest(`La suma de porcentajes de las fases superaría el 100 % (las demás fases ya suman ${others} %).`);
  }
}

async function assertProjectExists(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { deletedAt: true } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const completedSum = (phases: { percent: unknown; status: string }[]) =>
  phases.filter((p) => p.status === "COMPLETED").reduce((s, p) => s + Number(p.percent), 0);

/** Tras cambiar pesos, el avance sube o baja según cambió la suma de las fases completadas. */
async function syncAfterWeightChange(projectId: string, doneBefore: number, db: Db = prisma) {
  const phases = await db.projectPhase.findMany({ where: { projectId }, select: { percent: true, status: true } });
  const delta = completedSum(phases) - doneBefore;
  if (delta > 0.001) await syncProgressFromPhases(projectId, "raise", db);
  else if (delta < -0.001) await syncProgressFromPhases(projectId, "lower", db, -delta);
}

export async function createPhase(projectId: string, input: CreatePhaseInput) {
  await assertProjectExists(projectId);
  const data = {
    projectId,
    name: input.name,
    description: input.description,
    order: input.order,
    percent: input.percent,
    responsibleUserId: input.responsibleUserId,
    estimatedDate: input.estimatedDate,
  };
  if (!input.rebalance) {
    await assertPercentBudget(projectId, input.percent);
    return prisma.projectPhase.create({ data });
  }

  // Deja espacio para la nueva fase reduciendo las demás en proporción a su peso.
  return prisma.$transaction(async (tx) => {
    const others = await tx.projectPhase.findMany({ where: { projectId }, orderBy: { order: "asc" } });
    const doneBefore = completedSum(others);
    const sum = others.reduce((s, p) => s + Number(p.percent), 0);
    const room = 100 - input.percent;
    if (sum > room + 0.0001 && sum > 0) {
      const scaled = others.map((p) => ({ id: p.id, percent: round2((Number(p.percent) * room) / sum) }));
      // Corrige el redondeo en la fase de mayor peso para que la suma quede exacta.
      const diff = round2(room - scaled.reduce((s, p) => s + p.percent, 0));
      if (diff !== 0) {
        const biggest = scaled.reduce((a, b) => (b.percent > a.percent ? b : a));
        biggest.percent = Math.max(0, round2(biggest.percent + diff));
      }
      for (const p of scaled) await tx.projectPhase.update({ where: { id: p.id }, data: { percent: p.percent } });
    }
    const created = await tx.projectPhase.create({ data });
    await syncAfterWeightChange(projectId, doneBefore, tx);
    return created;
  });
}

/** Cambia los porcentajes de varias fases en una sola operación; la suma total no puede pasar del 100 %. */
export async function setPercents(projectId: string, percents: { id: string; percent: number }[]) {
  await assertProjectExists(projectId);
  return prisma.$transaction(async (tx) => {
    const phases = await tx.projectPhase.findMany({ where: { projectId } });
    const byId = new Map(percents.map((p) => [p.id, p.percent]));
    for (const id of byId.keys()) {
      if (!phases.some((p) => p.id === id)) throw HttpError.notFound("Fase no encontrada.");
    }
    const total = phases.reduce((s, p) => s + (byId.get(p.id) ?? Number(p.percent)), 0);
    if (total > 100.0001) {
      throw HttpError.badRequest(`Los porcentajes suman ${round2(total)} %: no pueden pasar del 100 %.`);
    }
    const doneBefore = completedSum(phases);
    for (const [id, percent] of byId) await tx.projectPhase.update({ where: { id }, data: { percent } });
    await syncAfterWeightChange(projectId, doneBefore, tx);
    return tx.projectPhase.findMany({ where: { projectId }, orderBy: { order: "asc" } });
  });
}

export async function updatePhase(projectId: string, phaseId: string, input: UpdatePhaseInput) {
  const phase = await prisma.projectPhase.findUnique({ where: { id: phaseId } });
  if (!phase || phase.projectId !== projectId) throw HttpError.notFound("Fase no encontrada.");
  if (input.percent !== undefined) await assertPercentBudget(projectId, input.percent, phaseId);
  const doneBefore = input.percent !== undefined && phase.status === "COMPLETED" && !input.status
    ? completedSum(await prisma.projectPhase.findMany({ where: { projectId }, select: { percent: true, status: true } }))
    : null;

  // Fecha real: se fija al completar; si la fase deja de estar completada, se limpia.
  let actualDate = input.actualDate;
  if (actualDate === undefined && input.status) {
    if (input.status === "COMPLETED" && phase.status !== "COMPLETED") actualDate = new Date();
    else if (input.status !== "COMPLETED" && phase.status === "COMPLETED") actualDate = null;
  }

  const updated = await prisma.projectPhase.update({
    where: { id: phaseId },
    data: { ...input, actualDate },
  });

  if (input.status === "COMPLETED" && phase.status !== "COMPLETED") {
    await syncProgressFromPhases(projectId, "raise");
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
    await dispatchEvent({ key: "PHASE_COMPLETED", projectName: project.name, projectId, phaseName: updated.name });
  } else if (input.status && input.status !== "COMPLETED" && phase.status === "COMPLETED") {
    await syncProgressFromPhases(projectId, "lower", prisma, Number(phase.percent));
  } else if (doneBefore !== null) {
    await syncAfterWeightChange(projectId, doneBefore);
  }

  return updated;
}

export async function deletePhase(projectId: string, phaseId: string) {
  const phase = await prisma.projectPhase.findUnique({ where: { id: phaseId } });
  if (!phase || phase.projectId !== projectId) throw HttpError.notFound("Fase no encontrada.");
  await prisma.projectPhase.delete({ where: { id: phaseId } });
  // Si la fase estaba completada, su peso deja de contar en el avance.
  if (phase.status === "COMPLETED") await syncProgressFromPhases(projectId, "lower", prisma, Number(phase.percent));
}
