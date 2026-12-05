import { SESSION_SECRET } from "astro:env/server";
import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

export const NEWSLETTER_CONSENT_VERSION = "2026-12";

// Unsubscribe links are signed instead of stored, so any mailing tool can be
// given a per-address link from the subscriber export.
function signature(email: string): string {
  return createHmac("sha256", SESSION_SECRET).update(`newsletter-unsubscribe:${email}`).digest("base64url");
}

export function unsubscribeUrl(origin: string, email: string): string {
  const query = new URLSearchParams({ e: email, s: signature(email) });
  return new URL(`/newsletter/cancelar?${query}`, origin).href;
}

export function validUnsubscribe(email: string, provided: string): boolean {
  return email.length > 0 && email.length <= 254 && safeEqual(signature(email), provided);
}
