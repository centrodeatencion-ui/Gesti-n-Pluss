import { api } from "./client";
import type {
  User,
  Client,
  ClientContact,
  Project,
  ProjectType,
  Phase,
  PhaseTemplate,
  DailyReport,
  Obstacle,
  ProjectDocument,
  DashboardSummary,
  NotificationItem,
  RankingEntry,
  Vehicle,
  VehicleSummary,
  DashboardAnalytics,
  PendingCorrection,
  OdooStatus,
  OdooQuotation,
  OdooQuotationLine,
  WorkReport,
  WorkPhotoCategory,
  DailyPhotoOption,
  StaffOption,
  ImproveKind,
  DailyInforme,
  Equipment,
  DeliveryAct,
  DeliveryActInput,
  DeliveryActDefaults,
  DeliveryAnnex,
  ServiceAnnex,
  ProjectProcess,
  StarlinkBoard,
} from "./types";

export const OdooApi = {
  status: () => api.get<OdooStatus>("/odoo/status").then((r) => r.data),
  quotations: (params: { q?: string; state?: string; page?: number; pageSize?: number }) =>
    api
      .get<{ total: number; page: number; pageSize: number; quotations: OdooQuotation[] }>("/odoo/quotations", { params })
      .then((r) => r.data),
  quotation: (id: number) =>
    api.get<{ quotation: OdooQuotation & { lines: OdooQuotationLine[] } }>(`/odoo/quotations/${id}`).then((r) => r.data.quotation),
  link: (orderId: number, projectId: string) => api.post(`/odoo/quotations/${orderId}/link`, { projectId }).then((r) => r.data),
  importClient: (orderId: number) =>
    api.post<{ client: Client; created: boolean }>(`/odoo/quotations/${orderId}/import-client`).then((r) => r.data),
  unlink: (projectId: string) => api.post(`/odoo/projects/${projectId}/unlink`).then((r) => r.data),
  sync: (projectId?: string) =>
    api.post<{ updated: number; missing: string[] }>("/odoo/sync", projectId ? { projectId } : {}).then((r) => r.data),
};

// ---- Auth ----
export const AuthApi = {
  logout: () => api.post<{ ok: boolean; logoutUrl: string }>("/auth/logout").then((r) => r.data),
  me: () => api.get<{ user: User }>("/auth/me").then((r) => r.data.user),
};

