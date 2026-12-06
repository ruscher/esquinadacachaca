import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { db } from "../../src/db";
import { passwordResets, users } from "../../src/db/schema";
import { hashPassword, randomToken, sha256, verifyPassword } from "../../src/lib/crypto";
import { changePassword } from "../../src/lib/password-reset";

const CURRENT = "senha-atual-bem-longa";
const NEXT = "senha-nova-bem-longa-2026";

async function newUser() {
  const [user] = await db
    .insert(users)
    .values({
      email: `conta-${randomToken(6)}@example.com`,
      name: "Conta de Teste",
      role: "editor",
      passwordHash: await hashPassword(CURRENT),
      passwordChangeRequired: true,
    })
    .returning();
  if (!user) throw new Error("user insert failed");
  return user;
}

// Each attempt runs scrypt (about 0.3 s), so these tests need more than the default 5 s.
describe("password change", { timeout: 20_000 }, () => {
  test("wrong current passwords lock the change after five attempts", async () => {
    const user = await newUser();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const result = await changePassword(user.id, undefined, { current: "errada-mas-bem-longa", next: NEXT, confirm: NEXT });
      expect(result).toMatchObject({ ok: false, throttled: false, errors: { current: expect.any(String) } });
    }
    expect(await changePassword(user.id, undefined, { current: CURRENT, next: NEXT, confirm: NEXT })).toEqual({ ok: false, throttled: true });
  });

  test("parallel guesses are counted before they are checked", async () => {
    const user = await newUser();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) => changePassword(user.id, undefined, { current: `palpite-errado-${index}-longo`, next: NEXT, confirm: NEXT })),
    );
    expect(results.filter((result) => !result.ok && !result.throttled)).toHaveLength(5);
    expect(results.filter((result) => !result.ok && result.throttled)).toHaveLength(3);
  });

  test("typos in the new password never lock the owner out", async () => {
    const user = await newUser();
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const result = await changePassword(user.id, undefined, { current: CURRENT, next: NEXT, confirm: `${NEXT}x` });
      expect(result).toMatchObject({ ok: false, throttled: false, errors: { confirm: expect.any(String) } });
    }
    const reused = await changePassword(user.id, undefined, { current: CURRENT, next: CURRENT, confirm: CURRENT });
    expect(reused).toMatchObject({ ok: false, errors: { next: expect.any(String) } });
    expect(await changePassword(user.id, undefined, { current: CURRENT, next: NEXT, confirm: NEXT })).toEqual({ ok: true });
  });

  test("a change stores the new password, clears the provisional flag and ends open reset links", async () => {
    const user = await newUser();
    const tokenHash = sha256(randomToken());
    await db.insert(passwordResets).values({ tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
    expect(await changePassword(user.id, undefined, { current: CURRENT, next: NEXT, confirm: NEXT })).toEqual({ ok: true });
    const stored = await db.query.users.findFirst({ where: eq(users.id, user.id) });
    expect(await verifyPassword(NEXT, stored?.passwordHash ?? "")).toBe(true);
    expect(stored?.passwordChangeRequired).toBe(false);
    const reset = await db.query.passwordResets.findFirst({ where: eq(passwordResets.tokenHash, tokenHash) });
    expect(reset?.usedAt).toBeInstanceOf(Date);
  });
});
