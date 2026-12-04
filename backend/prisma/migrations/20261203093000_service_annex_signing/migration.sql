-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AnnexStatus" ADD VALUE 'SENT';
ALTER TYPE "AnnexStatus" ADD VALUE 'SIGNED';

-- AlterTable
ALTER TABLE "ServiceAnnex" ADD COLUMN     "sentAt" TIMESTAMP(3),
ADD COLUMN     "sentTo" TEXT,
ADD COLUMN     "signaturePath" TEXT,
ADD COLUMN     "signedAt" TIMESTAMP(3),
ADD COLUMN     "signedName" TEXT,
ADD COLUMN     "signedPdfPath" TEXT,
ADD COLUMN     "signedPdfSha256" TEXT,
ADD COLUMN     "signedPosition" TEXT,
ADD COLUMN     "signerEmail" TEXT,
ADD COLUMN     "signerIp" TEXT,
ADD COLUMN     "signerUserAgent" TEXT,
ADD COLUMN     "token" TEXT,
ADD COLUMN     "viewedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceAnnex_token_key" ON "ServiceAnnex"("token");

