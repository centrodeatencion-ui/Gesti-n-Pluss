import { z } from "zod";

export const createObstacleSchema = z.object({
  type: z.string().min(2),
  description: z.string().min(3),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  relatedArea: z.string().optional(),
});

export const updateObstacleSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  resolutionComment: z.string().optional(),
});
