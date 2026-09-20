import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { NotificationsApi } from "../api/resources";
import logo from "../assets/logo.jpg";

const NAV_BY_ROLE: Record<string, { to: string; label: string }[]> = {
  ADMIN: [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/proyectos", label: "Proyectos" },
    { to: "/administrativo", label: "Administrativo" },
    { to: "/ranking", label: "Ranking" },
  ],
  MANAGER: [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/proyectos", label: "Proyectos" },
    { to: "/administrativo", label: "Administrativo" },
    { to: "/ranking", label: "Ranking" },
  ],
  TECHNICIAN: [
    { to: "/mis-proyectos", label: "Mis proyectos" },
    { to: "/ranking", label: "Mi puntuación" },
  ],
};

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data: notifications } = useQuery({
    queryKey: ["notifications"],
    queryFn: NotificationsApi.list,
    refetchInterval: 60000,
    enabled: !!user,
  });
  const unread = notifications?.filter((n) => !n.read).length ?? 0;

  if (!user) return <Outlet />;

  const links = NAV_BY_ROLE[user.role] ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <img src={logo} alt="Plusservice" className="h-8 w-auto object-contain" />
            <span className="font-semibold text-slate-800">Pluss_Gestión</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate("/notificaciones")}
              className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100"
              aria-label="Notificaciones"
            >
              🔔
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-red-500 text-[10px] text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{roleLabel(user.role)}</div>
            </div>
            <button onClick={() => logout().then(() => navigate("/login"))} className="rounded-lg border px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
              Salir
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${
                  isActive ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

function roleLabel(role: string) {
  return { ADMIN: "Administrador", MANAGER: "Gerencial", TECHNICIAN: "Técnico" }[role] ?? role;
}
