import { prisma } from "../../lib/prisma";
import { HttpError } from "../../utils/httpError";
import type { z } from "zod";
import type { createVehicleSchema, updateVehicleSchema } from "./vehicles.validators";

type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;

const VEHICLE_INCLUDE = {
  assignments: {
    where: { active: true },
    include: { user: { select: { id: true, name: true, phone: true } } },
  },
} as const;

export async function listVehicles(includeArchived = false) {
  return prisma.vehicle.findMany({
    where: { deletedAt: includeArchived ? undefined : null },
    include: VEHICLE_INCLUDE,
    orderBy: { plate: "asc" },
  });
}

export async function archiveVehicle(id: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id }, include: VEHICLE_INCLUDE });
  if (!vehicle) throw HttpError.notFound("Vehículo no encontrado.");
  if (vehicle.deletedAt) throw HttpError.badRequest("El vehículo ya está archivado.");
  if (vehicle.assignments.length > 0) throw HttpError.conflict("Desasigne el vehículo antes de archivarlo.");
  return prisma.vehicle.update({ where: { id }, data: { deletedAt: new Date() }, include: VEHICLE_INCLUDE });
}

export async function unarchiveVehicle(id: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id } });
  if (!vehicle) throw HttpError.notFound("Vehículo no encontrado.");
  if (!vehicle.deletedAt) throw HttpError.badRequest("El vehículo no está archivado.");
  return prisma.vehicle.update({ where: { id }, data: { deletedAt: null }, include: VEHICLE_INCLUDE });
}

export async function getSummary() {
  const vehicles = await prisma.vehicle.findMany({
    where: { deletedAt: null },
    include: VEHICLE_INCLUDE,
  });

  const total = vehicles.length;
  const active = vehicles.filter((v) => v.status === "ACTIVE");
  const assigned = active.filter((v) => v.assignments.length > 0).length;
  const available = active.length - assigned;
  const maintenance = vehicles.filter((v) => v.status === "MAINTENANCE").length;
  const inactive = vehicles.filter((v) => v.status === "INACTIVE").length;

  return {
    total,
    activeCount: active.length,
    assigned,
    available,
    maintenance,
    inactive,
    needsRentalAlert: available === 0,
  };
}

export async function createVehicle(input: CreateVehicleInput) {
  const existing = await prisma.vehicle.findUnique({ where: { plate: input.plate.toUpperCase() } });
  if (existing) throw HttpError.conflict("Ya existe un vehículo con esa placa.");

  return prisma.vehicle.create({
    data: { ...input, plate: input.plate.toUpperCase() },
    include: VEHICLE_INCLUDE,
  });
}

export async function updateVehicle(id: string, input: UpdateVehicleInput) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id } });
  if (!vehicle || vehicle.deletedAt) throw HttpError.notFound("Vehículo no encontrado.");

  if (input.plate) {
    const existing = await prisma.vehicle.findUnique({ where: { plate: input.plate.toUpperCase() } });
    if (existing && existing.id !== id) throw HttpError.conflict("Ya existe un vehículo con esa placa.");
  }

  return prisma.vehicle.update({
    where: { id },
    data: { ...input, plate: input.plate?.toUpperCase() },
    include: VEHICLE_INCLUDE,
  });
}

export async function listAssignmentHistory(vehicleId: string) {
  return prisma.vehicleAssignment.findMany({
    where: { vehicleId },
    include: {
      user: { select: { name: true } },
      assignedBy: { select: { name: true } },
      unassignedBy: { select: { name: true } },
    },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
  });
}

export async function assignVehicle(vehicleId: string, userId: string, assignedById: string, notes: string | undefined) {
  const [vehicle, user] = await Promise.all([
    prisma.vehicle.findUnique({ where: { id: vehicleId }, include: VEHICLE_INCLUDE }),
    prisma.user.findUnique({ where: { id: userId } }),
  ]);

  if (!vehicle || vehicle.deletedAt) throw HttpError.notFound("Vehículo no encontrado.");
  if (vehicle.status !== "ACTIVE") throw HttpError.badRequest("El vehículo no está activo (en mantenimiento o inactivo).");
  if (vehicle.assignments.length > 0) throw HttpError.conflict("El vehículo ya está asignado. Desasígnelo primero.");
  if (!user || !user.active) throw HttpError.notFound("Usuario no encontrado o inactivo.");

  return prisma.$transaction(async (tx) => {
    const currentForUser = await tx.vehicleAssignment.findFirst({ where: { userId, active: true } });
    if (currentForUser) {
      await tx.vehicleAssignment.update({
        where: { id: currentForUser.id },
        data: { active: false, endDate: new Date(), unassignedById: assignedById },
      });
    }

    return tx.vehicleAssignment.create({
      data: { vehicleId, userId, assignedById, notes },
      include: { user: { select: { name: true } }, vehicle: true },
    });
  });
}

export async function unassignVehicle(vehicleId: string, assignmentId: string, unassignedById: string) {
  const assignment = await prisma.vehicleAssignment.findUnique({ where: { id: assignmentId } });
  if (!assignment || assignment.vehicleId !== vehicleId) throw HttpError.notFound("Asignación no encontrada.");
  if (!assignment.active) throw HttpError.badRequest("La asignación ya está inactiva.");

  await prisma.vehicleAssignment.update({
    where: { id: assignmentId },
    data: { active: false, endDate: new Date(), unassignedById },
  });
}
