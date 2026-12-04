import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnnexApi, DeliveryActsApi } from "../../../api/resources";
import { ANNEX_STATUS, isStarlinkProject } from "../../../utils/starlink";
import { apiErrorMessage } from "../../../api/client";
import { useAuth } from "../../../auth/AuthContext";
import { formatDateOnly } from "../../../utils/dates";
import type { DeliveryAct, DeliveryActDefaults, DeliveryActInput, DeliveryAnnex, Project } from "../../../api/types";
import { EquipmentEditor, cleanEquipment } from "../../../components/EquipmentEditor";
import { SignaturePad } from "../../../components/SignaturePad";
import PhysicalSignDialog from "../../../components/PhysicalSignDialog";
import { resolveTemplate } from "./workReportTemplates";

/**
 * Acta de entrega y aceptación (con Anexo I opcional): se llena aquí, se envía por correo al cliente
 * con un enlace personal y el cliente la firma en pantalla. Al firmar, el PDF firmado llega al cliente
 * y a Plus Service, y queda aquí para descargarlo.
 */
export function DeliveryActsTab({ project }: { project: Project }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  if (creating) return <NewAct project={project} onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpenId(id); }} />;
  if (openId) return <ActEditor project={project} actId={openId} onClose={() => setOpenId(null)} />;
  return <ActList project={project} onOpen={setOpenId} onNew={() => setCreating(true)} />;
}

const STATUS: Record<DeliveryAct["status"], { label: string; cls: string }> = {
  DRAFT: { label: "Borrador", cls: "bg-slate-100 text-slate-600" },
  SENT: { label: "Enviada · pendiente de firma", cls: "bg-amber-100 text-amber-800" },
  SIGNED: { label: "Firmada", cls: "bg-green-100 text-green-700" },
};
const actNo = (n: number) => `ACT-${String(n).padStart(6, "0")}`;
const dt = (s?: string | null) => (s ? new Date(s).toLocaleString("es-GT", { dateStyle: "medium", timeStyle: "short" }) : "—");

