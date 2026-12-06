import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "../db";
import { passwordResets, users } from "../db/schema";
import { normalizeEmail, passwordProblem, revokeUserSessions } from "./auth";
import { hashPassword, randomToken, sha256, verifyPassword } from "./crypto";
import { sendMailWithin } from "./mail";
import { allowHit, clearHits, isLimited } from "./rate-limit";

const LIFETIME_MS = 60 * 60 * 1000;

/** Every answer takes this long, so its timing does not reveal whether the account exists. */
const ANSWER_TIME_MS = 4_000;

/**
 * Sends a reset link when the account exists. Delivery failures are logged, not
 * thrown, so the answer never reveals whether the account exists.
 */
export async function requestPasswordReset(emailInput: string, origin: string): Promise<void> {
  const answerAt = Date.now() + ANSWER_TIME_MS;
  const user = await db.query.users.findFirst({ where: and(eq(users.email, normalizeEmail(emailInput)), eq(users.active, true)) });
  if (user) {
    const token = randomToken();
    await db.insert(passwordResets).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + LIFETIME_MS) });
    const message = {
      to: user.email,
      subject: "Redefinição de senha do painel",
      paragraphs: [
        `Olá, ${user.name}.`,
        "Recebemos um pedido para redefinir a senha do painel da Esquina da Cachaça. O link vale por 1 hora e pode ser usado uma vez.",
        "Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.",
      ],
      action: { label: "Redefinir senha", url: new URL(`/admin/redefinir-senha?t=${encodeURIComponent(token)}`, origin).href },
    };
    try {
      await sendMailWithin(message, answerAt - Date.now() - 200);
    } catch (error) {
      console.error(`Password reset e-mail failed: ${(error as Error).message}`);
    }
  }
  await sleep(Math.max(0, answerAt - Date.now()));
}

/** Consumes a reset token: sets the password and signs out every session of the account. */
export async function resetPassword(token: string, password: string): Promise<boolean> {
  const now = new Date();
  const [reset] = await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.tokenHash, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, now)))
    .returning();
  if (!reset) return false;
  await setPassword(reset.userId, password);
  await revokeUserSessions(reset.userId);
  return true;
}

/** Stores a new password; every reset link still out for the account dies with the old one. */
async function setPassword(userId: string, password: string): Promise<void> {
  await db
    .update(passwordResets)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), passwordChangeRequired: false })
    .where(eq(users.id, userId));
}

export type PasswordChange =
  | { ok: true }
  | { ok: false; throttled: true }
  | { ok: false; throttled: false; errors: { current?: string; next?: string; confirm?: string } };

const CHANGE_FAILURES = 5;
const CHANGE_WINDOW_SECONDS = 15 * 60;

/**
 * Changes a signed-in user's password and ends their other sessions. Only wrong
 * current passwords count toward the limit, so a stolen session cannot guess the
 * password while typos in the new one never lock the owner out.
 */
export async function changePassword(
  userId: string,
  keepSessionId: string | undefined,
  input: { current: string; next: string; confirm: string },
): Promise<PasswordChange> {
  if (await isLimited("password-change", userId, CHANGE_FAILURES, CHANGE_WINDOW_SECONDS)) return { ok: false, throttled: true };
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const errors: { current?: string; next?: string; confirm?: string } = {};
  if (!user || !(await verifyPassword(input.current, user.passwordHash))) {
    errors.current = "Senha atual incorreta.";
    await allowHit("password-change", userId, CHANGE_FAILURES, CHANGE_WINDOW_SECONDS);
  }
  const nextProblem = passwordProblem(input.next);
  if (nextProblem) errors.next = nextProblem;
  else if (input.next === input.current) errors.next = "A nova senha precisa ser diferente da atual.";
  if (input.next !== input.confirm) errors.confirm = "As duas senhas não coincidem.";
  if (Object.keys(errors).length > 0) return { ok: false, throttled: false, errors };

  await clearHits("password-change", userId);
  await setPassword(userId, input.next);
  await revokeUserSessions(userId, keepSessionId);
  return { ok: true };
}
