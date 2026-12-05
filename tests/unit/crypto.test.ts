import { describe, expect, test } from "vitest";
import { hashPassword, safeEqual, seal, totpCode, unseal, verifyPassword, verifyTotp } from "../../src/lib/crypto";

// RFC 6238 appendix B, SHA-1 key "12345678901234567890" (base32 below); the
// RFC lists 8-digit codes, of which a 6-digit TOTP keeps the last six.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const RFC_VECTORS: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
  [20000000000, "353130"],
];

describe("TOTP", () => {
  test.each(RFC_VECTORS)("RFC 6238 vector at T=%i", (seconds, code) => {
    expect(totpCode(RFC_SECRET, Math.floor(seconds / 30))).toBe(code);
  });

  test("accepts one step of clock drift and refuses two", () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBeNull();
  });
});

describe("passwords", () => {
  test("verify the right password and refuse others", async () => {
    const stored = await hashPassword("correct horse battery staple");
    expect(stored.startsWith("scrypt$131072$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", stored)).toBe(true);
    expect(await verifyPassword("correct horse battery stapl", stored)).toBe(false);
    expect(await verifyPassword("anything", "md5$abc")).toBe(false);
  });
});

describe("sealed secrets", () => {
  const key = "a-session-secret-of-at-least-thirty-two-chars";

  test("round trip and tamper detection", () => {
    const sealed = seal("JBSWY3DPEHPK3PXP", key);
    expect(unseal(sealed, key)).toBe("JBSWY3DPEHPK3PXP");
    expect(seal("JBSWY3DPEHPK3PXP", key)).not.toBe(sealed);
    const [version, iv, body, tag] = sealed.split(".");
    const flipped = `${body?.[0] === "A" ? "B" : "A"}${body?.slice(1)}`;
    expect(() => unseal([version, iv, flipped, tag].join("."), key)).toThrow();
    expect(() => unseal(sealed, `${key}-other`)).toThrow();
  });

  test("constant-time comparison handles different lengths", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
