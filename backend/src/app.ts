import path from "node:path";
import fs from "node:fs";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import routes from "./routes";
import signingRoutes from "./modules/deliveryActs/signing.routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

const FRONTEND_DIST = path.resolve(__dirname, "../../frontend/dist");
const FRONTEND_INDEX = path.join(FRONTEND_DIST, "index.html");
const APP_VERSION: string = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8")).version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
})();

export function createApp() {
  const app = express();

  app.set("trust proxy", 1); // detrás de Cloudflare / reverse proxy

  app.use(
    helmet({
      // El frontend (servido por este mismo Express en producción) carga los tiles
      // del mapa de proyectos desde OpenFreeMap, un origen externo.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'", "https://tiles.openfreemap.org"],
          imgSrc: ["'self'", "data:", "blob:", "https://tiles.openfreemap.org"],
          workerSrc: ["'self'", "blob:"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", "data:"],
          // Sin esto el navegador reescribe JS/CSS a https:// al entrar por http://IP:4000 en
          // la red local y la página queda en blanco. Cloudflare ya fuerza HTTPS en el dominio.
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(
    cors({
      origin: env.frontendOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Incluye la versión para comprobar tras un despliegue que corre el código nuevo.
  app.get("/health", (_req, res) => res.json({ ok: true, app: env.appName, version: APP_VERSION }));

  app.use("/api", routes);
  // Firma del acta de entrega por el cliente (enlace público por correo, sin Cloudflare Access).
  app.use("/firma", signingRoutes);

  if (fs.existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(FRONTEND_INDEX));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
