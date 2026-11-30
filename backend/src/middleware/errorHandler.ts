import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { MulterError } from "multer";
import { Prisma } from "@prisma/client";
import { HttpError } from "../utils/httpError";
import { logger } from "../lib/logger";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Datos inválidos.",
      details: err.flatten(),
    });
    return;
  }

  if (err instanceof HttpError) {
    if (err.status >= 500) {
      logger.error(err.message, { stack: err.stack, path: req.path });
    }
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "El archivo supera el tamaño máximo permitido."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? "Se enviaron demasiados archivos."
          : "No se pudo procesar el archivo enviado.";
    res.status(400).json({ error: message });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "Ya existe un registro con esos datos." });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Recurso no encontrado." });
      return;
    }
    if (err.code === "P2003") {
      res.status(400).json({ error: "Referencia inválida: alguno de los registros relacionados no existe." });
      return;
    }
  }

  logger.error("Error no controlado", { error: err?.message ?? String(err), stack: err?.stack, path: req.path });
  res.status(500).json({ error: "Error interno del servidor." });
};

export function notFoundHandler(req: any, res: any) {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.path}` });
}
