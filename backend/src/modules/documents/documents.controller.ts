import { Request, Response } from "express";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { assertProjectAccess } from "../projects/access";
import * as service from "./documents.service";
import { recordAudit } from "../audit/audit.service";
import { createDocumentSchema, updateVersionStatusSchema } from "./documents.validators";

export const list = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  res.json({ documents: await service.listDocuments(req.params.id, req.user!.role) });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const body = createDocumentSchema.parse(req.body);
  if (!req.file) throw HttpError.badRequest("Debe adjuntar un archivo.");
  const document = await service.createDocument(req.params.id, req.user!.sub, body, req.file);
  await recordAudit({ userId: req.user!.sub, action: "UPLOAD_DOCUMENT", resourceType: "Document", resourceId: document.id, ipAddress: req.ip, metadata: { type: body.type } });
  res.status(201).json({ document });
});

export const addVersion = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw HttpError.badRequest("Debe adjuntar un archivo.");
  const version = await service.addVersion(req.params.id, req.params.documentId, req.user!.sub, req.file, req.body.notes);
  await recordAudit({ userId: req.user!.sub, action: "UPLOAD_DOCUMENT_VERSION", resourceType: "Document", resourceId: req.params.documentId, ipAddress: req.ip, metadata: { version: version.version } });
  res.status(201).json({ version });
});

export const updateVersionStatus = asyncHandler(async (req: Request, res: Response) => {
  const body = updateVersionStatusSchema.parse(req.body);
  const version = await service.updateVersionStatus(req.params.id, req.params.versionId, body);
  await recordAudit({ userId: req.user!.sub, action: "UPDATE_DOCUMENT_STATUS", resourceType: "DocumentVersion", resourceId: version.id, ipAddress: req.ip, metadata: body });
  res.json({ version });
});

export const download = asyncHandler(async (req: Request, res: Response) => {
  await assertProjectAccess(req.user!, req.params.id);
  const { absPath, fileName, mimeType } = await service.getVersionForDownload(req.params.id, req.params.versionId, req.user!.role);
  res.setHeader("Content-Type", mimeType);
  res.download(absPath, fileName);
});
