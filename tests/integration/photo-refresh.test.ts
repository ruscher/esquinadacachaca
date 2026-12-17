import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { applyPhotoRefresh, PHOTO_REFRESH_KEY, previewPhotoRefresh, revertPhotoRefresh } from "../../database/photo-refresh";
import { db } from "../../src/db";
import { galleryItems, media, pages, settings } from "../../src/db/schema";

// The defaults seeded before the refresh: the sausage pan at position 8 of
// "espaco", the sausage close-up as Restaurante cover, 20 photos in the album.
const ADDED = ["barris-salao", "mesa-tabuleiro", "rotulo-boi", "acervo-balcao", "anotacoes"];
let panId = "";

async function mediaId(slug: string): Promise<string> {
  const row = await db.query.media.findFirst({ where: eq(media.slug, slug), columns: { id: true } });
  if (!row) throw new Error(`missing media ${slug}`);
  return row.id;
}

async function album(): Promise<{ slug: string; sortOrder: number; published: boolean; caption: string | null }[]> {
  return db
    .select({ slug: media.slug, sortOrder: galleryItems.sortOrder, published: galleryItems.published, caption: galleryItems.caption })
    .from(galleryItems)
    .innerJoin(media, eq(media.id, galleryItems.mediaId))
    .where(eq(galleryItems.album, "espaco"))
    .orderBy(asc(galleryItems.sortOrder));
}

async function restaurantCover(): Promise<string | undefined> {
  const [row] = await db.select({ slug: media.slug }).from(pages).innerJoin(media, eq(media.id, pages.coverId)).where(eq(pages.slug, "restaurante"));
  return row?.slug;
}

/** Puts the test database back in the state an installation seeded before the refresh is in. */
async function earlierDefaults(): Promise<void> {
  await db.delete(settings).where(eq(settings.key, PHOTO_REFRESH_KEY));
  await db
    .update(media)
    .set({ source: "pipeline" })
    .where(inArray(media.slug, ["charcutaria-panela", "charcutaria-detalhe"]));
  const pan = await mediaId("charcutaria-panela");
  const swapped = await mediaId("torresmo-cobre");
  const extras = await Promise.all(ADDED.map(mediaId));
  await db.delete(galleryItems).where(and(eq(galleryItems.album, "espaco"), inArray(galleryItems.mediaId, extras)));
  // Copies a test inserted sit past the 20 seeded items.
  await db.delete(galleryItems).where(and(eq(galleryItems.album, "espaco"), inArray(galleryItems.mediaId, [pan, swapped]), gt(galleryItems.sortOrder, 19)));
  await db
    .update(galleryItems)
    .set({ mediaId: pan, caption: null, published: true })
    .where(and(eq(galleryItems.album, "espaco"), inArray(galleryItems.mediaId, [pan, swapped])));
  await db
    .update(pages)
    .set({ coverId: await mediaId("charcutaria-detalhe") })
    .where(eq(pages.slug, "restaurante"));
}

test("fresh install is recorded as current", async () => {
  // global-setup seeded this database from scratch, so an apply must not touch its curation.
  const row = await db.query.settings.findFirst({ where: eq(settings.key, PHOTO_REFRESH_KEY) });
  expect(row?.value).toEqual({ state: "applied", changes: [], conflicts: [] });
  expect(await applyPhotoRefresh(db)).toBeNull();
});

