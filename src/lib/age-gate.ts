import { AGE_VERIFICATION_PROVIDER, SESSION_SECRET } from "astro:env/server";
import { createHmac } from "node:crypto";
import type { AstroCookies } from "astro";
import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "../db";
import { ageVerifications } from "../db/schema";
import { randomToken, safeEqual, sha256 } from "./crypto";

/**
 * The store sells alcohol, so every store page and endpoint requires an age check
 * passed through a provider and bound to the visitor's cookie. A checkbox or a typed
 * birth date never counts. Only the outcome is stored: provider, time and a hash of
 * the credential id, which is accepted once.
 */

export const AGE_COOKIE = "loja_idade";
const STATE_COOKIE = "loja_idade_estado";
const CHECK_DAYS = 7;
const STATE_MINUTES = 10;

export class AgeCheckRefused extends Error {}

export type AgeOutcome = { credentialId: string; adult: boolean };

/** A service that proves a visitor is 18 or older and hands back a credential the server checks. */
export interface AgeProvider {
  id: string;
  /** Where the visitor goes to prove their age; `state` must come back with the credential. */
  start(state: string, callback: URL): URL;
  /** Checks issuer, audience, integrity, expiry and state; throws AgeCheckRefused otherwise. */
  verify(params: URLSearchParams, state: string, audience: string): AgeOutcome;
}

/**
 * Test double that signs its own credentials. It runs only where the deployment is not
 * Vercel (tests, the Docker preview), so production never accepts a simulated adult.
 */
export const simulator: AgeProvider = {
  id: "simulator",
  start(state, callback) {
    const url = new URL("/loja/idade/simulador", callback);
    url.searchParams.set("state", state);
    return url;
  },
  verify(params, state, audience) {
    const [payload, signature] = (params.get("credential") ?? "").split(".");
    if (!payload || !signature || !safeEqual(signature, simulatorSignature(payload))) throw new AgeCheckRefused("signature");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== "esquina-simulador" || claims.aud !== audience) throw new AgeCheckRefused("issuer or audience");
    if (typeof claims.state !== "string" || !safeEqual(claims.state, state)) throw new AgeCheckRefused("state");
    if (typeof claims.exp !== "number" || claims.exp < now || typeof claims.iat !== "number" || claims.iat > now + 60) throw new AgeCheckRefused("expired");
    if (typeof claims.jti !== "string" || claims.jti.length < 16 || typeof claims.adult !== "boolean") throw new AgeCheckRefused("claims");
    return { credentialId: claims.jti, adult: claims.adult };
  },
};

function simulatorSignature(payload: string): string {
  return createHmac("sha256", SESSION_SECRET).update(`age-simulator:${payload}`).digest("base64url");
}

/** What the simulator page hands back for the choice made in it. */
export function simulatorCredential(state: string, audience: string, adult: boolean, lifetimeSeconds = 120): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "esquina-simulador", aud: audience, state, adult, iat: now, exp: now + lifetimeSeconds, jti: randomToken(16) };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${simulatorSignature(payload)}`;
}

/** The configured provider, or null when none is: the store then stays closed. */
export function ageProvider(): AgeProvider | null {
  if (AGE_VERIFICATION_PROVIDER === "simulator" && !process.env.VERCEL) return simulator;
  return null;
}

/** Starts a check: remembers the state and where to return, then sends the visitor to the provider. */
export function startAgeCheck(cookies: AstroCookies, provider: AgeProvider, origin: URL, returnTo: string): URL {
  const state = randomToken(24);
  cookies.set(STATE_COOKIE, JSON.stringify({ state, returnTo: safeReturn(returnTo) }), {
    path: "/loja/idade",
    httpOnly: true,
    secure: origin.protocol === "https:",
    sameSite: "lax",
    maxAge: STATE_MINUTES * 60,
  });
  return provider.start(state, new URL("/loja/idade/retorno", origin));
}

/**
 * Completes a check. Returns where to send the visitor, or "minor" when the provider
 * says they are under 18. Throws AgeCheckRefused for anything that cannot be trusted.
 */
export async function finishAgeCheck(cookies: AstroCookies, provider: AgeProvider, origin: URL, params: URLSearchParams): Promise<string | "minor"> {
  const stored = cookies.get(STATE_COOKIE)?.value;
  cookies.delete(STATE_COOKIE, { path: "/loja/idade" });
  if (!stored) throw new AgeCheckRefused("no state");
  const { state, returnTo } = JSON.parse(stored) as { state: string; returnTo: string };
  const outcome = provider.verify(params, state, origin.origin);
  if (!outcome.adult) return "minor";
  const token = randomToken();
  const now = new Date();
  const inserted = await db
    .insert(ageVerifications)
    .values({
      id: sha256(token),
      provider: provider.id,
      credentialHash: sha256(`${provider.id}:${outcome.credentialId}`),
      verifiedAt: now,
      expiresAt: new Date(now.getTime() + CHECK_DAYS * 86_400_000),
    })
    .onConflictDoNothing({ target: ageVerifications.credentialHash })
    .returning({ id: ageVerifications.id });
  if (inserted.length === 0) throw new AgeCheckRefused("credential reused");
  cookies.set(AGE_COOKIE, token, { path: "/", httpOnly: true, secure: origin.protocol === "https:", sameSite: "lax", maxAge: CHECK_DAYS * 86_400 });
  return safeReturn(returnTo);
}

export type AgeCheck = { provider: string; verifiedAt: Date };

/**
 * The visitor's valid age check, if any. Only a check by the provider configured now
 * counts: removing the provider closes the store at once, and a simulator check written
 * to a shared database never opens it where the simulator is off.
 */
export async function passedAgeCheck(cookies: AstroCookies): Promise<AgeCheck | null> {
  const provider = ageProvider();
  const token = cookies.get(AGE_COOKIE)?.value;
  if (!provider || !token || token.length > 100) return null;
  const row = await db.query.ageVerifications.findFirst({
    where: and(eq(ageVerifications.id, sha256(token)), eq(ageVerifications.provider, provider.id), gt(ageVerifications.expiresAt, new Date())),
    columns: { provider: true, verifiedAt: true },
  });
  return row ?? null;
}

/** Expired checks open nothing; their credentials expired long before, so reuse protection is not lost. */
export async function purgeExpiredAgeChecks(now = new Date()): Promise<number> {
  const removed = await db.delete(ageVerifications).where(lt(ageVerifications.expiresAt, now)).returning({ id: ageVerifications.id });
  return removed.length;
}

/** Only paths inside the store are valid destinations, so the return link cannot leave the site. */
export function safeReturn(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/loja";
  // Checked after resolving, so "/loja/../admin" and its encoded forms cannot leave the store.
  const base = "http://store.invalid";
  const url = new URL(value, base);
  if (url.origin !== base || !/^\/loja(?:\/|$)/.test(url.pathname) || /^\/loja\/idade(?:\/|$)/.test(url.pathname)) return "/loja";
  return url.pathname + url.search + url.hash;
}
