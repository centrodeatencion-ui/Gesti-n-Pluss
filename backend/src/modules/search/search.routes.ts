import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../utils/httpError";
import { prisma } from "../../lib/prisma";
import { accessibleProjectIdsForUser } from "../projects/access";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = (req.query.q as string) ?? "";
    if (q.trim().length < 2) {
      res.json({ projects: [], clients: [], technicians: [] });
      return;
    }

    const projectWhere: any = {
      deletedAt: null,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { financial: { quotationNumber: { contains: q, mode: "insensitive" } } },
        { client: { name: { contains: q, mode: "insensitive" } } },
      ],
    };
    if (req.user!.role === "TECHNICIAN") {
      projectWhere.id = { in: await accessibleProjectIdsForUser(req.user!.sub) };
    }

    const projects = await prisma.project.findMany({
      where: projectWhere,
      select: { id: true, name: true, code: true, client: { select: { name: true } } },
      take: 15,
    });

    if (req.user!.role === "TECHNICIAN") {
      res.json({ projects, clients: [], technicians: [] });
      return;
    }

    const [clients, technicians] = await Promise.all([
      prisma.client.findMany({
        where: {
          deletedAt: null,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { contacts: { some: { name: { contains: q, mode: "insensitive" } } } },
          ],
        },
        select: { id: true, name: true },
        take: 10,
      }),
      prisma.user.findMany({
        where: { role: "TECHNICIAN", name: { contains: q, mode: "insensitive" } },
        select: { id: true, name: true },
        take: 10,
      }),
    ]);

    res.json({ projects, clients, technicians });
  })
);

export default router;
