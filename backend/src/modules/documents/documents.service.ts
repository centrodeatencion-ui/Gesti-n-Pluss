import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import { AccessTokenPayload } from "../../utils/jwt";
import { projectDir, safeFileName, toRelative, absolutePath } from "../../lib/storage";
import { FINANCIAL_DOCUMENT_TYPES } from "./documents.validators";
import type { z } from "zod";
import type { createDocumentSchema, updateVersionStatusSchema } from "./documents.validators";

type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
type UpdateVersionStatusInput = z.infer<typeof updateVersionStatusSchema>;

const STORAGE_KIND = "documents" as const;

function kindFor(type: string) {
  return type === "PLANO" ? ("plans" as const) : STORAGE_KIND;
}

export async function listDocuments(projectId: string, role: AccessTokenPayload["role"]) {
  const documents = await prisma.document.findMany({
    where: {
      projectId,
      deletedAt: null,
      type: role === "TECHNICIAN" ? { notIn: Array.from(FINANCIAL_DOCUMENT_TYPES) as any } : undefined,
    },
    include: { versions: { orderBy: { version: "desc" } }, currentVersion: true, uploadedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return documents;
}

export async function createDocument(
  projectId: string,
  uploadedById: string,
  input: CreateDocumentInput,
  file: Express.Multer.File
) {
  const dir = projectDir(projectId, kindFor(input.type));
  const fileName = safeFileName(file.originalname);
  const fullPath = path.join(dir, fileName);
  await fs.writeFile(fullPath, file.buffer);

  return prisma.$transaction(async (tx) => {
    const document = await tx.document.create({
      data: { projectId, type: input.type, name: input.name, description: input.description, uploadedById },
    });
    const version = await tx.documentVersion.create({
      data: {
        documentId: document.id,
        version: 1,
        filePath: toRelative(fullPath),
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        status: input.type === "PLANO" ? "EN_REVISION" : "APROBADO",
        uploadedById,
      },
    });
    return tx.document.update({
      where: { id: document.id },
      data: { currentVersionId: version.id },
      include: { versions: true, currentVersion: true },
    });
  });
}

export async function addVersion(projectId: string, documentId: string, uploadedById: string, file: Express.Multer.File, notes?: string) {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document || document.projectId !== projectId || document.deletedAt) throw HttpError.notFound("Documento no encontrado.");

  const lastVersion = await prisma.documentVersion.findFirst({ where: { documentId }, orderBy: { version: "desc" } });
  const nextVersionNumber = (lastVersion?.version ?? 0) + 1;

  const dir = projectDir(projectId, kindFor(document.type));
  const fileName = safeFileName(file.originalname);
  const fullPath = path.join(dir, fileName);
  await fs.writeFile(fullPath, file.buffer);

  const version = await prisma.documentVersion.create({
    data: {
      documentId,
      version: nextVersionNumber,
      filePath: toRelative(fullPath),
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      status: document.type === "PLANO" ? "EN_REVISION" : "APROBADO",
      notes,
      uploadedById,
    },
  });

  await prisma.document.update({ where: { id: documentId }, data: { currentVersionId: version.id } });

  return version;
}

export async function updateVersionStatus(projectId: string, versionId: string, input: UpdateVersionStatusInput) {
  const version = await prisma.documentVersion.findUnique({ where: { id: versionId }, include: { document: true } });
  if (!version || version.document.projectId !== projectId) throw HttpError.notFound("Versión no encontrada.");

  return prisma.documentVersion.update({ where: { id: versionId }, data: { status: input.status, notes: input.notes } });
}

export async function getVersionForDownload(projectId: string, versionId: string, role: AccessTokenPayload["role"]) {
  const version = await prisma.documentVersion.findUnique({ where: { id: versionId }, include: { document: true } });
  if (!version || version.document.projectId !== projectId || version.document.deletedAt) {
    throw HttpError.notFound("Documento no encontrado.");
  }
  if (role === "TECHNICIAN" && FINANCIAL_DOCUMENT_TYPES.has(version.document.type)) {
    throw HttpError.forbidden();
  }
  return { absPath: absolutePath(version.filePath), fileName: version.fileName, mimeType: version.mimeType };
}
