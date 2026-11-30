import multer from "multer";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const ALLOWED_DOCUMENT_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/dwg",
  "image/vnd.dwg",
  "application/octet-stream", // .dwg suele reportarse así
]);

const storage = multer.memoryStorage();

export const uploadPhotos = multer({
  storage,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(HttpError.badRequest("Formato de imagen no permitido. Use JPG, PNG, WEBP o HEIC."));
      return;
    }
    cb(null, true);
  },
});

export const uploadDocument = multer({
  storage,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase().split(".").pop();
    const allowedExt = new Set(["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx", "dwg"]);
    if (!ALLOWED_DOCUMENT_MIME.has(file.mimetype) && !(ext && allowedExt.has(ext))) {
      cb(HttpError.badRequest("Tipo de documento no permitido."));
      return;
    }
    cb(null, true);
  },
});
