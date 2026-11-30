import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

const RELOAD_GUARD_KEY = "cf-session-reload-at";
const RELOAD_GUARD_MS = 60_000;

/**
 * La sesión la maneja Cloudflare Access. Cuando expira, las llamadas a la API fallan (401, o un
 * error de red porque Cloudflare redirige a su pantalla de acceso y el navegador bloquea esa
 * redirección en una petición XHR). Recargar la página deja que Cloudflare pida el acceso de
 * nuevo; el guardián evita un bucle de recargas si el problema es otro.
 */
function reloadForCloudflareLogin(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // sessionStorage no disponible: se recarga igual (una sola vez por carga de página).
  }
  window.location.reload();
  return true;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const sessionLost = error.response?.status === 401 || (!error.response && error.code === "ERR_NETWORK" && navigator.onLine);
    // /auth/me es la comprobación inicial: si falla recién cargada la página, recargar no ayuda
    // (p. ej. entrada por IP sin pasar por Cloudflare); se muestra la pantalla de acceso.
    const isInitialCheck = String(error.config?.url ?? "").includes("/auth/me");
    if (sessionLost && !isInitialCheck && reloadForCloudflareLogin()) {
      return new Promise(() => undefined); // la página se está recargando
    }
    return Promise.reject(error);
  }
);

export function apiErrorMessage(err: unknown): string {
  const anyErr = err as any;
  return anyErr?.response?.data?.error ?? anyErr?.message ?? "Ocurrió un error inesperado.";
}
