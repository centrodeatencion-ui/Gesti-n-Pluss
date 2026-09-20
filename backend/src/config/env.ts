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

  jwtAccessSecret: required("JWT_ACCESS_SECRET", "dev-access-secret-change-me"),
  jwtRefreshSecret: required("JWT_REFRESH_SECRET", "dev-refresh-secret-change-me"),
  jwtAccessExpiresMin: Number(process.env.JWT_ACCESS_EXPIRES_MIN ?? 15),
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS ?? 7),
  cookieSecure: bool("COOKIE_SECURE", true),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,

  adminEmail: process.env.ADMIN_EMAIL ?? "centrodeatencion@plusservicegt.com",
  adminName: process.env.ADMIN_NAME ?? "Administrador",
  adminInitialPassword: process.env.ADMIN_INITIAL_PASSWORD ?? "",
  defaultTempPassword: process.env.DEFAULT_TEMP_PASSWORD ?? "",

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

  loginRateLimitMax: Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 8),
  loginRateLimitWindowMin: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MIN ?? 15),
};
