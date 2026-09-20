import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthApi } from "../api/resources";
import { apiErrorMessage } from "../api/client";
import logo from "../assets/logo.jpg";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await AuthApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-700 to-brand-500 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          <img src={logo} alt="Plusservice" className="mx-auto mb-3 h-16 w-auto object-contain" />
          <h1 className="text-xl font-bold text-slate-800">Recuperar contraseña</h1>
          <p className="text-sm text-slate-500">Te enviaremos una contraseña temporal por correo.</p>
        </div>

        {sent ? (
          <div className="space-y-4">
            <p className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-800">
              Si el correo <b>{email}</b> está registrado, recibirás en breve una contraseña temporal. Revisa también tu carpeta de spam.
            </p>
            <Link to="/login" className="block w-full rounded-lg bg-brand-600 py-2.5 text-center text-sm font-semibold text-white hover:bg-brand-700">
              Volver a iniciar sesión
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Correo electrónico</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                autoComplete="username"
              />
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              {loading ? "Enviando…" : "Enviar contraseña temporal"}
            </button>
            <div className="text-center">
              <Link to="/login" className="text-sm text-brand-700 hover:underline">
                Volver a iniciar sesión
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
