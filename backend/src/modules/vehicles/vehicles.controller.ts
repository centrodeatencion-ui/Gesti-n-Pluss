import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./vehicles.service";
import { recordAudit } from "../audit/audit.service";
import { createVehicleSchema, updateVehicleSchema, assignVehicleSchema } from "./vehicles.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  const includeArchived = req.query.includeArchived === "true";
  res.json({ vehicles: await service.listVehicles(includeArchived) });
});

export const summary = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await service.getSummary());
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createVehicleSchema.parse(req.body);
  const vehicle = await service.createVehicle(body);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_VEHICLE", resourceType: "Vehicle", resourceId: vehicle.id, ipAddress: req.ip });
  res.status(201).json({ vehicle });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateVehicleSchema.parse(req.body);
  const vehicle = await service.updateVehicle(req.params.id, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_VEHICLE", resourceType: "Vehicle", resourceId: vehicle.id, ipAddress: req.ip, metadata: body as any });
  res.json({ vehicle });
});

export const archive = asyncHandler(async (req: Request, res: Response) => {
  const vehicle = await service.archiveVehicle(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "ARCHIVE_VEHICLE", resourceType: "Vehicle", resourceId: vehicle.id, ipAddress: req.ip });
  res.json({ vehicle });
});

export const unarchive = asyncHandler(async (req: Request, res: Response) => {
  const vehicle = await service.unarchiveVehicle(req.params.id);
  await recordAudit({ userId: req.user!.sub, action: "UNARCHIVE_VEHICLE", resourceType: "Vehicle", resourceId: vehicle.id, ipAddress: req.ip });
  res.json({ vehicle });
});

export const history = asyncHandler(async (req: Request, res: Response) => {
  res.json({ history: await service.listAssignmentHistory(req.params.id) });
});

export const assign = asyncHandler(async (req: Request, res: Response) => {
  const body = assignVehicleSchema.parse(req.body);
  const assignment = await service.assignVehicle(req.params.id, body.userId, req.user!.sub, body.notes);
  await recordAudit({ userId: req.user!.sub, action: "ASSIGN_VEHICLE", resourceType: "Vehicle", resourceId: req.params.id, ipAddress: req.ip, metadata: body });
  res.status(201).json({ assignment });
});

export const unassign = asyncHandler(async (req: Request, res: Response) => {
  await service.unassignVehicle(req.params.id, req.params.assignmentId, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "UNASSIGN_VEHICLE", resourceType: "Vehicle", resourceId: req.params.id, ipAddress: req.ip });
  res.json({ ok: true });
});
