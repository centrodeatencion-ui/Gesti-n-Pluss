import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnnexApi, ProjectsApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import { useAuth } from "../../../auth/AuthContext";
import type { DeliveryAnnex, Project, ServiceAnnex } from "../../../api/types";
import { ANNEX_STATUS } from "../../../utils/starlink";
import logo from "../../../assets/logo.jpg";
import PhysicalSignDialog from "../../../components/PhysicalSignDialog";

/**
 * Anexo I (paso 2 del proceso Starlink). Formulario con las mismas casillas de la hoja de papel
 * "Hoja de Anexo PLUS SERVICE (STARLINKS)". Lo llena un administrador; lo que ya está en el proyecto
 * y en el informe (cliente, presupuesto, ID de servicio, equipos con serie) llega solo.
 * Se descarga en PDF y se envía al cliente para que su representante legal lo firme en línea.
 */
const BLUE = "#00b0f0";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });
const dt = (s?: string | null) => (s ? new Date(s).toLocaleString("es-GT", { dateStyle: "medium", timeStyle: "short" }) : "—");

export function AnnexTab({ project }: { project: Project }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.role === "ADMIN";
  const { data, refetch } = useQuery({ queryKey: ["annex", project.id], queryFn: () => AnnexApi.get(project.id) });
  const [form, setForm] = useState<DeliveryAnnex | null>(null);
  const [date, setDate] = useState<string>(today());
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [physicalOpen, setPhysicalOpen] = useState(false);

  const annex = data?.annex ?? null;
  const stamp = annex ? annex.updatedAt : data ? "new" : null;
  if (data && stamp !== loadedAt) {
    setForm(annex ? annex.data : data.defaults ?? {});
    setDate(annex ? annex.annexDate.slice(0, 10) : data.defaults?.date ?? today());
    setLoadedAt(stamp);
  }
  if (!data || !form) return <p className="text-slate-400">Cargando Anexo I…</p>;

  const editable = isAdmin && (!annex || annex.status === "DRAFT" || annex.status === "COMPLETED");

  async function run(fn: () => Promise<unknown>, ok: string): Promise<boolean> {
    setMsg(null);
    setBusy(true);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      await refetch();
      qc.invalidateQueries({ queryKey: ["project-process", project.id] });
      qc.invalidateQueries({ queryKey: ["delivery-act-defaults", project.id] });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: apiErrorMessage(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const save = () => (annex ? AnnexApi.update(project.id, date, form!) : AnnexApi.create(project.id, date, form!));

  return (
    <div className="space-y-3">
      {/* Barra de acciones */}
      <div className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-800">
              Anexo I {annex ? <span className="text-brand-700">{annex.docNumber}</span> : "· nuevo"}
              {annex && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-medium ${ANNEX_STATUS[annex.status].cls}`}>{ANNEX_STATUS[annex.status].label}</span>}
            </h2>
            <p className="text-xs text-slate-500">
              Va después del informe técnico y antes de la hoja de entrega. Cliente, presupuesto, ID de servicio y equipos con serie llegan solos del proyecto y del
              informe.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {editable && (
              <button className="btn-primary" disabled={busy} onClick={() => run(save, annex ? "Anexo guardado." : "Anexo I creado.")}>
                {annex ? "Guardar" : "Crear Anexo I"}
              </button>
            )}
            {annex && (
              <>
                <a className="btn-secondary" href={`${AnnexApi.pdfUrl(project.id)}?inline=1`} target="_blank" rel="noreferrer">
                  Vista previa PDF
                </a>
                {annex.status === "SIGNED" || annex.status === "DRAFT" ? (
                  <a className="btn-secondary" href={AnnexApi.pdfUrl(project.id)}>
                    {annex.status === "SIGNED" ? "⤓ Descargar PDF firmado" : "⤓ Descargar borrador"}
                  </a>
                ) : (
                  // Completo o enviado: PDF limpio, sin marca de agua, listo para imprimir y firmar a mano.
                  <button
                    className="btn-secondary"
                    disabled={busy}
                    onClick={async () => {
                      setMsg(null);
                      try {
                        if (editable) await save();
                        await AnnexApi.downloadForPrint(project.id);
                      } catch (e) {
                        setMsg({ ok: false, text: apiErrorMessage(e) });
                      }
                    }}
                  >
                    ⤓ Descargar para firma física
                  </button>
                )}
              </>
            )}
            {isAdmin && (annex?.status === "COMPLETED" || annex?.status === "SENT") && (
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={() => {
                  setMsg(null);
                  setPhysicalOpen(true);
                }}
              >
                ⤒ Subir anexo firmado
              </button>
            )}
            {isAdmin && annex?.status === "DRAFT" && (
              <button className="btn-primary bg-sky-600 hover:bg-sky-700" disabled={busy} onClick={() => run(async () => { await save(); await AnnexApi.complete(project.id); }, "Anexo I marcado como completo. Ya puede enviarse al cliente.")}>
                ✔ Marcar como completo
              </button>
            )}
            {isAdmin && annex?.status === "COMPLETED" && (
              <>
                <button className="btn-primary bg-green-700 hover:bg-green-800" disabled={busy} onClick={() => run(save, "Anexo guardado.").then((ok) => ok && setSendOpen(true))}>
                  ✉ Enviar al cliente para firma
                </button>
                <button className="btn-secondary" disabled={busy} onClick={() => run(() => AnnexApi.reopen(project.id), "El anexo volvió a borrador.")}>
                  Volver a borrador
                </button>
              </>
            )}
            {isAdmin && annex?.status === "SENT" && (
              <>
                <button className="btn-secondary" disabled={busy} onClick={() => setSendOpen(true)}>
                  Reenviar
                </button>
                <button
                  className="btn-secondary text-red-600"
                  disabled={busy}
                  onClick={() => confirm("¿Cancelar el envío? El enlace que recibió el cliente dejará de funcionar.") && run(() => AnnexApi.cancelSend(project.id), "Envío cancelado. Puede editar el anexo.")}
                >
                  Cancelar envío
                </button>
              </>
            )}
          </div>
        </div>
        {annex?.status === "SENT" && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Enviado a <b>{annex.sentTo}</b> el {dt(annex.sentAt)} · {annex.viewedAt ? `abierto el ${dt(annex.viewedAt)}` : "aún no lo abre"} · el enlace vence el {dt(annex.linkExpiresAt)}.
          </p>
        )}
        {annex?.status === "SIGNED" && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            ✔ Firmado por <b>{annex.signedName}</b>
            {annex.signedPosition ? ` (${annex.signedPosition})` : ""}
            {annex.signerIp
              ? ` el ${dt(annex.signedAt)} · IP ${annex.signerIp}. El PDF firmado se envió al cliente y a Plus Service.`
              : ` el ${annex.signedAt ? new Date(annex.signedAt).toLocaleDateString("es-GT", { timeZone: "UTC" }) : "—"} · firmado en papel (documento escaneado).`}
          </p>
        )}
        {annex?.status === "DRAFT" && (
          <p className="text-xs text-slate-500">
            Mientras está en borrador el PDF lleva la marca «BORRADOR». Al marcarlo como completo se puede enviar para firma digital o descargar limpio para firmarlo en
            papel y luego subirlo firmado.
          </p>
        )}
        {!isAdmin && <p className="text-xs text-slate-500">Solo un administrador puede llenar, completar y enviar el Anexo I.</p>}
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}
      </div>

      <AnnexSheet form={form} setForm={setForm} date={date} setDate={setDate} disabled={!editable} />

      {sendOpen && annex && (
        <SendAnnexDialog
          annex={annex}
          project={project}
          busy={busy}
          error={msg && !msg.ok ? msg.text : null}
          onClose={() => {
            setSendOpen(false);
            setMsg(null);
          }}
          onSend={(d) =>
            // Si el servidor rechaza el envío, la ventana queda abierta mostrando el motivo.
            run(() => AnnexApi.send(project.id, d), `Anexo I enviado a ${d.to}. Le avisaremos cuando lo firme.`).then((ok) => ok && setSendOpen(false))
          }
        />
      )}

      {physicalOpen && annex && (
        <PhysicalSignDialog
          title={`Registrar Anexo I ${annex.docNumber} firmado en físico`}
          defaultName={annex.data.clientLegalRep}
          busy={busy}
          error={msg && !msg.ok ? msg.text : null}
          onClose={() => {
            setPhysicalOpen(false);
            setMsg(null);
          }}
          onSave={(input, files) =>
            run(() => AnnexApi.physicalSign(project.id, input, files), "Anexo I registrado como firmado con el documento subido.").then((ok) => ok && setPhysicalOpen(false))
          }
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hoja (mismas casillas que el formato de papel)
// ---------------------------------------------------------------------------

function AnnexSheet({
  form,
  setForm,
  date,
  setDate,
  disabled,
}: {
  form: DeliveryAnnex;
  setForm: React.Dispatch<React.SetStateAction<DeliveryAnnex | null>>;
  date: string;
  setDate: (v: string) => void;
  disabled: boolean;
}) {
  const set = (patch: Partial<DeliveryAnnex>) => setForm((s) => ({ ...(s ?? {}), ...patch }));
  const field = (k: keyof DeliveryAnnex) => ({
    value: (form[k] as string) ?? "",
    disabled,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value }),
  });
  const services = form.services?.length ? form.services : [{}];
  const loan = form.loanEquipment ?? [];
  const loanRows = [...loan, ...Array(Math.max(0, 4 - loan.length)).fill({})] as NonNullable<DeliveryAnnex["loanEquipment"]>;
  const setLoan = (i: number, patch: Record<string, string>) => {
    const next = [...loanRows];
    next[i] = { ...next[i], ...patch };
    set({ loanEquipment: next.filter((r, j) => j < loan.length || r.description || r.quantity || r.value) });
  };

  return (
    <div className="overflow-x-auto">
      <div className="mx-auto min-w-[640px] max-w-[860px] space-y-4 rounded-sm border bg-white p-6 shadow-md sm:p-10">
        {/* Encabezado */}
        <div className="flex items-start gap-6">
          <img src={logo} alt="Plusservice" className="w-40 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <h1 className="text-center text-2xl font-bold text-slate-900">ANEXO I</h1>
            <Row label="Nombre de Servicio:">
              <Cell {...field("serviceName")} placeholder="Servicio de Starlink Estándar, Colonia…" />
            </Row>
            <Row label="ID de Servicio:" hint="Del informe (ingreso manual)">
              <Cell {...field("serviceId")} placeholder="ID del servicio" />
            </Row>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2">
            <b>FECHA:</b>
            <Cell className="w-32" {...field("place")} placeholder="Guatemala" />
            <input type="date" className="annex-cell w-40" value={date} disabled={disabled} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <b className="text-xs">No. de Presupuesto Autorizado:</b>
            <Cell className="w-36" {...field("quoteNumber")} placeholder="S0…" title="Viene del presupuesto de Odoo elegido en el informe" />
          </div>
        </div>

        {/* Información del enlace */}
        <Section title="INFORMACION DEL ENLACE">
          <div className="space-y-1.5 px-2 py-3">
            <Row label="Cliente:"><Cell {...field("client")} /></Row>
            <Row label="Contacto Tecnico:"><Cell {...field("contactTech")} /></Row>
            <Row label="Telefono:"><Cell {...field("phone")} /></Row>
            <Row label="Email:"><Cell type="email" {...field("email")} /></Row>
            <Row label="Direccion:"><Cell {...field("address")} /></Row>
            <Row label="Producto:"><Cell {...field("product")} /></Row>
            <Row label="Direccion de Instalacion:"><Cell {...field("installAddress")} /></Row>
            <Row label="Detalle de Instalacion:">
              <textarea className="annex-cell min-h-[44px]" rows={2} {...field("installDetail")} />
            </Row>
          </div>
        </Section>

        {/* Servicios */}
        <Grid
          head={["CANTIDAD", "DESCRIPCCION DEL SERVICIO", "TARIFA MENSUAL"]}
          widths={["w-28", "", "w-44"]}
          rows={services.map((s) => [s.quantity ?? "", s.description ?? "", s.monthlyFee ?? ""])}
          disabled={disabled}
          placeholders={["1", "Starlink Estándar", "Q 0.00"]}
          onCell={(i, c, v) => {
            const next = [...services];
            next[i] = { ...next[i], [["quantity", "description", "monthlyFee"][c]]: v };
            set({ services: next });
          }}
          onAdd={() => set({ services: [...services, {}] })}
          onRemove={(i) => set({ services: services.filter((_, j) => j !== i) })}
        />

        {/* Duración */}
        <Section title="DURACION DEL SERVICIO">
          <div className="p-2">
            <Cell {...field("duration")} placeholder="p. ej. 12 meses a partir de la firma de la hoja de entrega" />
          </div>
        </Section>

        {/* Facturación */}
        <Section title="INFORMACION DE FACTURACION">
          <div className="space-y-1.5 px-2 py-3">
            {(
              [
                ["name", "Nombre Cliente:"],
                ["nit", "NIT:"],
                ["address", "Direccion de Facturacion:"],
                ["phone", "Telefono:"],
              ] as const
            ).map(([k, label]) => (
              <Row key={k} label={label}>
                <Cell value={form.billing?.[k] ?? ""} disabled={disabled} onChange={(e) => set({ billing: { ...form.billing, [k]: e.target.value } })} />
              </Row>
            ))}
          </div>
        </Section>

        {/* Comodato */}
        <div>
          <Grid
            title="EQUIPO ENTREGA EN COMODATO"
            head={["CANTIDAD", "DESCRIPCCION DEL EQUIPO", "VALOR DEL EQUIPO"]}
            widths={["w-28", "", "w-44"]}
            small
            rows={loanRows.map((r) => [r.quantity ?? "", r.description ?? "", r.value ?? ""])}
            disabled={disabled}
            placeholders={["", "Equipo · modelo · S/N", "Q 0.00"]}
            onCell={(i, c, v) => setLoan(i, { [["quantity", "description", "value"][c]]: v })}
            onAdd={() => set({ loanEquipment: [...loanRows.filter((r) => r.description || r.quantity || r.value), {}, {}] })}
            onRemove={(i) => set({ loanEquipment: loanRows.filter((_, j) => j !== i).filter((r) => r.description || r.quantity || r.value) })}
          />
          <p className="mt-1 text-[11px] text-slate-400">Los equipos con número de serie que registraron los técnicos se agregan solos; solo escriba el valor de cada equipo.</p>
        </div>

        {/* Firmas */}
        <div className="grid grid-cols-2 gap-16 pt-12">
          <div className="text-center">
            <input className="annex-cell border-0 border-b border-black text-center" placeholder="Nombre del representante legal" {...field("clientLegalRep")} />
            <div className="text-sm">Representante Legal</div>
          </div>
          <div className="text-center">
            <input className="annex-cell border-0 border-b border-black text-center" {...field("plusLegalRep")} />
            <div className="text-sm">Representante Legal Plus Service</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border border-black">
      <div className="border-b border-black py-1 text-center text-sm font-bold" style={{ background: BLUE }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[170px_1fr] items-center gap-2">
      <label className="text-right text-xs font-bold text-slate-900" title={hint}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Cell({ className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`annex-cell ${className}`} {...props} />;
}

function Grid({
  title,
  head,
  widths,
  rows,
  placeholders,
  disabled,
  small,
  onCell,
  onAdd,
  onRemove,
}: {
  title?: string;
  head: string[];
  widths: string[];
  rows: string[][];
  placeholders: string[];
  disabled: boolean;
  small?: boolean;
  onCell: (row: number, col: number, value: string) => void;
  onAdd: () => void;
  onRemove: (row: number) => void;
}) {
  return (
    <div>
      <table className="w-full border-collapse text-sm">
        <thead>
          {title && (
            <tr>
              <th colSpan={head.length} className="border border-black py-1 text-center text-sm font-bold" style={{ background: BLUE }}>
                {title}
              </th>
              {!disabled && <th className="w-6" />}
            </tr>
          )}
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`border border-black py-1 font-bold ${small ? "text-xs" : ""} ${widths[i]}`} style={{ background: BLUE }}>
                {h}
              </th>
            ))}
            {!disabled && <th className="w-6" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, c) => (
                <td key={c} className="border border-black p-0">
                  <input
                    className={`w-full border-0 bg-transparent px-2 py-1 text-sm focus:bg-sky-50 focus:outline-none focus:ring-0 ${c === 0 ? "text-center" : c === 2 ? "text-right" : ""}`}
                    value={v}
                    placeholder={placeholders[c]}
                    disabled={disabled}
                    onChange={(e) => onCell(i, c, e.target.value)}
                  />
                </td>
              ))}
              {!disabled && (
                <td className="pl-1">
                  <button type="button" className="text-xs text-red-500 hover:text-red-700" onClick={() => onRemove(i)} aria-label="Quitar fila">
                    ✕
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!disabled && (
        <button type="button" className="mt-1 text-xs font-medium text-brand-600 hover:underline" onClick={onAdd}>
          + Agregar fila
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Envío digital
// ---------------------------------------------------------------------------

function SendAnnexDialog({
  annex,
  project,
  busy,
  error,
  onClose,
  onSend,
}: {
  annex: ServiceAnnex;
  project: Project;
  busy: boolean;
  error?: string | null;
  onClose: () => void;
  onSend: (d: { to: string; cc: string[]; message?: string }) => void;
}) {
  const { data: full } = useQuery({ queryKey: ["project", project.id], queryFn: () => ProjectsApi.get(project.id) });
  const contacts = (full?.client as { contacts?: { name: string; email?: string | null }[] } | undefined)?.contacts?.filter((c) => c.email) ?? [];
  const [to, setTo] = useState(annex.signerEmail ?? annex.data.email ?? "");
  const [cc, setCc] = useState("");
  const [message, setMessage] = useState("");
  const ccList = cc
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg space-y-3 rounded-xl bg-white p-4 shadow-xl">
        <h3 className="text-base font-semibold text-slate-800">Enviar {annex.docNumber} para firma</h3>
        <p className="text-xs text-slate-500">
          El representante legal del cliente recibe un correo con un enlace personal (vence en 30 días). Al abrirlo revisa el Anexo I y firma en pantalla; luego le llega el PDF
          firmado a él y a Plus Service.{annex.status === "SENT" && " Reenviar invalida el enlace anterior."}
        </p>
        <label className="block text-xs font-medium text-slate-500">
          Correo de quien firma *
          <input className="input mt-1" type="email" list="annex-emails" value={to} onChange={(e) => setTo(e.target.value)} />
          <datalist id="annex-emails">
            {contacts.map((c) => (
              <option key={c.email!} value={c.email!}>
                {c.name}
              </option>
            ))}
          </datalist>
        </label>
        <label className="block text-xs font-medium text-slate-500">
          Con copia a (opcional, separados por coma)
          <input className="input mt-1" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="ti@cliente.com, gerente@cliente.com" />
        </label>
        <label className="block text-xs font-medium text-slate-500">
          Mensaje (opcional)
          <textarea className="input mt-1" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">No se envió: {error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" disabled={busy || !to.includes("@")} onClick={() => onSend({ to: to.trim(), cc: ccList, message: message.trim() || undefined })}>
            {busy ? "Enviando…" : "Enviar"}
          </button>
        </div>
      </div>
    </div>
  );
}
