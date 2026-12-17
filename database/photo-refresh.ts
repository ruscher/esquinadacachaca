/**
 * One-time update that brings an installation seeded with the earlier defaults
 * to the torresmo photo set: the sausage pan in the "espaco" album becomes the
 * torresmo, the Restaurante page gets the dining-room cover and the newly
 * selected photos not yet in it join the end of the album. Anything the panel
 * changed (a caption, a hidden or duplicated item, another cover, a replaced
 * file) is left as is and reported. The rows it changed are recorded under
 * PHOTO_REFRESH_KEY, so it runs once and can be reverted.
 *
 * It is not part of the seed: the seed runs during the Vercel build, while the
 * previous deployment, which lacks the torresmo files, still serves the same
 * database. Apply it once the deployment that ships those files is live.
 *   node --env-file-if-exists=.env database/photo-refresh.ts [--preview | --revert]
 */
import { fileURLToPath } from "node:url";
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema.ts";

type Database = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

export const PHOTO_REFRESH_KEY = "photo-refresh-torresmo";
const ALBUM = "espaco";
const SWAP = { from: "charcutaria-panela", to: "torresmo-cobre" } as const;
const COVER = { page: "restaurante", from: "charcutaria-detalhe", to: "salao-amplo" } as const;
const ADDED = ["barris-salao", "mesa-tabuleiro", "rotulo-boi", "acervo-balcao", "anotacoes"];

type Swap = { kind: "gallery-swap"; itemId: string; sortOrder: number; from: string; to: string };
type Cover = { kind: "cover"; page: string; from: string; to: string };
type Addition = { kind: "gallery-add"; slug: string; sortOrder: number };
type PlannedChange = Swap | Cover | Addition;
type Change = Swap | Cover | (Addition & { itemId: string });
/** `kept` lists the changes a revert left in place because the panel edited them afterwards. */
export type RefreshRecord = { state: "applied" | "reverted"; changes: Change[]; conflicts: string[]; kept?: Change[] };

/** With `lock`, the rows read stay locked until the transaction ends, so a panel edit or delete of them cannot slip between plan and write. */
async function plan(db: Database, lock: boolean): Promise<{ changes: PlannedChange[]; conflicts: string[] }> {
  const { galleryItems, media, pages } = schema;
  const albumQuery = db
    .select({
      id: galleryItems.id,
      slug: media.slug,
      source: media.source,
      caption: galleryItems.caption,
      published: galleryItems.published,
      sortOrder: galleryItems.sortOrder,
    })
    .from(galleryItems)
    .innerJoin(media, eq(media.id, galleryItems.mediaId))
    .where(eq(galleryItems.album, ALBUM))
    .orderBy(asc(galleryItems.sortOrder));
  const album = await (lock ? albumQuery.for("update") : albumQuery);
  const present = new Set(album.map((item) => item.slug));
  const changes: PlannedChange[] = [];
  const conflicts: string[] = [];

  const pans = album.filter((item) => item.slug === SWAP.from);
  const [pan] = pans;
  if (pans.length > 1) conflicts.push(`"${SWAP.from}" appears ${pans.length} times in the album`);
  else if (!pan) {
    // Already swapped, or removed in the panel: nothing to replace.
  } else if (pan.source !== "pipeline") conflicts.push(`gallery item ${pan.id}: "${SWAP.from}" had its file replaced in the panel`);
  else if (pan.caption) conflicts.push(`gallery item ${pan.id}: "${SWAP.from}" has an edited caption`);
  else if (!pan.published) conflicts.push(`gallery item ${pan.id}: "${SWAP.from}" was hidden in the panel`);
  else if (present.has(SWAP.to)) conflicts.push(`gallery item ${pan.id}: "${SWAP.to}" is already in the album`);
  else {
    changes.push({ kind: "gallery-swap", itemId: pan.id, sortOrder: pan.sortOrder, from: SWAP.from, to: SWAP.to });
    present.add(SWAP.to);
  }

  let nextOrder = (album.at(-1)?.sortOrder ?? -1) + 1;
  for (const slug of ADDED) {
    if (!present.has(slug)) changes.push({ kind: "gallery-add", slug, sortOrder: nextOrder++ });
  }

  const coverQuery = db
    .select({ slug: media.slug, source: media.source })
    .from(pages)
    .innerJoin(media, eq(media.id, pages.coverId))
    .where(eq(pages.slug, COVER.page));
  const [cover] = await (lock ? coverQuery.for("update") : coverQuery);
  if (cover?.slug === COVER.from) {
    if (cover.source === "pipeline") changes.push({ kind: "cover", page: COVER.page, from: COVER.from, to: COVER.to });
    else conflicts.push(`page "${COVER.page}": cover "${COVER.from}" had its file replaced in the panel`);
  } else if (cover && cover.slug !== COVER.to) conflicts.push(`page "${COVER.page}": cover "${cover.slug}" was chosen in the panel`);
  return { changes, conflicts };
}

async function mediaIds(db: Database): Promise<(slug: string) => string> {
  const rows = await db
    .select({ id: schema.media.id, slug: schema.media.slug })
    .from(schema.media)
    .where(inArray(schema.media.slug, [SWAP.from, SWAP.to, COVER.from, COVER.to, ...ADDED]));
  const ids = new Map(rows.map((row) => [row.slug, row.id]));
  return (slug) => {
    const id = ids.get(slug);
    if (!id) throw new Error(`Photo "${slug}" is missing from media: sync the photos first`);
    return id;
  };
}

/** Records a database seeded with the current defaults, so a later apply cannot undo its panel curation. */
export async function markPhotoRefreshCurrent(db: Database): Promise<void> {
  const record: RefreshRecord = { state: "applied", changes: [], conflicts: [] };
  await db.insert(schema.settings).values({ key: PHOTO_REFRESH_KEY, value: record }).onConflictDoNothing();
}

