import { RequestHandler } from "express";
import { HttpError } from "../utils/httpError";
import { verifyAccessToken, AccessTokenPayload } from "../utils/jwt";

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.access_token as string | undefined;
  if (!token) return next(HttpError.unauthorized());
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    next(HttpError.unauthorized("Sesión expirada, inicie sesión nuevamente."));
  }
};

export function requireRole(...roles: Array<"ADMIN" | "TECHNICIAN" | "MANAGER">): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(HttpError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(HttpError.forbidden());
    }
    next();
  };
}

/** ADMIN y MANAGER tienen permisos de coordinación (asignar técnicos, pausar proyectos, etc.) */
export const requireAdminOrManager = requireRole("ADMIN", "MANAGER");