// ---- Users ----
export const PENDING_EMAIL_DOMAIN = "pendiente.plusservicegt.com";
export function isPendingEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${PENDING_EMAIL_DOMAIN}`);
}

export const UsersApi = {
  list: (params?: Record<string, string>) => api.get<{ users: User[] }>("/users", { params }).then((r) => r.data.users),
  create: (data: { email?: string; name: string; phone?: string; dpi?: string; role: string }) =>
    api.post<{ user: User; emailIsPending: boolean }>("/users", data).then((r) => r.data),
  update: (id: string, data: Partial<{ name: string; email: string; phone: string; dpi: string; role: string; active: boolean; isSuperAdmin: boolean }>) =>
    api.patch<{ user: User }>(`/users/${id}`, data).then((r) => r.data.user),
};

// ---- Vehicles ----
export const VehiclesApi = {
  list: (includeArchived?: boolean) =>
    api.get<{ vehicles: Vehicle[] }>("/vehicles", { params: { includeArchived } }).then((r) => r.data.vehicles),
  summary: () => api.get<VehicleSummary>("/vehicles/summary").then((r) => r.data),
  create: (data: { plate: string; brand: string; status?: string; notes?: string }) =>
    api.post<{ vehicle: Vehicle }>("/vehicles", data).then((r) => r.data.vehicle),
  update: (id: string, data: Partial<{ plate: string; brand: string; status: string; notes: string }>) =>
    api.patch<{ vehicle: Vehicle }>(`/vehicles/${id}`, data).then((r) => r.data.vehicle),
  archive: (id: string) => api.post<{ vehicle: Vehicle }>(`/vehicles/${id}/archive`).then((r) => r.data.vehicle),
  unarchive: (id: string) => api.post<{ vehicle: Vehicle }>(`/vehicles/${id}/unarchive`).then((r) => r.data.vehicle),
  history: (id: string) => api.get(`/vehicles/${id}/history`).then((r) => r.data.history),
  assign: (id: string, userId: string, notes?: string) => api.post(`/vehicles/${id}/assign`, { userId, notes }),
  unassign: (id: string, assignmentId: string) => api.delete(`/vehicles/${id}/assignments/${assignmentId}`),
};

// ---- Clients ----
type ClientContactInput = Partial<Omit<ClientContact, "id" | "clientId">> & { name: string };
type ClientCreateInput = Partial<Omit<Client, "id" | "contacts">> & { name: string; contacts?: ClientContactInput[] };
type ClientUpdateInput = Partial<Pick<Client, "name" | "legalName" | "taxId" | "address" | "notes">>;

export const ClientLogoApi = {
  /** El sufijo de versión evita que el navegador muestre el logo anterior tras reemplazarlo. */
  url: (c: Pick<Client, "id" | "logoPath">) => (c.logoPath ? `/api/clients/${c.id}/logo?v=${encodeURIComponent(c.logoPath)}` : null),
  upload: (clientId: string, file: File) => {
    const fd = new FormData();
    fd.append("logo", file);
    return api.post<{ client: Client }>(`/clients/${clientId}/logo`, fd).then((r) => r.data.client);
  },
  remove: (clientId: string) => api.delete(`/clients/${clientId}/logo`),
};

const wr = (projectId: string) => `/projects/${projectId}/work-reports`;

export const WorkReportsApi = {
  list: (projectId: string) => api.get<{ workReports: WorkReport[] }>(wr(projectId)).then((r) => r.data.workReports),
  get: (projectId: string, id: string) => api.get<{ workReport: WorkReport }>(`${wr(projectId)}/${id}`).then((r) => r.data.workReport),
  create: (projectId: string, data: Record<string, unknown>) =>
    api.post<{ workReport: WorkReport }>(wr(projectId), data).then((r) => r.data.workReport),
  update: (projectId: string, id: string, data: Record<string, unknown>) =>
    api.patch<{ workReport: WorkReport }>(`${wr(projectId)}/${id}`, data).then((r) => r.data.workReport),
  archive: (projectId: string, id: string) => api.delete(`${wr(projectId)}/${id}`),
  /** Eliminación definitiva (super administrador), confirmando con el título del informe. */
  remove: (projectId: string, id: string, confirmName: string) => api.post(`${wr(projectId)}/${id}/delete`, { confirmName }),
  uploadPhotos: (projectId: string, id: string, files: File[], category: WorkPhotoCategory, caption?: string) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("photos", f));
    fd.append("category", category);
    if (caption) fd.append("caption", caption);
    return api.post(`${wr(projectId)}/${id}/photos`, fd);
  },
  staffOptions: (projectId: string) => api.get<{ staff: StaffOption[] }>(`${wr(projectId)}/staff-options`).then((r) => r.data.staff),
  improveText: (projectId: string, kind: ImproveKind, texts: string[]) =>
    api.post<{ texts: string[]; ai: boolean }>(`${wr(projectId)}/improve-text`, { kind, texts }).then((r) => r.data),
  dailyPhotos: (projectId: string) => api.get<{ photos: DailyPhotoOption[] }>(`${wr(projectId)}/daily-photos`).then((r) => r.data.photos),
  dailyPhotoUrl: (projectId: string, photoId: string) => `/api/projects/${projectId}/daily-reports/photos/${photoId}/file`,
  importDailyPhotos: (projectId: string, id: string, photoIds: string[], category: WorkPhotoCategory) =>
    api.post(`${wr(projectId)}/${id}/photos/from-daily`, { photoIds, category }),
  updatePhoto: (projectId: string, id: string, photoId: string, data: { category?: WorkPhotoCategory; caption?: string | null; sortOrder?: number }) =>
    api.patch(`${wr(projectId)}/${id}/photos/${photoId}`, data),
  deletePhoto: (projectId: string, id: string, photoId: string) => api.delete(`${wr(projectId)}/${id}/photos/${photoId}`),
  photoUrl: (projectId: string, id: string, photoId: string) => `/api/projects/${projectId}/work-reports/${id}/photos/${photoId}/file`,
  pdfUrl: (projectId: string, id: string, mode: "informe" | "avance" | "final" = "informe") => `/api/projects/${projectId}/work-reports/${id}/pdf?mode=${mode}`,
  finalize: (projectId: string, id: string, concludeProject = false) =>
    api.post<{ workReport: WorkReport }>(`${wr(projectId)}/${id}/finalize`, { concludeProject }).then((r) => r.data.workReport),
  enhance: (projectId: string, id: string) =>
    api.post<{ workReport: WorkReport; changed: string[] }>(`${wr(projectId)}/${id}/enhance`, {}, { timeout: 300000 }).then((r) => r.data),
  dailyEquipment: (projectId: string) => api.get<{ equipment: Equipment[] }>(`${wr(projectId)}/daily-equipment`).then((r) => r.data.equipment),
  daily: (projectId: string) => api.get<{ daily: DailyInforme[] }>(`${wr(projectId)}/daily`).then((r) => r.data.daily),
  dailyPdfUrl: (projectId: string, dailyId: string) => `/api/projects/${projectId}/work-reports/daily/${dailyId}/pdf`,
};

const da = (projectId: string) => `/projects/${projectId}/delivery-acts`;

export const DeliveryActsApi = {
  list: (projectId: string) => api.get<{ acts: DeliveryAct[] }>(da(projectId)).then((r) => r.data.acts),
  defaults: (projectId: string) => api.get<{ defaults: DeliveryActDefaults }>(`${da(projectId)}/defaults`).then((r) => r.data.defaults),
  create: (projectId: string, data: DeliveryActInput) => api.post<{ act: DeliveryAct }>(da(projectId), data).then((r) => r.data.act),
  update: (projectId: string, id: string, data: Partial<DeliveryActInput>) => api.patch<{ act: DeliveryAct }>(`${da(projectId)}/${id}`, data).then((r) => r.data.act),
  archive: (projectId: string, id: string) => api.delete(`${da(projectId)}/${id}`),
  plusSignature: (projectId: string, id: string, who: "technician" | "engineer", dataUrl: string | null) =>
    api.post<{ act: DeliveryAct }>(`${da(projectId)}/${id}/plus-signature`, { who, dataUrl }).then((r) => r.data.act),
  send: (projectId: string, id: string, data: { to: string; cc?: string[]; message?: string }) =>
    api.post<{ act: DeliveryAct }>(`${da(projectId)}/${id}/send`, data).then((r) => r.data.act),
  cancelSend: (projectId: string, id: string) => api.post<{ act: DeliveryAct }>(`${da(projectId)}/${id}/cancel-send`).then((r) => r.data.act),
  pdfUrl: (projectId: string, id: string) => `/api${da(projectId)}/${id}/pdf`,
  /** Descarga el acta limpia (sin marca de agua) para imprimir y firmar a mano. */
  downloadForPrint: (projectId: string, id: string) => downloadPdf(`${da(projectId)}/${id}/pdf?print=1`, "Acta-para-firma.pdf"),
  physicalSign: (projectId: string, id: string, input: PhysicalSignInput, files: File[]) =>
    api.post<{ act: DeliveryAct }>(`${da(projectId)}/${id}/physical-sign`, physicalForm(input, files)).then((r) => r.data.act),
};

export interface PhysicalSignInput {
  signedName: string;
  signedPosition: string;
  signedDate: string;
  conformity?: "SI" | "NO";
  comments?: string;
}

function physicalForm(input: PhysicalSignInput, files: File[]) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(input)) if (v) fd.append(k, v);
  files.forEach((f) => fd.append("files", f));
  return fd;
}

/**
 * Descarga un PDF por la API (en vez de un enlace directo) para poder mostrar en pantalla el
 * motivo cuando el servidor no lo genera (p. ej. faltan datos).
 */
async function downloadPdf(path: string, fallbackName: string) {
  let res;
  try {
    res = await api.get<Blob>(path, { responseType: "blob" });
  } catch (err: any) {
    const blob: Blob | undefined = err?.response?.data;
    if (blob instanceof Blob) {
      const text = await blob.text();
      let message = text || "No se pudo descargar el PDF.";
      try {
        const body = JSON.parse(text);
        message = typeof body?.error === "string" ? body.error : body?.error?.message ?? message;
      } catch {
        /* no era JSON */
      }
      throw new Error(message);
    }
    throw err;
  }
  const name = /filename="([^"]+)"/.exec(String(res.headers["content-disposition"] ?? ""))?.[1] ?? fallbackName;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const ClientContactsApi = {
  update: (clientId: string, contactId: string, data: Partial<{ name: string; position: string; phone: string; email: string; isPrimary: boolean }>) =>
    api.patch(`/clients/${clientId}/contacts/${contactId}`, data),
  remove: (clientId: string, contactId: string) => api.delete(`/clients/${clientId}/contacts/${contactId}`),
};

export const ClientsApi = {
  list: (q?: string, includeArchived?: boolean) =>
    api.get<{ clients: Client[] }>("/clients", { params: { q, includeArchived } }).then((r) => r.data.clients),
  get: (id: string) => api.get<{ client: Client }>(`/clients/${id}`).then((r) => r.data.client),
  create: (data: ClientCreateInput) => api.post<{ client: Client }>("/clients", data).then((r) => r.data.client),
  update: (id: string, data: ClientUpdateInput) => api.patch<{ client: Client }>(`/clients/${id}`, data).then((r) => r.data.client),
  archive: (id: string) => api.post<{ client: Client }>(`/clients/${id}/archive`).then((r) => r.data.client),
  unarchive: (id: string) => api.post<{ client: Client }>(`/clients/${id}/unarchive`).then((r) => r.data.client),
  addContact: (clientId: string, data: ClientContactInput) =>
    api.post<{ contact: ClientContact }>(`/clients/${clientId}/contacts`, data).then((r) => r.data.contact),
};

// ---- Project types ----
export const ProjectTypesApi = {
  list: () => api.get<{ projectTypes: ProjectType[] }>("/project-types").then((r) => r.data.projectTypes),
};

// ---- Projects ----
export const ProjectsApi = {
  list: (params?: Record<string, string | undefined>) =>
    api.get<{ projects: Project[] }>("/projects", { params }).then((r) => r.data.projects),
  get: (id: string) => api.get<{ project: Project }>(`/projects/${id}`).then((r) => r.data.project),
  create: (data: any) => api.post<{ project: Project }>("/projects", data).then((r) => r.data.project),
  update: (id: string, data: any) => api.patch<{ project: Project }>(`/projects/${id}`, data).then((r) => r.data.project),
  updateFinancial: (id: string, data: any) => api.put(`/projects/${id}/financial`, data),
  changeStatus: (id: string, status: string, comment?: string) => api.post(`/projects/${id}/status`, { status, comment }),
  pause: (id: string, data: { reason: string; expectedResumeDate?: string; comment?: string }) =>
    api.post(`/projects/${id}/pause`, data),
  resume: (id: string) => api.post(`/projects/${id}/resume`),
  archive: (id: string) => api.post<{ project: Project }>(`/projects/${id}/archive`).then((r) => r.data.project),
  unarchive: (id: string) => api.post<{ project: Project }>(`/projects/${id}/unarchive`).then((r) => r.data.project),
  /** Eliminación definitiva (super administrador), confirmando con el nombre del proyecto. */
  remove: (id: string, confirmName: string) => api.delete(`/projects/${id}`, { data: { confirmName } }),
  history: (id: string) => api.get(`/projects/${id}/history`).then((r) => r.data),
  /** Paso y avance del proceso Starlink (null si el proyecto no es Starlink). */
  process: (id: string) => api.get<{ process: ProjectProcess | null }>(`/projects/${id}/process`).then((r) => r.data.process),
  assignments: (id: string) => api.get<{ assignments: any[] }>(`/projects/${id}/assignments`).then((r) => r.data.assignments),
  assign: (id: string, userId: string, role: "RESPONSIBLE" | "SUPPORT") =>
    api.post(`/projects/${id}/assignments`, { userId, role }),
  unassign: (id: string, assignmentId: string) => api.delete(`/projects/${id}/assignments/${assignmentId}`),
};

// ---- Phases ----
export const PhasesApi = {
  templates: () => api.get<{ templates: PhaseTemplate[] }>("/phase-templates").then((r) => r.data.templates),
  createTemplate: (data: any) => api.post("/phase-templates", data),
  list: (projectId: string) => api.get<{ phases: Phase[] }>(`/projects/${projectId}/phases`).then((r) => r.data.phases),
  applyTemplate: (projectId: string, templateId: string) =>
    api.post(`/projects/${projectId}/phases/apply-template`, { templateId }),
  create: (projectId: string, data: any) => api.post(`/projects/${projectId}/phases`, data),
  update: (projectId: string, phaseId: string, data: any) => api.patch(`/projects/${projectId}/phases/${phaseId}`, data),
  remove: (projectId: string, phaseId: string) => api.delete(`/projects/${projectId}/phases/${phaseId}`),
  setPercents: (projectId: string, percents: { id: string; percent: number }[]) =>
    api.put<{ phases: Phase[] }>(`/projects/${projectId}/phases/percents`, { percents }).then((r) => r.data.phases),
};

// ---- Daily reports ----
export const ReportsApi = {
  list: (projectId: string, params?: Record<string, string>) =>
    api.get<{ reports: DailyReport[] }>(`/projects/${projectId}/daily-reports`, { params }).then((r) => r.data.reports),
  get: (projectId: string, reportId: string) =>
    api.get<{ report: DailyReport }>(`/projects/${projectId}/daily-reports/${reportId}`).then((r) => r.data.report),
  today: (projectId: string) =>
    api.get<{ report: DailyReport | null }>(`/projects/${projectId}/daily-reports/today`).then((r) => r.data.report),
  saveDraft: (projectId: string, data: any) =>
    api.post<{ report: DailyReport }>(`/projects/${projectId}/daily-reports`, data).then((r) => r.data.report),
  updateDraft: (projectId: string, reportId: string, data: any) =>
    api.put<{ report: DailyReport }>(`/projects/${projectId}/daily-reports/${reportId}`, data).then((r) => r.data.report),
  myCorrections: () => api.get<{ reports: PendingCorrection[] }>("/my-reports/corrections").then((r) => r.data.reports),
  submit: (projectId: string, reportId: string, data: any) =>
    api.post<{ report: DailyReport }>(`/projects/${projectId}/daily-reports/${reportId}/submit`, data).then((r) => r.data.report),
  validate: (projectId: string, reportId: string) => api.post(`/projects/${projectId}/daily-reports/${reportId}/validate`),
  requestCorrection: (projectId: string, reportId: string, comment: string) =>
    api.post(`/projects/${projectId}/daily-reports/${reportId}/request-correction`, { comment }),
  uploadPhotos: (projectId: string, reportId: string, files: File[], category: string, description?: string) => {
    const form = new FormData();
    files.forEach((f) => form.append("photos", f));
    form.append("category", category);
    if (description) form.append("description", description);
    return api.post(`/projects/${projectId}/daily-reports/${reportId}/photos`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  deletePhoto: (projectId: string, reportId: string, photoId: string) =>
    api.delete(`/projects/${projectId}/daily-reports/${reportId}/photos/${photoId}`),
  photoUrl: (projectId: string, photoId: string) => `/api/projects/${projectId}/daily-reports/photos/${photoId}/file`,
};

// ---- Obstacles ----
export const ObstaclesApi = {
  list: (projectId: string, status?: string) =>
    api.get<{ obstacles: Obstacle[] }>(`/projects/${projectId}/obstacles`, { params: { status } }).then((r) => r.data.obstacles),
  listOpen: () => api.get<{ obstacles: Obstacle[] }>("/obstacles/open").then((r) => r.data.obstacles),
  create: (projectId: string, data: any) => api.post(`/projects/${projectId}/obstacles`, data),
  update: (projectId: string, obstacleId: string, data: any) => api.patch(`/projects/${projectId}/obstacles/${obstacleId}`, data),
};

// ---- Documents ----
export const DocumentsApi = {
  list: (projectId: string) => api.get<{ documents: ProjectDocument[] }>(`/projects/${projectId}/documents`).then((r) => r.data.documents),
  create: (projectId: string, type: string, name: string, description: string | undefined, file: File) => {
    const form = new FormData();
    form.append("type", type);
    form.append("name", name);
    if (description) form.append("description", description);
    form.append("file", file);
    return api.post(`/projects/${projectId}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } });
  },
  addVersion: (projectId: string, documentId: string, file: File, notes?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (notes) form.append("notes", notes);
    return api.post(`/projects/${projectId}/documents/${documentId}/versions`, form, { headers: { "Content-Type": "multipart/form-data" } });
  },
  updateVersionStatus: (projectId: string, versionId: string, status: string, notes?: string) =>
    api.patch(`/projects/${projectId}/documents/versions/${versionId}`, { status, notes }),
  downloadUrl: (projectId: string, versionId: string) => `/api/projects/${projectId}/documents/versions/${versionId}/download`,
};

