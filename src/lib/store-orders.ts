import { SESSION_SECRET, STORE_ORDERS_EMAIL } from "astro:env/server";
import { createHmac, randomInt } from "node:crypto";
import type { AstroCookies } from "astro";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Transaction } from "../db";
import { pages, partners, shippingRates, stockMovements, storeOrderEvents, storeOrderItems, storeOrders, storeProducts, storeVariants } from "../db/schema";
import { safeEqual, sha256 } from "./crypto";
import { brasiliaDate, formatMoney } from "./format";
import { mailConfigured, trySendMailWithin } from "./mail";
import { getSetting } from "./settings";
import { type CartSummary, purgeStaleCarts, summarize } from "./store";
import { validCpf } from "./tax-id";

/**
 * Store requests. The store takes no payment: a request is a priced list the team confirms by hand: nothing is charged, reserved or shipped
 * when it is sent. Totals are recomputed here; the browser only says what it saw,
 * as a fingerprint, so any change between review and submission asks for a new review.
 */

export type OrderStatus = (typeof storeOrders.$inferSelect)["status"];
export const OPEN_STATUSES: OrderStatus[] = ["received", "reviewing", "awaiting_info", "quoted"];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  received: "Pedido recebido · aguardando análise",
  reviewing: "Em análise pela equipe",
  awaiting_info: "Aguardando informações suas",
  quoted: "Orçamento enviado",
  accepted: "Interesse confirmado",
  cancelled: "Cancelado",
  expired: "Expirado",
};

/* ---------- Shipping ---------- */

export type ShippingQuote =
  | { kind: "pickup" }
  | { kind: "rate"; label: string; priceCents: number; businessDays: number }
  | { kind: "manual"; reason: "weight" | "no-rate" }
  | { kind: "blocked" };

export function normalizePostalCode(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return /^\d{8}$/.test(digits) ? digits : null;
}

/**
 * The store's own table: the cheapest active rate whose postal range covers the
 * destination and whose ceiling covers the weight. A blocked range refuses delivery.
 * Without a known weight or a matching rate the team quotes the freight by hand.
 */
export async function quoteShipping(postalCode: string, weightG: number | null): Promise<ShippingQuote> {
  const covering = await db
    .select()
    .from(shippingRates)
    .where(and(eq(shippingRates.active, true), lte(shippingRates.postalFrom, postalCode), gte(shippingRates.postalTo, postalCode)))
    .orderBy(asc(shippingRates.priceCents));
  if (covering.some((rate) => rate.blocked)) return { kind: "blocked" };
  if (weightG === null) return { kind: "manual", reason: "weight" };
  const rate = covering.find((candidate) => candidate.maxWeightG >= weightG);
  if (!rate) return { kind: "manual", reason: "no-rate" };
  return { kind: "rate", label: rate.label, priceCents: rate.priceCents, businessDays: rate.businessDays };
}

/* ---------- Review ---------- */

export type Review = {
  summary: CartSummary;
  shipping: ShippingQuote;
  /** Present only when every price and the freight are known. */
  totalCents: number | null;
  fingerprint: string;
};

export async function buildReview(items: Parameters<typeof summarize>[0], fulfillment: "pickup" | "delivery", postalCode: string | null): Promise<Review> {
  const summary = await summarize(items);
  let shipping: ShippingQuote = { kind: "pickup" };
  if (fulfillment === "delivery") shipping = postalCode ? await quoteShipping(postalCode, summary.weightG) : { kind: "manual", reason: "no-rate" };
  const shippingCents = shipping.kind === "rate" ? shipping.priceCents : shipping.kind === "pickup" ? 0 : null;
  // An unavailable line is neither pending nor priced, so the total also needs an orderable cart.
  const totalCents = summary.orderable && summary.pendingLines === 0 && shippingCents !== null ? summary.knownSubtotalCents + shippingCents : null;
  const seen = {
    lines: summary.lines.map((line) => [line.sku, line.quantity, line.unitPriceCents, line.offer.state, line.problem]),
    fulfillment,
    // A pickup keeps no destination, so a CEP left in the form does not change what was reviewed.
    postalCode: fulfillment === "delivery" ? postalCode : null,
    shipping,
  };
  return { summary, shipping, totalCents, fingerprint: sha256(JSON.stringify(seen)) };
}

/* ---------- Submission ---------- */

