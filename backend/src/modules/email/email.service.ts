import nodemailer, { Transporter } from "nodemailer";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { logger } from "../../lib/logger";

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPassword } : undefined,
    });
  }
  return transporter;
}

export async function sendEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  attachments?: { filename: string; path?: string; content?: Buffer }[];
}): Promise<void> {
  if (!env.emailEnabled || !env.smtpHost) {
    await prisma.notificationLog.create({
      data: {
        channel: "EMAIL",
        target: Array.isArray(params.to) ? params.to.join(",") : params.to,
        payload: { subject: params.subject },
        status: "SKIPPED",
        error: env.emailEnabled ? "Falta configuración SMTP." : "Correo deshabilitado.",
      },
    });
    return;
  }

  try {
    await getTransporter().sendMail({
      from: env.smtpFrom,
      to: params.to,
      subject: params.subject,
      html: params.html,
      attachments: params.attachments,
    });
    await prisma.notificationLog.create({
      data: {
        channel: "EMAIL",
        target: Array.isArray(params.to) ? params.to.join(",") : params.to,
        payload: { subject: params.subject },
        status: "SENT",
      },
    });
  } catch (err: any) {
    logger.error("Error enviando correo", { error: err?.message });
    await prisma.notificationLog.create({
      data: {
        channel: "EMAIL",
        target: Array.isArray(params.to) ? params.to.join(",") : params.to,
        payload: { subject: params.subject },
        status: "FAILED",
        error: err?.message ?? "Error desconocido",
      },
    });
  }
}
