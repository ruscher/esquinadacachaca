import type { AstroCookies } from "astro";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, test } from "vitest";
import { db } from "../../src/db";
import { partners, stockMovements, storeCarts, storeOrders, storeProducts, storeVariants, users } from "../../src/db/schema";
import { AGE_COOKIE, hasAdultStatement, recordAdultStatement, safeReturn } from "../../src/lib/age-gate";
import { sha256 } from "../../src/lib/crypto";
import { brasiliaDate } from "../../src/lib/format";
import { summarize } from "../../src/lib/store";
import {
  adultOn,
  buildReview,
  changeStatus,
  expireQuotes,
  markAgeChecked,
  orderForVisitor,
  type RequestInput,
  requestSchema,
  storeHousekeeping,
  submitRequest,
  TransitionRefused,
} from "../../src/lib/store-orders";
import { approvePartnerPrices, StockRefused } from "../../src/lib/store-stock";

const ORIGIN = new URL("http://localhost:4321");
const created = { products: [] as string[], variants: [] as string[], orders: [] as string[] };

afterAll(async () => {
  // The catalog suite counts the seeded rows, so this suite leaves none of its own.
  if (created.orders.length) {
    await db.delete(stockMovements).where(inArray(stockMovements.orderId, created.orders));
    await db.delete(storeOrders).where(inArray(storeOrders.id, created.orders));
  }
  if (created.variants.length) {
    await db.delete(stockMovements).where(inArray(stockMovements.variantId, created.variants));
    await db.delete(storeVariants).where(inArray(storeVariants.id, created.variants));
  }
  if (created.products.length) await db.delete(storeProducts).where(inArray(storeProducts.id, created.products));
});

/** A bottle of its own per test, so tests never share stock. */
async function bottle(values: { priceCents: number | null; onHand: number | null }) {
  const [partner] = await db.select({ id: partners.id }).from(partners).where(eq(partners.slug, "cachaca-remedin"));
  if (!partner) throw new Error("the seed must link the Remedin partner");
  const key = crypto.randomUUID().slice(0, 8);
  const [product] = await db
    .insert(storeProducts)
    .values({
      partnerId: partner.id,
      externalId: `teste-${key}`,
      slug: `teste-${key}`,
      name: `Teste ${key}`,
      line: "Teste",
      description: "Garrafa criada pelo teste.",
    })
    .returning({ id: storeProducts.id });
  if (!product) throw new Error("product insert failed");
  const [variant] = await db
    .insert(storeVariants)
    .values({ productId: product.id, sku: `TST-${key}`.toUpperCase(), volumeMl: 700, ...values })
    .returning();
  if (!variant) throw new Error("variant insert failed");
  created.products.push(product.id);
  created.variants.push(variant.id);
  return variant;
}

function input(fingerprint: string, overrides: Partial<RequestInput> = {}): RequestInput {
  return {
    attempt: crypto.randomUUID(),
    fingerprint,
    fulfillment: "pickup",
    name: "Pessoa de Teste",
    cpf: "52998224725",
    birthDate: "1990-05-20",
    email: "",
    phone: "61999990000",
    postalCode: "",
    street: "",
    number: "",
    complement: "",
    district: "",
    city: "",
    region: "",
    note: "",
    terms: "on",
    adult: "on",
    ...overrides,
  };
}

/** A new pickup order; by default the team already checked the customer's age, so it can be quoted. */
async function submitted(items: { variantId: string; quantity: number }[], ageChecked = true) {
  const review = await buildReview(items, "pickup", null);
  const result = await submitRequest(input(review.fingerprint), items);
  if (result.kind !== "created") throw new Error(`expected a new order, got ${result.kind}`);
  created.orders.push(result.orderId);
  if (ageChecked) await db.update(storeOrders).set({ ageCheckedAt: new Date() }).where(eq(storeOrders.id, result.orderId));
  return result;
}

const quote = (reserve: boolean) => ({
  goodsCents: 5000,
  shippingCents: null,
  note: "Orçamento do teste.",
  validUntil: new Date(Date.now() + 86_400_000),
  reserve,
});
const variantRow = async (id: string) => db.query.storeVariants.findFirst({ where: eq(storeVariants.id, id) });

