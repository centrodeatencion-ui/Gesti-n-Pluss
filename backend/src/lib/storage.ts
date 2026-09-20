import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { env } from "../config/env";

export type StorageKind = "photos" | "documents" | "plans" | "reports";

export function projectDir(projectId: string, kind: StorageKind): string {
  const dir = path.join(env.storageRoot, "projects", projectId, kind);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Genera un nombre físico seguro para evitar colisiones y path traversal. */
export function safeFileName(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, "");
  return `${randomUUID()}${ext}`;
}

export function absolutePath(relativePath: string): string {
  const resolved = path.resolve(env.storageRoot, relativePath);
  const root = path.resolve(env.storageRoot);
  if (!resolved.startsWith(root)) {
    throw new Error("Ruta de archivo inválida (fuera del directorio de almacenamiento).");
  }
  return resolved;
}

export function toRelative(absPath: string): string {
  return path.relative(env.storageRoot, absPath).split(path.sep).join("/");
}
