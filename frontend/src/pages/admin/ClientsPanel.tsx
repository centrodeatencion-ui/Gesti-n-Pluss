import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientsApi, ClientLogoApi, ClientContactsApi } from "../../api/resources";
import { useAuth } from "../../auth/AuthContext";
import { apiErrorMessage } from "../../api/client";
import type { Client } from "../../api/types";

export function ClientsPanel() {
  const qc = useQueryClient();
  const { user } = useAuth();
  // El logo lo pueden cambiar administración y gerencia (los que crean los informes).
  const isAdmin = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [showArchived, setShowArchived] = useState(false);
  const { data: clients } = useQuery({ queryKey: ["clients", showArchived], queryFn: () => ClientsApi.list(undefined, showArchived) });
  const [form, setForm] = useState({ name: "", legalName: "", taxId: "" });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", legalName: "", taxId: "", address: "", notes: "" });
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!form.name) return;
    await ClientsApi.create(form);
    setForm({ name: "", legalName: "", taxId: "" });
    qc.invalidateQueries({ queryKey: ["clients"] });
  }

  function toggleExpand(c: Client) {
    setExpandedId((prev) => (prev === c.id ? null : c.id));
    setEditForm({ name: c.name, legalName: c.legalName ?? "", taxId: c.taxId ?? "", address: c.address ?? "", notes: c.notes ?? "" });
    setError(null);
  }

  async function saveEdit(clientId: string) {
    setError(null);
    try {
      await ClientsApi.update(clientId, editForm);
      qc.invalidateQueries({ queryKey: ["clients"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function uploadLogo(clientId: string, file?: File) {
    if (!file) return;
    setError(null);
    try {
      await ClientLogoApi.upload(clientId, file);
      qc.invalidateQueries({ queryKey: ["clients"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function removeLogo(clientId: string) {
    if (!confirm("¿Quitar el logo de este cliente?")) return;
    await ClientLogoApi.remove(clientId);
    qc.invalidateQueries({ queryKey: ["clients"] });
  }

  async function archive(clientId: string) {
    if (!confirm("¿Archivar este cliente? No aparecerá en las listas activas, pero se conserva todo su historial y se puede restaurar en cualquier momento.")) return;
    await ClientsApi.archive(clientId);
    qc.invalidateQueries({ queryKey: ["clients"] });
  }

  async function unarchive(clientId: string) {
    await ClientsApi.unarchive(clientId);
    qc.invalidateQueries({ queryKey: ["clients"] });
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Nuevo cliente</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="input" placeholder="Nombre comercial" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
          <input className="input" placeholder="Razón social" value={form.legalName} onChange={(e) => setForm((s) => ({ ...s, legalName: e.target.value }))} />
          <input className="input" placeholder="NIT" value={form.taxId} onChange={(e) => setForm((s) => ({ ...s, taxId: e.target.value }))} />
        </div>
        <button className="btn-primary" onClick={create}>
          Crear cliente
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        Mostrar clientes archivados
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        {clients?.map((c) => {
          const isArchived = !!c.deletedAt;
          return (
            <div key={c.id} className={`card ${isArchived ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  {ClientLogoApi.url(c) && <img src={ClientLogoApi.url(c)!} alt="" className="h-10 w-16 rounded border bg-white object-contain p-0.5" />}
                  <div>
                    <div className="font-medium text-slate-800">
                      {c.name} {isArchived && <span className="ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600">Archivado</span>}
                    </div>
                    <div className="text-xs text-slate-400">{c.legalName}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 whitespace-nowrap text-right">
                  {!isArchived && (
                    <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => toggleExpand(c)}>
                      {expandedId === c.id ? "Cerrar" : "Editar / contactos"}
                    </button>
                  )}
                  {isArchived ? (
                    <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => unarchive(c.id)}>
                      Restaurar
                    </button>
                  ) : (
                    <button className="text-xs font-medium text-red-600 hover:underline" onClick={() => archive(c.id)}>
                      Archivar
                    </button>
                  )}
                </div>
              </div>

              <ul className="mt-2 space-y-1 text-sm">
                {c.contacts.map((contact) => (
                  <li key={contact.id} className="flex items-center justify-between">
                    <span>
                      {contact.name}
                      {contact.isPrimary && <span className="ml-1 rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] text-brand-700">Principal</span>}
                    </span>
                    <span className={contact.email ? "text-slate-500" : "text-amber-600"}>{contact.email ?? "sin correo"}</span>
                  </li>
                ))}
                {c.contacts.length === 0 && <li className="text-slate-400">Sin contactos registrados.</li>}
              </ul>

              {expandedId === c.id && (
                <div className="mt-3 space-y-4 border-t pt-3">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Datos del cliente</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input className="input" placeholder="Nombre comercial" value={editForm.name} onChange={(e) => setEditForm((s) => ({ ...s, name: e.target.value }))} />
                      <input className="input" placeholder="Razón social" value={editForm.legalName} onChange={(e) => setEditForm((s) => ({ ...s, legalName: e.target.value }))} />
                      <input className="input" placeholder="NIT" value={editForm.taxId} onChange={(e) => setEditForm((s) => ({ ...s, taxId: e.target.value }))} />
                      <input className="input" placeholder="Dirección" value={editForm.address} onChange={(e) => setEditForm((s) => ({ ...s, address: e.target.value }))} />
                      <input className="input sm:col-span-2" placeholder="Notas" value={editForm.notes} onChange={(e) => setEditForm((s) => ({ ...s, notes: e.target.value }))} />
                    </div>
                    <button className="btn-secondary mt-2" onClick={() => saveEdit(c.id)}>
                      Guardar cambios
                    </button>
                  </div>

                  {isAdmin && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Logo (portada de los informes)</h4>
                      <div className="flex flex-wrap items-center gap-3">
                        {ClientLogoApi.url(c) ? (
                          <img src={ClientLogoApi.url(c)!} alt={`Logo de ${c.name}`} className="h-16 max-w-[200px] rounded border bg-white object-contain p-1" />
                        ) : (
                          <span className="text-xs text-slate-400">Sin logo: la portada mostrará el nombre del cliente.</span>
                        )}
                        <label className="btn-secondary cursor-pointer">
                          {c.logoPath ? "Cambiar logo" : "Subir logo"}
                          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => uploadLogo(c.id, e.target.files?.[0])} />
                        </label>
                        {c.logoPath && (
                          <button className="text-xs text-red-600 hover:underline" onClick={() => removeLogo(c.id)}>
                            Quitar logo
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">Recomendado: PNG con fondo transparente, horizontal.</p>
                    </div>
                  )}

                  <ContactsEditor client={c} onChanged={() => qc.invalidateQueries({ queryKey: ["clients"] })} />

                  {error && <p className="text-xs text-red-600">{error}</p>}
                </div>
              )}
            </div>
          );
        })}
        {clients?.length === 0 && <p className="text-slate-400">No hay clientes para mostrar.</p>}
      </div>
    </div>
  );
}

type ContactRow = { name: string; position: string; phone: string; email: string; isPrimary: boolean };
const emptyRow = (): ContactRow => ({ name: "", position: "", phone: "", email: "", isPrimary: false });

/**
 * Contactos del cliente: editar, eliminar y marcar principal los existentes, y agregar VARIOS nuevos
 * de una vez (filas). El principal es quien firma "Recibido por" en los informes.
 */
function ContactsEditor({ client, onChanged }: { client: Client; onChanged: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState<ContactRow>(emptyRow());
  const [rows, setRows] = useState<ContactRow[]>([emptyRow()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      onChanged();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveNew() {
    const valid = rows.filter((r) => r.name.trim());
    if (!valid.length) return setError("Escriba al menos el nombre de un contacto.");
    if (valid.some((r) => r.name.trim().length < 2)) return setError("Cada nombre debe tener al menos 2 letras.");
    const ok = await run(async () => {
      for (const r of valid) {
        await ClientsApi.addContact(client.id, {
          name: r.name.trim(),
          position: r.position.trim() || undefined,
          phone: r.phone.trim() || undefined,
          email: r.email.trim() || undefined,
          isPrimary: r.isPrimary || (client.contacts.length === 0 && r === valid[0]),
        });
      }
    });
    if (ok) setRows([emptyRow()]);
  }

  const setRow = (i: number, patch: Partial<ContactRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : patch.isPrimary ? { ...r, isPrimary: false } : r)));

  return (
    <div className="space-y-3">
      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Contactos ({client.contacts.length})</h4>
        <div className="divide-y rounded-lg border">
          {client.contacts.map((ct) =>
            editingId === ct.id ? (
              <div key={ct.id} className="space-y-2 p-2">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className="input" placeholder="Nombre" value={edit.name} onChange={(e) => setEdit((s) => ({ ...s, name: e.target.value }))} />
                  <input className="input" placeholder="Cargo" value={edit.position} onChange={(e) => setEdit((s) => ({ ...s, position: e.target.value }))} />
                  <input className="input" placeholder="Teléfono" value={edit.phone} onChange={(e) => setEdit((s) => ({ ...s, phone: e.target.value }))} />
                  <input className="input" placeholder="Correo" value={edit.email} onChange={(e) => setEdit((s) => ({ ...s, email: e.target.value }))} />
                </div>
                <div className="flex gap-2">
                  <button
                    className="btn-primary px-3 py-1 text-xs"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await run(() =>
                        ClientContactsApi.update(client.id, ct.id, { name: edit.name.trim(), position: edit.position.trim(), phone: edit.phone.trim(), email: edit.email.trim() })
                      );
                      if (ok) setEditingId(null);
                    }}
                  >
                    Guardar
                  </button>
                  <button className="btn-secondary px-3 py-1 text-xs" onClick={() => setEditingId(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div key={ct.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 text-sm">
                <div>
                  <span className="font-medium text-slate-800">{ct.name}</span>
                  {ct.position && <span className="text-slate-500"> · {ct.position}</span>}
                  {ct.isPrimary && <span className="ml-1 rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] text-brand-700">Principal</span>}
                  <div className="text-xs text-slate-500">{[ct.phone, ct.email].filter(Boolean).join(" · ") || "Sin teléfono ni correo"}</div>
                </div>
                <div className="flex gap-2 text-xs">
                  {!ct.isPrimary && (
                    <button className="text-brand-600 hover:underline" disabled={busy} onClick={() => run(() => ClientContactsApi.update(client.id, ct.id, { isPrimary: true }))}>
                      Hacer principal
                    </button>
                  )}
                  <button
                    className="text-slate-600 hover:underline"
                    onClick={() => {
                      setEditingId(ct.id);
                      setEdit({ name: ct.name, position: ct.position ?? "", phone: ct.phone ?? "", email: ct.email ?? "", isPrimary: ct.isPrimary });
                    }}
                  >
                    Editar
                  </button>
                  <button
                    className="text-red-600 hover:underline"
                    disabled={busy}
                    onClick={() => confirm(`¿Eliminar el contacto ${ct.name}?`) && run(() => ClientContactsApi.remove(client.id, ct.id))}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            )
          )}
          {client.contacts.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">Sin contactos.</p>}
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Agregar contactos</h4>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="rounded-lg border border-dashed p-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <input className="input" placeholder="Nombre del contacto" value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} />
                <input className="input" placeholder="Cargo (p. ej. Infraestructura)" value={r.position} onChange={(e) => setRow(i, { position: e.target.value })} />
                <input className="input" placeholder="Teléfono" value={r.phone} onChange={(e) => setRow(i, { phone: e.target.value })} />
                <input className="input" placeholder="Correo electrónico" value={r.email} onChange={(e) => setRow(i, { email: e.target.value })} />
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                <label className="flex items-center gap-2">
                  <input type="radio" name={`primary-${client.id}`} checked={r.isPrimary} onChange={() => setRow(i, { isPrimary: true })} />
                  Contacto principal (firma de recibido en los informes)
                </label>
                {rows.length > 1 && (
                  <button className="text-red-600" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                    Quitar fila
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
            + Otra fila
          </button>
          <button className="btn-primary" disabled={busy} onClick={saveNew}>
            Guardar {rows.filter((r) => r.name.trim()).length || ""} contacto(s)
          </button>
        </div>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    </div>
  );
}