import { RequestHandler } from "express";
import { HttpError } from "../utils/httpError";
import { AccessTokenPayload } from "../utils/jwt";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { verifyCloudflareAccessToken } from "../lib/cloudflareAccess";

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

/**
 * Autenticación con Cloudflare Access: no hay login ni contraseñas propias. Cloudflare
 * identifica a la persona (correo) antes de dejarla llegar a la aplicación y adjunta un JWT
 * firmado a cada petición; aquí se valida ese JWT y se busca al usuario por su correo.
 * La cuenta debe existir y estar activa en Pluss_Gestión (Administrativo → Usuarios), que es
 * donde se define su rol.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    let email: string | null = env.cfAccessDevEmail ? env.cfAccessDevEmail.toLowerCase() : null;
    if (!email) {
      const token = req.header("cf-access-jwt-assertion") ?? (req.cookies?.CF_Authorization as string | undefined);
      email = (await verifyCloudflareAccessToken(token))?.email ?? null;
    }
    if (!email) {
      return next(HttpError.unauthorized("Sesión de Cloudflare no válida o expirada. Ingrese por el dominio de la aplicación."));
    }

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true, email: true, active: true, deletedAt: true } });
    if (!user || !user.active || user.deletedAt) {
      return next(
        new HttpError(403, `El correo ${email} no está registrado o está inactivo en Pluss_Gestión. Solicite acceso al administrador.`, {
          code: "USER_NOT_REGISTERED",
          email,
        })
      );
    }

    req.user = { sub: user.id, role: user.role, email: user.email };
    next();
  } catch (err) {
    next(err);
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

/** Solo administradores marcados como super administrador (eliminaciones definitivas). */
export const requireSuperAdmin: RequestHandler = async (req, _res, next) => {
  try {
    if (!req.user) return next(HttpError.unauthorized());
    const u = await prisma.user.findUnique({ where: { id: req.user.sub }, select: { role: true, isSuperAdmin: true } });
    if (!u || u.role !== "ADMIN" || !u.isSuperAdmin) {
      return next(HttpError.forbidden("Solo un super administrador puede eliminar."));
    }
    next();
  } catch (err) {
    next(err);
  }
};

/** ADMIN y MANAGER tienen permisos de coordinación (asignar técnicos, pausar proyectos, etc.) */
export const requireAdminOrManager = requireRole("ADMIN", "MANAGER");
