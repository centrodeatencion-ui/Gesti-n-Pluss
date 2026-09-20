import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Project } from "../../../api/types";
import { ProjectsApi } from "../../../api/resources";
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
      <div className="card">
        <h3 className="mb-3 text-sm font-semibold uppercase text-slate-500">Resumen financiero</h3>
        <dl className="space-y-2 text-sm">
          <Row label="Monto cotizado" value={`${quoted.toLocaleString()} ${form.currency}`} />
          <Row label="Anticipo recibido" value={`${advance.toLocaleString()} ${form.currency}`} />
          <Row label="Saldo pendiente" value={`${balance.toLocaleString()} ${form.currency}`} highlight />
        </dl>
      </div>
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
