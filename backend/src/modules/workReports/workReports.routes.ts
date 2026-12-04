import { Router, Request, Response } from "express";
import { z } from "zod";
import { requireAdminOrManager, requireRole, requireSuperAdmin } from "../../middleware/auth";
import { uploadPhotos as uploadPhotosMiddleware } from "../../middleware/upload";
import { asyncHandler, HttpError } from "../../utils/httpError";
import { absolutePath } from "../../lib/storage";
import { prisma } from "../../lib/prisma";
import { recordAudit } from "../audit/audit.service";
import { assertProjectAccess } from "../projects/access";
import { improveTexts } from "../gemini/gemini.service";
import * as service from "./workReports.service";
import { buildDailyInformePdf, buildWorkReportPdf } from "./workReports.pdf";

/**
 * Informes. Montado en /api/projects/:id/work-reports.
 *  - Informes del día (/daily): los reportes diarios de los técnicos en formato de informe. Los ve
 *    administración/gerencia (todos) y cada técnico (los suyos, en proyectos donde participa).
 *  - Informe general, de avance y final: solo administración y gerencia.
 */
const router = Router({ mergeParams: true });
const p = (req: Request) => req.params as Record<string, string>;

async function userName(id: string) {
  return (await prisma.user.findUnique({ where: { id }, select: { name: true } }))?.name ?? "—";
}

/** ?format=docx genera la versión Word editable con los mismos datos que el PDF. */
const formatOf = (req: Request) => (req.query.format === "docx" ? "docx" : "pdf") as "pdf" | "docx";

