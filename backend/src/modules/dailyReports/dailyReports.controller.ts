import { Request, Response } from "express";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { assertProjectAccess } from "../projects/access";
import { absolutePath } from "../../lib/storage";
import * as service from "./dailyReports.service";
import { recordAudit } from "../audit/audit.service";
import { notifyUser } from "../notifications/notifications.service";
import { formatBusinessDate } from "../../utils/businessDate";
import { saveDraftSchema, submitReportSchema, requestCorrectionSchema, photoMetaSchema } from "./dailyReports.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const reports = await service.listReports(req.params.id, req.query as any);
  res.json({ reports });
});

export const getToday = asyncHandler(async (req: Request, res: Response) => {
  if (req.user!.role !== "TECHNICIAN") throw HttpError.badRequest("Solo aplica para técnicos.");
  const report = await service.getMyReportForDate(req.params.id, req.user!.sub, new Date());
  res.json({ report });
});

export const get = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  res.json({ report: await service.getReport(req.params.id, req.params.reportId) });
});

export const saveDraft = asyncHandler(async (req: Request, res: Response) => {
  const body = saveDraftSchema.parse(req.body);
  const report = await service.saveDraft(req.params.id, req.user!.sub, body);
  res.status(201).json({ report });
});

export const updateDraft = asyncHandler(async (req: Request, res: Response) => {
  const body = saveDraftSchema.parse(req.body);
  const report = await service.updateDraft(req.params.id, req.user!.sub, req.params.reportId, body);
  res.json({ report });
});

export const myCorrections = asyncHandler(async (req: Request, res: Response) => {
  res.json({ reports: await service.listMyPendingCorrections(req.user!.sub) });
});

export const submit = asyncHandler(async (req: Request, res: Response) => {
  const body = submitReportSchema.parse(req.body);
  const report = await service.submitReport(req.params.id, req.user!.sub, req.params.reportId, body, body.obstacle);
  await recordAudit({ userId: req.user!.sub, action: "CREATE_DAILY_REPORT", resourceType: "DailyReport", resourceId: req.params.reportId, ipAddress: req.ip });
  res.json({ report });
});

export const validate = asyncHandler(async (req: Request, res: Response) => {
  const report = await service.validateReport(req.params.id, req.params.reportId, req.user!.sub);
  await recordAudit({ userId: req.user!.sub, action: "VALIDATE_DAILY_REPORT", resourceType: "DailyReport", resourceId: report.id, ipAddress: req.ip });
  res.json({ report });
});

export const requestCorrection = asyncHandler(async (req: Request, res: Response) => {
  const body = requestCorrectionSchema.parse(req.body);
  const { previousSnapshot, updated } = await service.requestCorrection(req.params.id, req.params.reportId, body.comment, req.user!.sub);
  await recordAudit({
    userId: req.user!.sub,
    action: "REQUEST_REPORT_CORRECTION",
    resourceType: "DailyReport",
    resourceId: updated.id,
    ipAddress: req.ip,
    metadata: { comment: body.comment, previousSnapshot },
  });
  await notifyUser(
    updated.technicianId,
    "Corrección solicitada en un reporte",
    `Se pidió corregir tu reporte del ${formatBusinessDate(updated.reportDate)}: ${body.comment}. Entra a "Mis proyectos" → "Reportes por corregir".`,
    req.params.id
  );
  res.json({ report: updated });
});

export const uploadPhotos = asyncHandler(async (req: Request, res: Response) => {
  const meta = photoMetaSchema.parse(req.body);
  const files = (req.files as Express.Multer.File[]) ?? [];
  const photos = await service.addPhotos(req.params.id, req.params.reportId, req.user!.sub, files, meta);
  await recordAudit({ userId: req.user!.sub, action: "UPLOAD_PHOTO", resourceType: "DailyReport", resourceId: req.params.reportId, ipAddress: req.ip, metadata: { count: photos.length } });
  res.status(201).json({ photos });
});

export const deletePhoto = asyncHandler(async (req: Request, res: Response) => {
  await service.deletePhoto(req.params.id, req.params.reportId, req.params.photoId, req.user!.sub);
  res.json({ ok: true });
});

export const getPhotoFile = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const photo = await service.getPhotoFile(req.params.id, req.params.photoId);
  res.setHeader("Content-Type", photo.mimeType);
  res.sendFile(absolutePath(photo.filePath));
});
