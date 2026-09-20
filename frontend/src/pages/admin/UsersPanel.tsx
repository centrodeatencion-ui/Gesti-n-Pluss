import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UsersApi, isPendingEmail } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { User } from "../../api/types";

export function UsersPanel() {
  const qc = useQueryClient();
  const { data: users } = useQuery({ queryKey: ["users"], queryFn: () => UsersApi.list() });
  const [form, setForm] = useState({ name: "", email: "", phone: "", dpi: "", role: "TECHNICIAN" });
  const [error, setError] = useState<string | null>(null);
  const [lastTempPassword, setLastTempPassword] = useState<{ email: string; password: string; emailIsPending: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ email: "", phone: "", dpi: "" });

  async function createUser() {
    setError(null);
    try {
      const { user, temporaryPassword, emailIsPending } = await UsersApi.create({
        name: form.name,
        email: form.email || undefined,
        phone: form.phone || undefined,
        dpi: form.dpi || undefined,
        role: form.role,
      });
      setLastTempPassword({ email: user.email, password: temporaryPassword, emailIsPending });
      setForm({ name: "", email: "", phone: "", dpi: "", role: "TECHNICIAN" });
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function toggleActive(id: string, active: boolean) {
    await UsersApi.update(id, { active: !active });
    qc.invalidateQueries({ queryKey: ["users"] });
  }

  async function resetPassword(id: string, email: string) {
    const { temporaryPassword } = await UsersApi.resetPassword(id);
    setLastTempPassword({ email, password: temporaryPassword, emailIsPending: isPendingEmail(email) });
  }

  function startEdit(u: User) {
    setEditingId(u.id);
    setEditForm({ email: isPendingEmail(u.email) ? "" : u.email, phone: u.phone ?? "", dpi: u.dpi ?? "" });
  }

  async function saveEdit(id: string) {
    setError(null);
    try {
      await UsersApi.update(id, {
        email: editForm.email || undefined,
        phone: editForm.phone || undefined,
        dpi: editForm.dpi || undefined,
      });
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Nuevo usuario</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input" placeholder="Nombre completo" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
          <input className="input" placeholder="Número de DPI" value={form.dpi} onChange={(e) => setForm((s) => ({ ...s, dpi: e.target.value }))} />
          <input className="input" placeholder="Correo electrónico (opcional)" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} />
          <input className="input" placeholder="Teléfono (opcional)" value={form.phone} onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))} />
          <select className="input" value={form.role} onChange={(e) => setForm((s) => ({ ...s, role: e.target.value }))}>
            <option value="TECHNICIAN">Técnico</option>
            <option value="MANAGER">Gerencial</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </div>
        <p className="text-xs text-slate-400">
          Si aún no tienes el correo o teléfono, déjalos en blanco (indica al menos el DPI) — puedes completarlos después desde
          la tabla de abajo.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary" onClick={createUser}>
          Crear usuario
        </button>
      </div>

      {lastTempPassword && (
        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Contraseña temporal para <b>{lastTempPassword.email}</b>: <code>{lastTempPassword.password}</code> (debe cambiarla en su primer inicio de sesión).
          {lastTempPassword.emailIsPending && (
            <p className="mt-1 text-xs">
              ⚠️ Se generó un correo temporal porque aún no se registró uno real. Complétalo en la tabla cuando lo tengas.
            </p>
          )}
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-400">
            <tr>
              <th className="py-1">Nombre</th>
              <th>DPI</th>
              <th>Correo</th>
              <th>Teléfono</th>
              <th>Rol</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users?.map((u) => (
              <tr key={u.id} className="border-t align-top">
                <td className="py-1.5">{u.name}</td>
                {editingId === u.id ? (
                  <>
                    <td>
                      <input className="input" value={editForm.dpi} onChange={(e) => setEditForm((s) => ({ ...s, dpi: e.target.value }))} />
                    </td>
                    <td>
                      <input className="input" placeholder="correo@ejemplo.com" value={editForm.email} onChange={(e) => setEditForm((s) => ({ ...s, email: e.target.value }))} />
                    </td>
                    <td>
                      <input className="input" value={editForm.phone} onChange={(e) => setEditForm((s) => ({ ...s, phone: e.target.value }))} />
                    </td>
                    <td>{roleLabel(u.role)}</td>
                    <td>{u.active ? "Activo" : "Inactivo"}</td>
                    <td className="space-x-2 text-right">
                      <button className="text-xs text-brand-600 hover:underline" onClick={() => saveEdit(u.id)}>
                        Guardar
                      </button>
                      <button className="text-xs text-slate-500 hover:underline" onClick={() => setEditingId(null)}>
                        Cancelar
                      </button>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{u.dpi ?? <span className="text-slate-400">—</span>}</td>
                    <td>
                      {isPendingEmail(u.email) ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Correo pendiente</span>
                      ) : (
                        u.email
                      )}
                    </td>
                    <td>{u.phone ?? <span className="text-slate-400">Pendiente</span>}</td>
                    <td>{roleLabel(u.role)}</td>
                    <td>{u.active ? "Activo" : "Inactivo"}</td>
                    <td className="space-x-2 text-right whitespace-nowrap">
                      <button className="text-xs text-slate-600 hover:underline" onClick={() => startEdit(u)}>
                        Editar contacto
                      </button>
                      <button className="text-xs text-brand-600 hover:underline" onClick={() => resetPassword(u.id, u.email)}>
                        Resetear contraseña
                      </button>
                      <button className="text-xs text-slate-500 hover:underline" onClick={() => toggleActive(u.id, !!u.active)}>
                        {u.active ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function roleLabel(role: string) {
  return { ADMIN: "Administrador", MANAGER: "Gerencial", TECHNICIAN: "Técnico" }[role] ?? role;
}
