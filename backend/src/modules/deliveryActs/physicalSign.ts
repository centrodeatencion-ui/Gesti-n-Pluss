import multer from "multer";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";

/**
 * Firma física: el documento se descarga limpio (sin marca de agua), se imprime, se firma a mano y
 * luego se sube escaneado o fotografiado (PDF o imágenes). Las imágenes se juntan en un solo PDF.
 */

const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export const uploadSignedScan = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase().split(".").pop() ?? "";
    if (!ALLOWED.has(file.mimetype) && !["pdf", "jpg", "jpeg", "png", "webp"].includes(ext)) {
      cb(HttpError.badRequest("Suba el documento firmado en PDF o como fotos (JPG, PNG)."));
      return;
    }
    cb(null, true);
  },
});

export const physicalSignSchema = z
  .object({
    signedName: z.string().trim().min(3, "Escriba el nombre de quien firmó.").max(160),
    signedPosition: z.string().trim().max(160).optional().default(""),
    signedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de firma inválida."),
    conformity: z.enum(["SI", "NO"]).optional(),
    comments: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export type PhysicalSignInput = z.infer<typeof physicalSignSchema>;

/** Fecha de firma indicada (mediodía en Guatemala), sin pasar de hoy. */
export function physicalSignedAt(date: string): Date {
  const d = new Date(`${date}T18:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw HttpError.badRequest("Fecha de firma inválida.");
  if (d.getTime() > Date.now() + 86400_000) throw HttpError.badRequest("La fecha de firma no puede ser futura.");
  return d;
}

export const physicalSignNote = (userName: string) => `Firma física · documento escaneado subido por ${userName}`.slice(0, 300);

const isPdf = (f: Express.Multer.File) => f.mimetype === "application/pdf" || f.originalname.toLowerCase().endsWith(".pdf");

/** Junta los archivos subidos (PDF y/o fotos) en un solo PDF tamaño carta. */
export async function scanToPdf(files: Express.Multer.File[] | undefined): Promise<Buffer> {
  if (!files?.length) throw HttpError.badRequest("Adjunte el documento firmado (PDF o fotos de cada página).");
  const out = await PDFDocument.create();
  const W = 612;
  const H = 792;
  const M = 18;
  for (const f of files) {
    if (isPdf(f)) {
      if (f.buffer.subarray(0, 5).toString() !== "%PDF-") throw HttpError.badRequest(`«${f.originalname}» no es un PDF válido.`);
      let src: PDFDocument;
      try {
        src = await PDFDocument.load(f.buffer, { ignoreEncryption: true });
      } catch {
        throw HttpError.badRequest(`No se pudo leer el PDF «${f.originalname}».`);
      }
      for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
      continue;
    }
    let jpg: Buffer;
    try {
      jpg = await sharp(f.buffer).rotate().resize({ width: 2000, height: 2600, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      throw HttpError.badRequest(`No se pudo leer la imagen «${f.originalname}».`);
    }
    const img = await out.embedJpg(jpg);
    const scale = Math.min((W - 2 * M) / img.width, (H - 2 * M) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    out.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  }
  return Buffer.from(await out.save());
}
