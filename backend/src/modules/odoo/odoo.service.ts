import { prisma } from "../../lib/prisma";
import { logger } from "../../lib/logger";
import { env } from "../../config/env";
import { HttpError } from "../../utils/httpError";
import { Many2one, m2oId, m2oName, odooCall, odooConfigured, str } from "./odoo.client";

/** Estados de sale.order en Odoo 20 → etiqueta en español para la app. */
export const ODOO_STATE_LABEL: Record<string, string> = {
  draft: "Presupuesto",
  sent: "Presupuesto enviado",
  sale: "Orden de venta",
  cancel: "Cancelado",
};

const ORDER_FIELDS = [
  "name",
  "partner_id",
  "amount_untaxed",
  "amount_tax",
  "amount_total",
  "currency_id",
  "state",
  "date_order",
  "validity_date",
  "user_id",
  "client_order_ref",
] as const;

interface OdooOrder {
  id: number;
  name: string;
  partner_id: Many2one;
  amount_untaxed: number;
  amount_tax: number;
  amount_total: number;
  currency_id: Many2one;
  state: string;
  date_order: string | false;
  validity_date: string | false;
  user_id: Many2one;
  client_order_ref: string | false;
}

interface OdooOrderLine {
  id: number;
  name: string;
  product_id: Many2one;
  product_uom_qty: number;
  price_unit: number;
  discount: number;
  price_subtotal: number;
  price_total: number;
  display_type: string | false;
}

interface OdooPartner {
  id: number;
  name: string;
  vat: string | false;
  email: string | false;
  phone: string | false;
  street: string | false;
  street2: string | false;
  city: string | false;
  is_company: boolean;
  commercial_partner_id: Many2one;
}

function toQuotation(o: OdooOrder) {
  return {
    id: o.id,
    number: o.name,
    partnerId: m2oId(o.partner_id),
    partnerName: m2oName(o.partner_id),
    amountUntaxed: o.amount_untaxed,
    amountTax: o.amount_tax,
    amountTotal: o.amount_total,
    currency: m2oName(o.currency_id) ?? "GTQ",
    state: o.state,
    stateLabel: ODOO_STATE_LABEL[o.state] ?? o.state,
    dateOrder: o.date_order || null,
    validityDate: o.validity_date || null,
    salesperson: m2oName(o.user_id),
    customerRef: str(o.client_order_ref),
    odooUrl: env.odooPublicUrl ? `${env.odooPublicUrl}/odoo/sales/${o.id}` : null,
  };
}

export type Quotation = ReturnType<typeof toQuotation>;

export async function getStatus() {
  if (!odooConfigured()) return { configured: false, connected: false, database: env.odooDb || null };
  try {
    const count = await odooCall<number>("sale.order", "search_count", { domain: [] });
    return { configured: true, connected: true, database: env.odooDb, quotations: count };
  } catch (err: any) {
    return { configured: true, connected: false, database: env.odooDb, error: err?.message ?? String(err) };
  }
}

/** Mapa odooOrderId → proyecto vinculado, para mostrar en el listado. */
async function linkedProjects(orderIds: number[]) {
  if (orderIds.length === 0) return new Map<number, { id: string; code: string; name: string }>();
  const rows = await prisma.projectFinancial.findMany({
    where: { odooOrderId: { in: orderIds } },
    select: { odooOrderId: true, project: { select: { id: true, code: true, name: true } } },
  });
  return new Map(rows.map((r) => [r.odooOrderId as number, r.project]));
}

export async function listQuotations(params: { q?: string; state?: string; limit: number; offset: number }) {
  const domain: unknown[] = [];
  if (params.state) domain.push(["state", "=", params.state]);
  if (params.q) {
    // Busca por número, cliente o referencia del cliente.
    domain.push("|", "|", ["name", "ilike", params.q], ["partner_id.name", "ilike", params.q], ["client_order_ref", "ilike", params.q]);
  }

  const [orders, total] = await Promise.all([
    odooCall<OdooOrder[]>("sale.order", "search_read", {
      domain,
      fields: ORDER_FIELDS,
      limit: params.limit,
      offset: params.offset,
      order: "date_order desc, id desc",
    }),
    odooCall<number>("sale.order", "search_count", { domain }),
  ]);

  const links = await linkedProjects(orders.map((o) => o.id));
  return {
    total,
    quotations: orders.map((o) => ({ ...toQuotation(o), project: links.get(o.id) ?? null })),
  };
}

async function readOrder(orderId: number): Promise<OdooOrder> {
  const [order] = await odooCall<OdooOrder[]>("sale.order", "read", { ids: [orderId], fields: ORDER_FIELDS });
  if (!order) throw HttpError.notFound("Presupuesto no encontrado en Odoo.");
  return order;
}

export async function getQuotation(orderId: number) {
  const order = await readOrder(orderId);
  const lines = await odooCall<OdooOrderLine[]>("sale.order.line", "search_read", {
    domain: [["order_id", "=", orderId]],
    fields: ["name", "product_id", "product_uom_qty", "price_unit", "discount", "price_subtotal", "price_total", "display_type"],
    order: "sequence, id",
  });
  const links = await linkedProjects([orderId]);
  return {
    ...toQuotation(order),
    project: links.get(orderId) ?? null,
    lines: lines.map((l) => ({
      id: l.id,
      // display_type = line_section / line_note: títulos y notas, sin montos.
      kind: l.display_type || "product",
      description: l.name,
      product: m2oName(l.product_id),
      quantity: l.product_uom_qty,
      unitPrice: l.price_unit,
      discount: l.discount,
      subtotal: l.price_subtotal,
      total: l.price_total,
    })),
  };
}