function Pill({ act }: { act: DeliveryAct }) {
  const s = STATUS[act.status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${s.cls}`}>
      {s.label}
      {act.status === "SIGNED" && act.conformity === "NO" ? " · NO conforme" : ""}
    </span>
  );
}

function ActList({ project, onOpen, onNew }: { project: Project; onOpen: (id: string) => void; onNew: () => void }) {
  const { data: acts, isLoading } = useQuery({ queryKey: ["delivery-acts", project.id], queryFn: () => DeliveryActsApi.list(project.id) });
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">Acta de entrega y aceptación</h2>
          <p className="text-sm text-slate-500">
            Se llena con los datos del proyecto y los equipos instalados, se envía por correo y el cliente la firma desde su teléfono o computadora. El documento firmado le llega al
            cliente y a Plus Service.
          </p>
        </div>
        <button className="btn-primary" onClick={onNew} disabled={!!project.deletedAt}>
          + Nueva acta
        </button>
      </div>
      {isLoading && <p className="text-slate-400">Cargando…</p>}
      {acts?.length === 0 && <p className="text-sm text-slate-400">Aún no hay actas de entrega en este proyecto.</p>}
      {acts?.map((a) => (
        <button key={a.id} className="card block w-full text-left hover:border-brand-300" onClick={() => onOpen(a.id)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-slate-800">
              {actNo(a.number)} · {a.serviceType || "Acta de entrega"}
            </div>
            <Pill act={a} />
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Fecha {formatDateOnly(a.actDate)} · Firma: {a.signedName ?? a.clientSignerName ?? "—"}
            {a.status === "SENT" && ` · enviada a ${a.sentTo} el ${dt(a.sentAt)}${a.viewedAt ? ` · abierta el ${dt(a.viewedAt)}` : " · aún no la abre"}`}
            {a.status === "SIGNED" && ` · firmada el ${dt(a.signedAt)}`}
          </div>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------

type Form = Required<Pick<DeliveryActInput, "actDate">> & {
  [K in Exclude<keyof DeliveryActInput, "actDate" | "equipment" | "includeAnnex" | "annex">]: string;
} & { equipment: NonNullable<DeliveryActInput["equipment"]>; includeAnnex: boolean; annex: DeliveryAnnex };

function toForm(a: DeliveryActInput): Form {
  return {
    actDate: a.actDate.slice(0, 10),
    installationNumber: a.installationNumber ?? "",
    serviceType: a.serviceType ?? "",
    deliveryAddress: a.deliveryAddress ?? "",
    publicIp: a.publicIp ?? "",
    gateway: a.gateway ?? "",
    worksDone: a.worksDone ?? "",
    clientSignerName: a.clientSignerName ?? "",
    clientSignerPosition: a.clientSignerPosition ?? "",
    clientSignerEmail: a.clientSignerEmail ?? "",
    clientItName: a.clientItName ?? "",
    clientItPosition: a.clientItPosition ?? "",
    technicianName: a.technicianName ?? "",
    technicianPosition: a.technicianPosition ?? "",
    engineerName: a.engineerName ?? "",
    equipment: a.equipment ?? [],
    includeAnnex: !!a.includeAnnex,
    annex: a.annex ?? {},
  };
}

function toPayload(f: Form): DeliveryActInput {
  const noIp = f.publicIp === NO_IP;
  return {
    ...f,
    equipment: cleanEquipment(f.equipment),
    clientSignerEmail: f.clientSignerEmail.trim() || null,
    publicIp: f.publicIp.replace(/\s+/g, "") ? (noIp ? NO_IP : f.publicIp.replace(/\s+/g, "")) : null,
    gateway: noIp ? null : f.gateway.trim() || null,
  };
}

// ---- IP pública / puerta de enlace ----
const NO_IP = "No aplica";
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const toInt = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);
const toIp = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");

/** Revisa IP/prefijo y puerta de enlace; devuelve error o una ayuda con el rango de la subred. */
function checkNetwork(publicIp: string, gateway: string): { error?: string; info?: string } {
  const ip = publicIp.replace(/\s+/g, "");
  if (!ip || ip === NO_IP) return {};
  if (IPV4.test(ip)) return { error: `Agregue el prefijo de la IP (p. ej. ${ip}/30), tal como la asignó el proveedor.` };
  const m = /^([\d.]+)\/(\d{1,2})$/.exec(ip);
  if (!m || !IPV4.test(m[1]) || Number(m[2]) < 8 || Number(m[2]) > 32) return { error: "Escriba la IP con su prefijo, p. ej. 190.56.10.20/30." };
  const prefix = Number(m[2]);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (toInt(m[1]) & mask) >>> 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;
  const info =
    prefix >= 31
      ? `Máscara ${toIp(mask)}`
      : `Máscara ${toIp(mask)} · red ${toIp(net)} · utilizables ${toIp(net + 1)} – ${toIp(bcast - 1)}`;
  const own = toInt(m[1]);
  if (prefix < 31 && (own === net || own === bcast)) return { info, error: "La IP pública es la dirección de red o de broadcast de esa subred; revise la IP asignada." };
  const gw = gateway.trim();
  if (!gw) return { info, error: "Falta la puerta de enlace asignada." };
  if (!IPV4.test(gw)) return { info, error: "Puerta de enlace inválida (IPv4)." };
  if (gw === m[1]) return { info, error: "La puerta de enlace no puede ser la misma IP pública." };
  if (prefix < 31) {
    const g = toInt(gw);
    if (((g & mask) >>> 0) !== net) return { info, error: `La puerta de enlace no pertenece a la subred ${toIp(net)}/${prefix}.` };
    if (g === net || g === bcast) return { info, error: "La puerta de enlace es la dirección de red o de broadcast." };
  }
  return { info };
}

function NewAct({ project, onCancel, onCreated }: { project: Project; onCancel: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const { data: defaults } = useQuery({ queryKey: ["delivery-act-defaults", project.id], queryFn: () => DeliveryActsApi.defaults(project.id), gcTime: 0 });
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (defaults && !form) setForm(toForm(defaults));
  if (!form || !defaults) return <p className="text-slate-400">Preparando el acta con los datos del proyecto…</p>;

  async function create() {
    setError(null);
    setBusy(true);
    try {
      const act = await DeliveryActsApi.create(project.id, toPayload(form!));
      qc.invalidateQueries({ queryKey: ["delivery-acts", project.id] });
      onCreated(act.id);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">Nueva acta de entrega</h2>
        <button className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      <p className="text-sm text-slate-500">Se precargó con el proyecto, el cliente y el último informe. Revise los datos, sobre todo los números de serie.</p>
      <ActFields form={form} setForm={setForm as React.Dispatch<React.SetStateAction<Form>>} project={project} defaults={defaults} />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy} onClick={create}>
          {busy ? "Guardando…" : "Crear acta"}
        </button>
      </div>
    </div>
  );
}

function ActFields({ form, setForm, project, defaults, disabled }: { form: Form; setForm: React.Dispatch<React.SetStateAction<Form>>; project: Project; defaults?: DeliveryActDefaults; disabled?: boolean }) {
  type TextKey = Exclude<keyof Form, "equipment" | "includeAnnex" | "annex">;
  const f = (key: TextKey) => ({
    value: form[key] as string,
    disabled,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((s) => ({ ...s, [key]: e.target.value })),
  });
  const ax = form.annex;
  const setAx = (patch: Partial<DeliveryAnnex>) => setForm((s) => ({ ...s, annex: { ...s.annex, ...patch } }));
  const axf = (key: keyof DeliveryAnnex) => ({ value: (ax[key] as string) ?? "", disabled, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setAx({ [key]: e.target.value }) });
  const suggestions = resolveTemplate(project.reportTemplateKey, project.reportTemplateOptions)?.equipment ?? [];
  // Proceso Starlink: el Anexo I tiene su propio paso y pestaña; aquí solo se muestra su estado.
  const { data: annexInfo } = useQuery({ queryKey: ["annex", project.id], queryFn: () => AnnexApi.get(project.id) });
  const starlinkAnnex = isStarlinkProject(project) || !!annexInfo?.annex;

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
        Los equipos con su número de serie, la IP pública, la puerta de enlace y el trabajo realizado se toman solos del informe y de los reportes del técnico. Solo complete
        lo que falte.
      </p>
      <Box title="Procedimiento de entrega y aceptación">
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Fecha">
            <input type="date" className="input" {...f("actDate")} />
          </L>
          <L label="No. de instalación">
            <input className="input" {...f("installationNumber")} />
          </L>
          <L label="Tipo de servicio">
            <input className="input" {...f("serviceType")} />
          </L>
          <L label="Dirección física de entrega">
            <input className="input" {...f("deliveryAddress")} />
          </L>
          <L label="Trabajo realizado" className="sm:col-span-2">
            <textarea className="input min-h-[90px]" {...f("worksDone")} />
          </L>
        </div>
      </Box>

      <Box title="IP pública y puerta de enlace asignadas *">
        {(() => {
          const noIp = form.publicIp === NO_IP;
          const net = checkNetwork(form.publicIp, form.gateway);
          return (
            <div className="space-y-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <L label="IP pública / prefijo (con su barra)">
                  <input
                    className="input font-mono"
                    placeholder="190.56.10.20/30"
                    inputMode="decimal"
                    disabled={disabled || noIp}
                    value={noIp ? "" : form.publicIp}
                    onChange={(e) => setForm((s) => ({ ...s, publicIp: e.target.value }))}
                  />
                </L>
                <L label="Puerta de enlace asignada">
                  <input
                    className="input font-mono"
                    placeholder="190.56.10.21"
                    inputMode="decimal"
                    disabled={disabled || noIp}
                    value={noIp ? "" : form.gateway}
                    onChange={(e) => setForm((s) => ({ ...s, gateway: e.target.value }))}
                  />
                </L>
              </div>
              {!noIp && net.info && <p className="font-mono text-xs text-slate-500">{net.info}</p>}
              {!noIp && form.publicIp && net.error && <p className="text-xs text-red-600">{net.error}</p>}
              {!noIp && !form.publicIp && <p className="text-xs text-amber-700">Obligatorio para enviar el acta al cliente.</p>}
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={noIp}
                  onChange={(e) => setForm((s) => ({ ...s, publicIp: e.target.checked ? NO_IP : "", gateway: "" }))}
                />
                No aplica (el servicio no tiene IP pública asignada)
              </label>
            </div>
          );
        })()}
      </Box>

      <Box title="Equipos utilizados y números de serie">
        <EquipmentEditor value={form.equipment} onChange={(equipment) => setForm((s) => ({ ...s, equipment }))} suggestions={suggestions} disabled={disabled} />
      </Box>

      <Box title="Recepción (firmantes)">
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Contacto local del cliente (firma)">
            <input className="input" {...f("clientSignerName")} />
          </L>
          <L label="Cargo">
            <input className="input" {...f("clientSignerPosition")} />
          </L>
          <L label="Correo del cliente (recibe el enlace de firma)">
            <input className="input" type="email" list="client-emails" {...f("clientSignerEmail")} />
            <datalist id="client-emails">
              {defaults?.clientEmails.map((c) => (
                <option key={c.email} value={c.email}>
                  {c.name}
                </option>
              ))}
            </datalist>
          </L>
          <div />
          <L label="Contacto IT del cliente (opcional)">
            <input className="input" {...f("clientItName")} />
          </L>
          <L label="Cargo contacto IT">
            <input className="input" {...f("clientItPosition")} />
          </L>
          <L label="Técnico en sitio Plus Service">
            <input className="input" {...f("technicianName")} />
          </L>
          <L label="Cargo del técnico">
            <input className="input" {...f("technicianPosition")} />
          </L>
          <L label="Ingeniero de configuración Plus Service">
            <input className="input" {...f("engineerName")} />
          </L>
        </div>
      </Box>

      {starlinkAnnex ? (
        <Box title="Anexo I (proceso Starlink)">
          {annexInfo?.annex ? (
            <p className="text-sm text-slate-600">
              Se usa el <b>{annexInfo.annex.docNumber}</b> del proyecto{" "}
              <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${ANNEX_STATUS[annexInfo.annex.status].cls}`}>{ANNEX_STATUS[annexInfo.annex.status].label}</span>.{" "}
              {annexInfo.annex.status === "SIGNED"
                ? "Ya está firmado por separado, así que no se repite en esta hoja."
                : "Se adjunta a esta hoja de entrega y el cliente lo firma junto con ella."}{" "}
              Para cambiarlo vaya a la pestaña <b>Anexo I</b>.
            </p>
          ) : (
            <p className="text-sm text-amber-700">
              Este proyecto aún no tiene Anexo I. Llénelo en la pestaña <b>Anexo I</b> y márquelo como completo antes de enviar esta hoja de entrega.
            </p>
          )}
        </Box>
      ) : (
      <Box
        title="Anexo I (servicio, facturación y equipo en comodato)"
        right={
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.includeAnnex} disabled={disabled} onChange={(e) => setForm((s) => ({ ...s, includeAnnex: e.target.checked }))} /> Incluir Anexo I
          </label>
        }
      >
        {!form.includeAnnex ? (
          <p className="text-xs text-slate-400">Actívelo para servicios con mensualidad (p. ej. Starlink) o equipo entregado en comodato.</p>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <L label="Nombre de servicio" className="sm:col-span-2">
                <input className="input" {...axf("serviceName")} />
              </L>
              <L label="ID de servicio">
                <input className="input" {...axf("serviceId")} />
              </L>
              <L label="Lugar (fecha)">
                <input className="input" {...axf("place")} />
              </L>
              <L label="No. de presupuesto autorizado">
                <input className="input" {...axf("quoteNumber")} />
              </L>
              <L label="Producto">
                <input className="input" {...axf("product")} />
              </L>
            </div>
            <div className="text-xs font-semibold uppercase text-sky-700">Información del enlace</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="Cliente">
                <input className="input" {...axf("client")} />
              </L>
              <L label="Contacto técnico">
                <input className="input" {...axf("contactTech")} />
              </L>
              <L label="Teléfono">
                <input className="input" {...axf("phone")} />
              </L>
              <L label="Email">
                <input className="input" {...axf("email")} />
              </L>
              <L label="Dirección">
                <input className="input" {...axf("address")} />
              </L>
              <L label="Dirección de instalación">
                <input className="input" {...axf("installAddress")} />
              </L>
              <L label="Detalle de instalación" className="sm:col-span-2">
                <textarea className="input" rows={2} {...axf("installDetail")} />
              </L>
            </div>
            <Rows
              title="Servicios (cantidad · descripción · tarifa mensual)"
              rows={ax.services ?? []}
              cols={[
                ["quantity", "Cant.", "w-20"],
                ["description", "Descripción del servicio", "flex-1 min-w-[200px]"],
                ["monthlyFee", "Tarifa mensual", "w-36"],
              ]}
              disabled={disabled}
              onChange={(services) => setAx({ services })}
            />
            <L label="Duración del servicio">
              <input className="input" placeholder="p. ej. 12 meses" {...axf("duration")} />
            </L>
            <div className="text-xs font-semibold uppercase text-sky-700">Información de facturación</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["name", "Nombre cliente"],
                  ["nit", "NIT"],
                  ["address", "Dirección de facturación"],
                  ["phone", "Teléfono"],
                ] as const
              ).map(([k, label]) => (
                <L key={k} label={label}>
                  <input className="input" disabled={disabled} value={ax.billing?.[k] ?? ""} onChange={(e) => setAx({ billing: { ...ax.billing, [k]: e.target.value } })} />
                </L>
              ))}
            </div>
            <Rows
              title="Equipo entregado en comodato (cantidad · descripción · valor)"
              rows={ax.loanEquipment ?? []}
              cols={[
                ["quantity", "Cant.", "w-20"],
                ["description", "Descripción del equipo", "flex-1 min-w-[200px]"],
                ["value", "Valor", "w-36"],
              ]}
              disabled={disabled}
              onChange={(loanEquipment) => setAx({ loanEquipment })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="Representante legal del cliente">
                <input className="input" {...axf("clientLegalRep")} />
              </L>
              <L label="Representante legal Plus Service">
                <input className="input" {...axf("plusLegalRep")} />
              </L>
            </div>
          </div>
        )}
      </Box>
      )}
    </div>
  );
}

