/**
 * Identidad del usuario autenticado en la petición actual (ver middleware/auth.ts).
 * Se resuelve a partir del JWT de Cloudflare Access + el usuario registrado en la base de datos.
 */
export interface AccessTokenPayload {
  sub: string;
  role: "ADMIN" | "TECHNICIAN" | "MANAGER";
  email: string;
}
