import { z } from "zod";

export const vehicleStatusEnum = z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]);

export const createVehicleSchema = z.object({
  plate: z.string().min(4).max(15),
  brand: z.string().min(2),
  status: vehicleStatusEnum.default("ACTIVE"),
  notes: z.string().optional(),
});

export const updateVehicleSchema = z.object({
  plate: z.string().min(4).max(15).optional(),
  brand: z.string().min(2).optional(),
  status: vehicleStatusEnum.optional(),
  notes: z.string().optional(),
});

export const assignVehicleSchema = z.object({
  userId: z.string().min(1),
  notes: z.string().optional(),
});