const digits = (value: string) => value.replace(/\D/g, "");

/** Whether a real calendar date (YYYY-MM-DD) is at least 18 years before `today`; a 29 February birthday counts from 1 March. */
export function adultOn(birthDate: string, today: string): boolean {
  const [year, month, day] = today.split("-");
  return birthDate <= `${Number(year) - 18}-${month}-${day}`;
}

const calendarDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= "1900-01-01";
};

export const requestSchema = z
  .object({
    attempt: z.string().regex(/^[\w-]{20,64}$/),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    fulfillment: z.enum(["pickup", "delivery"]),
    name: z.string().trim().min(5, "Informe seu nome completo.").max(120),
    cpf: z.string().transform(digits).refine(validCpf, "Informe um CPF válido."),
    birthDate: z.string().refine(calendarDate, "Informe a data de nascimento."),
    email: z.union([z.email("Informe um e-mail válido.").trim().toLowerCase().max(254), z.literal("")]),
    phone: z
      .string()
      .transform(digits)
      .pipe(z.union([z.string().regex(/^\d{10,11}$/, "Informe o telefone com DDD."), z.literal("")])),
    postalCode: z.string().max(12).default(""),
    street: z.string().trim().max(160).default(""),
    number: z.string().trim().max(20).default(""),
    complement: z.string().trim().max(80).default(""),
    district: z.string().trim().max(80).default(""),
    city: z.string().trim().max(80).default(""),
    region: z.string().trim().toUpperCase().max(2).default(""),
    note: z.string().trim().max(500).default(""),
    terms: z.literal("on", { error: "Confirme que leu as condições da solicitação." }),
    adult: z.literal("on", { error: "Confirme que a retirada ou o recebimento será feito por maior de 18 anos com documento." }),
    marketing: z.literal("on").optional(),
  })
  .superRefine((value, context) => {
    if (calendarDate(value.birthDate) && !adultOn(value.birthDate, brasiliaDate()))
      context.addIssue({ code: "custom", path: ["birthDate"], message: "A loja atende somente maiores de 18 anos." });
    if (!value.email && !value.phone) context.addIssue({ code: "custom", path: ["email"], message: "Informe um e-mail ou um telefone para retorno." });
    if (value.fulfillment === "delivery") {
      if (!normalizePostalCode(value.postalCode)) context.addIssue({ code: "custom", path: ["postalCode"], message: "Informe um CEP com 8 dígitos." });
      for (const field of ["street", "number", "district", "city"] as const) {
        if (value[field].length < 1) context.addIssue({ code: "custom", path: [field], message: "Campo obrigatório para entrega." });
      }
      if (!/^[A-Z]{2}$/.test(value.region)) context.addIssue({ code: "custom", path: ["region"], message: "Informe a UF." });
    }
  });
export type RequestInput = z.infer<typeof requestSchema>;

/** The private link token of an attempt; only the browser that loaded the review knows the attempt. */
function accessToken(attempt: string): string {
  return createHmac("sha256", SESSION_SECRET).update(`store-order-access:${attempt}`).digest("base64url");
}

function orderCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return `LJ-${Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;
}

async function termsVersion(): Promise<string> {
  const page = await db.query.pages.findFirst({ where: eq(pages.slug, "termos"), columns: { updatedAt: true } });
  if (!page) throw new Error("The terms page is missing");
  return page.updatedAt.toISOString();
}

export type SubmitResult =
  | { kind: "created"; code: string; token: string; orderId: string }
  | { kind: "repeated"; code: string; token: string }
  | { kind: "changed"; review: Review }
  | { kind: "blocked"; review: Review };

/**
 * Records a request exactly once per attempt. A double tap, a timeout followed by a
 * resend or a second tab with the same review all land on the first order.
 */
export async function submitRequest(input: RequestInput, items: Parameters<typeof summarize>[0]): Promise<SubmitResult> {
  const attemptHash = sha256(input.attempt);
  const token = accessToken(input.attempt);
  const previous = await db.query.storeOrders.findFirst({ where: eq(storeOrders.attemptKey, attemptHash), columns: { code: true } });
  if (previous) return { kind: "repeated", code: previous.code, token };

  const postalCode = input.fulfillment === "delivery" ? normalizePostalCode(input.postalCode) : null;
  const review = await buildReview(items, input.fulfillment, postalCode);
  if (!safeEqual(review.fingerprint, input.fingerprint)) return { kind: "changed", review };
  if (!review.summary.orderable || review.shipping.kind === "blocked") return { kind: "blocked", review };

  const version = await termsVersion();
  const shippingCents = review.shipping.kind === "rate" ? review.shipping.priceCents : review.shipping.kind === "pickup" ? 0 : null;
  const code = orderCode();
  const created = await db.transaction(async (tx) => {
    const [order] = await tx
      .insert(storeOrders)
      .values({
        code,
        attemptKey: attemptHash,
        accessTokenHash: sha256(token),
        fulfillment: input.fulfillment,
        contactName: input.name,
        contactEmail: input.email || null,
        contactPhone: input.phone || null,
        postalCode,
        address:
          input.fulfillment === "delivery"
            ? { street: input.street, number: input.number, complement: input.complement, district: input.district, city: input.city, region: input.region }
            : null,
        note: input.note || null,
        knownSubtotalCents: review.summary.knownSubtotalCents,
        pendingItems: review.summary.pendingLines,
        shippingCents,
        shippingDays: review.shipping.kind === "rate" ? review.shipping.businessDays : null,
        totalCents: review.totalCents,
        termsVersion: version,
        termsAcceptedAt: new Date(),
        customerCpf: input.cpf,
        customerBirthDate: input.birthDate,
        marketingConsent: input.marketing === "on",
      })
      .onConflictDoNothing({ target: storeOrders.attemptKey })
      .returning({ id: storeOrders.id });
    // A concurrent submission of the same attempt won the insert.
    if (!order) return null;
    await tx.insert(storeOrderItems).values(
      review.summary.lines.map((line) => ({
        orderId: order.id,
        variantId: line.variantId,
        sku: line.sku,
        productName: line.productName,
        volumeMl: line.volumeMl,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
      })),
    );
    await tx.insert(storeOrderEvents).values({ orderId: order.id, status: "received", note: null });
    return order.id;
  });
  if (!created) {
    const winner = await db.query.storeOrders.findFirst({ where: eq(storeOrders.attemptKey, attemptHash), columns: { code: true } });
    if (!winner) throw new Error("Order attempt vanished after a conflict");
    return { kind: "repeated", code: winner.code, token };
  }
  return { kind: "created", code, token, orderId: created };
}

/* ---------- Customer access ---------- */

/** Keeps the visitor's access token in a cookie scoped to the order page, so links can drop it from the URL. */
export function rememberOrderLink(cookies: AstroCookies, code: string, token: string, secure: boolean): void {
  cookies.set(`loja_pedido_${code}`, token, { path: `/loja/pedido/${code}`, httpOnly: true, secure, sameSite: "lax", maxAge: 180 * 86_400 });
}

export async function orderForVisitor(code: string, token: string) {
  if (!/^LJ-[A-Z0-9]{8}$/.test(code) || token.length < 20 || token.length > 100) return null;
  const found = await db.query.storeOrders.findFirst({ where: eq(storeOrders.code, code), columns: { accessTokenHash: true } });
  if (!found || !safeEqual(found.accessTokenHash, sha256(token))) return null;
  await expireQuotes();
  const order = await db.query.storeOrders.findFirst({ where: eq(storeOrders.code, code) });
  if (!order) return null;
  const [items, events] = await Promise.all([
    db.select().from(storeOrderItems).where(eq(storeOrderItems.orderId, order.id)),
    db.select().from(storeOrderEvents).where(eq(storeOrderEvents.orderId, order.id)).orderBy(asc(storeOrderEvents.createdAt)),
  ]);
  return { order, items, events };
}

/* ---------- Status changes ---------- */

export class TransitionRefused extends Error {}

const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
  received: ["reviewing", "awaiting_info", "quoted", "cancelled"],
  reviewing: ["awaiting_info", "quoted", "cancelled"],
  awaiting_info: ["reviewing", "quoted", "cancelled"],
  quoted: ["quoted", "accepted", "cancelled", "expired"],
  // Accepting is not buying: the quote, and any reservation, ends at its validity unless the team renews it.
  accepted: ["quoted", "cancelled", "expired"],
  cancelled: [],
  expired: [],
};

type Quote = { goodsCents: number; shippingCents: number | null; note: string; validUntil: Date; reserve: boolean };

/**
 * Moves an order to `next` under a row lock, so two people (or a person and the
 * expiry) never both act on the same state. Cancelling or expiring releases the
 * order's stock reservations once.
 */
export async function changeStatus(
  orderId: string,
  next: OrderStatus,
  options: { note?: string | null; userId?: string | null; quote?: Quote; quotedAt?: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [order] = await tx.select().from(storeOrders).where(eq(storeOrders.id, orderId)).for("update");
    if (!order) throw new TransitionRefused("Pedido não encontrado.");
    if (!ALLOWED[order.status].includes(next))
      throw new TransitionRefused(`Um pedido "${STATUS_LABEL[order.status]}" não pode passar para "${STATUS_LABEL[next]}".`);
    const now = new Date();
    // The expiry sweep reads without a lock; a quote renewed since then is not overdue anymore.
    if (next === "expired" && (!order.quoteValidUntil || order.quoteValidUntil >= now)) throw new TransitionRefused("O orçamento ainda está válido.");
    if (next === "quoted" || next === "cancelled" || next === "expired") await lockOrderVariants(tx, order.id);
    const changes: Partial<typeof storeOrders.$inferInsert> = { status: next };
    if (next === "quoted") {
      if (!order.ageCheckedAt) throw new TransitionRefused("Confira a maioridade pelo CPF antes de enviar o orçamento.");
      const quote = options.quote;
      if (!quote) throw new TransitionRefused("Informe o orçamento.");
      if (quote.validUntil <= now) throw new TransitionRefused("A validade do orçamento precisa estar no futuro.");
      if (order.fulfillment === "delivery" && quote.shippingCents === null) throw new TransitionRefused("Informe o frete do orçamento.");
      await releaseReservations(tx, order.id, options.userId ?? null);
      if (quote.reserve) await reserveForOrder(tx, order.id, options.userId ?? null);
      Object.assign(changes, {
        quoteCents: quote.goodsCents,
        quoteShippingCents: order.fulfillment === "pickup" ? 0 : quote.shippingCents,
        quoteNote: quote.note,
        quoteValidUntil: quote.validUntil,
        quotedAt: now,
        // A renewed quote needs the customer's answer again.
        acceptedAt: null,
      });
    }
    if (next === "accepted") {
      if (!order.quoteValidUntil || order.quoteValidUntil <= now) throw new TransitionRefused("O orçamento expirou.");
      // `quotedAt` is the quote the person saw; a quote replaced since then needs a new look.
      if (order.quotedAt?.getTime() !== options.quotedAt)
        throw new TransitionRefused("O orçamento foi atualizado. Confira os novos valores antes de confirmar.");
      changes.acceptedAt = now;
    }
    if (next === "cancelled" || next === "expired") {
      await releaseReservations(tx, order.id, options.userId ?? null);
      changes.closedAt = now;
    }
    await tx.update(storeOrders).set(changes).where(eq(storeOrders.id, order.id));
    await tx.insert(storeOrderEvents).values({ orderId: order.id, status: next, note: options.note ?? null, userId: options.userId ?? null });
  });
}

/**
 * Locks every SKU the order lists or still holds, in id order, before any release or
 * reservation, so two orders touching the same SKUs never wait on each other in a cycle.
 * "No key update" leaves the foreign-key checks of new order items free; every SKU lock
 * in the store uses this mode.
 */
async function lockOrderVariants(tx: Transaction, orderId: string): Promise<void> {
  const listed = tx.select({ id: storeOrderItems.variantId }).from(storeOrderItems).where(eq(storeOrderItems.orderId, orderId));
  const held = tx.select({ id: stockMovements.variantId }).from(stockMovements).where(eq(stockMovements.orderId, orderId));
  await tx
    .select({ id: storeVariants.id })
    .from(storeVariants)
    .where(or(inArray(storeVariants.id, listed), inArray(storeVariants.id, held)))
    .orderBy(asc(storeVariants.id))
    .for("no key update");
}

/** Reserves every counted item of an order; the caller already holds the SKU locks. */
async function reserveForOrder(tx: Transaction, orderId: string, userId: string | null): Promise<void> {
  const items = await tx.select().from(storeOrderItems).where(eq(storeOrderItems.orderId, orderId)).orderBy(asc(storeOrderItems.variantId));
  const variants = await tx
    .select()
    .from(storeVariants)
    .where(
      inArray(
        storeVariants.id,
        items.map((item) => item.variantId),
      ),
    )
    .orderBy(asc(storeVariants.id));
  const byId = new Map(variants.map((variant) => [variant.id, variant]));
  for (const item of items) {
    const variant = byId.get(item.variantId);
    if (!variant || variant.onHand === null) continue;
    if (variant.onHand - variant.reserved < item.quantity) throw new TransitionRefused(`Saldo insuficiente de ${item.sku} para reservar ${item.quantity}.`);
    await tx
      .update(storeVariants)
      .set({ reserved: sql`${storeVariants.reserved} + ${item.quantity}` })
      .where(eq(storeVariants.id, variant.id));
    await tx.insert(stockMovements).values({ variantId: variant.id, reason: "reserve", reservedDelta: item.quantity, orderId, userId });
  }
}

/** Gives back what the order still holds, computed from the ledger, so a second release finds nothing; the caller holds the SKU locks. */
async function releaseReservations(tx: Transaction, orderId: string, userId: string | null): Promise<void> {
  const held = await tx
    .select({ variantId: stockMovements.variantId, quantity: sql<number>`sum(${stockMovements.reservedDelta})::int` })
    .from(stockMovements)
    .where(eq(stockMovements.orderId, orderId))
    .groupBy(stockMovements.variantId)
    .orderBy(asc(stockMovements.variantId));
  for (const { variantId, quantity } of held) {
    if (quantity <= 0) continue;
    await tx
      .update(storeVariants)
      .set({ reserved: sql`${storeVariants.reserved} - ${quantity}` })
      .where(eq(storeVariants.id, variantId));
    await tx.insert(stockMovements).values({ variantId, reason: "release", reservedDelta: -quantity, orderId, userId });
  }
}

/** Expires quotes past their validity; runs before reads, so no timer is needed for correctness. */
export async function expireQuotes(now = new Date()): Promise<number> {
  const due = await db
    .select({ id: storeOrders.id })
    .from(storeOrders)
    .where(and(inArray(storeOrders.status, ["quoted", "accepted"]), lt(storeOrders.quoteValidUntil, now)));
  let expired = 0;
  for (const { id } of due) {
    try {
      await changeStatus(id, "expired", { note: "Validade do orçamento encerrada." });
      expired++;
    } catch (error) {
      // Another request moved it first (renewed, cancelled or expired it): nothing left to do here.
      if (!(error instanceof TransitionRefused)) throw error;
    }
  }
  return expired;
}

/** Records that a team member matched the order's CPF and birth date at the Receita Federal; the first check stands. */
export async function markAgeChecked(orderId: string, userId: string): Promise<void> {
  const [order] = await db
    .update(storeOrders)
    .set({ ageCheckedAt: new Date(), ageCheckedBy: userId })
    .where(and(eq(storeOrders.id, orderId), isNull(storeOrders.ageCheckedAt), inArray(storeOrders.status, OPEN_STATUSES)))
    .returning({ id: storeOrders.id });
  if (!order) throw new TransitionRefused("A maioridade deste pedido já foi conferida ou o pedido está encerrado.");
}

/* ---------- Notifications ---------- */

const NOTIFY_ATTEMPTS = 5;

/** Tells the team about a new request. Failures leave it for the cron retry; the request itself is already saved. */
export async function notifyTeam(orderId: string, origin: string): Promise<boolean> {
  if (!mailConfigured() || !STORE_ORDERS_EMAIL) return false;
  // Claiming the attempt in the same statement that checks it keeps two senders from both passing the check.
  const [order] = await db
    .update(storeOrders)
    .set({ notifyAttempts: sql`${storeOrders.notifyAttempts} + 1` })
    .where(and(eq(storeOrders.id, orderId), isNull(storeOrders.notifiedAt), lt(storeOrders.notifyAttempts, NOTIFY_ATTEMPTS)))
    .returning();
  if (!order) return false;
  const sent = await trySendMailWithin(
    {
      to: STORE_ORDERS_EMAIL,
      subject: `Nova solicitação da loja ${order.code}`,
      paragraphs: [
        `Chegou a solicitação ${order.code} (${order.fulfillment === "pickup" ? "retirada" : "entrega"}).`,
        order.pendingItems > 0 ? `${order.pendingItems} item(ns) aguardam preço ou saldo.` : `Subtotal conhecido: ${formatMoney(order.knownSubtotalCents)}.`,
        "Os dados de contato estão no painel. Nenhum valor foi cobrado.",
      ],
      action: { label: "Abrir no painel", url: new URL(`/admin/loja/pedidos/${order.id}`, origin).toString() },
    },
    4000,
    `Store request ${order.code} team notice`,
  );
  if (sent) await db.update(storeOrders).set({ notifiedAt: new Date() }).where(eq(storeOrders.id, order.id));
  return sent;
}

/** Cron: retries team notifications that failed, expires overdue quotes and drops data nothing can read anymore. */
export async function storeHousekeeping(origin: string): Promise<{ notified: number; expired: number; carts: number }> {
  const expired = await expireQuotes();
  const pending = await db
    .select({ id: storeOrders.id })
    .from(storeOrders)
    // The request itself sends the first notice; a minute of margin keeps the cron from sending it again meanwhile.
    .where(and(isNull(storeOrders.notifiedAt), lt(storeOrders.notifyAttempts, NOTIFY_ATTEMPTS), lt(storeOrders.createdAt, new Date(Date.now() - 60_000))))
    .limit(20);
  let notified = 0;
  for (const { id } of pending) if (await notifyTeam(id, origin)) notified++;
  return { notified, expired, carts: await purgeStaleCarts() };
}

export async function quoteValidityDays(): Promise<number> {
  return (await getSetting("store")).quoteValidityDays;
}

/* ---------- Team queue ---------- */

export type QueueFilters = {
  status: OrderStatus | "open" | null;
  from: string | null;
  to: string | null;
  partner: string | null;
  sku: string | null;
  search: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function readQueueFilters(params: URLSearchParams): QueueFilters {
  const status = params.get("situacao");
  const date = (key: string) => {
    const value = params.get(key) ?? "";
    return ISO_DATE.test(value) ? value : null;
  };
  return {
    status: status === "open" || (status !== null && Object.hasOwn(STATUS_LABEL, status)) ? (status as OrderStatus | "open") : null,
    from: date("de"),
    to: date("ate"),
    partner: params.get("parceiro")?.slice(0, 80) || null,
    sku: params.get("sku")?.trim().toUpperCase().slice(0, 40) || null,
    search: (params.get("q") ?? "").trim().slice(0, 80),
  };
}

/** Requests matching the team's filters, newest first. Dates are whole days in Brasília. */
export async function findStoreOrders(filters: QueueFilters, limit: number) {
  await expireQuotes();
  const conditions: SQL[] = [];
  if (filters.status === "open") conditions.push(inArray(storeOrders.status, OPEN_STATUSES));
  else if (filters.status) conditions.push(eq(storeOrders.status, filters.status));
  if (filters.from) conditions.push(gte(storeOrders.createdAt, new Date(`${filters.from}T00:00:00-03:00`)));
  if (filters.to) conditions.push(lt(storeOrders.createdAt, new Date(new Date(`${filters.to}T00:00:00-03:00`).getTime() + 86_400_000)));
  if (filters.sku)
    conditions.push(
      sql`exists (select 1 from ${storeOrderItems} where ${storeOrderItems.orderId} = ${storeOrders.id} and ${storeOrderItems.sku} = ${filters.sku})`,
    );
  if (filters.partner)
    conditions.push(
      sql`exists (select 1 from ${storeOrderItems} join ${storeVariants} on ${storeVariants.id} = ${storeOrderItems.variantId} join ${storeProducts} on ${storeProducts.id} = ${storeVariants.productId} join ${partners} on ${partners.id} = ${storeProducts.partnerId} where ${storeOrderItems.orderId} = ${storeOrders.id} and ${partners.slug} = ${filters.partner})`,
    );
  if (filters.search) {
    const pattern = `%${filters.search.replace(/[%_\\]/g, (char) => `\\${char}`)}%`;
    const match = or(
      ilike(storeOrders.code, pattern),
      ilike(storeOrders.contactName, pattern),
      ilike(storeOrders.contactEmail, pattern),
      ilike(storeOrders.contactPhone, pattern),
    );
    if (match) conditions.push(match);
  }
  return db
    .select()
    .from(storeOrders)
    .where(and(...conditions))
    .orderBy(desc(storeOrders.createdAt))
    .limit(limit);
}
