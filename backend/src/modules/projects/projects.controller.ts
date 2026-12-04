import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../../utils/httpError";
import * as service from "./projects.service";
import * as assignmentsService from "./assignments.service";
import { recordAudit } from "../audit/audit.service";
import { projectProcess } from "../deliveryActs/process.service";
import {
  createProjectSchema,
  updateProjectSchema,
  updateFinancialSchema,
  changeStatusSchema,
  pauseProjectSchema,
  assignTechnicianSchema,
  projectFiltersSchema,
} from "./projects.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const filters = projectFiltersSchema.parse(req.query);
  const projects = await service.listProjects(req.user!, filters);
  res.json({ projects });
});

export const get = asyncHandler(async (req: Request, res: Response) => {
  const project = await service.getProjectDetail(req.user!, req.params.id);
  res.json({ project });
});

/** Paso y avance del proceso Starlink del proyecto (null si no es Starlink). */
export const processStatus = asyncHandler(async (req: Request, res: Response) => {
  await service.getProjectDetail(req.user!, req.params.id); // valida acceso al proyecto
  res.json({ process: await projectProcess(req.params.id) });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createProjectSchema.parse(req.body);
  const project = await service.createProject(body, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_PROJECT", resourceType: "Project", resourceId: project.id, ipAddress: req.ip });
  res.status(201).json({ project });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateProjectSchema.parse(req.body);
  const project = await service.updateProject(req.params.id, body, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_PROJECT", resourceType: "Project", resourceId: project.id, ipAddress: req.ip, metadata: body as any });
  res.json({ project });
});

export const updateFinancial = asyncHandler(async (req: Request, res: Response) => {
  const body = updateFinancialSchema.parse(req.body);
  const financial = await service.upsertFinancial(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_PROJECT_FINANCIAL", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip });
  res.json({ financial });
});

export const changeStatus = asyncHandler(async (req: Request, res: Response) => {
  const body = changeStatusSchema.parse(req.body);
  const project = await service.changeStatus(req.params.id, body.status, body.comment, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "CHANGE_PROJECT_STATUS", resourceType: "Project", resourceId: project.id, ipAddress: req.ip, metadata: body });
  res.json({ project });
});

export const pause = asyncHandler(async (req: Request, res: Response) => {
  const body = pauseProjectSchema.parse(req.body);
  await service.pauseProject(req.params.id, body, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "PAUSE_PROJECT", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: body as any });
  res.json({ ok: true });
});

export const resume = asyncHandler(async (req: Request, res: Response) => {
  await service.resumeProject(req.params.id, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "RESUME_PROJECT", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip });
  res.json({ ok: true });
});

export const archive = asyncHandler(async (req: Request, res: Response) => {
  const project = await service.archiveProject(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "ARCHIVE_PROJECT", resourceType: "Project", resourceId: project.id, ipAddress: req.ip });
  res.json({ project });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const { confirmName } = z.object({ confirmName: z.string().min(1, "Escriba el nombre del proyecto para confirmar.") }).parse(req.body ?? {});
  const project = await service.deleteProject(req.params.id, confirmName);
  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE_PROJECT",
    resourceType: "Project",
    resourceId: project.id,
    ipAddress: req.ip,
    metadata: { code: project.code, name: project.name, status: project.status },
  });
  res.status(204).end();
});

export const unarchive = asyncHandler(async (req: Request, res: Response) => {
  const project = await service.unarchiveProject(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "UNARCHIVE_PROJECT", resourceType: "Project", resourceId: project.id, ipAddress: req.ip });
  res.json({ project });
});

export const history = asyncHandler(async (req: Request, res: Response) => {
  await service.getProjectDetail(req.user!, req.params.id); // enforce access
  res.json(await service.getProjectHistory(req.params.id));
});

export const listAssignments = asyncHandler(async (req: Request, res: Response) => {
  await service.getProjectDetail(req.user!, req.params.id);
  res.json({ assignments: await assignmentsService.listAssignments(req.params.id) });
});

export const assign = asyncHandler(async (req: Request, res: Response) => {
  const body = assignTechnicianSchema.parse(req.body);
  const assignment = await assignmentsService.assignTechnician(req.params.id, body.userId, body.role, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "ASSIGN_TECHNICIAN", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: body });
  res.status(201).json({ assignment });
});

export const unassign = asyncHandler(async (req: Request, res: Response) => {
  await assignmentsService.unassignTechnician(req.params.id, req.params.assignmentId, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "REMOVE_TECHNICIAN", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip });
  res.json({ ok: true });
});
