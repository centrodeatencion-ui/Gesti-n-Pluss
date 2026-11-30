import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { AccessProblem } from "./pages/AccessProblem";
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
  const { user, loading, problem } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <AccessProblem problem={problem} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function FullScreenLoader() {
  return <div className="grid h-screen place-items-center text-slate-500">Cargando…</div>;
}

function HomeRedirect() {
  const { user, loading, problem } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <AccessProblem problem={problem} />;
  if (user.role === "TECHNICIAN") return <Navigate to="/mis-proyectos" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <Routes>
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
          path="/mis-proyectos/:id/reportes/:reportId/corregir"
          element={
            <ProtectedRoute roles={["TECHNICIAN"]}>
              <DailyReportForm />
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
