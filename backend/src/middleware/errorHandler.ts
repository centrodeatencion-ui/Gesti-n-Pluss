import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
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

  logger.error("Error no controlado", { error: err, path: req.path });
  res.status(500).json({ error: "Error interno del servidor." });
};

export function notFoundHandler(req: any, res: any) {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.path}` });
}
