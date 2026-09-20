import { useState } from "react";
import { PdfApi } from "../../../api/resources";
import { apiErrorMessage } from "../../../api/client";
import type { Project } from "../../../api/types";

export function PdfTab({ project }: { project: Project }) {
  const projectId = project.id;
  const [period, setPeriod] = useState("Resumen general");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // Flujo de revisión + envío al cliente
  const [step, setStep] = useState<"idle" | "review" | "sent">("idle");
  const [summary, setSummary] = useState("");
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string[]>([]);

  const contactsWithEmail = project.client.contacts.filter((c) => !!c.email);
  const [selectedContacts, setSelectedContacts] = useState<Set<string>>(new Set());
  const [extraEmails, setExtraEmails] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState("");

  async function generateSummary() {
    setError(null);
    setLoadingSummary(true);
    try {
      const text = await PdfApi.aiPreview(projectId, period);
      setSummary(text);
      const defaultSelected = new Set(
        (project.primaryContact?.email ? [project.primaryContact.id] : contactsWithEmail.map((c) => c.id))
      );
      setSelectedContacts(defaultSelected);
      setStep("review");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoadingSummary(false);
    }
  }

  function toggleContact(id: string) {
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addExtraEmail() {
    const value = newEmail.trim().toLowerCase();
    if (!value) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Ingresa un correo válido.");
      return;
    }
    if (!extraEmails.includes(value)) setExtraEmails((prev) => [...prev, value]);
    setNewEmail("");
    setError(null);
  }

  function removeExtraEmail(email: string) {
    setExtraEmails((prev) => prev.filter((e) => e !== email));
  }

  const recipients = [
    ...contactsWithEmail.filter((c) => selectedContacts.has(c.id)).map((c) => c.email!),
    ...extraEmails,
  ];

  async function send() {
    setError(null);
    if (recipients.length === 0) {
      setError("Selecciona o agrega al menos un destinatario.");
      return;
    }
    setSending(true);
    try {
      const result = await PdfApi.sendToClient(projectId, { summary, periodLabel: period, recipients });
      setSentTo(result.sentTo);
      setStep("sent");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  function startOver() {
    setStep("idle");
    setSummary("");
    setSentTo([]);
    setError(null);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-3 lg:col-span-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Reporte de avance para el cliente (con IA)</h3>

        <label className="block max-w-sm">
          <span className="mb-1 block text-xs font-medium text-slate-500">Etiqueta del periodo</span>
          <input className="input" value={period} onChange={(e) => setPeriod(e.target.value)} disabled={step !== "idle"} />
        </label>

        {step === "idle" && (
          <button className="btn-primary" onClick={generateSummary} disabled={loadingSummary}>
            {loadingSummary ? "Generando con IA…" : "✨ Generar resumen con IA"}
          </button>
        )}

        {step === "review" && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Resumen generado — revísalo y edítalo antes de enviar
              </label>
              <textarea
                className="input"
                rows={8}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Destinatarios</h4>
              {contactsWithEmail.length === 0 && (
                <p className="mb-2 text-xs text-amber-700">
                  Este cliente no tiene ningún contacto con correo guardado. Agrega uno abajo o edítalo desde Administrativo → Clientes.
                </p>
              )}
              <div className="space-y-1">
                {contactsWithEmail.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selectedContacts.has(c.id)} onChange={() => toggleContact(c.id)} />
                    <span>
                      {c.name} <span className="text-slate-400">({c.email})</span>
                      {c.isPrimary && <span className="ml-1 rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] text-brand-700">Principal</span>}
                    </span>
                  </label>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {extraEmails.map((e) => (
                  <span key={e} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                    {e}
                    <button onClick={() => removeExtraEmail(e)} className="text-slate-400 hover:text-red-600">
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  className="input max-w-xs"
                  placeholder="agregar otro correo…"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addExtraEmail())}
                />
                <button className="btn-secondary" onClick={addExtraEmail} type="button">
                  + Agregar correo
                </button>
              </div>
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={send} disabled={sending || recipients.length === 0}>
                {sending ? "Enviando…" : `📧 Enviar a ${recipients.length} destinatario(s)`}
              </button>
              <button className="btn-secondary" onClick={startOver} disabled={sending}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {step === "sent" && (
          <div className="space-y-3">
            <p className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-800">
              ✅ Reporte enviado correctamente a: {sentTo.join(", ")}
            </p>
            <button className="btn-secondary" onClick={startOver}>
              Generar otro reporte
            </button>
          </div>
        )}

        {step === "idle" && (
          <p className="text-xs text-slate-400">
            También puedes descargar una copia sin enviarla:{" "}
            <a className="text-brand-600 underline" href={PdfApi.executiveUrl(projectId, period, true)} target="_blank" rel="noreferrer">
              descargar PDF ejecutivo
            </a>
            .
          </p>
        )}
      </div>

      <div className="card space-y-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Reporte histórico</h3>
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
          href={from && to ? PdfApi.historicalUrl(projectId, from, to) : "#"}
          target="_blank"
          rel="noreferrer"
        >
          Descargar PDF histórico
        </a>
        <p className="text-xs text-slate-400">Los reportes diarios individuales se descargan desde la pestaña de Avance/Reportes.</p>
      </div>
    </div>
  );
}
