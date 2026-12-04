-- CreateEnum
CREATE TYPE "DeliveryActStatus" AS ENUM ('DRAFT', 'SENT', 'SIGNED');

-- AlterTable
ALTER TABLE "DailyReport" ADD COLUMN     "completedPhaseIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "equipment" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "WorkReport" ADD COLUMN     "equipment" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "DeliveryAct" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "DeliveryActStatus" NOT NULL DEFAULT 'DRAFT',
    "actDate" DATE NOT NULL,
    "installationNumber" TEXT,
    "serviceType" TEXT,
    "deliveryAddress" TEXT,
    "worksDone" TEXT,
    "equipment" JSONB NOT NULL DEFAULT '[]',
    "clientSignerName" TEXT,
    "clientSignerPosition" TEXT,
    "clientSignerEmail" TEXT,
    "clientItName" TEXT,
    "clientItPosition" TEXT,
    "technicianName" TEXT,
    "technicianPosition" TEXT,
    "engineerName" TEXT,
    "technicianSignaturePath" TEXT,
    "engineerSignaturePath" TEXT,
    "includeAnnex" BOOLEAN NOT NULL DEFAULT false,
    "annex" JSONB NOT NULL DEFAULT '{}',
    "token" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "viewedAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,
    "signedPosition" TEXT,
    "conformity" TEXT,
    "clientComments" TEXT,
    "signaturePath" TEXT,
    "signerIp" TEXT,
    "signerUserAgent" TEXT,
    "signedPdfPath" TEXT,
    "signedPdfSha256" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "DeliveryAct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryAct_number_key" ON "DeliveryAct"("number");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryAct_token_key" ON "DeliveryAct"("token");

-- CreateIndex
CREATE INDEX "DeliveryAct_projectId_idx" ON "DeliveryAct"("projectId");

-- AddForeignKey
ALTER TABLE "DeliveryAct" ADD CONSTRAINT "DeliveryAct_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAct" ADD CONSTRAINT "DeliveryAct_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