describe("store requests", () => {
  test("an unpriced item leaves a known subtotal and no total, and no charge", async () => {
    const priced = await bottle({ priceCents: 2000, onHand: 5 });
    const unpriced = await bottle({ priceCents: null, onHand: null });
    const items = [
      { variantId: priced.id, quantity: 2 },
      { variantId: unpriced.id, quantity: 1 },
    ];
    const { orderId } = await submitted(items);
    const order = await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) });
    expect(order).toMatchObject({ knownSubtotalCents: 4000, pendingItems: 1, totalCents: null, shippingCents: 0, paymentStatus: "not_started" });
  });

  test("the same attempt sent twice, even at once, makes one order", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    const items = [{ variantId: variant.id, quantity: 1 }];
    const review = await buildReview(items, "pickup", null);
    const same = input(review.fingerprint);
    const results = await Promise.all([1, 2, 3].map(() => submitRequest(same, items)));
    const codes = new Set(results.map((result) => ("code" in result ? result.code : null)));
    expect(codes.size).toBe(1);
    expect(results.filter((result) => result.kind === "created")).toHaveLength(1);
    const rows = await db
      .select()
      .from(storeOrders)
      .where(eq(storeOrders.attemptKey, sha256(same.attempt)));
    expect(rows).toHaveLength(1);
    created.orders.push(...rows.map((row) => row.id));
  });

  test("a price change during review, or a forged review, asks for a new review", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    const items = [{ variantId: variant.id, quantity: 1 }];
    const review = await buildReview(items, "pickup", null);
    await db.update(storeVariants).set({ priceCents: 1700 }).where(eq(storeVariants.id, variant.id));
    expect((await submitRequest(input(review.fingerprint), items)).kind).toBe("changed");
    expect((await submitRequest(input("0".repeat(64)), items)).kind).toBe("changed");
  });

  test("an item taken off sale cannot be sent", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    await db.update(storeVariants).set({ sellable: false }).where(eq(storeVariants.id, variant.id));
    const items = [{ variantId: variant.id, quantity: 1 }];
    const review = await buildReview(items, "pickup", null);
    expect(review.summary.orderable).toBe(false);
    expect((await submitRequest(input(review.fingerprint), items)).kind).toBe("blocked");
  });

  test("a hidden partner's bottles cannot be ordered from an old cart", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    const items = [{ variantId: variant.id, quantity: 1 }];
    await db.update(partners).set({ published: false }).where(eq(partners.slug, "cachaca-remedin"));
    try {
      expect((await summarize(items)).orderable).toBe(false);
    } finally {
      await db.update(partners).set({ published: true }).where(eq(partners.slug, "cachaca-remedin"));
    }
    expect((await summarize(items)).orderable).toBe(true);
  });

  test("a CEP left in the form does not change a pickup review", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    const items = [{ variantId: variant.id, quantity: 1 }];
    const withCep = await buildReview(items, "pickup", "70000000");
    expect(withCep.fingerprint).toBe((await buildReview(items, "pickup", null)).fingerprint);
  });

  test("an unavailable line leaves no total", async () => {
    const priced = await bottle({ priceCents: 2000, onHand: 5 });
    const stopped = await bottle({ priceCents: null, onHand: null });
    await db.update(storeVariants).set({ sellable: false }).where(eq(storeVariants.id, stopped.id));
    const review = await buildReview(
      [
        { variantId: priced.id, quantity: 1 },
        { variantId: stopped.id, quantity: 1 },
      ],
      "pickup",
      null,
    );
    expect(review.summary.pendingLines).toBe(0);
    expect(review.totalCents).toBeNull();
  });

  test("only the private token opens an order", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    const { code, token } = await submitted([{ variantId: variant.id, quantity: 1 }]);
    expect(await orderForVisitor(code, token)).not.toBeNull();
    expect(await orderForVisitor(code, `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`)).toBeNull();
    expect(await orderForVisitor(code, "")).toBeNull();
  });
});

describe("prices", () => {
  test("approving refuses a store price changed since the preview", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 3 });
    await db.update(storeVariants).set({ partnerPriceCents: 1800 }).where(eq(storeVariants.id, variant.id));
    const shown = new Map([[variant.id, { partnerCents: 1800, currentCents: 1500 }]]);
    await db.update(storeVariants).set({ priceCents: 1600 }).where(eq(storeVariants.id, variant.id));
    await expect(approvePartnerPrices(shown)).rejects.toBeInstanceOf(StockRefused);
    expect((await variantRow(variant.id))?.priceCents).toBe(1600);
    shown.set(variant.id, { partnerCents: 1800, currentCents: 1600 });
    await approvePartnerPrices(shown);
    expect((await variantRow(variant.id))?.priceCents).toBe(1800);
  });
});

