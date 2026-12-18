import type { AstroCookies } from "astro";
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { db } from "../db";
import { partners, storeCarts, storeProducts, storeVariants } from "../db/schema";
import { randomToken, sha256 } from "./crypto";
import { type Picture, picturesById } from "./media";

/**
 * Store catalog, availability and the visitor's cart. Prices, stock and totals are
 * always computed here from the database: nothing the browser sends is trusted.
 */

export const MAX_QUANTITY = 24;
const MAX_CART_LINES = 30;
const CART_COOKIE = "loja_carrinho";
const CART_DAYS = 30;

export type Variant = typeof storeVariants.$inferSelect;
export type Product = typeof storeProducts.$inferSelect & { partnerName: string; partnerSlug: string | null; variants: Variant[]; picture: Picture | null };

/**
 * How a SKU can be offered:
 * - "unavailable": the store stopped it, the shelf is empty, or the partner lists it as
 *   unavailable and nobody counted local stock; it shows "Avise-me" and cannot be ordered.
 * - "quote": orderable, but the store price or the stock is still unknown.
 * - "ready": priced and counted.
 */
export type Offer = { state: "unavailable" | "quote" | "ready"; free: number | null };

export function offerOf(product: Pick<Product, "published">, variant: Variant): Offer {
  const free = variant.onHand === null ? null : variant.onHand - variant.reserved;
  const counted = free !== null && free > 0;
  if (!product.published || !variant.sellable || (free !== null && free <= 0)) return { state: "unavailable", free };
  if (variant.sourceAvailable === false && !counted) return { state: "unavailable", free };
  return { state: variant.priceCents !== null && counted ? "ready" : "quote", free };
}

/** Published products with their variants, in catalog order. */
export async function storeCatalog(): Promise<Product[]> {
  const rows = await db
    .select({ product: storeProducts, partnerName: partners.name, partnerSlug: partners.slug })
    .from(storeProducts)
    .innerJoin(partners, eq(partners.id, storeProducts.partnerId))
    .where(and(eq(storeProducts.published, true), eq(partners.published, true)))
    .orderBy(asc(partners.sortOrder), asc(storeProducts.sortOrder), asc(storeProducts.name));
  return withVariants(rows);
}

export async function storeProduct(slug: string): Promise<Product | null> {
  const rows = await db
    .select({ product: storeProducts, partnerName: partners.name, partnerSlug: partners.slug })
    .from(storeProducts)
    .innerJoin(partners, eq(partners.id, storeProducts.partnerId))
    .where(and(eq(storeProducts.slug, slug), eq(storeProducts.published, true), eq(partners.published, true)));
  return (await withVariants(rows))[0] ?? null;
}

async function withVariants(rows: { product: typeof storeProducts.$inferSelect; partnerName: string; partnerSlug: string | null }[]): Promise<Product[]> {
  if (rows.length === 0) return [];
  const variants = await db
    .select()
    .from(storeVariants)
    .where(
      inArray(
        storeVariants.productId,
        rows.map((row) => row.product.id),
      ),
    )
    .orderBy(asc(storeVariants.volumeMl));
  const pictures = await picturesById(rows.map((row) => row.product.photoId));
  return rows.map(({ product, partnerName, partnerSlug }) => ({
    ...product,
    partnerName,
    partnerSlug,
    variants: variants.filter((variant) => variant.productId === product.id),
    picture: product.photoId ? (pictures.get(product.photoId) ?? null) : null,
  }));
}

/* ---------- Cart ---------- */

export type CartItem = { variantId: string; quantity: number };

export type CartLine = {
  variantId: string;
  sku: string;
  productName: string;
  productSlug: string;
  volumeMl: number;
  quantity: number;
  unitPriceCents: number | null;
  lineCents: number | null;
  weightG: number | null;
  offer: Offer;
  picture: Picture | null;
  /** Set when the line cannot go into a request as it stands. */
  problem: "unavailable" | "short" | null;
};

export type CartSummary = {
  lines: CartLine[];
  knownSubtotalCents: number;
  /** Lines whose price or stock the team still has to confirm. */
  pendingLines: number;
  /** Total weight, or null while any line has no known weight. */
  weightG: number | null;
  orderable: boolean;
};

function cartKey(cookies: AstroCookies): string | null {
  const token = cookies.get(CART_COOKIE)?.value;
  return token && token.length <= 100 ? sha256(token) : null;
}

export async function readCart(cookies: AstroCookies): Promise<CartItem[]> {
  const key = cartKey(cookies);
  if (!key) return [];
  const row = await db.query.storeCarts.findFirst({ where: eq(storeCarts.id, key), columns: { items: true } });
  return row?.items ?? [];
}

