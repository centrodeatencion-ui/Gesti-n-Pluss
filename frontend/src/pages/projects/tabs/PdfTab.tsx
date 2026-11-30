import { useState } from "react";
import { PdfApi } from "../../../api/resources";
import type { Project } from "../../../api/types";

/**
 * Reportes PDF complementarios. El "reporte de avance con IA" se retiró (24/11/2026): lo reemplazan
 * los informes de la pestaña Informes (del día, de avance y final), con formato profesional.
 */
export function PdfTab({ project }: { project: Project }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Informes para el cliente</h3>
        <p className="text-sm text-slate-600">
          El informe del día, el informe de avance y el informe final se generan desde la pestaña <b>Informes</b>, con portada, logo del cliente, bitácora
          diaria, registro fotográfico y firmas.
        </p>
      </div>

      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Reporte histórico (tabla de reportes diarios)</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Desde</span>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Hasta</span>
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <a
          className={`btn-primary inline-block ${!from || !to ? "pointer-events-none opacity-50" : ""}`}
          href={from && to ? PdfApi.historicalUrl(project.id, from, to) : "#"}
          target="_blank"
          rel="noreferrer"
        >
          Descargar PDF histórico
        </a>
      </div>
    </div>
  );
}
