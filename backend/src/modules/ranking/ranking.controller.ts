import { Request, Response } from "express";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./ranking.service";

export const myScore = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.getMyScore(req.user!.sub));
});

export const myEvents = asyncHandler(async (req: Request, res: Response) => {
  res.json({ events: await service.getMyScoreEvents(req.user!.sub, req.query.month as string | undefined) });
});

export const monthly = asyncHandler(async (req: Request, res: Response) => {
  res.json({ ranking: await service.getMonthlyRanking(req.query.month as string | undefined) });
});
