import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/httpError";
import * as service from "./settings.service";
import { recordAudit } from "../audit/audit.service";
import { prisma } from "../../lib/prisma";

const setSettingSchema = z.object({
  value: z.any(),
  description: z.string().optional(),
});

export const list = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ settings: await service.listSettings() });
});

// Las claves que usa la lógica del sistema se validan: un valor con forma incorrecta
// (p. ej. working_days que no sea lista) rompía el cálculo del semáforo en todos los listados.
const KNOWN_SETTING_SCHEMAS: Record<string, z.ZodTypeAny> = {
  working_days: z.array(z.number().int().min(0).max(6)).max(7),
  semaphore_thresholds: z
    .object({
      progressGapYellow: z.number().nonnegative(),
      progressGapRed: z.number().nonnegative(),
      openObstaclesYellow: z.number().int().nonnegative(),
      openObstaclesRed: z.number().int().nonnegative(),
      missingReportDaysYellow: z.number().int().nonnegative(),
      missingReportDaysRed: z.number().int().nonnegative(),
      delayedPhasesYellow: z.number().int().nonnegative(),
      delayedPhasesRed: z.number().int().nonnegative(),
    })
    .partial(),
};

export const set = asyncHandler(async (req: Request, res: Response) => {
  const body = setSettingSchema.parse(req.body);
  const schema = KNOWN_SETTING_SCHEMAS[req.params.key];
  const value = schema ? schema.parse(body.value) : body.value;
  const setting = await service.setSetting(req.params.key, value, body.description, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_SETTING", resourceType: "SystemSetting", resourceId: req.params.key, ipAddress: req.ip, metadata: { value: body.value } });
  res.json({ setting });
});

const createHolidaySchema = z.object({ date: z.coerce.date(), description: z.string().optional() });

export const listHolidays = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ holidays: await prisma.holiday.findMany({ orderBy: { date: "asc" } }) });
});

export const createHoliday = asyncHandler(async (req: Request, res: Response) => {
  const body = createHolidaySchema.parse(req.body);
  const holiday = await prisma.holiday.create({ data: body });
  await recordAudit({ userId: req.user!.sub, action: "CREATE_HOLIDAY", resourceType: "Holiday", resourceId: holiday.id, ipAddress: req.ip });
  res.status(201).json({ holiday });
});

export const deleteHoliday = asyncHandler(async (req: Request, res: Response) => {
  await prisma.holiday.delete({ where: { id: req.params.id } });
  await recordAudit({ userId: req.user!.sub, action: "DELETE_HOLIDAY", resourceType: "Holiday", resourceId: req.params.id, ipAddress: req.ip });
  res.json({ ok: true });
});
