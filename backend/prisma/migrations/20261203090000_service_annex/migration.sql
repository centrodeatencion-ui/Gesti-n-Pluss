-- CreateEnum
CREATE TYPE "AnnexStatus" AS ENUM ('DRAFT', 'COMPLETED');

-- CreateTable
CREATE TABLE "ServiceAnnex" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "AnnexStatus" NOT NULL DEFAULT 'DRAFT',
    "annexDate" DATE NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceAnnex_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceAnnex_number_key" ON "ServiceAnnex"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceAnnex_projectId_key" ON "ServiceAnnex"("projectId");

-- AddForeignKey
ALTER TABLE "ServiceAnnex" ADD CONSTRAINT "ServiceAnnex_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceAnnex" ADD CONSTRAINT "ServiceAnnex_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceAnnex" ADD CONSTRAINT "ServiceAnnex_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

