import "dotenv/config";

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") {
    if (process.env.NODE_ENV === "test") return fallback ?? "";
    throw new Error(`Falta la variable de entorno requerida: ${name}`);
  }
  return v;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined) return fallback;
  return v.toLowerCase() === "true" || v === "1";
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  appName: process.env.APP_NAME ?? "Pluss_Gestión",
  appUrl: process.env.APP_URL ?? "http://localhost:5173",
  port: Number(process.env.PORT ?? 4000),

  // Autenticación: Cloudflare Access (Zero Trust). El túnel envía en cada petición el JWT
  // firmado por Cloudflare (cabecera Cf-Access-Jwt-Assertion / cookie CF_Authorization).
  cfAccessTeamDomain: required("CF_ACCESS_TEAM_DOMAIN", process.env.NODE_ENV === "production" ? undefined : "https://example.cloudflareaccess.com").replace(/\/+$/, ""),
  cfAccessAud: required("CF_ACCESS_AUD", process.env.NODE_ENV === "production" ? undefined : "dev"),
  // Solo fuera de producción: correo con el que se simula la identidad de Cloudflare en desarrollo local.
  cfAccessDevEmail: process.env.NODE_ENV === "production" ? "" : process.env.CF_ACCESS_DEV_EMAIL ?? "",

  adminEmail: process.env.ADMIN_EMAIL ?? "centrodeatencion@plusservicegt.com",
  adminName: process.env.ADMIN_NAME ?? "Administrador",

  storageRoot: process.env.STORAGE_ROOT ?? "./storage",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 25),

  telegramEnabled: bool("TELEGRAM_ENABLED", false),
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? "",
  telegramDefaultChatId: process.env.TELEGRAM_DEFAULT_CHAT_ID ?? "",

  emailEnabled: bool("EMAIL_ENABLED", false),
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT ?? 587),
  smtpSecure: bool("SMTP_SECURE", false),
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPassword: process.env.SMTP_PASSWORD ?? "",
  smtpFrom: process.env.SMTP_FROM ?? "Pluss_Gestión <no-reply@plusservicegt.com>",

  geminiEnabled: bool("GEMINI_ENABLED", false),
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-3.6-flash",

  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",

  // Interfaz donde escucha el backend. 127.0.0.1 = solo accesible desde esta máquina (nginx
  // o cloudflared delante); así nadie entra saltándose Cloudflare Access.
  host: process.env.HOST ?? "127.0.0.1",

  // ---- Odoo 20 (presupuestos). API JSON-2 con API key de un usuario de Odoo ----
  odooEnabled: bool("ODOO_ENABLED", false),
  odooUrl: (process.env.ODOO_URL ?? "http://127.0.0.1:8069").replace(/\/+$/, ""),
  odooDb: process.env.ODOO_DB ?? "",
  odooApiKey: process.env.ODOO_API_KEY ?? "",
  odooTimeoutMs: Number(process.env.ODOO_TIMEOUT_MS ?? 10000),
  // ---- Datos de la empresa en los informes (pie de página con enlaces) ----
  // Por defecto, los de la ficha de la compañía en Odoo (res.company).
  company: {
    legalName: process.env.COMPANY_LEGAL_NAME ?? "Soluciones Integradas en Telecomunicaciones, S.A.",
    brand: process.env.COMPANY_BRAND ?? "Plusservice",
    website: (process.env.COMPANY_WEBSITE ?? "https://plusservicegt.com").replace(/\/+$/, ""),
    whatsapp: process.env.COMPANY_WHATSAPP ?? "+502 5373-2585",
    email: process.env.COMPANY_EMAIL ?? "proyectos@plusservicegt.com",
    address: process.env.COMPANY_ADDRESS ?? "28 Calle \"B\" 13-31 Zona 13, Guatemala",
    slogan: process.env.COMPANY_SLOGAN ?? "Somos el aliado de tu negocio",
    // Representante legal que firma el Anexo I del acta de entrega.
    legalRep: process.env.COMPANY_LEGAL_REP ?? "Edgar Roberto Juarez",
  },

  // URL pública de Odoo, solo para armar enlaces "abrir en Odoo" en la interfaz.
  odooPublicUrl: (process.env.ODOO_PUBLIC_URL ?? "").replace(/\/+$/, ""),
};
