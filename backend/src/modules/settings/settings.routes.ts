import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth";
import * as controller from "./settings.controller";

const router = Router();

router.use(requireAuth);
router.get("/", requireRole("ADMIN", "MANAGER"), controller.list);
router.put("/:key", requireRole("ADMIN"), controller.set);

router.get("/holidays/all", requireRole("ADMIN", "MANAGER"), controller.listHolidays);
router.post("/holidays", requireRole("ADMIN"), controller.createHoliday);
router.delete("/holidays/:id", requireRole("ADMIN"), controller.deleteHoliday);

export default router;
