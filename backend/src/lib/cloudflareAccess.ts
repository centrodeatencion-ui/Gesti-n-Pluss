import { createPublicKey, KeyObject, JsonWebKey } from "node:crypto";
import axios from "axios";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { logger } from "./logger";

/**
 * Verificación del JWT que Cloudflare Access adjunta a cada petición que pasa por el túnel
 * (cabecera `Cf-Access-Jwt-Assertion`, y también la cookie `CF_Authorization`).
 * Ver https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 *
 * Se valida la firma contra las llaves públicas del equipo (`<team>/cdn-cgi/access/certs`),
 * el `aud` (Application Audience tag de la aplicación) y el `iss` (dominio del equipo).
 */

export interface CloudflareIdentity {
  email: string;
}

const CERTS_REFRESH_MIN_INTERVAL_MS = 60_000;

let keysByKid = new Map<string, KeyObject>();
let lastFetchAt = 0;
let inflight: Promise<void> | null = null;

async function fetchKeys(): Promise<void> {
  const { data } = await axios.get<{ keys: (JsonWebKey & { kid: string })[] }>(`${env.cfAccessTeamDomain}/cdn-cgi/access/certs`, {
    timeout: 5000,
  });
  const next = new Map<string, KeyObject>();
  for (const jwk of data.keys ?? []) {
    next.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
  }
  keysByKid = next;
  lastFetchAt = Date.now();
}

async function keyFor(kid: string): Promise<KeyObject | undefined> {
  const cached = keysByKid.get(kid);
  if (cached) return cached;

  // Llave desconocida: Cloudflare rota sus llaves periódicamente. Se recargan, con un
  // intervalo mínimo para que un token basura no provoque una petición por cada request.
  if (Date.now() - lastFetchAt >= CERTS_REFRESH_MIN_INTERVAL_MS) {
    inflight ??= fetchKeys().finally(() => {
      inflight = null;
    });
    try {
      await inflight;
    } catch (err: any) {
      logger.error("No se pudieron obtener las llaves de Cloudflare Access", { error: err?.message });
    }
  }
  return keysByKid.get(kid);
}

/** Devuelve la identidad si el token es válido; `null` si falta, es inválido o expiró. */
export async function verifyCloudflareAccessToken(token: string | undefined): Promise<CloudflareIdentity | null> {
  if (!token) return null;

  const decoded = jwt.decode(token, { complete: true });
  const kid = decoded && typeof decoded === "object" ? decoded.header.kid : undefined;
  if (!kid) return null;

  const key = await keyFor(kid);
  if (!key) return null;

  try {
    const payload = jwt.verify(token, key, {
      algorithms: ["RS256"],
      audience: env.cfAccessAud,
      issuer: env.cfAccessTeamDomain,
    }) as jwt.JwtPayload;
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    return email ? { email } : null;
  } catch {
    return null;
  }
}

/** URL que cierra la sesión de Cloudflare Access en el dominio de la aplicación. */
export const CLOUDFLARE_LOGOUT_PATH = "/cdn-cgi/access/logout";
