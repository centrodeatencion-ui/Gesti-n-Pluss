import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ClientsApi, PhasesApi, ProjectTypesApi, ProjectsApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import { parseCoordinatesInput } from "../../utils/mapLinks";
import { DirectionsButtons } from "../../components/DirectionsButtons";
import { TemplatePicker, type TemplateChoice } from "../../components/TemplatePicker";
import { resolveTemplate, templateLabel } from "./tabs/workReportTemplates";

interface FormValues {
  name: string;
  clientId: string;
  existingContactChoice: string;
  newClientName: string;
  newClientLegalName: string;
  newClientTaxId: string;
  contactName: string;
  contactPosition: string;
  contactPhone: string;
  contactEmail: string;
  projectTypeId: string;
  locationAddress: string;
  locationCoords: string;
  objective: string;
  description: string;
  scope: string;
  estimatedStartDate: string;
  estimatedEndDate: string;
  quotationNumber: string;
  quotedAmount: string;
  closedAmount: string;
  advanceReceived: string;
  currency: string;
}

export function ProjectCreate() {
  const navigate = useNavigate();
  const [useExistingClient, setUseExistingClient] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Plantilla de informe: guía a los técnicos y precarga el informe general y las fases.
  const [template, setTemplate] = useState<TemplateChoice>({ key: null, options: {} });
  const [createPhases, setCreatePhases] = useState(true);
  const resolved = resolveTemplate(template.key, template.options);
  // Contactos adicionales del cliente (además del contacto del proyecto).
  const [extraContacts, setExtraContacts] = useState<{ name: string; position: string; phone: string; email: string }[]>([]);
  const setExtra = (i: number, patch: Partial<{ name: string; position: string; phone: string; email: string }>) =>
    setExtraContacts((s) => s.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const extrasToSave = () =>
    extraContacts
      .filter((c) => c.name.trim().length >= 2)
      .map((c) => ({ name: c.name.trim(), position: c.position || undefined, phone: c.phone || undefined, email: c.email || undefined, isPrimary: false }));

  const { data: clients } = useQuery({ queryKey: ["clients"], queryFn: () => ClientsApi.list() });
  const { data: projectTypes } = useQuery({ queryKey: ["project-types"], queryFn: ProjectTypesApi.list });

  const { register, handleSubmit, watch } = useForm<FormValues>({ defaultValues: { currency: "GTQ", existingContactChoice: "" } });
  const selectedClientId = watch("clientId");
  const selectedClient = clients?.find((c) => c.id === selectedClientId);
  const existingContactChoice = watch("existingContactChoice");
  const showNewContactFields = !useExistingClient || existingContactChoice === "NEW" || (!!selectedClient && selectedClient.contacts.length === 0);
  const locationCoordsRaw = watch("locationCoords");
  const parsedCoords = locationCoordsRaw?.trim() ? parseCoordinatesInput(locationCoordsRaw) : null;
  const coordsInvalid = !!locationCoordsRaw?.trim() && !parsedCoords;

  async function onSubmit(values: FormValues) {
    setError(null);
    if (coordsInvalid) {
      setError("No se pudo leer la ubicación pegada en \"Coordenadas del sitio\". Usa 'latitud, longitud' o un enlace largo de Google Maps.");
      return;
    }
    setSubmitting(true);
    try {
      let clientId = values.clientId;
      let primaryContactId: string | undefined;

      if (!useExistingClient) {
        const client = await ClientsApi.create({
          name: values.newClientName,
          legalName: values.newClientLegalName,
          taxId: values.newClientTaxId,
          contacts: [
            ...(values.contactName
              ? [{ name: values.contactName, position: values.contactPosition, phone: values.contactPhone, email: values.contactEmail, isPrimary: true }]
              : []),
            ...extrasToSave(),
          ],
        });
        clientId = client.id;
        primaryContactId = client.contacts.find((c) => c.isPrimary)?.id ?? client.contacts[0]?.id;
      } else if (values.existingContactChoice && values.existingContactChoice !== "NEW") {
        primaryContactId = values.existingContactChoice;
      } else if (values.contactName && selectedClient) {
        const contact = await ClientsApi.addContact(selectedClient.id, {
          name: values.contactName,
          position: values.contactPosition || undefined,
          phone: values.contactPhone || undefined,
          email: values.contactEmail || undefined,
          isPrimary: selectedClient.contacts.length === 0,
        });
        primaryContactId = contact.id;
        for (const extra of extrasToSave()) await ClientsApi.addContact(selectedClient.id, extra);
      } else {
        primaryContactId = selectedClient?.contacts.find((c) => c.isPrimary)?.id ?? selectedClient?.contacts[0]?.id;
      }

      const project = await ProjectsApi.create({
        name: values.name,
        clientId,
        primaryContactId,
        projectTypeId: values.projectTypeId,
        locationAddress: values.locationAddress,
        locationLat: parsedCoords?.lat,
        locationLng: parsedCoords?.lng,
        objective: values.objective,
        description: values.description,
        scope: values.scope,
        estimatedStartDate: values.estimatedStartDate || undefined,
        estimatedEndDate: values.estimatedEndDate || undefined,
        reportTemplateKey: template.key ?? undefined,
        reportTemplateOptions: template.key ? template.options : undefined,
        financial: values.quotationNumber || values.quotedAmount
          ? {
              quotationNumber: values.quotationNumber || undefined,
              quotedAmount: values.quotedAmount ? Number(values.quotedAmount) : undefined,
              closedAmount: values.closedAmount ? Number(values.closedAmount) : undefined,
              advanceReceived: values.advanceReceived ? Number(values.advanceReceived) : undefined,
              currency: values.currency,
            }
          : undefined,
      });

      // Fases sugeridas por la plantilla (el proyecto ya quedó creado aunque alguna falle).
      if (createPhases && resolved?.phases.length) {
        try {
          for (const [order, p] of resolved.phases.entries()) await PhasesApi.create(project.id, { name: p.name, percent: p.percent, order });
        } catch {
          /* Se pueden agregar después en la pestaña Fases. */
        }
      }

      navigate(`/proyectos/${project.id}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">Nuevo proyecto</h1>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Section title="Información general">
          <Field label="Nombre del proyecto">
            <input {...register("name", { required: true })} className="input" />
          </Field>
          <Field label="Tipo de proyecto">
            <select {...register("projectTypeId", { required: true })} className="input">
              <option value="">Seleccione…</option>
              {projectTypes?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Dirección / ubicación">
            <input {...register("locationAddress")} className="input" />
          </Field>
          <Field label="Coordenadas del sitio (para que los técnicos naveguen directo)">
            <input {...register("locationCoords")} className="input" placeholder="Pega 'lat, lng' o un enlace largo de Google Maps" />
            <p className="mt-1 text-xs text-slate-400">
              En Google Maps: mantén presionado el punto exacto y toca las coordenadas que aparecen para copiarlas, luego pégalas aquí. Opcional, pero
              muy útil para que el técnico no tenga que preguntar cómo llegar.
            </p>
            {coordsInvalid && <p className="mt-1 text-xs text-red-600">No se reconoce ese formato. Prueba con "14.6349, -90.5069".</p>}
            {parsedCoords && (
              <div className="mt-2">
                <DirectionsButtons lat={parsedCoords.lat} lng={parsedCoords.lng} />
              </div>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha de inicio estimada">
              <input type="date" {...register("estimatedStartDate")} className="input" />
            </Field>
            <Field label="Fecha de finalización estimada">
              <input type="date" {...register("estimatedEndDate")} className="input" />
            </Field>
          </div>
          <Field label="Objetivo del proyecto">
            <textarea {...register("objective")} className="input" rows={2} />
          </Field>
          <Field label="Descripción / alcance">
            <textarea {...register("scope")} className="input" rows={2} />
          </Field>
        </Section>

        <Section title="Plantilla de informe">
          <p className="text-xs text-slate-500">
            Defina el tipo de trabajo: los técnicos verán qué actividades registrar y qué fotos tomar en su informe del día, y el informe general se arma con
            la referencia técnica, el detalle técnico y las conclusiones de la plantilla. Se puede cambiar después en la pestaña Informes.
          </p>
          <TemplatePicker value={template} onChange={setTemplate} />
          {template.key && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
              <span>
                Plantilla: <b>{templateLabel(template.key, template.options)}</b>
              </span>
              <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setTemplate({ key: null, options: {} })}>
                Quitar
              </button>
            </div>
          )}
          {!!resolved?.phases.length && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={createPhases} onChange={(e) => setCreatePhases(e.target.checked)} />
              Crear las fases sugeridas ({resolved.phases.map((p) => p.name).join(", ")})
            </label>
          )}
        </Section>

        <Section title="Cliente">
          <div className="mb-3 flex gap-4 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={useExistingClient} onChange={() => setUseExistingClient(true)} /> Cliente existente
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={!useExistingClient} onChange={() => setUseExistingClient(false)} /> Cliente nuevo
            </label>
          </div>
          {useExistingClient ? (
            <>
              <Field label="Seleccione cliente">
                <select {...register("clientId")} className="input">
                  <option value="">Seleccione…</option>
                  {clients?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              {selectedClient && (
                <Field label="Contacto para este proyecto">
                  <select {...register("existingContactChoice")} className="input">
                    <option value="">Seleccione…</option>
                    {selectedClient.contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.isPrimary ? "(principal)" : ""} — {c.email ?? "sin correo"}
                      </option>
                    ))}
                    <option value="NEW">+ Agregar nuevo contacto para este cliente</option>
                  </select>
                </Field>
              )}
            </>
          ) : (
            <>
              <Field label="Nombre comercial">
                <input {...register("newClientName")} className="input" />
              </Field>
              <Field label="Razón social">
                <input {...register("newClientLegalName")} className="input" />
              </Field>
              <Field label="NIT / identificación fiscal">
                <input {...register("newClientTaxId")} className="input" />
              </Field>
            </>
          )}
          {showNewContactFields && (
            <div className="grid grid-cols-2 gap-3 border-t pt-3">
              <Field label="Nombre del contacto">
                <input {...register("contactName")} className="input" />
              </Field>
              <Field label="Cargo">
                <input {...register("contactPosition")} className="input" />
              </Field>
              <Field label="Teléfono">
                <input {...register("contactPhone")} className="input" />
              </Field>
              <Field label="Correo">
                <input type="email" {...register("contactEmail")} className="input" />
              </Field>
              <p className="col-span-2 text-xs text-slate-400">
                Este es el contacto del proyecto: firma de recibido en los informes. Puede agregar más contactos abajo.
              </p>
              <div className="col-span-2 space-y-2">
                {extraContacts.map((c, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-dashed p-2">
                    <input className="input" placeholder="Nombre" value={c.name} onChange={(e) => setExtra(i, { name: e.target.value })} />
                    <input className="input" placeholder="Cargo" value={c.position} onChange={(e) => setExtra(i, { position: e.target.value })} />
                    <input className="input" placeholder="Teléfono" value={c.phone} onChange={(e) => setExtra(i, { phone: e.target.value })} />
                    <div className="flex gap-2">
                      <input className="input" type="email" placeholder="Correo" value={c.email} onChange={(e) => setExtra(i, { email: e.target.value })} />
                      <button type="button" className="px-2 text-red-600" onClick={() => setExtraContacts((s) => s.filter((_, j) => j !== i))} aria-label="Quitar contacto">
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
                <button type="button" className="text-xs font-medium text-brand-600 hover:underline" onClick={() => setExtraContacts((s) => [...s, { name: "", position: "", phone: "", email: "" }])}>
                  + Agregar otro contacto
                </button>
              </div>
            </div>
          )}
        </Section>

        <Section title="Información comercial (solo administración/gerencia)">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Número de cotización">
              <input {...register("quotationNumber")} className="input" />
            </Field>
            <Field label="Moneda">
              <input {...register("currency")} className="input" />
            </Field>
            <Field label="Monto cotizado">
              <input type="number" step="0.01" {...register("quotedAmount")} className="input" />
            </Field>
            <Field label="Monto cerrado">
              <input type="number" step="0.01" {...register("closedAmount")} className="input" />
            </Field>
            <Field label="Anticipo recibido">
              <input type="number" step="0.01" {...register("advanceReceived")} className="input" />
            </Field>
          </div>
        </Section>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <button type="submit" disabled={submitting} className="w-full rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {submitting ? "Creando…" : "Crear proyecto"}
        </button>
      </form>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}
