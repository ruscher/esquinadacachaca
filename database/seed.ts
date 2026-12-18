/**
 * Idempotent content seed: syncs the processed photos into `media` and inserts
 * the initial content only where it is missing, so admin edits are never
 * overwritten. Run after migrations: `pnpm db:seed`.
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema.ts";
import { CLUB, COURSES, FOUNDERS, GALLERY, HOME, PAGES, PARTNERS, PAYMENTS, POST_CATEGORIES, POSTS, SITE, STORE } from "./content.ts";
import { markPhotoRefreshCurrent } from "./photo-refresh.ts";
import { importCatalog, PartnerNotLinked, readCatalog } from "./store-catalog.ts";

type PhotoManifest = Record<string, { hash: string; width: number; height: number; widths: number[]; alt: string; category: string; focal: [number, number] }>;

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = postgres(url, { max: 1 });
const db = drizzle(client, { schema });

async function syncPhotos(): Promise<Map<string, string>> {
  const manifest = JSON.parse(readFileSync(new URL("../src/data/photos.json", import.meta.url), "utf8")) as PhotoManifest;
  for (const [slug, photo] of Object.entries(manifest)) {
    const variants = photo.widths.map((width) => ({
      width,
      avif: `/images/photos/${slug}-${photo.hash}-${width}.avif`,
      webp: `/images/photos/${slug}-${photo.hash}-${width}.webp`,
    }));
    const values = {
      slug,
      source: "pipeline" as const,
      width: photo.width,
      height: photo.height,
      variants,
      alt: photo.alt,
      category: photo.category,
      focalX: photo.focal[0],
      focalY: photo.focal[1],
    };
    // Alt text and focal point stay as edited in the panel; files follow the
    // pipeline unless the panel replaced the picture (source "upload").
    await db
      .insert(schema.media)
      .values(values)
      .onConflictDoUpdate({
        target: schema.media.slug,
        set: { width: values.width, height: values.height, variants },
        setWhere: eq(schema.media.source, "pipeline"),
      });
  }
  const rows = await db.select({ id: schema.media.id, slug: schema.media.slug }).from(schema.media);
  return new Map(rows.map((row) => [row.slug, row.id]));
}

function mediaId(ids: Map<string, string>, slug: string): string {
  const id = ids.get(slug);
  if (!id) throw new Error(`Photo "${slug}" is not in src/data/photos.json`);
  return id;
}

async function seedSettings(): Promise<void> {
  const documents = { site: SITE, home: HOME, club: CLUB, payments: PAYMENTS, courses: COURSES, store: STORE };
  for (const [key, value] of Object.entries(documents)) {
    await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();
  }
}

async function seedWhenEmpty(
  table: typeof schema.founders | typeof schema.partners | typeof schema.galleryItems | typeof schema.storeProducts,
  insert: () => Promise<unknown>,
) {
  const [existing] = await db.select().from(table).limit(1);
  if (!existing) await insert();
}

async function main(): Promise<void> {
  const ids = await syncPhotos();
  await seedSettings();

  await seedWhenEmpty(schema.founders, () =>
    db.insert(schema.founders).values(
      FOUNDERS.map((founder, index) => ({
        name: founder.name,
        title: founder.title,
        summary: founder.summary,
        biography: founder.biography,
        photoId: mediaId(ids, founder.photo),
        instagram: founder.instagram || null,
        sortOrder: index,
      })),
    ),
  );

  await seedWhenEmpty(schema.partners, () =>
    db.insert(schema.partners).values(
      PARTNERS.map((partner, index) => ({
        name: partner.name,
        slug: "slug" in partner ? partner.slug : null,
        tier: partner.tier,
        description: partner.description,
        logoId: mediaId(ids, partner.logo),
        url: partner.url || null,
        sortOrder: index,
      })),
    ),
  );

  // One transaction, so a retry after a failure still finds the gallery empty and writes the marker.
  await seedWhenEmpty(schema.galleryItems, () =>
    db.transaction(async (tx) => {
      await tx
        .insert(schema.galleryItems)
        .values(
          (["espaco", "momentos"] as const).flatMap((album) => GALLERY[album].map((slug, index) => ({ mediaId: mediaId(ids, slug), album, sortOrder: index }))),
        );
      await markPhotoRefreshCurrent(tx);
    }),
  );

  // An existing store is synced by `pnpm catalog:import`, after a person reads its dry run.
  // A partner renamed or removed in the panel leaves the store empty instead of failing the deploy.
  await seedWhenEmpty(schema.storeProducts, async () => {
    try {
      await importCatalog(db, await readCatalog(new URL("../catalog/remedin.json", import.meta.url)), { dryRun: false });
    } catch (error) {
      if (!(error instanceof PartnerNotLinked)) throw error;
      console.warn(`Store catalog not imported: ${error.message}`);
    }
  });

  await db
    .insert(schema.postCategories)
    .values(POST_CATEGORIES.map((category, index) => ({ ...category, sortOrder: index })))
    .onConflictDoNothing();
  const categories = await db
    .select({ id: schema.postCategories.id, slug: schema.postCategories.slug })
    .from(schema.postCategories)
    .where(
      inArray(
        schema.postCategories.slug,
        POST_CATEGORIES.map((category) => category.slug),
      ),
    );
  const categoryId = new Map(categories.map((category) => [category.slug, category.id]));
  await db
    .insert(schema.posts)
    .values(
      POSTS.map((post) => ({
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        body: post.body,
        coverId: mediaId(ids, post.cover),
        categoryId: categoryId.get(post.category) ?? null,
        publishedAt: new Date(post.publishedAt),
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(schema.pages)
    .values(PAGES.map(({ cover, ...page }) => ({ ...page, coverId: cover ? mediaId(ids, cover) : null })))
    .onConflictDoNothing();

  const [{ count }] = (await client`select count(*)::int as count from media`) as unknown as [{ count: number }];
  const hero = await db.query.media.findFirst({ where: eq(schema.media.slug, HOME.heroImage) });
  if (!hero) throw new Error("Hero photo missing after sync");
  console.log(`Seed complete: ${count} media rows, ${FOUNDERS.length} founders, ${POSTS.length} posts, ${PAGES.length} pages.`);
}

try {
  await main();
} finally {
  await client.end();
}
