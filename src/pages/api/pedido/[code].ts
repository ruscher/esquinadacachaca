import type { APIRoute } from "astro";
import { orderForCustomer } from "../../../lib/order-access";

/** Status poll for the order page; the order link token is required, nothing else is revealed. */
export const GET: APIRoute = async ({ params, url }) => {
  const found = await orderForCustomer(params.code ?? "", url.searchParams.get("t") ?? "");
  if (!found) return new Response(null, { status: 404 });
  return Response.json({ status: found.order.status }, { headers: { "Cache-Control": "no-store" } });
};