/** Applies the update once, in one transaction; returns null when it already ran or was reverted. */
export async function applyPhotoRefresh(db: Database): Promise<RefreshRecord | null> {
  return db.transaction(async (tx) => {
    // The key's row lock also makes a concurrent run wait here and then skip.
    const [claimed] = await tx
      .insert(schema.settings)
      .values({ key: PHOTO_REFRESH_KEY, value: { state: "applied", changes: [], conflicts: [] } })
      .onConflictDoNothing()
      .returning({ key: schema.settings.key });
    if (!claimed) return null;
    const planned = await plan(tx, true);
    const id = await mediaIds(tx);
    const changes: Change[] = [];
    for (const change of planned.changes) {
      if (change.kind === "gallery-swap") {
        await tx
          .update(schema.galleryItems)
          .set({ mediaId: id(change.to) })
          .where(eq(schema.galleryItems.id, change.itemId));
        changes.push(change);
      } else if (change.kind === "cover") {
        await tx
          .update(schema.pages)
          .set({ coverId: id(change.to) })
          .where(eq(schema.pages.slug, change.page));
        changes.push(change);
      } else {
        const [item] = await tx
          .insert(schema.galleryItems)
          .values({ mediaId: id(change.slug), album: ALBUM, sortOrder: change.sortOrder })
          .returning({ id: schema.galleryItems.id });
        if (!item) throw new Error("Gallery insert returned no row");
        changes.push({ ...change, itemId: item.id });
      }
    }
    const record: RefreshRecord = { state: "applied", changes, conflicts: planned.conflicts };
    await tx.update(schema.settings).set({ value: record }).where(eq(schema.settings.key, PHOTO_REFRESH_KEY));
    return record;
  });
}

/** What applyPhotoRefresh would change now, or the recorded result when it already ran. */
export async function previewPhotoRefresh(db: Database): Promise<{ recorded: RefreshRecord | null; changes: PlannedChange[]; conflicts: string[] }> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, PHOTO_REFRESH_KEY) });
  if (row) return { recorded: row.value as RefreshRecord, changes: [], conflicts: [] };
  return { recorded: null, ...(await plan(db, false)) };
}

/**
 * Undoes the recorded changes whose rows still hold exactly what the update
 * wrote; a row edited since then (caption, visibility, album, order, photo, or
 * the file of the photo it shows) is kept. The record stays, marked reverted,
 * so the update does not run again.
 */
export async function revertPhotoRefresh(db: Database): Promise<{ reverted: Change[]; kept: Change[] } | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(schema.settings).where(eq(schema.settings.key, PHOTO_REFRESH_KEY)).for("update");
    const record = row?.value as RefreshRecord | undefined;
    if (record?.state !== "applied") return null;
    const id = await mediaIds(tx);
    const { galleryItems, media, pages } = schema;
    // The panel replaces a file in place (same media id, source "upload"); such a photo stays where it is.
    const replaced = await tx
      .select({ slug: media.slug })
      .from(media)
      .where(and(inArray(media.slug, [SWAP.to, COVER.to, ...ADDED]), ne(media.source, "pipeline")))
      .for("update");
    const replacedSlugs = new Set(replaced.map((row) => row.slug));
    const reverted: Change[] = [];
    const kept: Change[] = [];
    for (const change of [...record.changes].reverse()) {
      let undone: { key: string }[];
      if (replacedSlugs.has(change.kind === "gallery-add" ? change.slug : change.to)) undone = [];
      else if (change.kind === "gallery-swap") {
        undone = await tx
          .update(galleryItems)
          .set({ mediaId: id(change.from) })
          .where(
            and(
              eq(galleryItems.id, change.itemId),
              eq(galleryItems.mediaId, id(change.to)),
              eq(galleryItems.album, ALBUM),
              isNull(galleryItems.caption),
              eq(galleryItems.published, true),
              eq(galleryItems.sortOrder, change.sortOrder),
            ),
          )
          .returning({ key: galleryItems.id });
      } else if (change.kind === "cover") {
        undone = await tx
          .update(pages)
          .set({ coverId: id(change.from) })
          .where(and(eq(pages.slug, change.page), eq(pages.coverId, id(change.to))))
          .returning({ key: pages.slug });
      } else {
        undone = await tx
          .delete(galleryItems)
          .where(
            and(
              eq(galleryItems.id, change.itemId),
              eq(galleryItems.mediaId, id(change.slug)),
              eq(galleryItems.album, ALBUM),
              isNull(galleryItems.caption),
              eq(galleryItems.published, true),
              eq(galleryItems.sortOrder, change.sortOrder),
            ),
          )
          .returning({ key: galleryItems.id });
      }
      (undone.length > 0 ? reverted : kept).push(change);
    }
    const reversal: RefreshRecord = { ...record, state: "reverted", kept };
    await tx.update(schema.settings).set({ value: reversal }).where(eq(schema.settings.key, PHOTO_REFRESH_KEY));
    return { reverted, kept };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode !== undefined && mode !== "--preview" && mode !== "--revert") throw new Error("Usage: database/photo-refresh.ts [--preview | --revert]");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1 });
  try {
    const db = drizzle(client, { schema });
    let result: unknown;
    if (mode === "--preview") result = await previewPhotoRefresh(db);
    else if (mode === "--revert") result = (await revertPhotoRefresh(db)) ?? "nothing applied to revert";
    else result = (await applyPhotoRefresh(db)) ?? { alreadyRecorded: (await previewPhotoRefresh(db)).recorded };
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await client.end();
  }
}
