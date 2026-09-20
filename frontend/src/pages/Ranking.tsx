import { useQuery } from "@tanstack/react-query";
import { RankingApi } from "../api/resources";
import { useAuth } from "../auth/AuthContext";

export function Ranking() {
  const { user } = useAuth();
  const { data: myScore } = useQuery({ queryKey: ["my-score"], queryFn: RankingApi.me, enabled: user?.role === "TECHNICIAN" });
  const { data: ranking } = useQuery({ queryKey: ["ranking-monthly"], queryFn: () => RankingApi.monthly() });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">Ranking de técnicos</h1>

      {user?.role === "TECHNICIAN" && myScore && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="card text-center">
            <div className="text-2xl font-bold text-brand-700">{myScore.totalPoints}</div>
            <div className="text-xs uppercase text-slate-500">Puntos totales</div>
          </div>
          <div className="card text-center">
            <div className="text-2xl font-bold text-brand-700">{myScore.monthPoints}</div>
            <div className="text-xs uppercase text-slate-500">Puntos del mes</div>
          </div>
          <div className="card text-center">
            <div className="text-2xl font-bold text-brand-700">{myScore.totalReports}</div>
            <div className="text-xs uppercase text-slate-500">Reportes enviados</div>
          </div>
        </div>
      )}

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">Top del mes</h2>
        <ol className="space-y-2">
          {ranking?.map((r) => (
            <li key={r.userId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span>
                <b>#{r.rank}</b> {r.name}
              </span>
              <span className="font-semibold text-brand-700">{r.points} pts</span>
            </li>
          ))}
          {ranking?.length === 0 && <p className="text-slate-400">Aún no hay puntuaciones este mes.</p>}
        </ol>
      </div>
    </div>
  );
}
