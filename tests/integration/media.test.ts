import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { db } from "../../src/db";
import { media } from "../../src/db/schema";
import { deleteUpload, ingestUpload, readLocalUpload, UploadError } from "../../src/lib/media";

const jpeg = async () => new File([await readFile("public/brand/og-default.jpg")], "foto.jpg", { type: "image/jpeg" });

describe("admin uploads", () => {
  test("a JPEG becomes AVIF and WebP variants without metadata, and can be deleted", async () => {
    const picture = await ingestUpload(await jpeg(), "Assinatura da Esquina sobre verde", "teste", (await anyUser()).id);
    expect(picture.width).toBe(1200);
    expect(picture.variants.map((variant) => variant.width)).toEqual([480, 768, 1080, 1200]);
    const name = picture.variants[0]?.webp.split("/").pop() ?? "";
    const stored = await readLocalUpload(name);
    expect(stored?.subarray(0, 4).toString()).toBe("RIFF");
    expect(await deleteUpload(picture.id)).toBe("deleted");
    expect(await db.query.media.findFirst({ where: eq(media.id, picture.id) })).toBeUndefined();
    expect(await readLocalUpload(name)).toBeNull();
  });

  test.each([
    ["PHP disguised as JPEG", new File(["<?php echo 1; ?>"], "x.jpg", { type: "image/jpeg" })],
    ["SVG with script", new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "x.svg", { type: "image/svg+xml" })],
    ["empty file", new File([], "x.jpg", { type: "image/jpeg" })],
  ])("refuses %s", async (_label, file) => {
    await expect(ingestUpload(file, "arquivo hostil", "teste", (await anyUser()).id)).rejects.toBeInstanceOf(UploadError);
  });

  test("refuses local names that could escape the upload folder", async () => {
    for (const name of ["../.env", "..%2F.env", "x.webp", "00000000-0000-0000-0000-000000000000-480.png"]) expect(await readLocalUpload(name)).toBeNull();
  });
});

async function anyUser() {
  const existing = await db.query.users.findFirst();
  if (existing) return existing;
  const { users } = await import("../../src/db/schema");
  const [created] = await db.insert(users).values({ email: "midia@example.com", name: "Mídia", role: "editor", passwordHash: "scrypt$1$1$1$x$y" }).returning();
  if (!created) throw new Error("user insert failed");
  return created;
}
