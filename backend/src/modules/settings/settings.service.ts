import { prisma } from "../../lib/prisma";

export async function getSetting<T>(key: string): Promise<T | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return (row?.value as T) ?? null;
}

export async function setSetting(key: string, value: unknown, description: string | undefined, updatedById: string) {
  return prisma.systemSetting.upsert({
    where: { key },
    create: { key, value: value as any, description, updatedById },
    update: { value: value as any, description, updatedById },
  });
}

export async function listSettings() {
  return prisma.systemSetting.findMany({ orderBy: { key: "asc" } });
}
