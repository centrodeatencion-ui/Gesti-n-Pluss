import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientsApi } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { Client } from "../../api/types";

export function ClientsPanel() {
  const qc = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const { data: clients } = useQuery({ queryKey: ["clients", showArchived], queryFn: () => ClientsApi.list(undefined, showArchived) });
  const [form, setForm] = useState({ name: "", legalName: "", taxId: "" });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", legalName: "", taxId: "", address: "", notes: "" });
  const [contactForm, setContactForm] = useState({ name: "", position: "", phone: "", email: "", isPrimary: false });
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
    setContactForm({ name: "", position: "", phone: "", email: "", isPrimary: false });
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

  async function addContact(clientId: string) {
    setError(null);
    if (!contactForm.name) {
      setError("El nombre del contacto es obligatorio.");
      return;
    }
    try {
      await ClientsApi.addContact(clientId, contactForm);
      setContactForm({ name: "", position: "", phone: "", email: "", isPrimary: false });
      qc.invalidateQueries({ queryKey: ["clients"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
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
                <div>
                  <div className="font-medium text-slate-800">
                    {c.name} {isArchived && <span className="ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600">Archivado</span>}
                  </div>
                  <div className="text-xs text-slate-400">{c.legalName}</div>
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

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Agregar contacto</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input className="input" placeholder="Nombre del contacto" value={contactForm.name} onChange={(e) => setContactForm((s) => ({ ...s, name: e.target.value }))} />
                      <input className="input" placeholder="Cargo" value={contactForm.position} onChange={(e) => setContactForm((s) => ({ ...s, position: e.target.value }))} />
                      <input className="input" placeholder="Teléfono" value={contactForm.phone} onChange={(e) => setContactForm((s) => ({ ...s, phone: e.target.value }))} />
                      <input className="input" placeholder="Correo electrónico" value={contactForm.email} onChange={(e) => setContactForm((s) => ({ ...s, email: e.target.value }))} />
                    </div>
                    <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                      <input type="checkbox" checked={contactForm.isPrimary} onChange={(e) => setContactForm((s) => ({ ...s, isPrimary: e.target.checked }))} />
                      Marcar como contacto principal
                    </label>
                    <button className="btn-secondary mt-2" onClick={() => addContact(c.id)}>
                      + Agregar contacto
                    </button>
                  </div>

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
