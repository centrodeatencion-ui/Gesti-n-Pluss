import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OdooApi, ProjectsApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import type { OdooQuotation } from "../../api/types";

const STATE_CLASSES: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  sent: "bg-blue-100 text-blue-700",
  sale: "bg-green-100 text-green-700",
  cancel: "bg-red-100 text-red-700",
};

const PAGE_SIZE = 20;

function money(value: number, currency: string) {
  return `${value.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function shortDate(value: string | null) {
  if (!value) return "—";
  const d = new Date(value.replace(" ", "T") + (value.length > 10 ? "Z" : ""));
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("es-GT");
}

export function OdooQuotationsPanel() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Búsqueda con pequeña espera para no consultar Odoo en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const status = useQuery({ queryKey: ["odoo-status"], queryFn: OdooApi.status });
  const list = useQuery({
    queryKey: ["odoo-quotations", q, state, page],
    queryFn: () => OdooApi.quotations({ q: q || undefined, state: state || undefined, page, pageSize: PAGE_SIZE }),
    enabled: !!status.data?.connected,
  });

  async function syncAll() {
    setMessage(null);
    try {
      const r = await OdooApi.sync();
      setMessage({ kind: "ok", text: `Se actualizaron ${r.updated} proyecto(s) desde Odoo.` });
      qc.invalidateQueries({ queryKey: ["odoo-quotations"] });
    } catch (err) {
      setMessage({ kind: "error", text: apiErrorMessage(err) });
    }
  }

  if (status.isLoading) return <p className="text-slate-400">Consultando Odoo…</p>;

  if (!status.data?.configured) {
    return (
      <div className="card space-y-2 text-sm text-slate-600">
        <p className="font-semibold text-slate-800">La integración con Odoo no está configurada.</p>
        <p>
          En <code>backend/.env</code> defina <code>ODOO_ENABLED=true</code>, <code>ODOO_DB</code> y <code>ODOO_API_KEY</code> (clave API de un
          usuario de Odoo con permiso de lectura en Ventas) y reinicie el servicio.
        </p>
      </div>
    );
  }

  if (!status.data.connected) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        No se pudo conectar con Odoo ({status.data.database}). {status.data.error}
      </div>
    );
  }

  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Buscar por número, cliente o referencia" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select
          className="input w-auto"
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos los estados</option>
          <option value="draft">Presupuesto</option>
          <option value="sent">Presupuesto enviado</option>
          <option value="sale">Orden de venta</option>
          <option value="cancel">Cancelado</option>
        </select>
        <button className="btn-secondary" onClick={syncAll}>
          Actualizar proyectos vinculados
        </button>
        <span className="ml-auto text-xs text-slate-400">
          Odoo: {status.data.database} · {total} resultado(s)
        </span>
      </div>

      {message && <p className={`text-sm ${message.kind === "ok" ? "text-green-700" : "text-red-600"}`}>{message.text}</p>}
      {list.isError && <p className="text-sm text-red-600">{apiErrorMessage(list.error)}</p>}
      {list.isLoading && <p className="text-slate-400">Cargando presupuestos…</p>}

      <div className="space-y-2">
        {list.data?.quotations.map((qt) => (
          <QuotationRow
            key={qt.id}
            quotation={qt}
            isAdmin={isAdmin}
            open={openId === qt.id}
            onToggle={() => setOpenId(openId === qt.id ? null : qt.id)}
            onChanged={(text) => {
              setMessage({ kind: "ok", text });
              qc.invalidateQueries({ queryKey: ["odoo-quotations"] });
            }}
          />
        ))}
        {list.data && list.data.quotations.length === 0 && <p className="text-slate-400">Sin presupuestos para mostrar.</p>}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </button>
          <span className="text-slate-500">
            Página {page} de {pages}
          </span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
}

function QuotationRow({
  quotation: qt,
  isAdmin,
  open,
  onToggle,
  onChanged,
}: {
  quotation: OdooQuotation;
  isAdmin: boolean;
  open: boolean;
  onToggle: () => void;
  onChanged: (text: string) => void;
}) {
  const qc = useQueryClient();
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const detail = useQuery({ queryKey: ["odoo-quotation", qt.id], queryFn: () => OdooApi.quotation(qt.id), enabled: open });
  const projects = useQuery({ queryKey: ["projects", "odoo-link"], queryFn: () => ProjectsApi.list(), enabled: open && isAdmin && !qt.project });

  async function run(action: () => Promise<string>) {
    setError(null);
    setBusy(true);
    try {
      onChanged(await action());
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={onToggle} aria-expanded={open}>
        <div>
          <div className="font-semibold text-slate-800">
            {qt.number}
            <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATE_CLASSES[qt.state] ?? "bg-slate-100"}`}>{qt.stateLabel}</span>
          </div>
          <div className="text-xs text-slate-500">
            {qt.partnerName ?? "Sin cliente"} · {shortDate(qt.dateOrder)}
            {qt.salesperson ? ` · ${qt.salesperson}` : ""}
          </div>
        </div>
        <div className="text-right">
          <div className="font-semibold text-slate-800">{money(qt.amountTotal, qt.currency)}</div>
          <div className="text-xs">
            {qt.project ? (
              <span className="text-green-700">
                Proyecto {qt.project.code}
              </span>
            ) : (
              <span className="text-slate-400">Sin proyecto</span>
            )}
          </div>
        </div>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t pt-3 text-sm">
          {detail.isLoading && <p className="text-slate-400">Cargando detalle…</p>}
          {detail.data && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">Descripción</th>
                    <th className="py-1 pr-2 text-right">Cant.</th>
                    <th className="py-1 pr-2 text-right">Precio</th>
                    <th className="py-1 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.data.lines.map((l) =>
                    l.kind === "product" ? (
                      <tr key={l.id} className="border-t">
                        <td className="py-1 pr-2">{l.description}</td>
                        <td className="py-1 pr-2 text-right">{l.quantity}</td>
                        <td className="py-1 pr-2 text-right">{money(l.unitPrice, qt.currency)}</td>
                        <td className="py-1 text-right">{money(l.subtotal, qt.currency)}</td>
                      </tr>
                    ) : (
                      <tr key={l.id} className="border-t">
                        <td colSpan={4} className={`py-1 ${l.kind === "line_section" ? "font-semibold text-slate-700" : "italic text-slate-500"}`}>
                          {l.description}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
                <tfoot className="text-slate-700">
                  <tr className="border-t">
                    <td colSpan={3} className="py-1 text-right">Subtotal</td>
                    <td className="py-1 text-right">{money(qt.amountUntaxed, qt.currency)}</td>
                  </tr>
                  <tr>
                    <td colSpan={3} className="py-1 text-right">Impuestos</td>
                    <td className="py-1 text-right">{money(qt.amountTax, qt.currency)}</td>
                  </tr>
                  <tr className="font-semibold">
                    <td colSpan={3} className="py-1 text-right">Total</td>
                    <td className="py-1 text-right">{money(qt.amountTotal, qt.currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {qt.project && (
              <Link className="btn-secondary" to={`/proyectos/${qt.project.id}`}>
                Ver proyecto {qt.project.code}
              </Link>
            )}
            {qt.odooUrl && (
              <a className="btn-secondary" href={qt.odooUrl} target="_blank" rel="noreferrer">
                Abrir en Odoo
              </a>
            )}
            {isAdmin && (
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const r = await OdooApi.importClient(qt.id);
                    qc.invalidateQueries({ queryKey: ["clients"] });
                    return r.created ? `Cliente "${r.client.name}" creado desde Odoo.` : `El cliente "${r.client.name}" ya existía en la aplicación.`;
                  })
                }
              >
                Importar cliente
              </button>
            )}
          </div>

          {isAdmin && !qt.project && (
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Vincular a proyecto…</option>
                {projects.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
              <button
                className="btn-primary"
                disabled={!projectId || busy}
                onClick={() =>
                  run(async () => {
                    await OdooApi.link(qt.id, projectId);
                    qc.invalidateQueries({ queryKey: ["project", projectId] });
                    return `Presupuesto ${qt.number} vinculado al proyecto.`;
                  })
                }
              >
                Vincular
              </button>
            </div>
          )}
          {error && <p className="text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
