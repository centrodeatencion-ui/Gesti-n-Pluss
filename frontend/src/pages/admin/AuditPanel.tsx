import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";

export function AuditPanel() {
  const { data } = useQuery({
    queryKey: ["audit"],
    queryFn: () => api.get("/audit").then((r) => r.data.logs),
  });

  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-slate-400">
          <tr>
            <th className="py-1">Fecha</th>
            <th>Usuario</th>
            <th>Acción</th>
            <th>Recurso</th>
          </tr>
        </thead>
        <tbody>
          {data?.map((log: any) => (
            <tr key={log.id} className="border-t">
              <td className="py-1.5 text-xs text-slate-500">{new Date(log.createdAt).toLocaleString("es-GT")}</td>
              <td>{log.user?.name ?? "Sistema"}</td>
              <td className="font-mono text-xs">{log.action}</td>
              <td className="text-xs text-slate-500">
                {log.resourceType} {log.resourceId ? `#${log.resourceId.slice(0, 8)}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