describe("reservations", () => {
  test("two quotes for the last bottle reserve it once", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 1 });
    const first = await submitted([{ variantId: variant.id, quantity: 1 }]);
    const second = await submitted([{ variantId: variant.id, quantity: 1 }]);
    const results = await Promise.allSettled([first, second].map((order) => changeStatus(order.orderId, "quoted", { quote: quote(true) })));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result) => result.status === "rejected");
    expect(refused?.status === "rejected" && refused.reason).toBeInstanceOf(TransitionRefused);
    expect(await variantRow(variant.id)).toMatchObject({ onHand: 1, reserved: 1 });
  });

  test("cancelling gives the reservation back once", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 4 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 3 }]);
    await changeStatus(orderId, "quoted", { quote: quote(true) });
    expect((await variantRow(variant.id))?.reserved).toBe(3);
    await Promise.allSettled([changeStatus(orderId, "cancelled", {}), changeStatus(orderId, "cancelled", {})]);
    await expect(changeStatus(orderId, "expired", {})).rejects.toBeInstanceOf(TransitionRefused);
    expect(await variantRow(variant.id)).toMatchObject({ onHand: 4, reserved: 0 });
    const [ledger] = await db
      .select({ held: sql<number>`sum(${stockMovements.reservedDelta})::int` })
      .from(stockMovements)
      .where(eq(stockMovements.orderId, orderId));
    expect(ledger?.held).toBe(0);
  });

  test("a quote renewed after the expiry sweep read it is not expired", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 2 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 1 }]);
    await changeStatus(orderId, "quoted", { quote: quote(true) });
    await expect(changeStatus(orderId, "expired", {})).rejects.toBeInstanceOf(TransitionRefused);
    expect(await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) })).toMatchObject({ status: "quoted" });
    expect((await variantRow(variant.id))?.reserved).toBe(1);
  });

  test("an accepted quote still ends at its validity and frees its bottles", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 2 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 2 }]);
    await changeStatus(orderId, "quoted", { quote: quote(true) });
    const shown = async () => (await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) }))?.quotedAt?.getTime() ?? 0;
    const firstQuote = await shown();
    await changeStatus(orderId, "accepted", { quotedAt: firstQuote });
    // The team can renew an accepted quote; the customer then answers again.
    await changeStatus(orderId, "quoted", { quote: quote(true) });
    expect(await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) })).toMatchObject({ status: "quoted", acceptedAt: null });
    expect((await variantRow(variant.id))?.reserved).toBe(2);
    // A confirmation of the quote shown before the renewal is refused.
    await expect(changeStatus(orderId, "accepted", { quotedAt: firstQuote })).rejects.toBeInstanceOf(TransitionRefused);
    await changeStatus(orderId, "accepted", { quotedAt: await shown() });
    await db
      .update(storeOrders)
      .set({ quoteValidUntil: new Date(Date.now() - 1000) })
      .where(eq(storeOrders.id, orderId));
    await expireQuotes();
    expect((await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) }))?.status).toBe("expired");
    expect((await variantRow(variant.id))?.reserved).toBe(0);
  });

  test("an overdue quote expires, frees its bottles and can no longer be accepted", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 2 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 2 }]);
    await changeStatus(orderId, "quoted", { quote: quote(true) });
    await db
      .update(storeOrders)
      .set({ quoteValidUntil: new Date(Date.now() - 1000) })
      .where(eq(storeOrders.id, orderId));
    await expireQuotes();
    await expect(changeStatus(orderId, "accepted", {})).rejects.toBeInstanceOf(TransitionRefused);
    expect((await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) }))?.status).toBe("expired");
    expect((await variantRow(variant.id))?.reserved).toBe(0);
  });
});

/** A cookie jar with the calls the age statement makes; Astro does not export its own. */
function cookieJar(): AstroCookies {
  const values = new Map<string, string>();
  return {
    get: (name: string) => (values.has(name) ? { value: values.get(name) } : undefined),
    set: (name: string, value: string) => values.set(name, value),
  } as unknown as AstroCookies;
}

