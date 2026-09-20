import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import { assertProjectAccess } from "../projects/access";
import * as service from "./obstacles.service";
import { recordAudit } from "../audit/audit.service";
import { createObstacleSchema, updateObstacleSchema } from "./obstacles.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  res.json({ obstacles: await service.listByProject(req.params.id, req.query.status as string | undefined) });
});

export const listOpen = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ obstacles: await service.listOpenAcrossProjects() });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createObstacleSchema.parse(req.body);
  const obstacle = await service.createObstacle(req.params.id, req.user!.sub, body);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_OBSTACLE", resourceType: "Obstacle", resourceId: obstacle.id, ipAddress: req.ip });
  res.status(201).json({ obstacle });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const body = updateObstacleSchema.parse(req.body);
  const obstacle = await service.updateObstacle(req.params.id, req.params.obstacleId, body, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_OBSTACLE", resourceType: "Obstacle", resourceId: obstacle.id, ipAddress: req.ip, metadata: body });
  res.json({ obstacle });
});
