// Revalidates catalog/remedin.json against Cachaça Remedin's public catalog and,
// with --photos DIR, downloads the bottle photos the partner authorized for the store.
// Only https://remedincachaca.com.br is read; its pages are untrusted data, so
// every value is checked before it reaches the report or the disk.
//
// Usage: node scripts/collect-remedin.ts [--photos ../Fotos/loja/remedin]
// The report lists differences for a person to review; this script never edits the catalog.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { type Catalog, readCatalog } from "../database/store-catalog.ts";

const HOST = "remedincachaca.com.br";
const LISTING = `https://${HOST}/produtos`;
const PAGE_LIMIT = 3_000_000;
const PHOTO_LIMIT = 5_000_000;
const PHOTO_TYPES: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" };

const partnerVariant = z.object({
  volume: z.string().regex(/^\d{2,4}mL$/),
  price: z.number().int().positive(),
  sku: z.string().regex(/^[A-Z0-9-]{3,40}$/),
});
const partnerProduct = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  name: z.string().min(2).max(120),
  image: z.string().max(300),
  soldOut: z.boolean().optional(),
  volumes: z.array(z.string().regex(/^\d{2,4}mL$/)),
  variants: z.array(partnerVariant),
});
type PartnerProduct = z.infer<typeof partnerProduct>;

/** Fetches one URL on the partner's host, refusing redirects, other hosts and oversized bodies. */
async function fetchPartner(url: URL, limit: number): Promise<Response & { bytes: Uint8Array }> {
  if (url.protocol !== "https:" || url.hostname !== HOST) throw new Error(`Refusing ${url.href}: only https://${HOST} is read`);
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  if (response.status !== 200) throw new Error(`${url.href} answered ${response.status}`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > limit) throw new Error(`${url.href} is larger than ${limit} bytes`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > limit) throw new Error(`${url.href} is larger than ${limit} bytes`);
  return Object.assign(response, { bytes });
}

/** The listing is a Next.js page: product records travel in the `self.__next_f` flight payload. */
function listingProducts(html: string): PartnerProduct[] {
  const payload = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((match) => JSON.parse(`"${match[1]}"`) as string).join("");
  const products = new Map<string, PartnerProduct>();
  for (const match of payload.matchAll(/\{"slug":"([a-z0-9-]+)","name"/g)) {
    if (products.has(match[1] ?? "")) continue;
    const record = partnerProduct.safeParse(JSON.parse(objectAt(payload, match.index)));
    if (record.success) products.set(record.data.slug, record.data);
    else console.warn(`Skipped ${match[1]}: ${record.error.issues[0]?.message}`);
  }
  return [...products.values()];
}

/** The JSON object starting at `start`, found by matching braces outside strings. */
function objectAt(text: string, start: number): string {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return text.slice(start, index + 1);
  }
  throw new Error("Unterminated product record in the listing payload");
}

function compare(catalog: Catalog, live: PartnerProduct[]): string[] {
  const lines: string[] = [];
  const known = new Map(catalog.products.map((product) => [product.externalId, product]));
  for (const product of live) {
    const entry = known.get(product.slug);
    if (!entry) {
      lines.push(`NEW product ${product.slug} (${product.name}): ${product.variants.map((variant) => variant.sku).join(", ")}`);
      continue;
    }
    known.delete(product.slug);
    if (entry.sourceAvailable !== !product.soldOut) lines.push(`AVAILABILITY ${product.slug}: catalog ${entry.sourceAvailable}, site ${!product.soldOut}`);
    const skus = new Map(entry.variants.map((variant) => [variant.sku, variant]));
    for (const variant of product.variants) {
      const mine = skus.get(variant.sku);
      if (!mine) lines.push(`NEW variant ${variant.sku} (${variant.volume}) of ${product.slug}`);
      else if (mine.partnerPriceCents !== variant.price) lines.push(`PRICE ${variant.sku}: catalog ${mine.partnerPriceCents}, site ${variant.price}`);
    }
    const priced = new Set(product.variants.map((variant) => Number.parseInt(variant.volume, 10)));
    for (const volume of product.volumes.map((value) => Number.parseInt(value, 10)).filter((value) => !priced.has(value))) {
      lines.push(`UNPRICED volume ${volume} mL listed for ${product.slug}`);
    }
    const listed = new Set(product.variants.map((variant) => variant.sku));
    const volumes = new Set(product.volumes.map((value) => Number.parseInt(value, 10)));
    for (const variant of entry.variants) {
      if (!listed.has(variant.sku) && !volumes.has(variant.volumeMl)) lines.push(`GONE variant ${variant.sku} (${variant.volumeMl} mL) of ${product.slug}`);
    }
  }
  for (const missing of known.keys()) lines.push(`GONE ${missing} is no longer listed`);
  return lines;
}

/** Saves each bottle photo under its catalog photo id; photos hosted elsewhere stay pending. */
async function downloadPhotos(live: PartnerProduct[], directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  for (const product of live) {
    const url = new URL(product.image, LISTING);
    if (url.hostname !== HOST) {
      console.log(`PHOTO pending for ${product.slug}: hosted on ${url.hostname}`);
      continue;
    }
    const response = await fetchPartner(url, PHOTO_LIMIT);
    const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    const extension = PHOTO_TYPES[type];
    if (!extension || !matchesMagic(response.bytes, extension)) throw new Error(`${url.href} is not a WebP, PNG or JPEG image`);
    const file = join(directory, `remedin-${product.slug}.${extension}`);
    await writeFile(file, response.bytes);
    console.log(`PHOTO ${file} (${response.bytes.byteLength} bytes)`);
  }
}

function matchesMagic(bytes: Uint8Array, extension: string): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (extension === "webp") return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  if (extension === "png") return bytes[0] === 0x89 && ascii(1, 4) === "PNG";
  return bytes[0] === 0xff && bytes[1] === 0xd8;
}

const catalog = await readCatalog(new URL("../catalog/remedin.json", import.meta.url));
const listing = await fetchPartner(new URL(LISTING), PAGE_LIMIT);
const live = listingProducts(new TextDecoder().decode(listing.bytes));
if (live.length === 0) throw new Error("No product records found: the listing page changed shape");
const differences = compare(catalog, live);
console.log(`${live.length} products and ${live.reduce((total, product) => total + product.variants.length, 0)} priced variants on ${LISTING}`);
console.log(differences.length > 0 ? differences.join("\n") : "The catalog matches the site.");
const photosFlag = process.argv.indexOf("--photos");
if (photosFlag !== -1) {
  const directory = process.argv[photosFlag + 1];
  if (!directory) throw new Error("--photos needs a directory");
  await downloadPhotos(live, directory);
}
