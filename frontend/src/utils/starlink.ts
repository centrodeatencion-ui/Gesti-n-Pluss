import type { Project } from "../api/types";

/** Proceso Starlink: instalación → informe → Anexo I → hoja de entrega (igual que el backend). */
export function isStarlinkProject(p: Pick<Project, "reportTemplateKey"> & { projectType?: { code?: string } | null }): boolean {
  return p.reportTemplateKey === "starlink" || p.projectType?.code === "STARLINK";
}

export const ANNEX_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Borrador (en llenado)", cls: "bg-slate-100 text-slate-700" },
  COMPLETED: { label: "Completo · listo para enviar", cls: "bg-sky-100 text-sky-800" },
  SENT: { label: "Enviado · pendiente de firma", cls: "bg-amber-100 text-amber-800" },
  SIGNED: { label: "Firmado", cls: "bg-green-100 text-green-700" },
};
