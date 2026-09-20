import { useQuery } from "@tanstack/react-query";
import { ProjectsApi } from "../../../api/resources";

export function HistoryTab({ projectId }: { projectId: string }) {
  const { data } = useQuery({ queryKey: ["history", projectId], queryFn: () => ProjectsApi.history(projectId) });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <TimelineCard title="Cambios de estado">
        {data?.statusHistory?.map((h: any) => (
          <li key={h.id}>
            <span className="font-medium">{h.previousStatus ?? "—"} → {h.newStatus}</span>
            <div className="text-xs text-slate-400">
              {h.user.name} · {new Date(h.createdAt).toLocaleString("es-GT")}
            </div>
            {h.comment && <div className="text-xs text-slate-500">{h.comment}</div>}
          </li>
        ))}
      </TimelineCard>
      <TimelineCard title="Pausas">
        {data?.pauses?.map((p: any) => (
          <li key={p.id}>
            <div className="font-medium">{p.reason}</div>
            <div className="text-xs text-slate-400">
              Desde {new Date(p.startDate).toLocaleDateString("es-GT")} {p.actualResumeDate ? `hasta ${new Date(p.actualResumeDate).toLocaleDateString("es-GT")}` : "(en curso)"}
            </div>
          </li>
        ))}
      </TimelineCard>
      <TimelineCard title="Asignaciones">
        {data?.assignmentHistory?.map((a: any) => (
          <li key={a.id}>
            <span className="font-medium">{a.user.name}</span> — {a.role === "RESPONSIBLE" ? "Responsable" : "Apoyo"}
            <div className="text-xs text-slate-400">
              {new Date(a.startDate).toLocaleDateString("es-GT")} — {a.endDate ? new Date(a.endDate).toLocaleDateString("es-GT") : "actual"}
            </div>
          </li>
        ))}
      </TimelineCard>
    </div>
  );
}

function TimelineCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <h3 className="mb-2 text-sm font-semibold uppercase text-slate-500">{title}</h3>
      <ul className="space-y-3 text-sm">{children}</ul>
    </div>
  );
}