function Rows<T extends Record<string, string | undefined>>({
  title,
  rows,
  cols,
  onChange,
  disabled,
}: {
  title: string;
  rows: T[];
  cols: [keyof T & string, string, string][];
  onChange: (rows: T[]) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-500">{title}</div>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            {cols.map(([k, ph, cls]) => (
              <input key={k} className={`input ${cls}`} placeholder={ph} disabled={disabled} value={r[k] ?? ""} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
            ))}
            {!disabled && (
              <button type="button" className="px-2 text-red-600" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Quitar fila">
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {!disabled && (
        <button type="button" className="mt-1 text-xs font-medium text-brand-600 hover:underline" onClick={() => onChange([...rows, {} as T])}>
          + Agregar fila
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor: guardar, firmas de Plus Service, enviar y seguimiento de la firma
// ---------------------------------------------------------------------------

function ActEditor({ project, actId, onClose }: { project: Project; actId: string; onClose: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: act, refetch } = useQuery({ queryKey: ["delivery-act", project.id, actId], queryFn: async () => (await DeliveryActsApi.list(project.id)).find((a) => a.id === actId) ?? null });
  const { data: defaults } = useQuery({ queryKey: ["delivery-act-defaults", project.id], queryFn: () => DeliveryActsApi.defaults(project.id) });
  const [form, setForm] = useState<Form | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [signing, setSigning] = useState<"technician" | "engineer" | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [physicalOpen, setPhysicalOpen] = useState(false);
  const { data: annexInfo } = useQuery({ queryKey: ["annex", project.id], queryFn: () => AnnexApi.get(project.id) });

  if (act && loadedAt !== act.updatedAt) {
    setForm(toForm(act as DeliveryActInput));
    setLoadedAt(act.updatedAt);
  }
  if (act === null) return <p className="text-slate-400">Acta no encontrada.</p>;
  if (!act || !form) return <p className="text-slate-400">Cargando…</p>;
  const editable = act.status === "DRAFT";

  const refresh = async () => {
    await refetch();
    qc.invalidateQueries({ queryKey: ["delivery-acts", project.id] });
  };

  async function run(fn: () => Promise<unknown>, ok: string): Promise<boolean> {
    setMsg(null);
    setBusy(true);
    try {
      await fn();
      await refresh();
      setMsg({ ok: true, text: ok });
      return true;
    } catch (err) {
      setMsg({ ok: false, text: apiErrorMessage(err) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(() => DeliveryActsApi.update(project.id, act.id, toPayload(form)), "Cambios guardados.");

  // Lo mismo que revisa el servidor al enviar, mostrado antes para que no sea una sorpresa.
  const blockers: string[] = [];
  if (!form.clientSignerName.trim()) blockers.push("Nombre del contacto del cliente que firmará (Recepción).");
  if (form.publicIp !== NO_IP) {
    const net = checkNetwork(form.publicIp, form.gateway);
    if (!form.publicIp.trim()) blockers.push("IP pública con su prefijo (p. ej. 168.243.82.68/30) y la puerta de enlace, o marcar «No aplica».");
    else if (net.error) blockers.push(net.error);
  }
  const annexStatus = annexInfo?.annex?.status;
  if (isStarlinkProject(project) && (!annexStatus || annexStatus === "DRAFT")) {
    blockers.push(annexStatus ? "Marcar el Anexo I como completo (pestaña «Anexo I»)." : "Llenar el Anexo I del proyecto (pestaña «Anexo I») y marcarlo como completo.");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <button className="text-sm text-brand-600 hover:underline" onClick={onClose}>
            ← Actas de entrega
          </button>
          <h2 className="text-lg font-semibold text-slate-800">
            {actNo(act.number)} <Pill act={act} />
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn-secondary" href={`${DeliveryActsApi.pdfUrl(project.id, act.id)}?inline=1`} target="_blank" rel="noreferrer">
            {act.status === "SIGNED" ? "Ver acta firmada" : "Vista previa PDF"}
          </a>
          {act.status === "SIGNED" && (
            <a className="btn-secondary" href={DeliveryActsApi.pdfUrl(project.id, act.id)}>
              Descargar
            </a>
          )}
          {editable && (
            <button className="btn-secondary" disabled={busy} onClick={save}>
              Guardar
            </button>
          )}
          {act.status !== "SIGNED" && (
            <button
              className="btn-secondary"
              disabled={busy}
              title="PDF limpio, sin marca de agua, para imprimir y firmar a mano"
              onClick={async () => {
                if (editable && !(await save())) return;
                setMsg(null);
                try {
                  await DeliveryActsApi.downloadForPrint(project.id, act.id);
                } catch (err) {
                  setMsg({ ok: false, text: apiErrorMessage(err) });
                }
              }}
            >
              ⤓ Descargar para firma física
            </button>
          )}
          {act.status !== "SIGNED" && user?.role === "ADMIN" && (
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() => {
                setMsg(null);
                setPhysicalOpen(true);
              }}
            >
              ⤒ Subir acta firmada
            </button>
          )}
          {editable && (
            <button
              className="btn-primary"
              disabled={busy}
              onClick={async () => {
                if (await save()) setSendOpen(true);
              }}
            >
              ✉ Enviar al cliente para firma
            </button>
          )}
        </div>
      </div>
      {act.status !== "SIGNED" && (
        <p className="text-xs text-slate-500">
          Firma digital: «Enviar al cliente para firma». Firma en papel: «Descargar para firma física», imprimir, firmar y luego «Subir acta firmada» (PDF o fotos).
        </p>
      )}

      {/* Mensajes arriba, donde se ven (antes quedaban al final de la página, detrás de la ventana de envío). */}
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}

      {editable && blockers.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Antes de enviar falta:</b>
          <ul className="mt-1 list-disc pl-5">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      {act.status === "SENT" && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Enviada a <b>{act.sentTo}</b> el {dt(act.sentAt)}. {act.viewedAt ? `El cliente la abrió el ${dt(act.viewedAt)}.` : "El cliente aún no la abre."} El enlace vence el {dt(act.linkExpiresAt)}.
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-secondary text-xs" disabled={busy} onClick={() => setSendOpen(true)}>
              Reenviar (genera un enlace nuevo)
            </button>
            <button
              className="btn-secondary text-xs"
              disabled={busy}
              onClick={() => window.confirm("¿Cancelar el envío? El enlace enviado dejará de funcionar y podrá editar el acta.") && run(() => DeliveryActsApi.cancelSend(project.id, act.id), "Envío cancelado; el acta vuelve a borrador.")}
            >
              Cancelar envío y editar
            </button>
          </div>
        </div>
      )}

      {act.status === "SIGNED" && (
        <div className={`rounded-lg border p-3 text-sm ${act.conformity === "NO" ? "border-red-300 bg-red-50 text-red-900" : "border-green-300 bg-green-50 text-green-900"}`}>
          <b>
            ✔ Firmada por {act.signedName}
            {act.signedPosition ? ` (${act.signedPosition})` : ""}
          </b>{" "}
          el {act.signerIp ? dt(act.signedAt) : formatDateOnly(act.signedAt ?? "")} · Conformidad: <b>{act.conformity === "SI" ? "Sí" : "NO"}</b>
          {act.clientComments && <div className="mt-1">Comentarios: {act.clientComments}</div>}
          {act.signerIp ? (
            <>
              <div className="mt-1 text-xs opacity-80">
                IP {act.signerIp} · SHA-256 del PDF firmado: <span className="font-mono">{act.signedPdfSha256}</span>
              </div>
              <div className="mt-1 text-xs opacity-80">El documento firmado se envió por correo al cliente y a Plus Service.</div>
            </>
          ) : (
            <div className="mt-1 text-xs opacity-80">
              🖊 Firmada en papel. {act.signerUserAgent ?? ""} · SHA-256: <span className="font-mono">{act.signedPdfSha256}</span>
            </div>
          )}
        </div>
      )}

      <ActFields form={form} setForm={setForm as React.Dispatch<React.SetStateAction<Form>>} project={project} defaults={defaults} disabled={!editable} />

      <Box title="Firmas de Plus Service (opcional)">
        <p className="mb-2 text-xs text-slate-500">
          El técnico en sitio y el ingeniero pueden firmar aquí antes de enviar: dibujando la firma o subiendo una imagen de ella. Si no, el recuadro queda en blanco para
          firmar a mano.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["technician", "engineer"] as const).map((who) => {
            const has = who === "technician" ? act.technicianSignaturePath : act.engineerSignaturePath;
            const name = who === "technician" ? act.technicianName : act.engineerName;
            return (
              <div key={who} className={`rounded-lg border p-2 ${signing === who ? "sm:col-span-2" : ""}`}>
                <div className="text-sm font-medium text-slate-700">
                  {who === "technician" ? "Técnico en sitio" : "Ingeniero de configuración"}: {name || "—"}
                </div>
                {has ? (
                  <div className="mt-1 flex h-16 items-center rounded border border-dashed bg-white px-2">
                    <img
                      src={`/api/projects/${project.id}/delivery-acts/${act.id}/plus-signature/${who}?v=${encodeURIComponent(act.updatedAt)}`}
                      alt="Firma guardada"
                      className="max-h-14 max-w-full object-contain"
                    />
                    <span className="ml-auto text-xs text-green-700">✔ Firmado</span>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-slate-500">Sin firma</div>
                )}
                {editable && signing !== who && (
                  <div className="mt-2 flex gap-2">
                    <button className="btn-secondary text-xs" onClick={() => setSigning(who)}>
                      {has ? "Cambiar firma" : "✍️ Firmar o subir firma"}
                    </button>
                    {has && (
                      <button className="btn-secondary text-xs" onClick={() => run(() => DeliveryActsApi.plusSignature(project.id, act.id, who, null), "Firma quitada.")}>
                        Quitar firma
                      </button>
                    )}
                  </div>
                )}
                {signing === who && (
                  <div className="mt-2">
                    <SignaturePad
                      saving={busy}
                      onCancel={() => setSigning(null)}
                      onSave={(dataUrl) =>
                        run(async () => {
                          await DeliveryActsApi.plusSignature(project.id, act.id, who, dataUrl);
                          setSigning(null);
                        }, "Firma guardada.")
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Box>

      {user?.role === "ADMIN" && (
        <button
          className="text-xs text-red-600 hover:underline"
          onClick={async () => {
            if (!window.confirm(`¿Archivar el acta ${actNo(act.number)}?${act.status === "SENT" ? " El enlace enviado dejará de funcionar." : ""}`)) return;
            await DeliveryActsApi.archive(project.id, act.id);
            qc.invalidateQueries({ queryKey: ["delivery-acts", project.id] });
            onClose();
          }}
        >
          Archivar acta
        </button>
      )}

      {sendOpen && (
        <SendDialog
          act={act}
          defaults={defaults}
          defaultTo={form.clientSignerEmail}
          onClose={() => {
            setSendOpen(false);
            setMsg(null);
          }}
          onSend={(data) =>
            run(async () => {
              await DeliveryActsApi.send(project.id, act.id, data);
              setSendOpen(false);
            }, `Acta enviada a ${data.to}. Le avisaremos cuando la firme.`)
          }
          error={msg && !msg.ok ? msg.text : null}
          busy={busy}
        />
      )}

      {physicalOpen && (
        <PhysicalSignDialog
          title={`Registrar ${actNo(act.number)} firmada en físico`}
          defaultName={form.clientSignerName}
          defaultPosition={form.clientSignerPosition}
          askConformity
          busy={busy}
          error={msg && !msg.ok ? msg.text : null}
          onClose={() => {
            setPhysicalOpen(false);
            setMsg(null);
          }}
          onSave={(input, files) =>
            run(async () => {
              await DeliveryActsApi.physicalSign(project.id, act.id, input, files);
              setPhysicalOpen(false);
              qc.invalidateQueries({ queryKey: ["project-process", project.id] });
            }, "Acta registrada como firmada con el documento subido.")
          }
        />
      )}
    </div>
  );
}

function SendDialog({
  act,
  defaults,
  defaultTo,
  onClose,
  onSend,
  busy,
  error,
}: {
  act: DeliveryAct;
  defaults?: DeliveryActDefaults;
  defaultTo: string;
  onClose: () => void;
  onSend: (d: { to: string; cc: string[]; message?: string }) => void;
  busy: boolean;
  error?: string | null;
}) {
  const [to, setTo] = useState(defaultTo);
  const [cc, setCc] = useState("");
  const [message, setMessage] = useState("");
  const ccList = cc
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg space-y-3 rounded-xl bg-white p-4 shadow-xl">
        <h3 className="text-base font-semibold text-slate-800">Enviar {actNo(act.number)} para firma</h3>
        <p className="text-xs text-slate-500">
          El cliente recibe un correo con un enlace personal (vence en 30 días). Al abrirlo ve el acta{act.includeAnnex ? " y el Anexo I" : ""}, indica su conformidad y firma en pantalla.
          {act.status === "SENT" && " Reenviar invalida el enlace anterior."}
        </p>
        <L label="Correo de quien firma *">
          <input className="input" type="email" list="send-emails" value={to} onChange={(e) => setTo(e.target.value)} />
          <datalist id="send-emails">
            {defaults?.clientEmails.map((c) => (
              <option key={c.email} value={c.email}>
                {c.name}
              </option>
            ))}
          </datalist>
        </L>
        <L label="Con copia a (opcional, separados por coma)">
          <input className="input" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="ti@cliente.com, gerente@cliente.com" />
        </L>
        <L label="Mensaje (opcional)">
          <textarea className="input" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </L>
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

function Box({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-sky-200 pb-2">
        <h3 className="text-sm font-semibold uppercase text-sky-700">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

function L({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}
