import { SESSION_SECRET } from "astro:env/server";
import type { APIContext, AstroCookieSetOptions } from "astro";
import { and, eq, gt, isNull, lt, ne, or } from "drizzle-orm";
import { db } from "../db";
import { auditLogs, sessions, users } from "../db/schema";
import { hashPassword, randomToken, sha256, unseal, verifyPassword, verifyTotp } from "./crypto";
import { allowHit, clearHits } from "./rate-limit";

export type Role = (typeof users.$inferSelect)["role"];
export type Permission = "content" | "activities" | "messages" | "orders" | "finance" | "refunds" | "users" | "audit" | "store" | "prices";

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: ["content", "activities", "messages", "orders", "finance", "refunds", "users", "audit", "store", "prices"],
  editor: ["content", "activities", "messages"],
  operacional: ["activities", "orders", "messages", "store"],
  financeiro: ["orders", "finance", "refunds"],
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administração",
  editor: "Editor de conteúdo",
  operacional: "Operacional",
  financeiro: "Financeiro",
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export type SessionUser = Pick<typeof users.$inferSelect, "id" | "email" | "name" | "role" | "totpEnabledAt" | "passwordChangeRequired">;

const ABSOLUTE_LIFETIME_MS = 12 * 60 * 60 * 1000;
const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;
// A dummy hash keeps the response time of unknown e-mails equal to wrong passwords.
// Lazy, because scrypt costs 128 MiB and ~0.3 s and most requests never sign in.
let dummyHash: Promise<string> | null = null;

function cookieName(url: URL): string {
  return url.protocol === "https:" ? "__Host-esquina_admin" : "esquina_admin";
}

function cookieOptions(url: URL, expires: Date): AstroCookieSetOptions {
  return { httpOnly: true, secure: url.protocol === "https:", sameSite: "strict", path: "/", expires };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type LoginResult = { ok: true; needsTotp: boolean } | { ok: false; reason: "invalid" | "throttled" };

export async function login(context: APIContext, emailInput: string, password: string): Promise<LoginResult> {
  const email = normalizeEmail(emailInput);
  // Each attempt is counted before the password is checked, so a burst of parallel
  // guesses cannot slip past the limit; a successful sign-in clears the account's
  // counter. Ten failures lock the account for 15 minutes, even when they come from
  // someone else: guessing spread over many addresses stops there.
  const ipAllowed = await allowHit("login-ip", context.clientAddress, 30, 15 * 60);
  if (!ipAllowed || !(await allowHit("login-email", email, 10, 15 * 60))) return { ok: false, reason: "throttled" };

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  dummyHash ??= hashPassword(randomToken());
  const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !valid || !user.active) {
    if (user) await db.insert(auditLogs).values({ userId: user.id, action: "login.fail", entity: "user", entityId: user.id });
    return { ok: false, reason: "invalid" };
  }

  await clearHits("login-email", email);
  await createSession(context, user.id, false);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await db.insert(auditLogs).values({ userId: user.id, action: "login", entity: "user", entityId: user.id });
  return { ok: true, needsTotp: user.totpEnabledAt !== null };
}

async function createSession(context: APIContext, userId: string, mfaPassed: boolean): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + ABSOLUTE_LIFETIME_MS);
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    mfaPassed,
    expiresAt,
    userAgent: context.request.headers.get("user-agent")?.slice(0, 200) ?? null,
  });
  context.cookies.set(cookieName(context.url), token, cookieOptions(context.url, expiresAt));
}

export type ActiveSession = { id: string; mfaPassed: boolean; user: SessionUser };

/** Resolves the cookie to a live session, sliding the idle timeout. */
export async function readSession(context: APIContext): Promise<ActiveSession | null> {
  const token = context.cookies.get(cookieName(context.url))?.value;
  if (!token) return null;
  const now = new Date();
  const row = await db.query.sessions.findFirst({
    where: and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, now), gt(sessions.lastSeenAt, new Date(now.getTime() - IDLE_TIMEOUT_MS))),
  });
  if (!row) return null;
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, row.userId), eq(users.active, true)),
    columns: { id: true, email: true, name: true, role: true, totpEnabledAt: true, passwordChangeRequired: true },
  });
  if (!user) return null;
  if (now.getTime() - row.lastSeenAt.getTime() > 60_000) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.id));
  }
  return { id: row.id, mfaPassed: row.mfaPassed, user };
}

export async function passTotp(context: APIContext, session: ActiveSession, code: string): Promise<"ok" | "invalid" | "throttled"> {
  if (!(await allowHit("totp", session.user.id, 6, 15 * 60))) return "throttled";
  const user = await db.query.users.findFirst({ where: eq(users.id, session.user.id) });
  if (!user?.totpSecret) return "invalid";
  const step = verifyTotp(unseal(user.totpSecret, SESSION_SECRET), code);
  if (step === null) return "invalid";
  // Claims the step atomically: two requests with the same code cannot both pass.
  const [claimed] = await db
    .update(users)
    .set({ totpLastStep: step })
    .where(and(eq(users.id, user.id), or(isNull(users.totpLastStep), lt(users.totpLastStep, step))))
    .returning({ id: users.id });
  if (!claimed) return "invalid";
  // A fresh session id after the second factor prevents fixation of the half-authenticated one.
  await db.delete(sessions).where(eq(sessions.id, session.id));
  await createSession(context, user.id, true);
  await clearHits("totp", user.id);
  return "ok";
}

export async function logout(context: APIContext): Promise<void> {
  const token = context.cookies.get(cookieName(context.url))?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  context.cookies.delete(cookieName(context.url), { path: "/" });
}

export async function revokeUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  const keep = exceptSessionId ? ne(sessions.id, exceptSessionId) : undefined;
  await db.delete(sessions).where(and(eq(sessions.userId, userId), keep));
}

export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(sessions).where(or(lt(sessions.expiresAt, new Date()), lt(sessions.lastSeenAt, new Date(Date.now() - IDLE_TIMEOUT_MS))));
}

export const PASSWORD_RULE = "Use pelo menos 12 caracteres.";

export function passwordProblem(password: string): string | null {
  if (password.length < 12) return PASSWORD_RULE;
  if (password.length > 256) return "Use no máximo 256 caracteres.";
  return null;
}
