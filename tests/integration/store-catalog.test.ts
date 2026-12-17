import { readFileSync } from "node:fs";
import { eq, inArray, isNotNull } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { type Catalog, importCatalog, parseCatalog } from "../../database/store-catalog";
import { db } from "../../src/db";
import { partners, storeProducts, storeVariants } from "../../src/db/schema";

// global-setup seeded the test database, which imported catalog/remedin.json once.
const raw = JSON.parse(readFileSync(new URL("../../catalog/remedin.json", import.meta.url), "utf8"));

function catalog(): Catalog {
  return parseCatalog(structuredClone(raw));
}

async function counts() {
  const [products, variants] = await Promise.all([db.$count(storeProducts), db.$count(storeVariants)]);
  return { products, variants };
}

describe("catalog import", () => {
  test("a clean install holds the whole Remedin catalog without store prices", async () => {
    expect(await counts()).toEqual({ products: 10, variants: 19 });
    const priced = await db.$count(storeVariants, isNotNull(storeVariants.priceCents));
    expect(priced).toBe(0);
    const unpriced = await db.select({ sku: storeVariants.sku }).from(storeVariants).where(eq(storeVariants.sku, "REM-DEF-200"));
    expect(unpriced).toHaveLength(1);
  });

  test("a rerun keeps store edits and changes nothing", async () => {
    await db.update(storeVariants).set({ priceCents: 4200, onHand: 6 }).where(eq(storeVariants.sku, "REM-PRA-200"));
    await db.update(storeProducts).set({ description: "Texto editado no painel para a loja." }).where(eq(storeProducts.slug, "remedin-prata"));
    const report = await importCatalog(db, catalog(), { dryRun: false });
    expect(report).toMatchObject({ createdProducts: [], createdVariants: [], partnerPriceChanges: [], availabilityChanges: [], unchanged: 19 });
    expect(await counts()).toEqual({ products: 10, variants: 19 });
    const variant = await db.query.storeVariants.findFirst({ where: eq(storeVariants.sku, "REM-PRA-200") });
    expect(variant).toMatchObject({ priceCents: 4200, onHand: 6, partnerPriceCents: 3500 });
    const product = await db.query.storeProducts.findFirst({ where: eq(storeProducts.slug, "remedin-prata") });
    expect(product?.description).toBe("Texto editado no painel para a loja.");
  });

  test("partner changes and novelties are reported, and novelties wait unpublished", async () => {
    const next = catalog();
    const prata = next.products.find((product) => product.externalId === "prata");
    if (!prata?.variants[0]) throw new Error("fixture changed");
    prata.variants[0].partnerPriceCents = 1300;
    prata.sourceAvailable = false;
    next.products.push({
      ...prata,
      externalId: "nova",
      slug: "remedin-nova",
      name: "Remedin Nova",
      variants: [{ ...prata.variants[0], sku: "REM-NOV-700", volumeMl: 700 }],
    });
    try {
      const report = await importCatalog(db, next, { dryRun: false });
      expect(report.createdProducts).toEqual(["remedin-nova"]);
      expect(report.createdVariants).toEqual(["REM-NOV-700"]);
      expect(report.partnerPriceChanges).toEqual([{ sku: "REM-PRA-50", from: 1250, to: 1300 }]);
      expect(report.availabilityChanges).toEqual([{ slug: "remedin-prata", from: true, to: false }]);
      const novelty = await db.query.storeProducts.findFirst({ where: eq(storeProducts.slug, "remedin-nova") });
      expect(novelty?.published).toBe(false);
      const variant = await db.query.storeVariants.findFirst({ where: eq(storeVariants.sku, "REM-PRA-50") });
      expect(variant?.priceCents).toBeNull();
    } finally {
      const nova = await db.query.storeProducts.findFirst({ where: eq(storeProducts.slug, "remedin-nova") });
      if (nova) {
        await db.delete(storeVariants).where(eq(storeVariants.productId, nova.id));
        await db.delete(storeProducts).where(eq(storeProducts.id, nova.id));
      }
      await importCatalog(db, catalog(), { dryRun: false });
    }
  });

  test("a dry run reports the same work and writes nothing", async () => {
    const next = catalog();
    const [first] = next.products;
    if (!first?.variants[0]) throw new Error("fixture changed");
    next.products.push({ ...first, externalId: "seca", slug: "remedin-seca", name: "Remedin Seca", variants: [{ ...first.variants[0], sku: "REM-SEC-50" }] });
    const report = await importCatalog(db, next, { dryRun: true });
    expect(report.createdProducts).toEqual(["remedin-seca"]);
    expect(await counts()).toEqual({ products: 10, variants: 19 });
  });

  test("an install that predates partner slugs is linked by the partner's exact name", async () => {
    await db.update(partners).set({ slug: null }).where(eq(partners.slug, "cachaca-remedin"));
    const report = await importCatalog(db, catalog(), { dryRun: false });
    expect(report.unchanged).toBe(19);
    expect(await db.$count(partners, eq(partners.slug, "cachaca-remedin"))).toBe(1);
  });

  test.each([
    [
      "a negative partner price",
      (data: Catalog) => Object.assign(data.products[1]?.variants[0] ?? {}, { partnerPriceCents: -5 }),
      /ouro: variants\.0\.partnerPriceCents/,
    ],
    [
      "a repeated SKU",
      (data: Catalog) => Object.assign(data.products[1]?.variants[0] ?? {}, { sku: "REM-PRA-50" }),
      /Repeated SKUs in the catalog: REM-PRA-50/,
    ],
    ["a product without volumes", (data: Catalog) => Object.assign(data.products[2] ?? {}, { variants: [] }), /jequitiba-rosa: variants/],
  ])("%s is refused before anything is written", (_name, damage, message) => {
    const data = structuredClone(raw);
    damage(data);
    expect(() => parseCatalog(data)).toThrow(message);
  });

  test("a SKU moved to another product stops the whole import", async () => {
    const next = catalog();
    const [first, second] = next.products;
    if (!first?.variants[0] || !second) throw new Error("fixture changed");
    second.variants.push(first.variants[0]);
    first.variants.shift();
    await expect(importCatalog(db, next, { dryRun: false })).rejects.toThrow(/belongs to another product/);
    const skus = await db
      .select({ sku: storeVariants.sku })
      .from(storeVariants)
      .where(inArray(storeVariants.sku, ["REM-PRA-50"]));
    expect(skus).toHaveLength(1);
  });
});