/** Copia del presupuesto que se guarda en ProjectFinancial (Odoo sigue siendo el dueño). */
function financialFromOrder(order: OdooOrder) {
  return {
    quotationNumber: order.name,
    quotedAmount: order.amount_total,
    currency: m2oName(order.currency_id) ?? "GTQ",
    financialStatus: ODOO_STATE_LABEL[order.state] ?? order.state,
    odooOrderId: order.id,
    odooSyncedAt: new Date(),
  };
}

export async function linkQuotationToProject(orderId: number, projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { financial: true } });
  if (!project || project.deletedAt) throw HttpError.notFound("Proyecto no encontrado.");

  // Idempotente: volver a vincular el mismo presupuesto al mismo proyecto solo refresca los datos.
  const other = await prisma.projectFinancial.findUnique({ where: { odooOrderId: orderId }, include: { project: true } });
  if (other && other.projectId !== projectId) {
    throw HttpError.conflict(`Ese presupuesto ya está vinculado al proyecto ${other.project.code}.`);
  }

  const order = await readOrder(orderId);
  const data = financialFromOrder(order);
  const financial = await prisma.projectFinancial.upsert({
    where: { projectId },
    create: { projectId, ...data },
    update: data,
  });

  // Si el cliente del proyecto aún no está enlazado a Odoo, se enlaza al cliente del presupuesto,
  // siempre que ese contacto de Odoo no esté ya enlazado a otro cliente.
  const partnerId = await commercialPartnerId(m2oId(order.partner_id));
  if (partnerId) {
    const client = await prisma.client.findUnique({ where: { id: project.clientId } });
    const taken = await prisma.client.findUnique({ where: { odooPartnerId: partnerId } });
    if (client && !client.odooPartnerId && !taken) {
      await prisma.client.update({ where: { id: client.id }, data: { odooPartnerId: partnerId } });
    }
  }

  return { financial, quotation: toQuotation(order) };
}

export async function unlinkQuotation(projectId: string) {
  const fin = await prisma.projectFinancial.findUnique({ where: { projectId } });
  if (!fin?.odooOrderId) return { unlinked: false };
  // Se conservan número y monto como último valor conocido; solo se quita el vínculo.
  await prisma.projectFinancial.update({ where: { projectId }, data: { odooOrderId: null, odooSyncedAt: null } });
  return { unlinked: true };
}

/** Refresca desde Odoo todos los proyectos vinculados (o uno). Devuelve cuántos se actualizaron. */
export async function syncLinked(projectId?: string) {
  const linked = await prisma.projectFinancial.findMany({
    where: { odooOrderId: { not: null }, ...(projectId ? { projectId } : {}) },
    select: { projectId: true, odooOrderId: true },
  });
  if (linked.length === 0) return { updated: 0, missing: [] as string[] };

  const ids = linked.map((l) => l.odooOrderId as number);
  const orders = await odooCall<OdooOrder[]>("sale.order", "search_read", {
    domain: [["id", "in", ids]],
    fields: ORDER_FIELDS,
    // Incluye presupuestos archivados para no confundirlos con borrados.
    context: { active_test: false },
  });
  const byId = new Map(orders.map((o) => [o.id, o]));

  let updated = 0;
  const missing: string[] = [];
  for (const l of linked) {
    const order = byId.get(l.odooOrderId as number);
    if (!order) {
      missing.push(l.projectId);
      continue;
    }
    await prisma.projectFinancial.update({ where: { projectId: l.projectId }, data: financialFromOrder(order) });
    updated++;
  }
  if (missing.length) logger.warn("Presupuestos de Odoo vinculados que ya no existen", { projectIds: missing });
  return { updated, missing };
}

async function commercialPartnerId(partnerId: number | null): Promise<number | null> {
  if (!partnerId) return null;
  const [p] = await odooCall<OdooPartner[]>("res.partner", "read", { ids: [partnerId], fields: ["commercial_partner_id"] });
  return m2oId(p?.commercial_partner_id) ?? partnerId;
}

/**
 * Crea (o devuelve, si ya existía) el cliente de la app a partir del cliente del presupuesto.
 * Se usa la empresa (commercial_partner) para no crear un cliente por cada contacto.
 */
export async function importClientFromQuotation(orderId: number) {
  const order = await readOrder(orderId);
  const partnerId = await commercialPartnerId(m2oId(order.partner_id));
  if (!partnerId) throw HttpError.badRequest("El presupuesto no tiene cliente en Odoo.");

  const existing = await prisma.client.findUnique({ where: { odooPartnerId: partnerId } });
  if (existing) return { client: existing, created: false };

  const [p] = await odooCall<OdooPartner[]>("res.partner", "read", {
    ids: [partnerId],
    fields: ["name", "vat", "email", "phone", "street", "street2", "city", "is_company", "commercial_partner_id"],
  });
  if (!p) throw HttpError.notFound("Cliente no encontrado en Odoo.");

  const address = [str(p.street), str(p.street2), str(p.city)].filter(Boolean).join(", ") || null;
  const client = await prisma.client.create({
    data: {
      name: p.name,
      taxId: str(p.vat),
      address,
      odooPartnerId: p.id,
      contacts:
        str(p.email) || str(p.phone)
          ? { create: [{ name: p.name, email: str(p.email), phone: str(p.phone), isPrimary: true }] }
          : undefined,
    },
  });
  return { client, created: true };
}
