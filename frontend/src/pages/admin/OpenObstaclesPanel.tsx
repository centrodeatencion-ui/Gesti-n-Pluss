import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ObstaclesApi } from "../../api/resources";

export function OpenObstaclesPanel() {
  const { data: obstacles } = useQuery({ queryKey: ["open-obstacles"], queryFn: ObstaclesApi.listOpen });

  return (
    <div className="space-y-3">
      {obstacles?.map((o) => (
        <div key={o.id} className="card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">{o.priority}</span>
            <Link to={`/proyectos/${o.project?.id}`} className="text-xs text-brand-600 hover:underline">
              {o.project?.name}
            </Link>
          </div>
          <p className="mt-1 text-sm text-slate-700">{o.description}</p>
          <div className="text-xs text-slate-400">{o.technician?.name}</div>
        </div>
      ))}
      {obstacles?.length === 0 && <p className="text-slate-400">No hay solicitudes de apoyo abiertas.</p>}
    </div>
  );
}
