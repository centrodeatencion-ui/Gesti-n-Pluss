-- Por qué: vincular proyectos con presupuestos (sale.order) y clientes con contactos
-- (res.partner) de Odoo 20, para traer número, monto y estado del presupuesto sin
-- digitarlos a mano. Migración solo aditiva: columnas opcionales e índices únicos.
-- Verificación: SELECT "odooOrderId", "odooSyncedAt" FROM "ProjectFinancial" LIMIT 1;
--               SELECT "odooPartnerId" FROM "Client" LIMIT 1;

ALTER TABLE "ProjectFinancial" ADD COLUMN "odooOrderId" INTEGER;
ALTER TABLE "ProjectFinancial" ADD COLUMN "odooSyncedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "ProjectFinancial_odooOrderId_key" ON "ProjectFinancial"("odooOrderId");

ALTER TABLE "Client" ADD COLUMN "odooPartnerId" INTEGER;
CREATE UNIQUE INDEX "Client_odooPartnerId_key" ON "Client"("odooPartnerId");