// ---- Dashboard ----
export const DashboardApi = {
  summary: () => api.get<DashboardSummary>("/dashboard/summary").then((r) => r.data),
  board: (params?: Record<string, string | undefined>) =>
    api.get<{ projects: Project[] }>("/dashboard/board", { params }).then((r) => r.data.projects),
  missingReports: () => api.get("/dashboard/missing-reports").then((r) => r.data.missing),
  activity: () => api.get("/dashboard/activity").then((r) => r.data.activity),
  analytics: (days?: number) => api.get<DashboardAnalytics>("/dashboard/analytics", { params: { days } }).then((r) => r.data),
  starlink: () => api.get<StarlinkBoard>("/dashboard/starlink").then((r) => r.data),
};

// ---- Anexo I (paso 2 del proceso Starlink) ----
const ax = (projectId: string) => `/projects/${projectId}/annex`;
export const AnnexApi = {
  get: (projectId: string) => api.get<{ annex: ServiceAnnex | null; defaults: DeliveryAnnex | null }>(ax(projectId)).then((r) => r.data),
  create: (projectId: string, annexDate: string, data: DeliveryAnnex) =>
    api.post<{ annex: ServiceAnnex }>(ax(projectId), { annexDate, data }).then((r) => r.data.annex),
  update: (projectId: string, annexDate: string, data: DeliveryAnnex) =>
    api.patch<{ annex: ServiceAnnex }>(ax(projectId), { annexDate, data }).then((r) => r.data.annex),
  complete: (projectId: string) => api.post<{ annex: ServiceAnnex }>(`${ax(projectId)}/complete`).then((r) => r.data.annex),
  reopen: (projectId: string) => api.post<{ annex: ServiceAnnex }>(`${ax(projectId)}/reopen`).then((r) => r.data.annex),
  send: (projectId: string, data: { to: string; cc?: string[]; message?: string }) =>
    api.post<{ annex: ServiceAnnex }>(`${ax(projectId)}/send`, data).then((r) => r.data.annex),
  cancelSend: (projectId: string) => api.post<{ annex: ServiceAnnex }>(`${ax(projectId)}/cancel-send`).then((r) => r.data.annex),
  pdfUrl: (projectId: string) => `/api${ax(projectId)}/pdf`,
  downloadForPrint: (projectId: string) => downloadPdf(`${ax(projectId)}/pdf?print=1`, "Anexo-I-para-firma.pdf"),
  physicalSign: (projectId: string, input: PhysicalSignInput, files: File[]) =>
    api.post<{ annex: ServiceAnnex }>(`${ax(projectId)}/physical-sign`, physicalForm(input, files)).then((r) => r.data.annex),
};

