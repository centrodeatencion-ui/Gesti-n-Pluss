import { useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { UsersPanel } from "./UsersPanel";
import { ClientsPanel } from "./ClientsPanel";
import { PhaseTemplatesPanel } from "./PhaseTemplatesPanel";
import { VehiclesPanel } from "./VehiclesPanel";
import { SettingsPanel } from "./SettingsPanel";
import { OpenObstaclesPanel } from "./OpenObstaclesPanel";
import { AuditPanel } from "./AuditPanel";
import { OdooQuotationsPanel } from "./OdooQuotationsPanel";

export function AdminHome() {
  const { user } = useAuth();
  const tabs = [
    "Usuarios",
    "Clientes",
    "Vehículos",
    "Plantillas de fases",
    "Solicitudes de apoyo",
    "Presupuestos Odoo",
    ...(user?.role === "ADMIN" ? ["Configuración", "Auditoría"] : []),
  ];
  const [tab, setTab] = useState(tabs[0]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">Administrativo</h1>
      <div className="flex gap-1 overflow-x-auto border-b pb-1">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium ${
              tab === t ? "border-b-2 border-brand-600 text-brand-700" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Usuarios" && user?.role === "ADMIN" && <UsersPanel />}
      {tab === "Usuarios" && user?.role !== "ADMIN" && <p className="text-slate-400">Solo el administrador gestiona usuarios.</p>}
      {tab === "Clientes" && <ClientsPanel />}
      {tab === "Vehículos" && <VehiclesPanel />}
      {tab === "Plantillas de fases" && <PhaseTemplatesPanel />}
      {tab === "Solicitudes de apoyo" && <OpenObstaclesPanel />}
      {tab === "Presupuestos Odoo" && <OdooQuotationsPanel />}
      {tab === "Configuración" && <SettingsPanel />}
      {tab === "Auditoría" && <AuditPanel />}
    </div>
  );
}
