import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./dashboard.service";
import * as projectsService from "../projects/projects.service";
import { projectFiltersSchema } from "../projects/projects.validators";

export const summary = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await service.getSummary());
});

export const board = asyncHandler(async (req: Request, res: Response) => {
  const filters = projectFiltersSchema.parse(req.query);
  res.json({ projects: await projectsService.listProjects(req.user!, filters) });
});

export const missingReports = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ missing: await service.getMissingReportsToday() });
});

export const activity = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ activity: await service.getRecentActivity() });
});

export const analytics = asyncHandler(async (req: Request, res: Response) => {
  const days = req.query.days ? Math.min(Math.max(Number(req.query.days), 7), 90) : 14;
  res.json(await service.getAnalytics(days));
});
