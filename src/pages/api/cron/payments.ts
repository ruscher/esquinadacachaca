import { CRON_SECRET } from "astro:env/server";
import type { APIRoute } from "astro";
import { eq } from "drizzle-orm";
import { db } from "../../../db";
import { settings } from "../../../db/schema";
import { purgeExpiredSessions } from "../../../lib/auth";
import { purgePublicPages } from "../../../lib/cache";
import { clockChangedContent } from "../../../lib/content";
import { safeEqual } from "../../../lib/crypto";
import { reconcilePayments, retryConfirmationEmails } from "../../../lib/payment-sync";
import { storeHousekeeping } from "../../../lib/store-orders";

/** A settings row whose `updated_at` marks the last clock check of public content. */
const CLOCK_CHECK_KEY = "public-cache-clock";

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET` (vercel.json). */
export const GET: APIRoute = async (context) => {
  const header = context.request.headers.get("authorization") ?? "";
  if (!CRON_SECRET || !safeEqual(header, `Bearer ${CRON_SECRET}`)) return new Response(null, { status: 401 });
  const result = await reconcilePayments();
  await purgeExpiredSessions();
  // Scheduled posts and ended activities change public pages without a panel edit. Each
  // run covers the time since the last completed check, so a failed or daily run loses nothing.
  const now = new Date();
  const [checked] = await db.select({ at: settings.updatedAt }).from(settings).where(eq(settings.key, CLOCK_CHECK_KEY));
  if (await clockChangedContent(checked?.at ?? new Date(0), now)) await purgePublicPages(context);
  await db
    .insert(settings)
    .values({ key: CLOCK_CHECK_KEY, value: {}, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { updatedAt: now } });
  const emails = await retryConfirmationEmails(now);
  const store = await storeHousekeeping((context.site ?? context.url).origin);
  return Response.json({ ...result, emails, store });
};