/** Saves the cart under the visitor's cookie, creating both on first use. */
export async function writeCart(cookies: AstroCookies, secure: boolean, items: CartItem[]): Promise<void> {
  let token = cookies.get(CART_COOKIE)?.value;
  if (!token || token.length > 100) token = randomToken();
  cookies.set(CART_COOKIE, token, { path: "/loja", httpOnly: true, secure, sameSite: "lax", maxAge: CART_DAYS * 86_400 });
  const clean = items.filter((item) => item.quantity > 0).slice(0, MAX_CART_LINES);
  await db
    .insert(storeCarts)
    .values({ id: sha256(token), items: clean })
    .onConflictDoUpdate({ target: storeCarts.id, set: { items: clean, updatedAt: new Date() } });
}

export async function clearCart(cookies: AstroCookies): Promise<void> {
  const key = cartKey(cookies);
  if (key) await db.delete(storeCarts).where(eq(storeCarts.id, key));
}

/** Adds to a line, so the same SKU added twice becomes one line with both quantities. */
export function addToCart(items: CartItem[], variantId: string, quantity: number): CartItem[] {
  const existing = items.find((item) => item.variantId === variantId);
  if (existing) return items.map((item) => (item === existing ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + quantity) } : item));
  return [...items, { variantId, quantity: Math.min(MAX_QUANTITY, quantity) }];
}

export function setQuantity(items: CartItem[], variantId: string, quantity: number): CartItem[] {
  if (quantity <= 0) return items.filter((item) => item.variantId !== variantId);
  return items.map((item) => (item.variantId === variantId ? { ...item, quantity: Math.min(MAX_QUANTITY, quantity) } : item));
}

/** Carts whose cookie has expired can never be read again. */
export async function purgeStaleCarts(now = new Date()): Promise<number> {
  const removed = await db
    .delete(storeCarts)
    .where(lt(storeCarts.updatedAt, new Date(now.getTime() - CART_DAYS * 86_400_000)))
    .returning({ id: storeCarts.id });
  return removed.length;
}

/** Prices the cart from the database as it is now. Lines of SKUs that no longer exist are dropped. */
export async function summarize(items: CartItem[]): Promise<CartSummary> {
  const ids = items.map((item) => item.variantId);
  const rows =
    ids.length === 0
      ? []
      : await db
          .select({ variant: storeVariants, product: storeProducts, partnerPublished: partners.published })
          .from(storeVariants)
          .innerJoin(storeProducts, eq(storeProducts.id, storeVariants.productId))
          .innerJoin(partners, eq(partners.id, storeProducts.partnerId))
          .where(inArray(storeVariants.id, ids));
  const byId = new Map(rows.map((row) => [row.variant.id, row]));
  const pictures = await picturesById(rows.map((row) => row.product.photoId));
  const lines: CartLine[] = [];
  for (const item of items) {
    const row = byId.get(item.variantId);
    if (!row) continue;
    // A hidden partner hides its labels from the cart too, not only from the catalog.
    const offer = offerOf({ published: row.product.published && row.partnerPublished }, row.variant);
    const unitPriceCents = row.variant.priceCents;
    let problem: CartLine["problem"] = null;
    if (offer.state === "unavailable") problem = "unavailable";
    else if (offer.free !== null && item.quantity > offer.free) problem = "short";
    lines.push({
      variantId: row.variant.id,
      sku: row.variant.sku,
      productName: row.product.name,
      productSlug: row.product.slug,
      volumeMl: row.variant.volumeMl,
      quantity: item.quantity,
      unitPriceCents,
      lineCents: unitPriceCents === null ? null : unitPriceCents * item.quantity,
      weightG: row.variant.weightG,
      offer,
      picture: row.product.photoId ? (pictures.get(row.product.photoId) ?? null) : null,
      problem,
    });
  }
  const knownSubtotalCents = lines.reduce((total, line) => total + (line.lineCents ?? 0), 0);
  const pendingLines = lines.filter((line) => line.offer.state === "quote").length;
  const weights = lines.map((line) => (line.weightG === null ? null : line.weightG * line.quantity));
  const weightG = weights.includes(null) ? null : weights.reduce<number>((total, weight) => total + (weight ?? 0), 0);
  return { lines, knownSubtotalCents, pendingLines, weightG, orderable: lines.length > 0 && lines.every((line) => line.problem === null) };
}

/* ---------- Search ---------- */

