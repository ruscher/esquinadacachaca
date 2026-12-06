import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "../db";
import { passwordResets, users } from "../db/schema";
import { normalizeEmail, revokeUserSessions } from "./auth";
import { hashPassword, randomToken, sha256 } from "./crypto";
import { sendMailWithin } from "./mail";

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
  // Any other link sent to this account dies with this one.
  await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.userId, reset.userId), isNull(passwordResets.usedAt)));
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), passwordChangeRequired: false })
    .where(eq(users.id, reset.userId));
  await revokeUserSessions(reset.userId);
  return true;
}
