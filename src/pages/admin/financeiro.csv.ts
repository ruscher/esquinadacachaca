import type { APIRoute } from "astro";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "../../db";
import { orders, payments } from "../../db/schema";
import { guard } from "../../lib/admin";
import { audit } from "../../lib/audit";
import { toCsv } from "../../lib/csv";

/** Paid charges of one year for the accountant; no customer data. */
export const GET: APIRoute = async (context) => {
  const user = guard(context, "finance");
  if (user instanceof Response) return user;
  const requested = context.url.searchParams.get("ano") ?? "";
  if (!/^\d{4}$/.test(requested)) return new Response(null, { status: 400 });
  const year = Number(requested);
  const rows = await db
    .select({ payment: payments, order: orders })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(
      and(
        inArray(payments.status, ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH", "REFUNDED"]),
        gte(payments.paidAt, new Date(`${year}-01-01T00:00:00-03:00`)),
        lt(payments.paidAt, new Date(`${year + 1}-01-01T00:00:00-03:00`)),
      ),
    )
    .orderBy(asc(payments.paidAt));
  await audit(context, "finance.export", "payments", String(year), { rows: rows.length });
  const money = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
  const csv = toCsv(
    ["Data do pagamento", "Pedido", "Item", "Forma", "Cobrança Asaas", "Situação", "Valor", "Líquido", "Estornado"],
    rows.map(({ payment, order }) => [
      payment.paidAt?.toISOString().slice(0, 10) ?? "",
      order.code,
      order.description,
      payment.billingType,
      payment.asaasPaymentId,
      payment.status,
      money(payment.valueCents),
      money(payment.netValueCents),
      money(payment.refundedCents),
    ]),
  );
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="financeiro-${year}.csv"`, "Cache-Control": "no-store" },
  });
};
