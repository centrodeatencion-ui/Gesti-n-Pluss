-- Por qué: los administradores y gerentes necesitan iniciar informes de trabajo para el cliente
-- (con fotos de antes/durante/después) con el formato de los reportes que ya se entregan en Word,
-- incluyendo el logo del cliente en la portada. Migración solo aditiva.
-- Verificación: SELECT count(*) FROM "WorkReport"; SELECT "logoPath" FROM "Client" LIMIT 1;

CREATE TYPE "WorkReportStatus" AS ENUM ('DRAFT', 'FINAL');

ALTER TABLE "Client" ADD COLUMN "logoPath" TEXT;

CREATE TABLE "WorkReport" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "site" TEXT,
    "serviceName" TEXT,
    "leaderName" TEXT,
    "leaderArea" TEXT,
    "contractor" TEXT NOT NULL DEFAULT 'PLUS SERVICE',
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "worksDone" TEXT NOT NULL,
    "referenceTitle" TEXT,
    "referenceText" TEXT,
    "observations" TEXT,
    "status" "WorkReportStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "WorkReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkReportPhoto" (
    "id" TEXT NOT NULL,
    "workReportId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "category" "PhotoCategory" NOT NULL DEFAULT 'DURANTE',
    "caption" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkReportPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkReport_projectId_idx" ON "WorkReport"("projectId");
CREATE INDEX "WorkReportPhoto_workReportId_idx" ON "WorkReportPhoto"("workReportId");

ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkReportPhoto" ADD CONSTRAINT "WorkReportPhoto_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "WorkReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkReportPhoto" ADD CONSTRAINT "WorkReportPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
