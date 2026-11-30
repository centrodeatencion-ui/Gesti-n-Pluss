import { Router } from "express";
import * as controller from "./auth.controller";
import { requireAuth } from "../../middleware/auth";

const router = Router();

router.get("/me", requireAuth, controller.me);
router.post("/logout", requireAuth, controller.logout);

export default router;
