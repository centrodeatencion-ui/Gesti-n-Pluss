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
} from "./types";

// ---- Auth ----
export const AuthApi = {
  login: (email: string, password: string) => api.post<{ user: User }>("/auth/login", { email, password }).then((r) => r.data.user),
  logout: () => api.post("/auth/logout"),
  me: () => api.get<{ user: User }>("/auth/me").then((r) => r.data.user),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post("/auth/change-password", { currentPassword, newPassword }),
  forgotPassword: (email: string) => api.post("/auth/forgot-password", { email }),
};

// ---- Users ----
export const PENDING_EMAIL_DOMAIN = "pendiente.plusservicegt.com";
export function isPendingEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${PENDING_EMAIL_DOMAIN}`);
}

export const UsersApi = {
  list: (params?: Record<string, string>) => api.get<{ users: User[] }>("/users", { params }).then((r) => r.data.users),
  create: (data: { email?: string; name: string; phone?: string; dpi?: string; role: string }) =>
    api.post<{ user: User; temporaryPassword: string; emailIsPending: boolean }>("/users", data).then((r) => r.data),
  update: (id: string, data: Partial<{ name: string; email: string; phone: string; dpi: string; role: string; active: boolean }>) =>
    api.patch<{ user: User }>(`/users/${id}`, data).then((r) => r.data.user),
  resetPassword: (id: string) => api.post<{ temporaryPassword: string }>(`/users/${id}/reset-password`).then((r) => r.data),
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
  history: (id: string) => api.get(`/projects/${id}/history`).then((r) => r.data),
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
  executiveUrl: (projectId: string, period: string, ai: boolean) =>
    `/api/projects/${projectId}/pdf/executive?period=${encodeURIComponent(period)}&ai=${ai}`,
  historicalUrl: (projectId: string, from: string, to: string) =>
    `/api/projects/${projectId}/pdf/historical?from=${from}&to=${to}`,
  aiPreview: (projectId: string, period?: string) =>
    api.get<{ summary: string }>(`/projects/${projectId}/pdf/executive/ai-preview`, { params: { period } }).then((r) => r.data.summary),
  sendToClient: (projectId: string, data: { summary: string; periodLabel: string; recipients: string[] }) =>
    api.post<{ ok: boolean; sentTo: string[] }>(`/projects/${projectId}/pdf/executive/send`, data).then((r) => r.data),
};
