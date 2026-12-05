import type { APIRoute } from "astro";
import { asc, eq } from "drizzle-orm";
import { db } from "../../../../db";
import { activities, customers, orders } from "../../../../db/schema";
import { guard, isUuid } from "../../../../lib/admin";
import { audit } from "../../../../lib/audit";
import { toCsv } from "../../../../lib/csv";

/** Attendance list for one activity (personal data: orders permission, audited). */
export const GET: APIRoute = async (context) => {
  const user = guard(context, "orders");
  if (user instanceof Response) return user;
  const id = context.params.id;
  if (!isUuid(id)) return new Response(null, { status: 404 });
  const activity = await db.query.activities.findFirst({ where: eq(activities.id, id) });
  if (!activity) return new Response(null, { status: 404 });
  const rows = await db
    .select({ order: orders, customer: customers })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(eq(orders.activityId, id))
    .orderBy(asc(customers.name));
  await audit(context, "registrations.export", "activity", id, { rows: rows.length });
  const csv = toCsv(
    ["Pedido", "Situação", "Nome", "E-mail", "Telefone", "Valor (R$)", "Forma de pagamento", "Data do pedido"],
    rows.map(({ order, customer }) => [
      order.code,
      order.status,
      customer.name,
      customer.email,
      customer.phone ?? "",
      (order.amountCents / 100).toFixed(2).replace(".", ","),
      order.billingType,
      order.createdAt.toISOString(),
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inscricoes-${activity.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
};
