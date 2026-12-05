import { CRON_SECRET } from "astro:env/server";
import type { APIRoute } from "astro";
import { purgeExpiredSessions } from "../../../lib/auth";
import { safeEqual } from "../../../lib/crypto";
import { reconcilePayments } from "../../../lib/payment-sync";

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET` (vercel.json). */
export const GET: APIRoute = async ({ request }) => {
  const header = request.headers.get("authorization") ?? "";
  if (!CRON_SECRET || !safeEqual(header, `Bearer ${CRON_SECRET}`)) return new Response(null, { status: 401 });
  const result = await reconcilePayments();
  await purgeExpiredSessions();
  return Response.json(result);
};
