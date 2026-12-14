import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./phases.service";
import { assertProjectAccess } from "../projects/access";
import { recordAudit } from "../audit/audit.service";
import { createPhaseSchema, updatePhaseSchema, applyTemplateSchema, setPercentsSchema } from "./phases.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  res.json({ phases: await service.listProjectPhases(req.params.id) });
});

export const applyTemplate = asyncHandler(async (req: Request, res: Response) => {
  const body = applyTemplateSchema.parse(req.body);
  const phases = await service.applyTemplate(req.params.id, body.templateId);
  await recordAudit({ userId: req.user!.sub, action: "APPLY_PHASE_TEMPLATE", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: body });
  res.status(201).json({ phases });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createPhaseSchema.parse(req.body);
  const phase = await service.createPhase(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_PHASE", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip });
  res.status(201).json({ phase });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updatePhaseSchema.parse(req.body);
  const phase = await service.updatePhase(req.params.id, req.params.phaseId, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_PHASE", resourceType: "ProjectPhase", resourceId: phase.id, ipAddress: req.ip, metadata: body as any });
  res.json({ phase });
});

export const setPercents = asyncHandler(async (req: Request, res: Response) => {
  const body = setPercentsSchema.parse(req.body);
  const phases = await service.setPercents(req.params.id, body.percents);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_PHASE_PERCENTS", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: body as any });
  res.json({ phases });
});

export const remove =asyncHandler(async (req: Request, res: Response) => {
  await service.deletePhase(req.params.id, req.params.phaseId);
  await recordAudit({ userId: req.user!.sub, action: "DELETE_PHASE", resourceType: "ProjectPhase", resourceId: req.params.phaseId, ipAddress: req.ip });
  res.json({ ok: true });
});
