-- Por qué: el informe al cliente necesita un número de documento legible (INF-000001) como los
-- reportes técnicos de referencia, conclusiones propias y la fecha de cierre del informe final.
-- "number" usa una secuencia de PostgreSQL (SERIAL): los informes existentes reciben su número en
-- orden de inserción. Migración solo aditiva.
-- Verificación: SELECT "number", "conclusions", "closedAt" FROM "WorkReport" ORDER BY "number";

ALTER TABLE "WorkReport" ADD COLUMN "closedAt" TIMESTAMP(3),
ADD COLUMN "conclusions" TEXT,
ADD COLUMN "number" SERIAL NOT NULL;

CREATE UNIQUE INDEX "WorkReport_number_key" ON "WorkReport"("number");
