import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { NotificationsApi } from "../api/resources";

export function NotificationsPage() {
  const qc = useQueryClient();
  const { data: notifications } = useQuery({ queryKey: ["notifications"], queryFn: NotificationsApi.list });

  async function markRead(id: string) {
    await NotificationsApi.markRead(id);
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function markAll() {
    await NotificationsApi.markAllRead();
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Notificaciones</h1>
        <button className="btn-secondary" onClick={markAll}>
          Marcar todas como leídas
        </button>
      </div>
      <div className="space-y-2">
        {notifications?.map((n) => (
          <div key={n.id} className={`card ${n.read ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium text-slate-800">{n.title}</div>
                <p className="text-sm text-slate-600">{n.message}</p>
                <div className="mt-1 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString("es-GT")}</div>
              </div>
              <div className="flex flex-col items-end gap-1">
                {n.relatedProjectId && (
                  <Link to={`/proyectos/${n.relatedProjectId}`} className="text-xs text-brand-600 hover:underline">
                    Ver proyecto
                  </Link>
                )}
                {!n.read && (
                  <button className="text-xs text-slate-500 hover:underline" onClick={() => markRead(n.id)}>
                    Marcar leída
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        {notifications?.length === 0 && <p className="text-slate-400">No tienes notificaciones.</p>}
      </div>
    </div>
  );
}
