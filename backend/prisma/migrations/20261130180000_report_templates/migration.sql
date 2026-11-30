-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "reportTemplateKey" TEXT,
ADD COLUMN     "reportTemplateOptions" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "WorkReport" ADD COLUMN     "architecture" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "technicalData" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "templateKey" TEXT;
