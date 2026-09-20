import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env";
import * as controller from "./auth.controller";
import { requireAuth } from "../../middleware/auth";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: env.loginRateLimitWindowMin * 60 * 1000,
  max: env.loginRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiados intentos de inicio de sesión. Intente más tarde." },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: env.loginRateLimitWindowMin * 60 * 1000,
  max: env.loginRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiadas solicitudes. Intente más tarde." },
});

router.post("/login", loginLimiter, controller.login);
router.post("/refresh", controller.refresh);
router.post("/logout", controller.logout);
router.get("/me", requireAuth, controller.me);
router.post("/change-password", requireAuth, controller.changePassword);
router.post("/forgot-password", forgotPasswordLimiter, controller.forgotPassword);

export default router;
