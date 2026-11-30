import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Project } from "../../../api/types";
import { ProjectsApi, OdooApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import { useAuth } from "../../../auth/AuthContext";

export function FinanceTab({ project }: { project: Project }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canEdit = user?.role === "ADMIN";
  const [form, setForm] = useState({
    quotationNumber: project.financial?.quotationNumber ?? "",
    quotedAmount: project.financial?.quotedAmount ?? "",
    closedAmount: project.financial?.closedAmount ?? "",
    advanceReceived: project.financial?.advanceReceived ?? "",
    currency: project.financial?.currency ?? "GTQ",
    financialStatus: project.financial?.financialStatus ?? "",
  });

  async function save() {
    await ProjectsApi.updateFinancial(project.id, {
      ...form,
      quotedAmount: form.quotedAmount ? Number(form.quotedAmount) : undefined,
      closedAmount: form.closedAmount ? Number(form.closedAmount) : undefined,
      advanceReceived: form.advanceReceived ? Number(form.advanceReceived) : undefined,
    });
    qc.invalidateQueries({ queryKey: ["project", project.id] });
  }

  const quoted = Number(form.quotedAmount || 0);
  const advance = Number(form.advanceReceived || 0);
  const balance = quoted - advance;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Datos comerciales</h3>
        {["quotationNumber", "quotedAmount", "closedAmount", "advanceReceived", "currency", "financialStatus"].map((key) => (
          <label key={key} className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">{fieldLabel(key)}</span>
            <input
              className="input"
              disabled={!canEdit}
              value={(form as any)[key]}
              onChange={(e) => setForm((s) => ({ ...s, [key]: e.target.value }))}
            />
          </label>
        ))}
        {canEdit && (
          <button className="btn-primary" onClick={save}>
            Guardar
          </button>
        )}
      </div>
      <div className="space-y-4">
        <div className="card">
          <h3 className="mb-3 text-sm font-semibold uppercase text-slate-500">Resumen financiero</h3>
          <dl className="space-y-2 text-sm">
            <Row label="Monto cotizado" value={`${quoted.toLocaleString()} ${form.currency}`} />
            <Row label="Anticipo recibido" value={`${advance.toLocaleString()} ${form.currency}`} />
            <Row label="Saldo pendiente" value={`${balance.toLocaleString()} ${form.currency}`} highlight />
          </dl>
        </div>
        <OdooLinkCard project={project} canEdit={canEdit} />
      </div>
    </div>
  );
}

/** Vínculo con el presupuesto de Odoo: Odoo es el dueño del número, monto y estado. */
function OdooLinkCard({ project, canEdit }: { project: Project; canEdit: boolean }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fin = project.financial;

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      qc.invalidateQueries({ queryKey: ["project", project.id] });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-2 text-sm">
      <h3 className="text-sm font-semibold uppercase text-slate-500">Presupuesto en Odoo</h3>
      {fin?.odooOrderId ? (
        <>
          <p>
            Vinculado a <b>{fin.quotationNumber}</b> ({fin.financialStatus ?? "—"}).
            {fin.odooSyncedAt && <span className="text-slate-400"> Actualizado {new Date(fin.odooSyncedAt).toLocaleString("es-GT")}.</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={busy} onClick={() => run(() => OdooApi.sync(project.id))}>
              Actualizar desde Odoo
            </button>
            {canEdit && (
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={() => confirm("¿Quitar el vínculo con Odoo? Se conservan el número y el monto actuales.") && run(() => OdooApi.unlink(project.id))}
              >
                Quitar vínculo
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="text-slate-500">Sin vincular. Vincule el presupuesto desde Administrativo → Presupuestos Odoo.</p>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex justify-between border-b pb-1">
      <dt className="text-slate-500">{label}</dt>
      <dd className={highlight ? "font-semibold text-brand-700" : ""}>{value}</dd>
    </div>
  );
}

function fieldLabel(key: string) {
  return (
    {
      quotationNumber: "Número de cotización",
      quotedAmount: "Monto cotizado",
      closedAmount: "Monto cerrado",
      advanceReceived: "Anticipo recibido",
      currency: "Moneda",
      financialStatus: "Estado financiero",
    }[key] ?? key
  );
}
