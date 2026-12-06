import { CRON_SECRET } from "astro:env/server";
import type { APIRoute } from "astro";
import { purgeExpiredSessions } from "../../../lib/auth";
import { purgePublicPages } from "../../../lib/cache";
import { clockChangedContent } from "../../../lib/content";
import { safeEqual } from "../../../lib/crypto";
import { reconcilePayments } from "../../../lib/payment-sync";

/** Matches the schedule in vercel.json. */
const CRON_INTERVAL_MS = 15 * 60_000;

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET` (vercel.json). */
export const GET: APIRoute = async (context) => {
  const header = context.request.headers.get("authorization") ?? "";
  if (!CRON_SECRET || !safeEqual(header, `Bearer ${CRON_SECRET}`)) return new Response(null, { status: 401 });
  const result = await reconcilePayments();
  await purgeExpiredSessions();
  // Scheduled posts and ended activities change public pages without a panel edit.
  if (await clockChangedContent(new Date(Date.now() - CRON_INTERVAL_MS - 60_000))) await purgePublicPages(context);
  return Response.json(result);
};
