/**
 * Imports a partner catalog (catalog/<partner>.json) into the store. Matching is by
 * (partner, external id) for products and by SKU for variants, so a rerun changes
 * nothing. The catalog owns only what the partner publishes: a new product or SKU is
 * inserted whole, an existing one gets its partner price and availability refreshed,
 * and every field the store edits (store price, stock, text, photo, visibility) stays.
 * Products found after the first import arrive unpublished, for a person to review.
 *
 * Usage: node database/store-catalog.ts catalog/remedin.json [--apply]
 * Without --apply it reports what would change and writes nothing.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "../src/db/schema.ts";

type Database = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

const centsOrNull = z.number().int().positive().nullable();
const measureOrNull = z.number().int().positive().max(100_000).nullable();
const tags = z.array(z.string().trim().min(2).max(40)).max(8);

export const catalogSchema = z.object({
  partner: z.object({ slug: z.string().regex(/^[a-z0-9-]{2,60}$/), name: z.string().min(2).max(120) }),
  collectedAt: z.iso.date(),
  source: z.url({ protocol: /^https$/ }),
  products: z.array(
    z.object({
      externalId: z.string().regex(/^[a-z0-9-]{2,60}$/),
      slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
      name: z.string().trim().min(2).max(120),
      line: z.string().trim().min(2).max(40),
      wood: z.string().trim().min(2).max(60).nullable(),
      abvTenths: z.number().int().min(10).max(800).nullable(),
      description: z.string().trim().min(20).max(400),
      aroma: tags,
      flavor: tags,
      pairing: tags,
      sourceUrl: z.url({ protocol: /^https$/ }),
      sourceAvailable: z.boolean().nullable(),
      photo: z
        .string()
        .regex(/^[a-z0-9-]{2,80}$/)
        .nullable(),
      sortOrder: z.number().int().min(0).max(999),
      variants: z
        .array(
          z.object({
            sku: z.string().regex(/^[A-Z0-9-]{3,40}$/),
            volumeMl: z.number().int().min(10).max(5000),
            partnerPriceCents: centsOrNull,
            weightG: measureOrNull,
            widthCm: measureOrNull,
            heightCm: measureOrNull,
            lengthCm: measureOrNull,
          }),
        )
        .min(1),
    }),
  ),
});
export type Catalog = z.infer<typeof catalogSchema>;

export type ImportReport = {
  partner: string;
  createdProducts: string[];
  createdVariants: string[];
  partnerPriceChanges: { sku: string; from: number | null; to: number | null }[];
  availabilityChanges: { slug: string; from: boolean | null; to: boolean | null }[];
  photosPending: string[];
  unchanged: number;
};

/** Validates raw JSON, naming each invalid record so the file can be fixed before anything is written. */
export function parseCatalog(raw: unknown): Catalog {
  const result = catalogSchema.safeParse(raw);
  if (result.success) {
    const skus = result.data.products.flatMap((product) => product.variants.map((variant) => variant.sku));
    const repeated = skus.filter((sku, index) => skus.indexOf(sku) !== index);
    if (repeated.length > 0) throw new Error(`Repeated SKUs in the catalog: ${[...new Set(repeated)].join(", ")}`);
    return result.data;
  }
  const records = result.error.issues.map((issue) => {
    const [, index, ...rest] = issue.path;
    const product = typeof index === "number" ? (raw as Catalog).products?.[index] : undefined;
    return `${product?.externalId ?? issue.path.join(".")}: ${rest.join(".") || issue.path.join(".")} ${issue.message}`;
  });
  throw new Error(`Invalid catalog:\n${records.join("\n")}`);
}

class DryRun extends Error {
  readonly report: ImportReport;
  constructor(report: ImportReport) {
    super("dry run");
    this.report = report;
  }
}

export class PartnerNotLinked extends Error {}

/** Imports in one transaction; with `dryRun` the same work runs and is rolled back, so the report is exact. */
export async function importCatalog(db: Database, catalog: Catalog, options: { dryRun: boolean }): Promise<ImportReport> {
  try {
    return await db.transaction(async (tx) => {
      const report = await importInto(tx as unknown as Database, catalog);
      if (options.dryRun) throw new DryRun(report);
      return report;
    });
  } catch (error) {
    if (error instanceof DryRun) return error.report;
    throw error;
  }
}