function sendPdf(req: Request, res: Response, buffer: Buffer, fileName: string) {
  const docx = fileName.endsWith(".docx");
  res.setHeader("Content-Type", docx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf");
  // ?inline=1 abre el PDF en el navegador ("Ver"); si no, se descarga. Word siempre se descarga.
  res.setHeader("Content-Disposition", `${req.query.inline && !docx ? "inline" : "attachment"}; filename="${fileName}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(buffer);
}

// ---------------------------------------------------------------- Informes del día
router.get(
  "/daily",
  asyncHandler(async (req: Request, res: Response) => {
    await assertProjectAccess(req.user!, p(req).id);
    res.json({ daily: await service.listDailyInformes(p(req).id, req.user!) });
  })
);

router.get(
  "/daily/:dailyId/pdf",
  asyncHandler(async (req: Request, res: Response) => {
    await assertProjectAccess(req.user!, p(req).id);
    if (req.user!.role === "TECHNICIAN") {
      const own = await prisma.dailyReport.findFirst({ where: { id: p(req).dailyId, projectId: p(req).id, technicianId: req.user!.sub }, select: { id: true } });
      if (!own) throw HttpError.notFound("Informe del día no encontrado.");
    }
    const format = formatOf(req);
    const { buffer, fileName } = await buildDailyInformePdf(p(req).id, p(req).dailyId, await userName(req.user!.sub), format);
    await recordAudit({ userId: req.user!.sub, action: "GENERATE_REPORT", resourceType: "DailyReport", resourceId: p(req).dailyId, ipAddress: req.ip, metadata: { type: "daily-informe", format } });
    sendPdf(req, res, buffer, fileName);
  })
);

// ---------------------------------------------------------------- Desde aquí: administración y gerencia
router.use(requireAdminOrManager);

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ workReports: await service.listWorkReports(p(req).id) });
  })
);

router.get(
  "/daily-photos",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ photos: await service.listDailyPhotos(p(req).id) });
  })
);

router.get(
  "/daily-equipment",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ equipment: await service.dailyEquipment(p(req).id) });
  })
);

router.get(
  "/staff-options",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ staff: await service.staffOptions(p(req).id) });
  })
);

/** Corrección con revisión previa (no guarda): la persona decide si usa la propuesta. */
router.post(
  "/improve-text",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.improveTextSchema.parse(req.body);
    res.json(await improveTexts(body.kind, body.texts));
  })
);

router.post(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.createWorkReportSchema.parse(req.body);
    const report = await service.createWorkReport(p(req).id, body, req.user!.sub);
    await recordAudit({ userId: req.user!.sub, action: "CREATE_WORK_REPORT", resourceType: "WorkReport", resourceId: report.id, ipAddress: req.ip });
    res.status(201).json({ workReport: report });
  })
);

router.get(
  "/:reportId",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ workReport: await service.getWorkReport(p(req).id, p(req).reportId) });
  })
);

router.patch(
  "/:reportId",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.updateWorkReportSchema.parse(req.body);
    const report = await service.updateWorkReport(p(req).id, p(req).reportId, body);
    await recordAudit({ userId: req.user!.sub, action: "UPDATE_WORK_REPORT", resourceType: "WorkReport", resourceId: report.id, ipAddress: req.ip });
    res.json({ workReport: report });
  })
);

router.delete(
  "/:reportId",
  requireRole("ADMIN"),
  asyncHandler(async (req: Request, res: Response) => {
    await service.archiveWorkReport(p(req).id, p(req).reportId);
    await recordAudit({ userId: req.user!.sub, action: "ARCHIVE_WORK_REPORT", resourceType: "WorkReport", resourceId: p(req).reportId, ipAddress: req.ip });
    res.status(204).end();
  })
);

/** Eliminación definitiva (super administrador) confirmando con el título exacto del informe. */
router.post(
  "/:reportId/delete",
  requireSuperAdmin,
  asyncHandler(async (req: Request, res: Response) => {
    const { confirmName } = z.object({ confirmName: z.string().min(1, "Escriba el nombre del informe para confirmar.") }).parse(req.body ?? {});
    const r = await service.deleteWorkReport(p(req).id, p(req).reportId, confirmName);
    await recordAudit({ userId: req.user!.sub, action: "DELETE_WORK_REPORT", resourceType: "WorkReport", resourceId: r.id, ipAddress: req.ip, metadata: { number: r.number, title: r.title } });
    res.status(204).end();
  })
);

/** "Mejorar con Gemini": reescribe con lenguaje de técnico instalador y guarda en automático. */
router.post(
  "/:reportId/enhance",
  asyncHandler(async (req: Request, res: Response) => {
    const result = await service.enhanceWorkReport(p(req).id, p(req).reportId);
    await recordAudit({ userId: req.user!.sub, action: "ENHANCE_WORK_REPORT_AI", resourceType: "WorkReport", resourceId: p(req).reportId, ipAddress: req.ip, metadata: { changed: result.changed } });
    res.json(result);
  })
);

/** Cierra el informe (FINAL + fecha de cierre). El PDF final se descarga luego con ?mode=final. */
router.post(
  "/:reportId/finalize",
  asyncHandler(async (req: Request, res: Response) => {
    const { concludeProject } = z.object({ concludeProject: z.boolean().optional() }).parse(req.body ?? {});
    const report = await service.finalizeWorkReport(p(req).id, p(req).reportId, { concludeProject, userId: req.user!.sub });
    await recordAudit({ userId: req.user!.sub, action: "FINALIZE_WORK_REPORT", resourceType: "WorkReport", resourceId: report.id, ipAddress: req.ip, metadata: { concludeProject: !!concludeProject } });
    res.json({ workReport: report });
  })
);

router.post(
  "/:reportId/photos",
  uploadPhotosMiddleware.array("photos", 10),
  asyncHandler(async (req: Request, res: Response) => {
    const meta = service.photoMetaSchema.parse({ category: req.body.category, caption: req.body.caption || undefined });
    const photos = await service.uploadPhotos(p(req).id, p(req).reportId, (req.files as Express.Multer.File[]) ?? [], meta, req.user!.sub);
    res.status(201).json({ photos });
  })
);

router.post(
  "/:reportId/photos/from-daily",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.importDailyPhotosSchema.parse(req.body);
    const photos = await service.importDailyPhotos(p(req).id, p(req).reportId, body, req.user!.sub);
    res.status(201).json({ photos });
  })
);

router.get(
  "/:reportId/photos/:photoId/file",
  asyncHandler(async (req: Request, res: Response) => {
    const photo = await service.getPhoto(p(req).id, p(req).reportId, p(req).photoId);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.sendFile(absolutePath(photo.filePath));
  })
);

router.patch(
  "/:reportId/photos/:photoId",
  asyncHandler(async (req: Request, res: Response) => {
    const body = service.updatePhotoSchema.parse(req.body);
    res.json({ photo: await service.updatePhoto(p(req).id, p(req).reportId, p(req).photoId, body) });
  })
);

router.delete(
  "/:reportId/photos/:photoId",
  asyncHandler(async (req: Request, res: Response) => {
    await service.deletePhoto(p(req).id, p(req).reportId, p(req).photoId);
    res.status(204).end();
  })
);

const modeSchema = z.enum(["informe", "avance", "final"]).default("informe");

/** PDF: ?mode=informe (solo el informe), avance (+ bitácora diaria hasta hoy) o final (cierre). */
router.get(
  "/:reportId/pdf",
  asyncHandler(async (req: Request, res: Response) => {
    const mode = modeSchema.parse(req.query.mode ?? undefined).toUpperCase() as "INFORME" | "AVANCE" | "FINAL";
    const format = formatOf(req);
    const { buffer, fileName } = await buildWorkReportPdf(p(req).id, p(req).reportId, mode, await userName(req.user!.sub), format);
    await recordAudit({ userId: req.user!.sub, action: "GENERATE_REPORT", resourceType: "WorkReport", resourceId: p(req).reportId, ipAddress: req.ip, metadata: { type: `work-report-${mode.toLowerCase()}`, format } });
    sendPdf(req, res, buffer, fileName);
  })
);

export default router;