/** Lowercase without accents, so "jatoba" finds "Jatobá". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export type CatalogFilters = {
  query: string;
  partner: string;
  wood: string;
  line: string;
  volume: number | null;
  pricedOnly: boolean;
  availableOnly: boolean;
  sort: "relevance" | "name" | "price-asc" | "price-desc" | "volume";
};

export function readFilters(url: URL): CatalogFilters {
  const params = url.searchParams;
  const sorts = ["relevance", "name", "price-asc", "price-desc", "volume"] as const;
  const sort = sorts.find((value) => value === params.get("ordem")) ?? "relevance";
  const volume = Number.parseInt(params.get("volume") ?? "", 10);
  return {
    query: (params.get("q") ?? "").trim().slice(0, 80),
    partner: (params.get("parceiro") ?? "").slice(0, 80),
    wood: (params.get("madeira") ?? "").slice(0, 80),
    line: (params.get("linha") ?? "").slice(0, 80),
    volume: Number.isFinite(volume) && volume > 0 ? volume : null,
    pricedOnly: params.get("preco") === "confirmado",
    availableOnly: params.get("disponivel") === "1",
    sort,
  };
}

/** Lowest confirmed price of a product, for sorting and "a partir de". */
export function lowestPrice(product: Product): number | null {
  const prices = product.variants.flatMap((variant) =>
    variant.priceCents !== null && offerOf(product, variant).state !== "unavailable" ? [variant.priceCents] : [],
  );
  return prices.length > 0 ? Math.min(...prices) : null;
}

export const WITHOUT_WOOD = "Sem madeira";

export function woodOf(product: Pick<Product, "wood">): string {
  return product.wood ?? WITHOUT_WOOD;
}

/** Products that match, each keeping only its matching volumes, so price order and the card follow the filter. */
export function filterCatalog(products: Product[], filters: CatalogFilters): Product[] {
  const words = fold(filters.query).split(/\s+/).filter(Boolean);
  const matches = products.flatMap((product) => {
    const haystack = fold(
      [product.name, product.line, woodOf(product), product.partnerName, product.description, ...product.aroma, ...product.flavor, ...product.pairing].join(
        " ",
      ),
    );
    if (!words.every((word) => haystack.includes(word))) return [];
    if (filters.partner && product.partnerSlug !== filters.partner) return [];
    if (filters.wood && woodOf(product) !== filters.wood) return [];
    if (filters.line && product.line !== filters.line) return [];
    const variants = product.variants.filter((variant) => {
      if (filters.volume !== null && variant.volumeMl !== filters.volume) return false;
      if (filters.pricedOnly && variant.priceCents === null) return false;
      if (filters.availableOnly && offerOf(product, variant).state === "unavailable") return false;
      return true;
    });
    return variants.length > 0 ? [{ ...product, variants }] : [];
  });
  const byName = (a: Product, b: Product) => a.name.localeCompare(b.name, "pt-BR");
  const price = (product: Product) => lowestPrice(product);
  switch (filters.sort) {
    case "name":
      return matches.toSorted(byName);
    case "volume":
      return matches.toSorted((a, b) => Math.max(...b.variants.map((v) => v.volumeMl)) - Math.max(...a.variants.map((v) => v.volumeMl)));
    case "price-asc":
    case "price-desc": {
      const direction = filters.sort === "price-asc" ? 1 : -1;
      // Products without a confirmed price go last either way.
      return matches.toSorted((a, b) => {
        const left = price(a);
        const right = price(b);
        if (left === null || right === null) return (left === null ? 1 : 0) - (right === null ? 1 : 0);
        return (left - right) * direction;
      });
    }
    default:
      return matches;
  }
}

/** Products that share sensory notes, wood or line with `product`, each with the reason shown to the visitor. */
export function similarProducts(product: Product, catalog: Product[], limit = 3): { product: Product; reason: string }[] {
  const notes = new Set([...product.aroma, ...product.flavor]);
  const pairing = new Set(product.pairing);
  return catalog
    .filter((other) => other.id !== product.id)
    .map((other) => {
      const sharedNotes = [...other.aroma, ...other.flavor].filter((note) => notes.has(note));
      const sharedPairing = other.pairing.filter((item) => pairing.has(item));
      const sameWood = product.wood !== null && other.wood === product.wood;
      const score = sharedNotes.length * 2 + sharedPairing.length + (sameWood ? 2 : 0) + (other.line === product.line ? 1 : 0);
      const reasons = [
        sharedNotes.length > 0 ? `também tem ${sharedNotes.slice(0, 2).join(" e ")}` : "",
        sameWood ? `também descansa em ${other.wood?.toLowerCase()}` : "",
        sharedPairing.length > 0 ? `também acompanha ${sharedPairing.slice(0, 2).join(" e ")}` : "",
      ].filter(Boolean);
      return { product: other, score, reason: reasons.join("; ") };
    })
    .filter((entry) => entry.score > 0 && entry.reason)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ product: other, reason }) => ({ product: other, reason: reason.charAt(0).toUpperCase() + reason.slice(1) }));
}
