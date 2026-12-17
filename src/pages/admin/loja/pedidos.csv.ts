import type { APIRoute } from "astro";
import { guard } from "../../../lib/admin";
import { audit } from "../../../lib/audit";
import { toCsv } from "../../../lib/csv";
import { findStoreOrders, readQueueFilters, STATUS_LABEL } from "../../../lib/store-orders";

const cents = (value: number | null) => (value === null ? "" : (value / 100).toFixed(2).replace(".", ","));

/** The filtered queue for spreadsheets; contact data stays out, the panel holds it. */
export const GET: APIRoute = async (context) => {
  const user = guard(context, "store");
  if (user instanceof Response) return user;
  const rows = await findStoreOrders(readQueueFilters(context.url.searchParams), 5000);
  await audit(context, "store_order.export", "store_order", null, { rows: rows.length });
  const csv = toCsv(
    [
      "Protocolo",
      "Situação",
      "Recebido em",
      "Recebimento",
      "CEP",
      "Itens a confirmar",
      "Subtotal conhecido",
      "Frete",
      "Total",
      "Orçamento produtos",
      "Orçamento frete",
      "Orçamento válido até",
    ],
    rows.map((order) => [
      order.code,
      STATUS_LABEL[order.status],
      order.createdAt.toISOString(),
      order.fulfillment === "pickup" ? "Retirada" : "Entrega",
      order.postalCode ?? "",
      order.pendingItems,
      cents(order.knownSubtotalCents),
      cents(order.shippingCents),
      cents(order.totalCents),
      cents(order.quoteCents),
      cents(order.quoteShippingCents),
      order.quoteValidUntil?.toISOString() ?? "",
    ]),
  );
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="loja-pedidos.csv"', "Cache-Control": "no-store" },
  });
};
