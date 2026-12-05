import type { APIRoute } from "astro";
import { z } from "zod";
import { db } from "../../db";
import { newsletterSubscriptions } from "../../db/schema";
import { parseForm } from "../../lib/forms";
import { NEWSLETTER_CONSENT_VERSION } from "../../lib/newsletter";
import { allowHit } from "../../lib/rate-limit";

const SAFE_BACK = /^\/[a-z0-9\-/]*$/;

const schema = z.object({ email: z.email().trim().toLowerCase().max(254), consent: z.literal("1") });

/** Newsletter sign-up with explicit consent; re-subscribing renews the consent record. */
export const POST: APIRoute = async ({ request, clientAddress, redirect }) => {
  const form = await request.formData();
  const requested = String(form.get("back") ?? "/");
  const back = SAFE_BACK.test(requested) && !requested.startsWith("//") ? requested : "/";
  const result = parseForm(form, schema);
  if (!result.ok || !(await allowHit("newsletter", clientAddress, 5, 3600))) return redirect(`${back}?newsletter=erro#newsletter`, 303);
  await db
    .insert(newsletterSubscriptions)
    .values({ email: result.data.email, consentVersion: NEWSLETTER_CONSENT_VERSION })
    .onConflictDoUpdate({
      target: newsletterSubscriptions.email,
      set: { consentVersion: NEWSLETTER_CONSENT_VERSION, consentedAt: new Date(), unsubscribedAt: null },
    });
  return redirect(`${back}?newsletter=ok#newsletter`, 303);
};
