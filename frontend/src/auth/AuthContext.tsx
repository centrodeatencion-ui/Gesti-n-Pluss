import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { AuthApi } from "../api/resources";
import { apiErrorMessage } from "../api/client";
import type { User } from "../api/types";

/** Por qué no hay usuario: sin registrar en la app, o sin sesión válida de Cloudflare. */
export interface AuthProblem {
  kind: "not-registered" | "no-session" | "error";
  message: string;
  email?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  problem: AuthProblem | null;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<AuthProblem | null>(null);

  async function refresh() {
    try {
      const me = await AuthApi.me();
      setUser(me);
      setProblem(null);
    } catch (err: any) {
      setUser(null);
      const status = err?.response?.status;
      const details = err?.response?.data?.details;
      if (status === 403 && details?.code === "USER_NOT_REGISTERED") {
        setProblem({ kind: "not-registered", message: apiErrorMessage(err), email: details.email });
      } else if (status === 401) {
        setProblem({ kind: "no-session", message: apiErrorMessage(err) });
      } else {
        setProblem({ kind: "error", message: apiErrorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function logout() {
    let logoutUrl = "/cdn-cgi/access/logout";
    try {
      const res = await AuthApi.logout();
      logoutUrl = res.logoutUrl ?? logoutUrl;
    } catch {
      // Aunque falle el registro de auditoría, se cierra la sesión de Cloudflare.
    }
    window.location.href = logoutUrl;
  }

  return <AuthContext.Provider value={{ user, loading, problem, logout, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
