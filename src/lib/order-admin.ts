import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { contactMessages, customers, newsletterSubscriptions, orders, payments, refunds } from "../db/schema";
import { AsaasRejected, AsaasUnavailable, deletePayment, deleteSubscription, getPayment, PAID_STATUSES, refundPayment } from "./asaas";
import { recordPayment } from "./checkout";
import { randomToken } from "./crypto";
import { applyPayment } from "./payment-sync";

export class OrderActionRefused extends Error {}

/** Cancels an unpaid order: its open charges are deleted first, so it cannot be paid later. */
export async function cancelPendingOrder(orderId: string): Promise<void> {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (order?.status !== "pending") throw new OrderActionRefused("Só é possível cancelar pedidos aguardando pagamento.");
  const charges = await db
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, orderId), eq(payments.deleted, false)));
  for (const charge of charges) {
    const fresh = await getPayment(charge.asaasPaymentId);
    if (PAID_STATUSES.has(fresh.status)) {
      await applyPayment(fresh);
      throw new OrderActionRefused("O pagamento acabou de ser confirmado; o pedido não foi cancelado.");
    }
    if (!fresh.deleted) await deletePayment(fresh.id);
  }
  if (order.asaasSubscriptionId) await deleteSubscription(order.asaasSubscriptionId);
  await db
    .update(orders)
    .set({ status: "cancelled", closedAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")));
}

/** How long an unsettled refund request blocks the amount; afterwards the gateway's refunded total decides. */
const REFUND_IN_FLIGHT_MS = 15 * 60_000;

/**
 * Asks Asaas to refund a received charge (full or partial). The request is
 * recorded under a row lock before the call, so a double submit cannot refund
 * twice; the order changes state when Asaas reports the refund.
 */
export async function refundCharge(orderId: string, paymentId: string, amountCents: number, reason: string, userId: string): Promise<void> {
  const stored = await db.query.payments.findFirst({ where: eq(payments.id, paymentId) });
  if (!stored || stored.orderId !== orderId) throw new OrderActionRefused("Esta cobrança não pertence ao pedido.");
  await recordPayment(orderId, await getPayment(stored.asaasPaymentId));
  const reservation = await db.transaction(async (tx) => {
    const [charge] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update");
    if (!charge) throw new OrderActionRefused("Esta cobrança não pertence ao pedido.");
    if (!PAID_STATUSES.has(charge.status)) throw new OrderActionRefused("Esta cobrança não está paga.");
    const [inFlight] = await tx
      .select({ total: sql<number>`coalesce(sum(${refunds.amountCents}), 0)::int` })
      .from(refunds)
      .where(and(eq(refunds.paymentId, charge.id), isNull(refunds.settledAt), gt(refunds.createdAt, new Date(Date.now() - REFUND_IN_FLIGHT_MS))));
    const refundable = charge.valueCents - charge.refundedCents - (inFlight?.total ?? 0);
    if (amountCents <= 0 || amountCents > refundable)
      throw new OrderActionRefused(`O valor deve estar entre R$ 0,01 e o saldo de ${(refundable / 100).toFixed(2)}.`);
    const [row] = await tx.insert(refunds).values({ paymentId: charge.id, amountCents, reason, requestedBy: userId }).returning({ id: refunds.id });
    return { refundId: row?.id ?? "", asaasPaymentId: charge.asaasPaymentId, refundedBefore: charge.refundedCents };
  });
  let updated: Awaited<ReturnType<typeof refundPayment>>;
  try {
    updated = await refundPayment(reservation.asaasPaymentId, amountCents, reason);
  } catch (error) {
    // Refused for certain: release the reservation. Unknown (timeout): keep it, so no second refund is sent blindly.
    if (error instanceof AsaasRejected) {
      await db.delete(refunds).where(eq(refunds.id, reservation.refundId));
      throw new OrderActionRefused(`O Asaas recusou o estorno: ${error.errors.map((item) => item.description).join("; ")}`);
    }
    throw error;
  }
  // Settle only once the recorded refunded total includes this refund; until then the reservation counts it.
  await recordPayment(orderId, updated);
  const [recorded] = await db.select({ refundedCents: payments.refundedCents }).from(payments).where(eq(payments.id, paymentId));
  if ((recorded?.refundedCents ?? 0) >= reservation.refundedBefore + amountCents) {
    await db.update(refunds).set({ settledAt: new Date() }).where(eq(refunds.id, reservation.refundId));
  }
  await applyPayment(updated);
}

/**
 * Called when the team cancels an activity: unpaid orders lose their charges so
 * nobody pays for it, and paid ones wait for a refund or a new date.
 */
export async function closeCancelledActivity(activityId: string): Promise<number> {
  const open = await db
    .select()
    .from(orders)
    .where(and(eq(orders.activityId, activityId), inArray(orders.status, ["pending", "confirmed"])));
  let needReview = 0;
  for (const order of open) {
    if (order.status === "confirmed") {
      await db
        .update(orders)
        .set({
          status: "conflict",
          reviewNote: sql`concat_ws(chr(10), ${orders.reviewNote}, ${"Atividade cancelada: reembolsar ou oferecer outra data."}::text)`,
        })
        .where(and(eq(orders.id, order.id), eq(orders.status, "confirmed")));
      needReview += 1;
      continue;
    }
    try {
      await cancelPendingOrder(order.id);
    } catch (error) {
      // Paid meanwhile: applyPayment made it a conflict. Gateway down: it stays pending with
      // its charge; hold expiry closes it, and a late payment becomes a conflict.
      if (!(error instanceof OrderActionRefused || error instanceof AsaasRejected || error instanceof AsaasUnavailable)) throw error;
      if ((await db.query.orders.findFirst({ where: eq(orders.id, order.id) }))?.status === "conflict") needReview += 1;
    }
  }
  return needReview;
}

/** A paid order that needed a person: the team chose to keep it. */
export async function confirmConflict(orderId: string): Promise<void> {
  const [updated] = await db
    .update(orders)
    .set({ status: "confirmed", confirmedAt: new Date(), reviewNote: sql`concat_ws(chr(10), ${orders.reviewNote}, ${"Confirmado pela equipe."}::text)` })
    .where(and(eq(orders.id, orderId), eq(orders.status, "conflict")))
    .returning({ id: orders.id });
  if (!updated) throw new OrderActionRefused("O pedido não está aguardando decisão.");
}

/** Ends a Clube subscription; Asaas stops generating new charges. */
export async function cancelSubscription(orderId: string): Promise<void> {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (order?.kind !== "club" || !order.asaasSubscriptionId || order.status !== "confirmed")
    throw new OrderActionRefused("Não há assinatura ativa neste pedido.");
  await deleteSubscription(order.asaasSubscriptionId);
  await db.update(orders).set({ status: "cancelled", closedAt: new Date() }).where(eq(orders.id, orderId));
}

/**
 * LGPD erasure for a customer without open obligations. Orders and payments
 * are kept (fiscal records) but no longer identify the person; messages and
 * newsletter rows from the same addresses are deleted. The copy Asaas holds
 * as payment institution is outside this system (see docs/12).
 */
export async function anonymizeCustomer(customerId: string): Promise<void> {
  const open = await db.query.orders.findFirst({ where: and(eq(orders.customerId, customerId), inArray(orders.status, ["pending", "conflict"])) });
  if (open) throw new OrderActionRefused("O cliente tem pedido em aberto; resolva-o antes de anonimizar.");
  const activeClub = await db.query.orders.findFirst({
    where: and(eq(orders.customerId, customerId), eq(orders.kind, "club"), eq(orders.status, "confirmed")),
  });
  if (activeClub) throw new OrderActionRefused("O cliente tem assinatura ativa do Clube; cancele-a antes.");
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, customerId) });
  if (!customer) return;
  const emails = [
    customer.email,
    ...(await db.select({ email: orders.contactEmail }).from(orders).where(eq(orders.customerId, customerId))).map((row) => row.email),
  ];
  await db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({ name: "Cliente anonimizado", email: "anonimizado@invalid", phone: null, cpfCnpj: `ANON-${randomToken(12)}`, anonymizedAt: new Date() })
      .where(eq(customers.id, customerId));
    await tx
      .update(orders)
      .set({ contactName: "Cliente anonimizado", contactEmail: "anonimizado@invalid", contactPhone: null })
      .where(eq(orders.customerId, customerId));
    await tx.delete(contactMessages).where(inArray(contactMessages.email, emails));
    await tx.delete(newsletterSubscriptions).where(inArray(newsletterSubscriptions.email, emails));
  });
}
