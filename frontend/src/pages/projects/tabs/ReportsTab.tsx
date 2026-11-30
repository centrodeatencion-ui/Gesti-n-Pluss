import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReportsApi, PdfApi } from "../../../api/resources";
import { useAuth } from "../../../auth/AuthContext";
import { apiErrorMessage } from "../../../api/client";
import { formatDateOnly } from "../../../utils/dates";

export function ReportsTab({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: reports } = useQuery({ queryKey: ["reports", projectId], queryFn: () => ReportsApi.list(projectId) });
  const [correctionFor, setCorrectionFor] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function validate(reportId: string) {
    setError(null);
    try {
      await ReportsApi.validate(projectId, reportId);
      qc.invalidateQueries({ queryKey: ["reports", projectId] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function sendCorrection(reportId: string) {
    setError(null);
    if (comment.trim().length < 3) {
      setError("Indica el motivo de la corrección (al menos 3 caracteres).");
      return;
    }
    try {
      await ReportsApi.requestCorrection(projectId, reportId, comment);
      setCorrectionFor(null);
      setComment("");
      qc.invalidateQueries({ queryKey: ["reports", projectId] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  const canModerate = user?.role === "ADMIN" || user?.role === "MANAGER";

  return (
    <div className="space-y-3">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {reports?.map((r) => (
        <div key={r.id} className="card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-800">
                {formatDateOnly(r.reportDate)} — {r.technician.name}
              </div>
              <div className="text-xs text-slate-400">
                {formatTime(r.workStartAt)} – {r.workEndAt ? formatTime(r.workEndAt) : "en curso"} · Avance del día {Number(r.dailyProgressPercent)}% · Acumulado{" "}
                {Number(r.accumulatedProgressPercent)}%
              </div>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses(r.status, r.correctionRequested)}`}>
              {r.correctionRequested ? (r.status === "DRAFT" ? "Corrección solicitada" : `${statusLabel(r.status)} (corregido)`) : statusLabel(r.status)}
            </span>
          </div>
          {r.correctionRequested && r.correctionComment && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">Motivo de la corrección: {r.correctionComment}</p>
          )}
          <p className="mt-2 text-sm text-slate-700">{r.activities}</p>
          {r.notes && <p className="mt-1 text-sm text-slate-500">Notas: {r.notes}</p>}
          {r.nextDayObjective && <p className="mt-1 text-sm text-slate-500">Objetivo siguiente día: {r.nextDayObjective}</p>}
          {r.obstacles.length > 0 && (
            <div className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
              🚨 {r.obstacles.map((o) => o.description).join(" · ")}
            </div>
          )}
          {r.photos.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {r.photos.map((p) => (
                <img key={p.id} src={ReportsApi.photoUrl(projectId, p.id)} className="h-20 w-20 rounded-lg object-cover" alt={p.description ?? ""} />
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn-secondary" href={PdfApi.dailyUrl(projectId, r.id)} target="_blank" rel="noreferrer">
              Descargar PDF
            </a>
            {canModerate && r.status === "SUBMITTED" && (
              <>
                <button className="btn-primary" onClick={() => validate(r.id)}>
                  Validar
                </button>
                <button className="btn-secondary" onClick={() => setCorrectionFor(r.id)}>
                  Solicitar corrección
                </button>
              </>
            )}
          </div>
          {correctionFor === r.id && (
            <div className="mt-2 flex gap-2">
              <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Motivo de la corrección" className="input" />
              <button className="btn-primary" onClick={() => sendCorrection(r.id)}>
                Enviar
              </button>
            </div>
          )}
        </div>
      ))}
      {reports?.length === 0 && <p className="text-slate-400">Aún no hay reportes diarios en este proyecto.</p>}
    </div>
  );
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });
}

function statusLabel(s: string) {
  return { DRAFT: "Borrador", SUBMITTED: "Enviado", VALIDATED: "Validado", CLOSED: "Cerrado" }[s] ?? s;
}
function statusClasses(s: string, correctionRequested?: boolean) {
  if (correctionRequested && s === "DRAFT") return "bg-amber-100 text-amber-800";
  return (
    {
      DRAFT: "bg-slate-100 text-slate-600",
      SUBMITTED: "bg-blue-100 text-blue-700",
      VALIDATED: "bg-green-100 text-green-700",
      CLOSED: "bg-slate-200 text-slate-600",
    }[s] ?? "bg-slate-100 text-slate-600"
  );
}
