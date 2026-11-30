import type { AuthProblem } from "../auth/AuthContext";
import logo from "../assets/logo.jpg";

const APP_DOMAIN = "https://reportes.plusservicegt.com";

/**
 * Se muestra cuando no se pudo identificar al usuario. El acceso se hace exclusivamente por el
 * dominio publicado con Cloudflare Access (no hay usuario/contraseña propios de la aplicación).
 */
export function AccessProblem({ problem }: { problem: AuthProblem | null }) {
  const onAppDomain = window.location.origin === APP_DOMAIN;

  let title = "No se pudo verificar tu acceso";
  let body: React.ReactNode = problem?.message ?? "Intenta nuevamente en unos minutos.";

  if (problem?.kind === "not-registered") {
    title = "Tu correo no tiene acceso";
    body = (
      <>
        Iniciaste sesión como <b>{problem.email}</b>, pero ese correo no está registrado o está inactivo en Pluss_Gestión.
        Pide al administrador que te dé de alta en <i>Administrativo → Usuarios</i> con este mismo correo.
      </>
    );
  } else if (problem?.kind === "no-session" && !onAppDomain) {
    title = "Ingresa por el dominio de la aplicación";
    body = (
      <>
        El acceso a Pluss_Gestión se verifica con Cloudflare y solo funciona entrando por <b>{APP_DOMAIN}</b> (también
        desde la red de la oficina).
      </>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-700 to-brand-500 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
        <img src={logo} alt="Plusservice" className="mx-auto mb-3 h-16 w-auto object-contain" />
        <h1 className="mb-2 text-lg font-bold text-slate-800">{title}</h1>
        <p className="mb-6 text-sm text-slate-600">{body}</p>
        <div className="flex flex-col gap-2">
          {!onAppDomain ? (
            <a className="btn-primary" href={APP_DOMAIN}>
              Ir a {APP_DOMAIN.replace("https://", "")}
            </a>
          ) : (
            <>
              <button className="btn-primary" onClick={() => window.location.reload()}>
                Reintentar
              </button>
              <a className="btn-secondary" href="/cdn-cgi/access/logout">
                Ingresar con otro correo
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
