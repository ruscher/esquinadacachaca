import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { customers, orders, payments, refunds } from "../db/schema";
import { AsaasRejected, deletePayment, deleteSubscription, getPayment, PAID_STATUSES, refundPayment } from "./asaas";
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

/**
 * Asks Asaas to refund a received charge (full or partial). The order changes
 * state when Asaas reports the refund, through the same path as webhooks.
 */
export async function refundCharge(paymentId: string, amountCents: number, reason: string, userId: string): Promise<void> {
  const charge = await db.query.payments.findFirst({ where: eq(payments.id, paymentId) });
  if (!charge || !PAID_STATUSES.has(charge.status)) throw new OrderActionRefused("Esta cobrança não está paga.");
  const refundable = charge.valueCents - charge.refundedCents;
  if (amountCents <= 0 || amountCents > refundable)
    throw new OrderActionRefused(`O valor deve estar entre R$ 0,01 e o saldo de ${(refundable / 100).toFixed(2)}.`);
  let updated: Awaited<ReturnType<typeof refundPayment>>;
  try {
    updated = await refundPayment(charge.asaasPaymentId, amountCents, reason);
  } catch (error) {
    if (error instanceof AsaasRejected) throw new OrderActionRefused(`O Asaas recusou o estorno: ${error.errors.map((item) => item.description).join("; ")}`);
    throw error;
  }
  await db.insert(refunds).values({ paymentId: charge.id, amountCents, reason, requestedBy: userId });
  await applyPayment(updated);
}

/** Paid after the seats ran out: the team chose to open an extra seat. */
export async function confirmConflict(orderId: string): Promise<void> {
  const [updated] = await db
    .update(orders)
    .set({ status: "confirmed", confirmedAt: new Date(), reviewNote: "Vaga extra liberada pela equipe." })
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
 * are kept (fiscal records) but no longer identify the person.
 */
export async function anonymizeCustomer(customerId: string): Promise<void> {
  const open = await db.query.orders.findFirst({ where: and(eq(orders.customerId, customerId), inArray(orders.status, ["pending", "conflict"])) });
  if (open) throw new OrderActionRefused("O cliente tem pedido em aberto; resolva-o antes de anonimizar.");
  const activeClub = await db.query.orders.findFirst({
    where: and(eq(orders.customerId, customerId), eq(orders.kind, "club"), eq(orders.status, "confirmed")),
  });
  if (activeClub) throw new OrderActionRefused("O cliente tem assinatura ativa do Clube; cancele-a antes.");
  await db
    .update(customers)
    .set({ name: "Cliente anonimizado", email: "anonimizado@invalid", phone: null, cpfCnpj: `ANON-${randomToken(12)}`, anonymizedAt: new Date() })
    .where(eq(customers.id, customerId));
}
