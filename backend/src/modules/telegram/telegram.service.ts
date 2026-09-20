import axios from "axios";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { logger } from "../../lib/logger";

export async function sendTelegramMessage(text: string, chatId?: string): Promise<void> {
  const target = chatId || env.telegramDefaultChatId;

  if (!env.telegramEnabled || !env.telegramBotToken || !target) {
    await prisma.notificationLog.create({
      data: {
        channel: "TELEGRAM",
        target: target || "(sin configurar)",
        payload: { text },
        status: "SKIPPED",
        error: env.telegramEnabled ? "Falta bot token o chat id." : "Telegram deshabilitado.",
      },
    });
    return;
  }

  try {
    await axios.post(`https://api.telegram.org/bot${env.telegramBotToken}/sendMessage`, {
      chat_id: target,
      text,
      parse_mode: "HTML",
    });
    await prisma.notificationLog.create({
      data: { channel: "TELEGRAM", target, payload: { text }, status: "SENT" },
    });
  } catch (err: any) {
    logger.error("Error enviando mensaje de Telegram", { error: err?.message });
    await prisma.notificationLog.create({
      data: {
        channel: "TELEGRAM",
        target,
        payload: { text },
        status: "FAILED",
        error: err?.message ?? "Error desconocido",
      },
    });
  }
}
