import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { HttpError } from "../../utils/httpError";

/**
 * Cliente mínimo de la API JSON-2 de Odoo 19+/20:
 *   POST {ODOO_URL}/json/2/{modelo}/{método}
 *   Authorization: bearer <API key>   ·   X-Odoo-Database: <base>
 * El cuerpo son los argumentos con nombre del método (domain, fields, ids, limit…).
 *
 * Por qué JSON-2 y no XML-RPC: XML-RPC/JSON-RPC están marcados como obsoletos desde Odoo 19.
 * La API key se crea en Odoo → Mi perfil → Seguridad de la cuenta → Nueva clave API, para un
 * usuario con permiso de LECTURA en Ventas (no hace falta que sea administrador).
 *
 * Toda llamada tiene tiempo de espera y deja el error real en el log; la aplicación sigue
 * funcionando si Odoo está caído (solo fallan las pantallas de Odoo, con 502).
 */
export class OdooUnavailableError extends HttpError {
  constructor(message: string) {
    super(502, message, { code: "ODOO_UNAVAILABLE" });
  }
}

export function odooConfigured(): boolean {
  return env.odooEnabled && !!env.odooApiKey && !!env.odooDb;
}

export async function odooCall<T>(model: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!odooConfigured()) {
    throw new HttpError(503, "La integración con Odoo no está configurada (ODOO_ENABLED, ODOO_DB, ODOO_API_KEY).", {
      code: "ODOO_NOT_CONFIGURED",
    });
  }

  const url = `${env.odooUrl}/json/2/${model}/${method}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `bearer ${env.odooApiKey}`,
        "X-Odoo-Database": env.odooDb,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(env.odooTimeoutMs),
    });
  } catch (err: any) {
    logger.error("Odoo no respondió", { model, method, error: err?.message });
    throw new OdooUnavailableError("No se pudo conectar con Odoo. Intente de nuevo en unos minutos.");
  }

  if (!res.ok) {
    // Odoo devuelve {name, message, debug}; nunca se reenvía "debug" (traza interna) al navegador.
    let message = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { message?: string };
      if (data?.message) message = data.message;
    } catch {
      /* respuesta sin JSON */
    }
    logger.error("Odoo respondió con error", { model, method, status: res.status, message });
    if (res.status === 401 || res.status === 403) {
      throw new OdooUnavailableError("Odoo rechazó la API key configurada (revise ODOO_API_KEY y los permisos del usuario).");
    }
    if (res.status === 404) throw HttpError.notFound("Registro no encontrado en Odoo.");
    throw new OdooUnavailableError(`Odoo devolvió un error: ${message}`);
  }

  return (await res.json()) as T;
}

/** Odoo representa un many2one como [id, "nombre"] o false. */
export type Many2one = [number, string] | false;
export const m2oId = (v: Many2one | undefined) => (Array.isArray(v) ? v[0] : null);
export const m2oName = (v: Many2one | undefined) => (Array.isArray(v) ? v[1] : null);
/** Odoo devuelve false en lugar de null para campos vacíos. */
export const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
