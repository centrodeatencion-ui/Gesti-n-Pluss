import puppeteer, { Browser } from "puppeteer";
import { logger } from "./logger";

/**
 * Chromium se lanza bajo demanda y se cierra tras un rato sin uso: dejarlo residente consumía
 * cientos de MB de forma permanente en un servidor con poca RAM. Si el proceso muere, se
 * descarta y el siguiente PDF lanza uno nuevo (antes quedaba roto hasta reiniciar el backend).
 */
const IDLE_CLOSE_MS = 3 * 60 * 1000;

let browserPromise: Promise<Browser> | null = null;
let activePages = 0;
let idleTimer: NodeJS.Timeout | null = null;

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    const launching = puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    browserPromise = launching;
    launching.then(
      (browser) =>
        browser.on("disconnected", () => {
          if (browserPromise === launching) browserPromise = null;
        }),
      () => {
        if (browserPromise === launching) browserPromise = null;
      }
    );
  }
  return browserPromise;
}

function scheduleIdleClose() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (activePages === 0) {
      closePdfBrowser().catch((err) => logger.warn("No se pudo cerrar Chromium inactivo", { error: err?.message }));
    }
  }, IDLE_CLOSE_MS);
  idleTimer.unref();
}

type PdfMargin = { top: string; bottom: string; left: string; right: string };
const DEFAULT_MARGIN: PdfMargin = { top: "14mm", bottom: "16mm", left: "12mm", right: "12mm" };

/**
 * cssPageMargins: los márgenes los define el HTML con @page (p. ej. portada a sangre con
 * "@page :first { margin: 0 }" y márgenes normales en el resto). Puppeteer no debe imponer los suyos.
 */
export async function renderHtmlToPdf(html: string, options: { footerTemplate?: string; margin?: PdfMargin; cssPageMargins?: boolean } = {}): Promise<Buffer> {
  activePages += 1;
  if (idleTimer) clearTimeout(idleTimer);
  try {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setJavaScriptEnabled(false);
      await page.setContent(html, { waitUntil: "load", timeout: 60_000 });
      const buffer = await page.pdf({
        format: "A4",
        printBackground: true,
        displayHeaderFooter: !!options.footerTemplate,
        headerTemplate: "<div></div>",
        footerTemplate: options.footerTemplate ?? "<div></div>",
        ...(options.cssPageMargins ? { preferCSSPageSize: true } : { margin: options.margin ?? DEFAULT_MARGIN }),
      });
      return Buffer.from(buffer);
    } finally {
      await page.close().catch(() => undefined);
    }
  } finally {
    activePages -= 1;
    scheduleIdleClose();
  }
}

export async function closePdfBrowser(): Promise<void> {
  const current = browserPromise;
  browserPromise = null;
  if (current) {
    const browser = await current.catch(() => null);
    await browser?.close();
  }
}
