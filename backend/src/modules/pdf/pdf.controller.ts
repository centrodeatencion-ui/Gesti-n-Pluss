import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { assertProjectAccess } from "../projects/access";
import { recordAudit } from "../audit/audit.service";
import * as service from "./pdf.service";
import { toBusinessDate } from "../../utils/businessDate";

function sendPdf(res: Response, buffer: Buffer, fileName: string) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.send(buffer);
}

export const dailyReport = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const buffer = await service.buildDailyReportPdf(req.params.id, req.params.reportId);
  await recordAudit({ userId: req.user!.sub, action: "GENERATE_REPORT", resourceType: "DailyReport", resourceId: req.params.reportId, ipAddress: req.ip });
  sendPdf(res, buffer, `reporte-diario-${req.params.reportId}.pdf`);
});

export const executive = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const periodLabel = (req.query.period as string) || "Resumen general";
  const useAI = req.query.ai === "true";
  const buffer = await service.buildExecutiveReportPdf(req.params.id, periodLabel, useAI);
  await recordAudit({ userId: req.user!.sub, action: "GENERATE_REPORT", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: { type: "executive", useAI } });
  sendPdf(res, buffer, `reporte-ejecutivo-${req.params.id}.pdf`);
});

export const historical = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  // from/to llegan como "YYYY-MM-DD" (medianoche UTC), igual que reportDate.
  const from = req.query.from ? new Date(req.query.from as string) : null;
  const to = req.query.to ? new Date(req.query.to as string) : toBusinessDate(new Date());
  if ((from && isNaN(from.getTime())) || isNaN(to.getTime())) throw HttpError.badRequest("Fechas inválidas.");
  if (from && from > to) throw HttpError.badRequest("La fecha inicial debe ser anterior a la fecha final.");
  const periodLabel = `${from ? service.formatBusinessDate(from) : "Desde el inicio"} — ${service.formatBusinessDate(to)}`;
  const buffer = await service.buildHistoricalReportPdf(req.params.id, from ?? new Date(0), to, periodLabel);
  await recordAudit({ userId: req.user!.sub, action: "GENERATE_REPORT", resourceType: "Project", resourceId: req.params.id, ipAddress: req.ip, metadata: { type: "historical" } });
  sendPdf(res, buffer, `historial-${req.params.id}.pdf`);
});

/** Vista previa del resumen con IA para revisión antes de generar/enviar el PDF definitivo. */
export const aiSummaryPreview = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const periodLabel = (req.query.period as string) || "Vista previa";
  const summary = await service.generateExecutiveSummaryPreview(req.params.id, periodLabel);
  res.json({ summary });
});

const sendToClientSchema = z.object({
  summary: z.string().min(10),
  periodLabel: z.string().min(1),
  recipients: z.array(z.string().email()).min(1).max(15),
});

/** Envía el reporte ejecutivo (con el resumen ya revisado/editado por el usuario) al cliente por correo. */
export const sendToClient = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const body = sendToClientSchema.parse(req.body);
  const result = await service.sendExecutiveReportToClient(req.params.id, body.periodLabel, body.summary, body.recipients, req.user!.sub);
  res.json({ ok: true, ...result });
});