// ---- Ranking ----
export const RankingApi = {
  me: () => api.get("/ranking/me").then((r) => r.data),
  myEvents: (month?: string) => api.get("/ranking/me/events", { params: { month } }).then((r) => r.data.events),
  monthly: (month?: string) => api.get<{ ranking: RankingEntry[] }>("/ranking/monthly", { params: { month } }).then((r) => r.data.ranking),
};

// ---- Notifications ----
export const NotificationsApi = {
  list: () => api.get<{ notifications: NotificationItem[] }>("/notifications").then((r) => r.data.notifications),
  markRead: (id: string) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post("/notifications/read-all"),
};

// ---- Settings ----
export const SettingsApi = {
  list: () => api.get("/settings").then((r) => r.data.settings),
  set: (key: string, value: unknown, description?: string) => api.put(`/settings/${key}`, { value, description }),
  holidays: () => api.get("/settings/holidays/all").then((r) => r.data.holidays),
  addHoliday: (date: string, description?: string) => api.post("/settings/holidays", { date, description }),
  removeHoliday: (id: string) => api.delete(`/settings/holidays/${id}`),
};

// ---- Search ----
export const SearchApi = {
  search: (q: string) => api.get("/search", { params: { q } }).then((r) => r.data),
};

// ---- PDF ----
export const PdfApi = {
  dailyUrl: (projectId: string, reportId: string) => `/api/projects/${projectId}/pdf/daily/${reportId}`,
  historicalUrl: (projectId: string, from: string, to: string) =>
    `/api/projects/${projectId}/pdf/historical?from=${from}&to=${to}`,
};