async function importInto(db: Database, catalog: Catalog): Promise<ImportReport> {
  const { partners, storeProducts, storeVariants, media } = schema;
  const partner = await linkPartner(db, catalog.partner);
  const report: ImportReport = {
    partner: catalog.partner.slug,
    createdProducts: [],
    createdVariants: [],
    partnerPriceChanges: [],
    availabilityChanges: [],
    photosPending: [],
    unchanged: 0,
  };
  const existingProducts = await db.select().from(storeProducts).where(eq(storeProducts.partnerId, partner)).for("update");
  // The first import publishes the catalog; later novelties wait for a person.
  const firstImport = existingProducts.length === 0;
  const productByExternal = new Map(existingProducts.map((product) => [product.externalId, product]));
  const photoSlugs = catalog.products.flatMap((product) => (product.photo ? [product.photo] : []));
  const photos = photoSlugs.length > 0 ? await db.select({ id: media.id, slug: media.slug }).from(media).where(inArray(media.slug, photoSlugs)) : [];
  const photoId = new Map(photos.map((photo) => [photo.slug, photo.id]));
  const skus = catalog.products.flatMap((product) => product.variants.map((variant) => variant.sku));
  const existingVariants = await db.select().from(storeVariants).where(inArray(storeVariants.sku, skus)).orderBy(asc(storeVariants.id)).for("no key update");
  const variantBySku = new Map(existingVariants.map((variant) => [variant.sku, variant]));

  for (const entry of catalog.products) {
    const photo = entry.photo ? (photoId.get(entry.photo) ?? null) : null;
    let product = productByExternal.get(entry.externalId);
    // The photo is the team's field once the product exists: a later import only reports it missing.
    if (product ? !product.photoId : !photo) report.photosPending.push(entry.slug);
    if (!product) {
      [product] = await db
        .insert(storeProducts)
        .values({
          partnerId: partner,
          externalId: entry.externalId,
          slug: entry.slug,
          name: entry.name,
          line: entry.line,
          wood: entry.wood,
          abvTenths: entry.abvTenths,
          description: entry.description,
          aroma: entry.aroma,
          flavor: entry.flavor,
          pairing: entry.pairing,
          photoId: photo,
          sourceUrl: entry.sourceUrl,
          sourceAvailable: entry.sourceAvailable,
          sourceCheckedAt: catalog.collectedAt,
          published: firstImport,
          sortOrder: entry.sortOrder,
        })
        .returning();
      if (!product) throw new Error(`Could not insert ${entry.slug}`);
      report.createdProducts.push(entry.slug);
    } else {
      if (product.sourceAvailable !== entry.sourceAvailable) {
        report.availabilityChanges.push({ slug: product.slug, from: product.sourceAvailable, to: entry.sourceAvailable });
      }
      await db
        .update(storeProducts)
        .set({
          sourceAvailable: entry.sourceAvailable,
          sourceUrl: entry.sourceUrl,
          sourceCheckedAt: catalog.collectedAt,
        })
        .where(eq(storeProducts.id, product.id));
    }

    for (const line of entry.variants) {
      const variant = variantBySku.get(line.sku);
      if (!variant) {
        await db.insert(storeVariants).values({
          productId: product.id,
          sku: line.sku,
          volumeMl: line.volumeMl,
          partnerPriceCents: line.partnerPriceCents,
          sourceAvailable: entry.sourceAvailable,
          weightG: line.weightG,
          widthCm: line.widthCm,
          heightCm: line.heightCm,
          lengthCm: line.lengthCm,
        });
        report.createdVariants.push(line.sku);
        continue;
      }
      if (variant.productId !== product.id) throw new Error(`SKU ${line.sku} belongs to another product`);
      const priceChanged = variant.partnerPriceCents !== line.partnerPriceCents;
      if (priceChanged) report.partnerPriceChanges.push({ sku: line.sku, from: variant.partnerPriceCents, to: line.partnerPriceCents });
      if (priceChanged || variant.sourceAvailable !== entry.sourceAvailable) {
        await db
          .update(storeVariants)
          .set({ partnerPriceCents: line.partnerPriceCents, sourceAvailable: entry.sourceAvailable })
          .where(eq(storeVariants.id, variant.id));
      } else report.unchanged++;
    }
  }
  return report;

  /** The partner row the catalog belongs to: by slug, or the one named exactly so on an install that predates slugs. */
  async function linkPartner(tx: Database, wanted: Catalog["partner"]): Promise<string> {
    const [bySlug] = await tx.select({ id: partners.id }).from(partners).where(eq(partners.slug, wanted.slug));
    if (bySlug) return bySlug.id;
    const named = await tx
      .select({ id: partners.id })
      .from(partners)
      .where(and(eq(partners.name, wanted.name), isNull(partners.slug)));
    if (named.length !== 1 || !named[0]) {
      throw new PartnerNotLinked(
        `No partner with slug "${wanted.slug}", and ${named.length} without a slug are named "${wanted.name}": set partners.slug on the right row, then run pnpm catalog:import`,
      );
    }
    await tx.update(partners).set({ slug: wanted.slug }).where(eq(partners.id, named[0].id));
    return named[0].id;
  }
}

export async function readCatalog(path: string | URL): Promise<Catalog> {
  return parseCatalog(JSON.parse(await readFile(path, "utf8")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag !== undefined && flag !== "--apply")) throw new Error("Usage: database/store-catalog.ts catalog/<partner>.json [--apply]");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // .env may point at production: name the target, and write only when asked to.
  const target = new URL(url);
  const apply = flag === "--apply";
  console.error(`${apply ? "Importing into" : "Dry run against"} ${target.hostname}${target.pathname}`);
  const client = postgres(url, { max: 1 });
  try {
    const report = await importCatalog(drizzle(client, { schema }), await readCatalog(file), { dryRun: !apply });
    console.log(JSON.stringify({ applied: apply, ...report }, null, 2));
  } finally {
    await client.end();
  }
}