describe("photo refresh of an existing installation", () => {
  beforeEach(earlierDefaults);
  afterAll(async () => {
    await earlierDefaults();
    await applyPhotoRefresh(db);
  });

  test("swaps in place, appends, changes cover, runs once", async () => {
    const before = await album();
    expect(before).toHaveLength(20);
    expect(before[8]?.slug).toBe("charcutaria-panela");

    const preview = await previewPhotoRefresh(db);
    expect(preview.recorded).toBeNull();
    expect(preview.changes.map((change) => change.kind)).toEqual([
      "gallery-swap",
      "gallery-add",
      "gallery-add",
      "gallery-add",
      "gallery-add",
      "gallery-add",
      "cover",
    ]);
    expect(await album()).toEqual(before);

    const first = await applyPhotoRefresh(db);
    expect(first?.changes).toHaveLength(7);
    expect(first?.conflicts).toEqual([]);
    const after = await album();
    expect(after.slice(0, 20).map((item) => item.slug)).toEqual(before.map((item) => (item.slug === "charcutaria-panela" ? "torresmo-cobre" : item.slug)));
    expect(after.slice(0, 20).map((item) => item.sortOrder)).toEqual(before.map((item) => item.sortOrder));
    expect(after.slice(20).map((item) => [item.slug, item.sortOrder])).toEqual(ADDED.map((slug, index) => [slug, 20 + index]));
    expect(await restaurantCover()).toBe("salao-amplo");

    expect(await applyPhotoRefresh(db)).toBeNull();
    expect(await album()).toEqual(after);
  });

  test.each([
    ["edited caption", () => db.update(galleryItems).set({ caption: "Linguiça da casa" }).where(eq(galleryItems.mediaId, panId))],
    ["hidden", () => db.update(galleryItems).set({ published: false }).where(eq(galleryItems.mediaId, panId))],
    ["file replaced", () => db.update(media).set({ source: "upload" }).where(eq(media.id, panId))],
    ["appears 2 times", () => db.insert(galleryItems).values({ mediaId: panId, album: "espaco", sortOrder: 40 })],
    [
      "already in the album",
      async () => db.insert(galleryItems).values({ mediaId: await mediaId("torresmo-cobre"), album: "espaco", sortOrder: 40, published: false }),
    ],
  ])("keeps the sausage item when %s", async (reason, edit) => {
    panId = await mediaId("charcutaria-panela");
    await edit();
    const before = (await album()).filter((item) => item.slug === "charcutaria-panela");

    const record = await applyPhotoRefresh(db);
    expect(record?.conflicts).toHaveLength(1);
    expect(record?.conflicts[0]).toContain(reason);
    expect(record?.changes.some((change) => change.kind === "gallery-swap")).toBe(false);
    expect((await album()).filter((item) => item.slug === "charcutaria-panela")).toEqual(before);
  });

  test("keeps a cover chosen or replaced in the panel", async () => {
    await db
      .update(pages)
      .set({ coverId: await mediaId("dose-servida") })
      .where(eq(pages.slug, "restaurante"));
    const chosen = await applyPhotoRefresh(db);
    expect(chosen?.conflicts).toEqual([expect.stringContaining("was chosen in the panel")]);
    expect(await restaurantCover()).toBe("dose-servida");

    await earlierDefaults();
    await db.update(media).set({ source: "upload" }).where(eq(media.slug, "charcutaria-detalhe"));
    const replaced = await applyPhotoRefresh(db);
    expect(replaced?.conflicts).toEqual([expect.stringContaining("had its file replaced")]);
    expect(await restaurantCover()).toBe("charcutaria-detalhe");
  });

  test("adds only photos missing from the album", async () => {
    await db.insert(galleryItems).values({ mediaId: await mediaId("rotulo-boi"), album: "espaco", sortOrder: 50, published: false });
    const record = await applyPhotoRefresh(db);
    expect(record?.conflicts).toEqual([]);
    expect((await album()).filter((item) => item.slug === "rotulo-boi")).toEqual([{ slug: "rotulo-boi", sortOrder: 50, published: false, caption: null }]);
  });

  test("a failed apply leaves no change and no record", async () => {
    await db.update(media).set({ slug: "acervo-balcao-renamed" }).where(eq(media.slug, "acervo-balcao"));
    try {
      const before = await album();
      await expect(applyPhotoRefresh(db)).rejects.toThrow("acervo-balcao");
      expect(await album()).toEqual(before);
      expect(await restaurantCover()).toBe("charcutaria-detalhe");
      expect(await db.query.settings.findFirst({ where: eq(settings.key, PHOTO_REFRESH_KEY) })).toBeUndefined();
    } finally {
      await db.update(media).set({ slug: "acervo-balcao" }).where(eq(media.slug, "acervo-balcao-renamed"));
    }
  });

  test("a run waits for a concurrent claim and then skips", async () => {
    const before = await album();
    let second: Promise<unknown> | undefined;
    let settled = false;
    await db.transaction(async (tx) => {
      await tx.insert(settings).values({ key: PHOTO_REFRESH_KEY, value: { state: "applied", changes: [], conflicts: [] } });
      second = applyPhotoRefresh(db).finally(() => {
        settled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(settled).toBe(false);
    });
    expect(await second).toBeNull();
    expect(await album()).toEqual(before);
  });

  test("revert restores an untouched apply", async () => {
    const before = await album();
    await applyPhotoRefresh(db);
    expect((await revertPhotoRefresh(db))?.reverted).toHaveLength(7);
    expect(await album()).toEqual(before);
    expect(await restaurantCover()).toBe("charcutaria-detalhe");
  });

  test.each([
    ["hidden", { published: false }],
    ["moved", { album: "momentos" as const }],
    ["reordered", { sortOrder: 98 }],
  ])("revert keeps the torresmo item when %s", async (_, edit) => {
    await applyPhotoRefresh(db);
    const torresmo = await mediaId("torresmo-cobre");
    await db.update(galleryItems).set(edit).where(eq(galleryItems.mediaId, torresmo));
    try {
      const result = await revertPhotoRefresh(db);
      expect(result?.kept.map((change) => change.kind)).toEqual(["gallery-swap"]);
    } finally {
      await db.update(galleryItems).set({ album: "espaco", sortOrder: 8 }).where(eq(galleryItems.mediaId, torresmo));
    }
  });

  test("revert keeps a photo whose file the panel replaced", async () => {
    await applyPhotoRefresh(db);
    await db
      .update(media)
      .set({ source: "upload" })
      .where(inArray(media.slug, ["torresmo-cobre", "salao-amplo", "anotacoes"]));
    try {
      const result = await revertPhotoRefresh(db);
      expect(result?.kept.map((change) => (change.kind === "gallery-add" ? change.slug : change.kind))).toEqual(["cover", "anotacoes", "gallery-swap"]);
      expect(await restaurantCover()).toBe("salao-amplo");
      expect((await album()).filter((item) => ["torresmo-cobre", "anotacoes"].includes(item.slug))).toHaveLength(2);
    } finally {
      await db
        .update(media)
        .set({ source: "pipeline" })
        .where(inArray(media.slug, ["torresmo-cobre", "salao-amplo", "anotacoes"]));
    }
  });

  test("revert keeps every later edit", async () => {
    const before = await album();
    const record = await applyPhotoRefresh(db);
    const added = new Map(record?.changes.flatMap((change) => (change.kind === "gallery-add" ? [[change.slug, change.itemId]] : [])));
    const edited = ["barris-salao", "mesa-tabuleiro", "rotulo-boi", "acervo-balcao"];
    await db
      .update(galleryItems)
      .set({ caption: "Barris no salão" })
      .where(eq(galleryItems.id, added.get("barris-salao") ?? ""));
    await db
      .update(galleryItems)
      .set({ published: false })
      .where(eq(galleryItems.id, added.get("mesa-tabuleiro") ?? ""));
    await db
      .update(galleryItems)
      .set({ album: "momentos" })
      .where(eq(galleryItems.id, added.get("rotulo-boi") ?? ""));
    await db
      .update(galleryItems)
      .set({ sortOrder: 99 })
      .where(eq(galleryItems.id, added.get("acervo-balcao") ?? ""));
    await db
      .update(galleryItems)
      .set({ caption: "Torresmo da casa" })
      .where(eq(galleryItems.mediaId, await mediaId("torresmo-cobre")));
    await db
      .update(pages)
      .set({ coverId: await mediaId("dose-servida") })
      .where(eq(pages.slug, "restaurante"));

    const result = await revertPhotoRefresh(db);
    try {
      const keptSlugs = result?.kept.map((change) => (change.kind === "gallery-add" ? change.slug : change.kind));
      expect(keptSlugs).toEqual(["cover", "acervo-balcao", "rotulo-boi", "mesa-tabuleiro", "barris-salao", "gallery-swap"]);
      expect(result?.reverted.map((change) => change.kind === "gallery-add" && change.slug)).toEqual(["anotacoes"]);
      expect(await restaurantCover()).toBe("dose-servida");
      const after = await album();
      expect(after.find((item) => item.slug === "torresmo-cobre")?.caption).toBe("Torresmo da casa");
      expect(after.some((item) => item.slug === "anotacoes")).toBe(false);
      expect(after.filter((item) => edited.includes(item.slug)).map((item) => item.slug)).toEqual(["barris-salao", "mesa-tabuleiro", "acervo-balcao"]);
      expect(after.filter((item) => item.slug !== "torresmo-cobre" && !edited.includes(item.slug))).toEqual(
        before.filter((item) => item.slug !== "charcutaria-panela"),
      );
      const row = await db.query.settings.findFirst({ where: eq(settings.key, PHOTO_REFRESH_KEY) });
      expect(row?.value).toMatchObject({ state: "reverted", kept: result?.kept });

      expect(await applyPhotoRefresh(db)).toBeNull();
      expect(await revertPhotoRefresh(db)).toBeNull();
    } finally {
      await db.delete(galleryItems).where(eq(galleryItems.id, added.get("rotulo-boi") ?? ""));
    }
  });
});