describe("age", () => {
  // Expected values from the Civil Code rule (art. 132 §3): a 29 February birthday counts from 1 March in other years.
  test.each([
    ["2008-12-18", "2026-12-18", true],
    ["2008-12-19", "2026-12-18", false],
    ["2008-02-29", "2026-02-28", false],
    ["2008-02-29", "2026-03-01", true],
    ["1990-05-20", "2026-12-18", true],
  ])("born %s is adult on %s: %s", (birth, today, adult) => {
    expect(adultOn(birth, today)).toBe(adult);
  });

  test.each([
    ["a minor", { birthDate: brasiliaDate(1).replace(/^\d{4}/, (year) => String(Number(year) - 18)) }, "birthDate"],
    ["an impossible date", { birthDate: "1990-02-30" }, "birthDate"],
    ["a date before 1900", { birthDate: "1899-12-31" }, "birthDate"],
    ["a wrong CPF check digit", { cpf: "529.982.247-24" }, "cpf"],
    ["a CPF of repeated digits", { cpf: "111.111.111-11" }, "cpf"],
    ["a CPF with extra digits", { cpf: "529.982.247-2599" }, "cpf"],
  ])("a request from %s is refused", (_, overrides, field) => {
    const parsed = requestSchema.safeParse({ ...input("0".repeat(64)), ...overrides });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path[0])).toContain(field);
  });

  test("a formatted CPF is kept as digits", () => {
    expect(requestSchema.parse({ ...input("0".repeat(64)), cpf: "529.982.247-25" }).cpf).toBe("52998224725");
  });

  test("no quote goes out before the team checks the CPF, and the check is recorded once", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 2 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 1 }], false);
    await expect(changeStatus(orderId, "quoted", { quote: quote(false) })).rejects.toBeInstanceOf(TransitionRefused);
    const [member] = await db
      .insert(users)
      .values({ email: `idade-${crypto.randomUUID()}@example.com`, name: "Conferente", role: "operacional", passwordHash: "scrypt$1$1$1$x$y" })
      .returning({ id: users.id });
    if (!member) throw new Error("user insert failed");
    try {
      await markAgeChecked(orderId, member.id);
      await expect(markAgeChecked(orderId, member.id)).rejects.toBeInstanceOf(TransitionRefused);
      await changeStatus(orderId, "quoted", { quote: quote(false) });
      expect(await db.query.storeOrders.findFirst({ where: eq(storeOrders.id, orderId) })).toMatchObject({ status: "quoted", ageCheckedBy: member.id });
    } finally {
      await db.delete(users).where(eq(users.id, member.id));
    }
  });

  test("the database refuses a quoted order nobody age-checked", async () => {
    const variant = await bottle({ priceCents: 1500, onHand: 2 });
    const { orderId } = await submitted([{ variantId: variant.id, quantity: 1 }], false);
    await expect(db.update(storeOrders).set({ status: "quoted" }).where(eq(storeOrders.id, orderId))).rejects.toThrow();
  });

  test("only the statement cookie opens the store pages", () => {
    const cookies = cookieJar();
    expect(hasAdultStatement(cookies)).toBe(false);
    cookies.set(AGE_COOKIE, "1");
    expect(hasAdultStatement(cookies)).toBe(false);
    recordAdultStatement(cookies, false);
    expect(hasAdultStatement(cookies)).toBe(true);
  });

  test.each([
    ["/loja/produto/remedin-prata?volume=50", "/loja/produto/remedin-prata?volume=50"],
    ["/loja?madeira=amburana#lista", "/loja?madeira=amburana#lista"],
    ["/loja", "/loja"],
    ["/loja/../admin", "/loja"],
    ["/loja/%2e%2e/admin", "/loja"],
    ["/loja/idade", "/loja"],
    ["/lojaX", "/loja"],
    ["//evil.example/loja", "/loja"],
    ["https://evil.example/loja", "/loja"],
    ["/loja\\..\\admin", "/loja"],
    ["", "/loja"],
  ])("returning to %s lands on %s", (value, expected) => {
    expect(safeReturn(value)).toBe(expected);
  });
});

describe("housekeeping", () => {
  test("drops carts nothing can read anymore, and keeps live ones", async () => {
    const day = 86_400_000;
    const now = Date.now();
    const ids = {
      staleCart: `stale-${crypto.randomUUID()}`,
      liveCart: `live-${crypto.randomUUID()}`,
    };
    await db.insert(storeCarts).values([
      { id: ids.staleCart, items: [], updatedAt: new Date(now - 31 * day) },
      { id: ids.liveCart, items: [], updatedAt: new Date(now - 29 * day) },
    ]);
    await storeHousekeeping(ORIGIN.origin);
    const carts = await db
      .select({ id: storeCarts.id })
      .from(storeCarts)
      .where(inArray(storeCarts.id, [ids.staleCart, ids.liveCart]));
    expect(carts.map((row) => row.id)).toEqual([ids.liveCart]);
    await db.delete(storeCarts).where(eq(storeCarts.id, ids.liveCart));
  });
});
