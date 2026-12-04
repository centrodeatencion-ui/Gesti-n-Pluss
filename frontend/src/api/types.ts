export type Role = "ADMIN" | "TECHNICIAN" | "MANAGER";

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  dpi?: string | null;
  role: Role;
  /** Super administrador: único que puede eliminar definitivamente proyectos e informes. */
  isSuperAdmin?: boolean;
  active?: boolean;
  lastLoginAt?: string | null;
}

export interface Client {
  id: string;
  name: string;
  legalName?: string | null;
  taxId?: string | null;
  address?: string | null;
  notes?: string | null;
  logoPath?: string | null;
  updatedAt?: string;
  contacts: ClientContact[];
  deletedAt?: string | null;
}

export type WorkPhotoCategory = "ANTES" | "DURANTE" | "DESPUES";

export interface StaffMember {
  name: string;
  role: string;
}

export interface StaffOption extends StaffMember {
  userId: string;
  active: boolean;
}

export type ImproveKind = "observations" | "worksDone" | "reference" | "captions" | "generic";

export interface WorkReportPhoto {
  id: string;
  fileName: string;
  category: WorkPhotoCategory;
  caption: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface DailyInforme {
  id: string;
  reportDate: string;
  status: "DRAFT" | "SUBMITTED" | "VALIDATED" | "CLOSED" | string;
  dailyProgressPercent: string | number;
  accumulatedProgressPercent: string | number;
  activities: string;
  submittedAt: string | null;
  technician: { id: string; name: string };
  _count: { photos: number };
}

export interface WorkReport {
  id: string;
  number?: number;
  conclusions?: string | null;
  closedAt?: string | null;
  projectId: string;
  title: string;
  site: string | null;
  serviceName: string | null;
  /** ID de servicio (ingreso manual); pasa al Anexo I. */
  serviceId?: string | null;
  leaderName: string | null;
  leaderArea: string | null;
  contractor: string;
  startDate: string;
  endDate: string | null;
  worksDone: string;
  referenceTitle: string | null;
  referenceText: string | null;
  observations: string | null;
  staff: StaffMember[];
  templateKey?: string | null;
  technicalData?: { label: string; value: string; hint?: string }[];
  architecture?: { title: string; detail: string }[][];
  equipment?: Equipment[];
  status: "DRAFT" | "FINAL";
  createdBy: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
  photos?: WorkReportPhoto[];
  _count?: { photos: number };
}

/** Equipo instalado (modelo y número de serie). */
export interface Equipment {
  name: string;
  brand?: string;
  model?: string;
  serial?: string;
  quantity?: number;
  location?: string;
}

export type DeliveryActStatus = "DRAFT" | "SENT" | "SIGNED";

export interface DeliveryAnnex {
  /** AAAA-MM-DD */
  date?: string;
  serviceName?: string;
  serviceId?: string;
  quoteNumber?: string;
  place?: string;
  client?: string;
  contactTech?: string;
  phone?: string;
  email?: string;
  address?: string;
  product?: string;
  installAddress?: string;
  installDetail?: string;
  services?: { quantity?: string; description?: string; monthlyFee?: string }[];
  duration?: string;
  billing?: { name?: string; nit?: string; address?: string; phone?: string };
  loanEquipment?: { quantity?: string; description?: string; value?: string }[];
  clientLegalRep?: string;
  plusLegalRep?: string;
}

export interface DeliveryActInput {
  actDate: string;
  installationNumber?: string | null;
  serviceType?: string | null;
  deliveryAddress?: string | null;
  /** IP pública con prefijo ("190.56.10.20/30") o "No aplica". */
  publicIp?: string | null;
  gateway?: string | null;
  worksDone?: string | null;
  equipment?: Equipment[];
  clientSignerName?: string | null;
  clientSignerPosition?: string | null;
  clientSignerEmail?: string | null;
  clientItName?: string | null;
  clientItPosition?: string | null;
  technicianName?: string | null;
  technicianPosition?: string | null;
  engineerName?: string | null;
  includeAnnex?: boolean;
  annex?: DeliveryAnnex;
}

export interface DeliveryAct extends Omit<DeliveryActInput, "actDate"> {
  id: string;
  number: number;
  projectId: string;
  status: DeliveryActStatus;
  actDate: string;
  technicianSignaturePath?: string | null;
  engineerSignaturePath?: string | null;
  sentAt?: string | null;
  sentTo?: string | null;
  viewedAt?: string | null;
  linkExpiresAt?: string | null;
  signedAt?: string | null;
  signedName?: string | null;
  signedPosition?: string | null;
  conformity?: "SI" | "NO" | null;
  clientComments?: string | null;
  signerIp?: string | null;
  signerUserAgent?: string | null;
  signedPdfSha256?: string | null;
  createdBy: { name: string; email: string };
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryActDefaults extends DeliveryActInput {
  clientEmails: { name: string; email: string; position?: string | null }[];
  /** Anexo I del proyecto (paso 2), si ya existe. */
  projectAnnex?: { status: AnnexStatus; number: number } | null;
}

// ---- Anexo I (paso 2 del proceso Starlink) ----
export type AnnexStatus = "DRAFT" | "COMPLETED" | "SENT" | "SIGNED";

export interface ServiceAnnex {
  id: string;
  number: number;
  docNumber: string;
  projectId: string;
  status: AnnexStatus;
  annexDate: string;
  data: DeliveryAnnex;
  completedAt?: string | null;
  completedBy?: { name: string } | null;
  sentAt?: string | null;
  sentTo?: string | null;
  signerEmail?: string | null;
  viewedAt?: string | null;
  linkExpiresAt?: string | null;
  signedAt?: string | null;
  signedName?: string | null;
  signedPosition?: string | null;
  signerIp?: string | null;
  signerUserAgent?: string | null;
  signedPdfSha256?: string | null;
  createdBy: { name: string; email: string };
  createdAt: string;
  updatedAt: string;
}

// ---- Proceso Starlink: instalación → informe → Anexo I → hoja de entrega ----
export type ProcessStepKey = "install" | "report" | "annex" | "act";
export interface ProcessStep {
  key: ProcessStepKey;
  label: string;
  state: "done" | "current" | "pending";
  detail: string;
}
export interface ProjectProcess {
  projectId: string;
  code: string;
  name: string;
  clientName: string;
  status: string;
  progress: number;
  processPercent: number;
  currentStep: ProcessStepKey | null;
  currentLabel: string;
  completed: boolean;
  steps: ProcessStep[];
}
export interface StarlinkBoard {
  total: number;
  averageProcess: number;
  byStep: Record<ProcessStepKey | "completed", number>;
  projects: ProjectProcess[];
}

export interface DailyPhotoOption {
  id: string;
  category: string;
  description: string | null;
  createdAt: string;
  dailyReport: { reportDate: string; technician: { name: string } };
}

export interface ClientContact {
  id: string;
  clientId: string;
  name: string;
  position?: string | null;
  phone?: string | null;
  email?: string | null;
  isPrimary: boolean;
}

export interface ProjectType {
  id: string;
  code: string;
  name: string;
}

export type ProjectStatus = "DRAFT" | "PLANNED" | "ACTIVE" | "PAUSED" | "ON_HOLD" | "FINISHED" | "CANCELLED";
export type SemaphoreColor = "GREEN" | "YELLOW" | "RED";

export interface Semaphore {
  color: SemaphoreColor | null;
  expectedProgressPercent: number | null;
  progressGap: number | null;
  reasons: string[];
}

export interface ProjectAssignment {
  id: string;
  role: "RESPONSIBLE" | "SUPPORT";
  active: boolean;
  startDate: string;
  endDate?: string | null;
  user: { id: string; name: string; email: string; phone?: string | null; role?: Role };
}

export interface Project {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  accumulatedProgressPercent: string | number;
  client: Client;
  projectType: ProjectType;
  primaryContact?: ClientContact | null;
  locationAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  objective?: string | null;
  description?: string | null;
  scope?: string | null;
  notes?: string | null;
  estimatedStartDate?: string | null;
  estimatedEndDate?: string | null;
  actualStartDate?: string | null;
  actualEndDate?: string | null;
  assignments: ProjectAssignment[];
  financial?: ProjectFinancial | null;
  semaphore?: Semaphore;
  deletedAt?: string | null;
  reportTemplateKey?: string | null;
  reportTemplateOptions?: Record<string, boolean> | null;
}

export interface ProjectFinancial {
  quotationNumber?: string | null;
  quotedAmount?: string | number | null;
  closedAmount?: string | number | null;
  advanceReceived?: string | number | null;
  currency: string;
  financialStatus?: string | null;
  notes?: string | null;
  odooOrderId?: number | null;
  odooSyncedAt?: string | null;
}

export interface OdooStatus {
  configured: boolean;
  connected: boolean;
  database: string | null;
  quotations?: number;
  error?: string;
}

export interface OdooQuotation {
  id: number;
  number: string;
  partnerId: number | null;
  partnerName: string | null;
  amountUntaxed: number;
  amountTax: number;
  amountTotal: number;
  currency: string;
  state: "draft" | "sent" | "sale" | "cancel" | string;
  stateLabel: string;
  dateOrder: string | null;
  validityDate: string | null;
  salesperson: string | null;
  customerRef: string | null;
  odooUrl: string | null;
  project: { id: string; code: string; name: string } | null;
}

export interface OdooQuotationLine {
  id: number;
  kind: "product" | "line_section" | "line_note" | string;
  description: string;
  product: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  subtotal: number;
  total: number;
}

export interface Phase {
  id: string;
  name: string;
  description?: string | null;
  order: number;
  percent: string | number;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  estimatedDate?: string | null;
  actualDate?: string | null;
  observations?: string | null;
  responsible?: { id: string; name: string } | null;
}

export interface PhaseTemplate {
  id: string;
  name: string;
  description?: string | null;
  items: { id: string; name: string; order: number; defaultPercent: string | number }[];
}

export type ReportStatus = "DRAFT" | "SUBMITTED" | "VALIDATED" | "CLOSED";

export interface DailyReportPhoto {
  id: string;
  category: string;
  description?: string | null;
  createdAt: string;
}

export interface DailyReport {
  id: string;
  projectId: string;
  reportDate: string;
  arrivalAt?: string | null;
  workStartAt: string;
  workEndAt?: string | null;
  departureAt?: string | null;
  dailyProgressPercent: string | number;
  accumulatedProgressPercent: string | number;
  activities: string;
  notes?: string | null;
  needsSupport: boolean;
  nextDayObjective?: string | null;
  additionalComments?: string | null;
  equipment?: Equipment[];
  completedPhaseIds?: string[];
  status: ReportStatus;
  correctionRequested?: boolean;
  correctionComment?: string | null;
  technician: { id: string; name: string; email: string };
  validatedBy?: { id: string; name: string } | null;
  photos: DailyReportPhoto[];
  obstacles: Obstacle[];
}

/** Reporte del técnico devuelto para corrección (ver /api/my-reports/corrections). */
export interface PendingCorrection {
  id: string;
  projectId: string;
  reportDate: string;
  correctionComment?: string | null;
  updatedAt: string;
  project: { id: string; name: string; code: string };
}

export type ObstacleStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type ObstaclePriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface Obstacle {
  id: string;
  projectId?: string;
  type: string;
  description: string;
  priority: ObstaclePriority;
  relatedArea?: string | null;
  status: ObstacleStatus;
  resolutionComment?: string | null;
  createdAt: string;
  technician?: { name: string };
  project?: { id: string; name: string; code: string };
}

export interface DocumentVersion {
  id: string;
  version: number;
  fileName: string;
  status: "BORRADOR" | "EN_REVISION" | "APROBADO" | "OBSOLETO";
  createdAt: string;
}

export interface ProjectDocument {
  id: string;
  type: string;
  name: string;
  description?: string | null;
  versions: DocumentVersion[];
  currentVersion?: DocumentVersion | null;
  uploadedBy: { name: string };
}

export interface DashboardSummary {
  totalProjects: number;
  activeProjects: number;
  pausedProjects: number;
  finishedProjects: number;
  cancelledProjects: number;
  criticalProjects: number;
  warningProjects: number;
  openSupportRequests: number;
  averageProgress: number;
  activeTechnicians: number;
  pendingReportsToday: number;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  relatedProjectId?: string | null;
}

export interface RankingEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
}

export type VehicleStatus = "ACTIVE" | "MAINTENANCE" | "INACTIVE";

export interface VehicleAssignmentInfo {
  id: string;
  startDate: string;
  endDate?: string | null;
  active: boolean;
  notes?: string | null;
  user: { id: string; name: string; phone?: string | null };
}

export interface Vehicle {
  id: string;
  plate: string;
  brand: string;
  status: VehicleStatus;
  notes?: string | null;
  assignments: VehicleAssignmentInfo[];
  deletedAt?: string | null;
}

export interface VehicleSummary {
  total: number;
  activeCount: number;
  assigned: number;
  available: number;
  maintenance: number;
  inactive: number;
  needsRentalAlert: boolean;
}

export interface DashboardAnalytics {
  projectsByStatus: { status: string; count: number }[];
  semaphoreDistribution: { color: "GREEN" | "YELLOW" | "RED"; label: string; count: number }[];
  progressByType: { type: string; avgProgress: number; count: number }[];
  reportsTimeline: { date: string; count: number }[];
  technicianPerformance: {
    technicianId: string;
    name: string;
    reportsCount: number;
    avgDailyProgress: number;
    onTimeRate: number;
    totalPoints: number;
    monthPoints: number;
  }[];
  vehicleUtilization: {
    byStatus: { status: string; label: string; count: number }[];
    assigned: number;
    available: number;
  };
}
