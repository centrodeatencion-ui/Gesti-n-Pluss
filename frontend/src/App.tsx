import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { ForgotPassword } from "./pages/ForgotPassword";
import { ChangePassword } from "./pages/ChangePassword";
import { Dashboard } from "./pages/Dashboard";
import { ProjectsList } from "./pages/projects/ProjectsList";
import { ProjectCreate } from "./pages/projects/ProjectCreate";
import { ProjectDetail } from "./pages/projects/ProjectDetail";
import { AdminHome } from "./pages/admin/AdminHome";
import { Ranking } from "./pages/Ranking";
import { NotificationsPage } from "./pages/NotificationsPage";
import { MyProjects } from "./pages/technician/MyProjects";
import { DailyReportForm } from "./pages/technician/DailyReportForm";
import type { Role } from "./api/types";

function ProtectedRoute({ roles, children }: { roles?: Role[]; children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/cambiar-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function FullScreenLoader() {
  return <div className="grid h-screen place-items-center text-slate-500">Cargando…</div>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/cambiar-password" replace />;
  if (user.role === "TECHNICIAN") return <Navigate to="/mis-proyectos" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/olvide-password" element={<ForgotPassword />} />
      <Route
        path="/cambiar-password"
        element={
          <ProtectedRouteNoPasswordGate>
            <ChangePassword />
          </ProtectedRouteNoPasswordGate>
        }
      />
      <Route element={<Layout />}>
        <Route path="/" element={<HomeRedirect />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/proyectos"
          element={
            <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
              <ProjectsList />
            </ProtectedRoute>
          }
        />
        <Route
          path="/proyectos/nuevo"
          element={
            <ProtectedRoute roles={["ADMIN"]}>
              <ProjectCreate />
            </ProtectedRoute>
          }
        />
        <Route
          path="/proyectos/:id"
          element={
            <ProtectedRoute roles={["ADMIN", "MANAGER", "TECHNICIAN"]}>
              <ProjectDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/administrativo"
          element={
            <ProtectedRoute roles={["ADMIN", "MANAGER"]}>
              <AdminHome />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ranking"
          element={
            <ProtectedRoute>
              <Ranking />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notificaciones"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mis-proyectos"
          element={
            <ProtectedRoute roles={["TECHNICIAN"]}>
              <MyProjects />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mis-proyectos/:id/avance"
          element={
            <ProtectedRoute roles={["TECHNICIAN"]}>
              <DailyReportForm />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function ProtectedRouteNoPasswordGate({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}
