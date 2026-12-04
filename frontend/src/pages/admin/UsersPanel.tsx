import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UsersApi, isPendingEmail } from "../../api/resources";
import { apiErrorMessage } from "../../api/client";
import type { User } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";

export function UsersPanel() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const { data: users } = useQuery({ queryKey: ["users"], queryFn: () => UsersApi.list() });
  const [form, setForm] = useState({ name: "", email: "", phone: "", dpi: "", role: "TECHNICIAN" });
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<{ email: string; emailIsPending: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ email: "", phone: "", dpi: "" });

  async function createUser() {
    setError(null);
    try {
      const { user, emailIsPending } = await UsersApi.create({
        name: form.name,
        email: form.email || undefined,
        phone: form.phone || undefined,
        dpi: form.dpi || undefined,
        role: form.role,
      });
      setLastCreated({ email: user.email, emailIsPending });
      setForm({ name: "", email: "", phone: "", dpi: "", role: "TECHNICIAN" });
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function toggleActive(id: string, active: boolean) {
    setError(null);
    try {
      await UsersApi.update(id, { active: !active });
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function toggleSuper(u: User) {
    const msg = u.isSuperAdmin
      ? `¿Quitar a ${u.name} el permiso de super administrador?`
      : `¿Hacer super administrador a ${u.name}? Podrá eliminar definitivamente proyectos e informes.`;
    if (!confirm(msg)) return;
    setError(null);
    try {
      await UsersApi.update(u.id, { isSuperAdmin: !u.isSuperAdmin });
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(apiErrorMessage(err));
    }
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
          El acceso es con Cloudflare: la persona entra con este mismo correo y recibe un código de verificación, sin contraseña.
          El correo también debe estar permitido en la política de Cloudflare Access. Si aún no tienes el correo o teléfono,
          déjalos en blanco (indica al menos el DPI) — puedes completarlos después desde la tabla de abajo.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary" onClick={createUser}>
          Crear usuario
        </button>
      </div>

      {lastCreated && (
        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {lastCreated.emailIsPending ? (
            <>⚠️ Usuario creado con un correo temporal: <b>no podrá ingresar</b> hasta que registres su correo real en la tabla.</>
          ) : (
            <>
              Usuario creado. Podrá ingresar con <b>{lastCreated.email}</b> (código de verificación de Cloudflare).
            </>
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
                        <span
                          className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700"
                          title="Sin correo real no puede ingresar a la aplicación"
                        >
                          Correo pendiente — sin acceso
                        </span>
                      ) : (
                        u.email
                      )}
                    </td>
                    <td>{u.phone ?? <span className="text-slate-400">Pendiente</span>}</td>
                    <td>
                      {roleLabel(u.role)}
                      {u.isSuperAdmin && (
                        <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700" title="Puede eliminar proyectos e informes">
                          Super admin
                        </span>
                      )}
                    </td>
                    <td>{u.active ? "Activo" : "Inactivo"}</td>
                    <td className="space-x-2 text-right whitespace-nowrap">
                      {me?.isSuperAdmin && u.role === "ADMIN" && (
                        <button className="text-xs text-red-600 hover:underline" onClick={() => toggleSuper(u)}>
                          {u.isSuperAdmin ? "Quitar super admin" : "Hacer super admin"}
                        </button>
                      )}
                      <button className="text-xs text-slate-600 hover:underline" onClick={() => startEdit(u)}>
                        Editar contacto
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
