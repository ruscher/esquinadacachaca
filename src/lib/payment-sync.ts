import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { activities, orders, paymentEvents, payments } from "../db/schema";
import {
  type AsaasPayment,
  AsaasRejected,
  AsaasUnavailable,
  deletePayment,
  deleteSubscription,
  getPayment,
  PAID_STATUSES,
  paymentsByReference,
  subscriptionPayments,
  subscriptionsByReference,
} from "./asaas";
import { recordPayment } from "./checkout";
import { formatMoney } from "./format";
import { MailNotConfigured, mailConfigured, sendMailWithin } from "./mail";
import { seatsTaken } from "./seats";

type Order = typeof orders.$inferSelect;
export type Transition = { orderId: string; from: Order["status"]; to: Order["status"]; note?: string | undefined } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function findOrder(payment: AsaasPayment): Promise<Order | null> {
  if (payment.subscription) {
    const bySubscription = await db.query.orders.findFirst({ where: eq(orders.asaasSubscriptionId, payment.subscription) });
    if (bySubscription) return bySubscription;
  }
  if (payment.externalReference && UUID.test(payment.externalReference)) {
    const byReference = await db.query.orders.findFirst({ where: eq(orders.id, payment.externalReference) });
    if (byReference) return byReference;
  }
  const known = await db.query.payments.findFirst({ where: eq(payments.asaasPaymentId, payment.id) });
  return known ? ((await db.query.orders.findFirst({ where: eq(orders.id, known.orderId) })) ?? null) : null;
}

/** Adds a note for the team without erasing earlier ones (repeated deliveries add nothing). */
function appendNote(current: string | null, note: string | undefined): string | null {
  if (!note || current?.includes(note)) return current;
  return current ? `${current}\n${note}` : note;
}

/** A charge pays the order only for its amount (or one installment share of it). */
function amountMatches(order: Order, valueCents: number): boolean {
  if (order.installments > 1) return Math.abs(valueCents * order.installments - order.amountCents) <= order.installments;
  return valueCents === order.amountCents;
}

/**
 * Brings an order in line with the current state of one of its charges. It is
 * idempotent and depends only on that state, never on event order: replays,
 * duplicates and late events converge to the same result.
 */
export async function applyPayment(payment: AsaasPayment): Promise<Transition> {
  const order = await findOrder(payment);
  if (!order) return null;

  const transition = await db.transaction(async (tx) => {
    // Lock order: activity before order, as the checkout does, so the two never deadlock.
    const [activity] = order.activityId ? await tx.select().from(activities).where(eq(activities.id, order.activityId)).for("update") : [];
    const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (!current) return null;
    // Read and record the charge under the order lock, so "first seen paid" survives a failed attempt.
    const [seen] = await tx.select({ status: payments.status }).from(payments).where(eq(payments.asaasPaymentId, payment.id));
    const newlyPaid = !seen || !PAID_STATUSES.has(seen.status);
    await recordPayment(current.id, payment, tx);
    const now = new Date();
    const paid = PAID_STATUSES.has(payment.status) && !payment.deleted;
    let to: Order["status"] = current.status;
    let note: string | undefined;

    if (paid && !amountMatches(current, payment.value)) {
      note = `Cobrança ${payment.id} paga com valor diferente do pedido: conferir.`;
      if (current.status === "pending") to = "conflict";
    } else if (paid && current.kind === "club") {
      // Charges paid before the membership ended are history; one paid after it needs a person.
      if (current.status === "pending") to = "confirmed";
      else if (newlyPaid && ["expired", "cancelled", "refunded"].includes(current.status)) {
        to = "conflict";
        note = `Mensalidade ${payment.id} paga com a adesão encerrada: reativar a assinatura ou reembolsar.`;
      }
    } else if (paid && ["pending", "expired", "cancelled"].includes(current.status)) {
      const holdValid = current.status === "pending" && (!current.holdExpiresAt || current.holdExpiresAt > now);
      const activityLive = activity && activity.status !== "cancelled" && (!activity.startsAt || activity.startsAt > now);
      const seatFree = holdValid || !activity?.capacity || (await seatsTaken(tx, activity.id, now)) < activity.capacity;
      if (!activityLive) {
        to = "conflict";
        note = "Pagamento recebido para atividade cancelada ou já iniciada: reembolsar ou oferecer outra data.";
      } else if (seatFree) {
        to = "confirmed";
        if (!holdValid) note = "Pagamento recebido após o prazo de reserva; havia vaga e a inscrição foi confirmada.";
      } else {
        to = "conflict";
        note = "Pagamento recebido após o prazo de reserva e sem vagas: reembolsar ou ampliar as vagas.";
      }
    } else if (payment.status === "REFUNDED") {
      // The order is refunded only when every live charge is (installments are separate charges).
      const charges = await tx
        .select({ status: payments.status })
        .from(payments)
        .where(and(eq(payments.orderId, current.id), eq(payments.deleted, false)));
      if (charges.every((charge) => charge.status === "REFUNDED") && ["confirmed", "conflict"].includes(current.status)) to = "refunded";
      else note = `Cobrança ${payment.id} estornada.`;
    } else if (payment.deleted && current.status === "pending") {
      to = "cancelled";
    } else if (payment.status === "OVERDUE" && current.kind === "activity" && current.status === "pending") {
      // A boleto falls due before its hold ends; the hold decides. Club sign-ups expire in reconcilePayments.
      if (!current.holdExpiresAt || current.holdExpiresAt <= now) to = "expired";
    } else if (payment.status === "OVERDUE" && current.kind === "club" && current.status === "confirmed") {
      note = `Mensalidade com vencimento em ${payment.dueDate.split("-").reverse().join("/")} em atraso.`;
    } else if (payment.status.startsWith("CHARGEBACK") || payment.status === "AWAITING_CHARGEBACK_REVERSAL") {
      note = `Contestação no cartão (${payment.status}).`;
    }

    const reviewNote = appendNote(current.reviewNote, note);
    if (to === current.status && reviewNote === current.reviewNote) return null;
    await tx
      .update(orders)
      .set({
        status: to,
        reviewNote,
        confirmedAt: to === "confirmed" ? (current.confirmedAt ?? now) : current.confirmedAt,
        closedAt: ["expired", "cancelled", "refunded"].includes(to) ? (current.closedAt ?? now) : null,
      })
      .where(eq(orders.id, current.id));
    return { orderId: current.id, from: current.status, to, note };
  });

  if (transition?.to === "confirmed" && transition.from !== "confirmed") await sendConfirmation(transition.orderId);
  if (transition && ["expired", "refunded"].includes(transition.to) && order.kind === "club" && order.asaasSubscriptionId) await endSubscription(order);
  return transition;
}

async function endSubscription(order: Order): Promise<void> {
  try {
    await deleteSubscription(order.asaasSubscriptionId as string);
  } catch (error) {
    if (!(error instanceof AsaasRejected || error instanceof AsaasUnavailable)) throw error;
    await db
      .update(orders)
      .set({ reviewNote: sql`concat_ws(chr(10), ${orders.reviewNote}, ${"A assinatura não foi removida no Asaas: remova manualmente."}::text)` })
      .where(eq(orders.id, order.id));
  }
}

/** Bounds the send inside webhook and cron requests. */
const CONFIRMATION_WAIT_MS = 10_000;

/**
 * Confirmation e-mail. A failed send leaves `confirmationEmailAt` empty for the
 * panel to show and for reconcilePayments to retry; it never fails the payment update.
 */
export async function sendConfirmation(orderId: string): Promise<boolean> {
  const [row] = await db
    .select({ order: orders, activity: activities })
    .from(orders)
    .leftJoin(activities, eq(activities.id, orders.activityId))
    .where(eq(orders.id, orderId));
  if (!row || row.order.confirmationEmailAt) return false;
  const { order, activity } = row;
  const firstName = order.contactName.split(" ")[0] ?? order.contactName;
  const paragraphs =
    order.kind === "club"
      ? [
          `Olá, ${firstName}!`,
          `Sua assinatura do Clube Esquina da Cachaça está confirmada (pedido ${order.code}). As próximas mensalidades de ${formatMoney(order.amountCents)} serão cobradas pelo Asaas a cada mês.`,
        ]
      : [
          `Olá, ${firstName}!`,
          `Sua inscrição em "${order.description}" está confirmada (pedido ${order.code}, ${formatMoney(order.amountCents)}).`,
          activity?.startsAt
            ? `Data: ${activity.startsAt.toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Sao_Paulo" })}${activity.location ? `, ${activity.location}` : ""}.`
            : "Avisaremos a data por e-mail.",
          "Leve um documento com foto: atividades com bebidas alcoólicas são exclusivas para maiores de 18 anos.",
        ];
  let sent = false;
  try {
    sent = await sendMailWithin({ to: order.contactEmail, subject: `Confirmado: ${order.description}`, paragraphs }, CONFIRMATION_WAIT_MS);
  } catch (error) {
    if (error instanceof MailNotConfigured) return false;
    console.error(`Confirmation e-mail failed for order ${order.code}: ${(error as Error).message}`);
  }
  if (!sent) {
    await db
      .update(orders)
      .set({ confirmationEmailAttempts: sql`${orders.confirmationEmailAttempts} + 1` })
      .where(eq(orders.id, orderId));
    return false;
  }
  await db.update(orders).set({ confirmationEmailAt: new Date() }).where(eq(orders.id, orderId));
  return true;
}

/* ---------- Webhook events ---------- */

export const webhookSchema = z.object({
  id: z.string().min(1).max(200),
  event: z.string().min(1).max(80),
  payment: z.looseObject({ id: z.string(), subscription: z.string().nullish() }).optional(),
  subscription: z.looseObject({ id: z.string(), externalReference: z.string().nullish() }).optional(),
});
export type WebhookEvent = z.infer<typeof webhookSchema>;

/** Card tokens never reach our database. */
export function redactEvent(event: WebhookEvent): WebhookEvent {
  if (!event.payment) return event;
  const { creditCard: _creditCard, ...payment } = event.payment as Record<string, unknown>;
  return { ...event, payment: payment as WebhookEvent["payment"] };
}

/** Stores the event once (its Asaas id is unique). Returns false for a duplicate delivery. */
export async function storeEvent(event: WebhookEvent): Promise<boolean> {
  const inserted = await db
    .insert(paymentEvents)
    .values({ asaasEventId: event.id, event: event.event, resourceId: event.payment?.id ?? event.subscription?.id ?? null, payload: redactEvent(event) })
    .onConflictDoNothing()
    .returning({ id: paymentEvents.id });
  return inserted.length > 0;
}

/** Processes one stored event against the gateway's current state; errors stay on the row for retry. */
export async function processEvent(asaasEventId: string): Promise<void> {
  const row = await db.query.paymentEvents.findFirst({ where: eq(paymentEvents.asaasEventId, asaasEventId) });
  if (!row || row.processedAt) return;
  const event = webhookSchema.parse(row.payload);
  try {
    if (event.payment) {
      await applyPayment(await getPayment(event.payment.id));
    } else if (event.subscription && ["SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED"].includes(event.event)) {
      await db
        .update(orders)
        .set({ status: "cancelled", closedAt: new Date() })
        .where(and(eq(orders.asaasSubscriptionId, event.subscription.id), inArray(orders.status, ["pending", "confirmed"])));
    }
    await db
      .update(paymentEvents)
      .set({ processedAt: new Date(), attempts: row.attempts + 1, lastError: null })
      .where(eq(paymentEvents.id, row.id));
  } catch (error) {
    await db
      .update(paymentEvents)
      .set({ attempts: row.attempts + 1, lastError: (error as Error).message.slice(0, 500) })
      .where(eq(paymentEvents.id, row.id));
    if (!(error instanceof AsaasUnavailable || error instanceof AsaasRejected)) throw error;
  }
}

/* ---------- Scheduled reconciliation ---------- */

const MAX_EVENT_ATTEMPTS = 12;
const BOLETO_CLEARING_DAYS = 5;

/** Runs one reconciliation step; a gateway failure skips it until the next run. */
async function gatewayStep(step: () => Promise<void>): Promise<boolean> {
  try {
    await step();
    return true;
  } catch (error) {
    if (error instanceof AsaasUnavailable || error instanceof AsaasRejected) return false;
    throw error;
  }
}

/** The order's charges as the gateway sees them now (looked up by order when none was recorded). */
async function liveCharges(order: Order): Promise<AsaasPayment[]> {
  if (order.kind === "club") {
    let subscriptionId = order.asaasSubscriptionId;
    if (!subscriptionId) {
      subscriptionId = (await subscriptionsByReference(order.id)).find((subscription) => !subscription.deleted)?.id ?? null;
      if (subscriptionId) await db.update(orders).set({ asaasSubscriptionId: subscriptionId }).where(eq(orders.id, order.id));
    }
    return subscriptionId ? subscriptionPayments(subscriptionId) : [];
  }
  const recorded = await db.select({ id: payments.asaasPaymentId }).from(payments).where(eq(payments.orderId, order.id));
  // Checkout records only the first installment; the gateway lists them all under the order.
  if (recorded.length === 0 || order.installments > 1) return paymentsByReference(order.id);
  return Promise.all(recorded.map((charge) => getPayment(charge.id)));
}

/**
 * Closes a pending activity order whose hold ended: a charge that was paid in
 * the meantime confirms it (or flags it); otherwise every open charge is
 * deleted at the gateway first, so no late payment can arrive.
 */
export async function closeLapsedOrder(order: Order, now = new Date()): Promise<void> {
  const charges = await liveCharges(order);
  const paid = charges.find((charge) => PAID_STATUSES.has(charge.status) && !charge.deleted);
  if (paid) {
    await applyPayment(paid);
    return;
  }
  for (const charge of charges) {
    await recordPayment(order.id, charge);
    if (!charge.deleted) await deletePayment(charge.id);
  }
  await db
    .update(orders)
    .set({ status: "expired", closedAt: now })
    .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
}

/**
 * Run by the cron endpoint: retries failed events, closes expired holds, settles
 * orders whose charge creation had an unknown outcome and ends Clube sign-ups
 * never paid. One failing order is logged and skipped, never the whole run.
 */
export async function reconcilePayments(now = new Date()) {
  const result = { events: 0, expired: 0, settled: 0, failed: 0 };
  const guarded = async (orderId: string, step: () => Promise<void>): Promise<boolean> => {
    try {
      return await gatewayStep(step);
    } catch (error) {
      result.failed += 1;
      console.error(`Payment reconciliation failed for order ${orderId}: ${(error as Error).message}`);
      return false;
    }
  };

  const pendingEvents = await db
    .select({ asaasEventId: paymentEvents.asaasEventId })
    .from(paymentEvents)
    .where(and(isNull(paymentEvents.processedAt), lt(paymentEvents.attempts, MAX_EVENT_ATTEMPTS)))
    .orderBy(asc(paymentEvents.attempts), asc(paymentEvents.receivedAt))
    .limit(50);
  for (const event of pendingEvents) {
    if (await guarded(event.asaasEventId, () => processEvent(event.asaasEventId))) result.events += 1;
  }

  const lapsed = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, "pending"), eq(orders.kind, "activity"), lt(orders.holdExpiresAt, now)))
    .orderBy(asc(orders.holdExpiresAt))
    .limit(50);
  for (const order of lapsed) {
    if (await guarded(order.id, () => closeLapsedOrder(order, now))) result.expired += 1;
  }

  // Charge creation with an unknown outcome leaves a pending order without payments.
  const orphans = await db
    .select({ order: orders })
    .from(orders)
    .leftJoin(payments, eq(payments.orderId, orders.id))
    .where(and(eq(orders.status, "pending"), isNull(payments.id), lt(orders.createdAt, new Date(now.getTime() - 10 * 60_000))))
    .orderBy(asc(orders.createdAt))
    .limit(20);
  for (const { order } of orphans) {
    const done = await guarded(order.id, async () => {
      const live = (await liveCharges(order)).filter((payment) => !payment.deleted);
      for (const payment of live) await applyPayment(payment);
      if (live.length === 0) {
        const [cancelled] = await db
          .update(orders)
          .set({ status: "cancelled", closedAt: now, reviewNote: appendNote(order.reviewNote, "Cobrança não criada no Asaas.") })
          .where(and(eq(orders.id, order.id), eq(orders.status, "pending")))
          .returning();
        // A subscription can exist before its first charge is listed; it must not bill a cancelled order.
        if (cancelled?.asaasSubscriptionId) await endSubscription(cancelled);
      }
    });
    if (done) result.settled += 1;
  }

  // Clube sign-ups whose first charge was not paid within 3 days (boletos get their clearing time).
  const staleClub = await db
    .select()
    .from(orders)
    .where(and(eq(orders.kind, "club"), eq(orders.status, "pending"), lt(orders.createdAt, new Date(now.getTime() - 3 * 86_400_000))))
    .orderBy(asc(orders.createdAt))
    .limit(20);
  for (const order of staleClub) {
    await guarded(order.id, async () => {
      const charges = await liveCharges(order);
      const paid = charges.find((charge) => PAID_STATUSES.has(charge.status) && !charge.deleted);
      if (paid) {
        await applyPayment(paid);
        return;
      }
      const boletoClearing = charges.some(
        (charge) =>
          charge.billingType === "BOLETO" &&
          !charge.deleted &&
          new Date(`${charge.dueDate}T23:59:59-03:00`).getTime() + BOLETO_CLEARING_DAYS * 86_400_000 > now.getTime(),
      );
      if (boletoClearing) return;
      const [expired] = await db
        .update(orders)
        .set({ status: "expired", closedAt: now })
        .where(and(eq(orders.id, order.id), eq(orders.status, "pending")))
        .returning();
      if (expired?.asaasSubscriptionId) await endSubscription(expired);
      result.expired += 1;
    });
  }

  await db.execute(sql`delete from rate_limits where window_start < now() - interval '1 day'`);
  return result;
}

const MAX_CONFIRMATION_ATTEMPTS = 5;

/**
 * Resends confirmation e-mails that failed. Run last by the cron: it stops at
 * the first failure (the mail server is likely down) and gives up on an order
 * after a few attempts, so one bad address never holds the others.
 */
export async function retryConfirmationEmails(now = new Date()): Promise<number> {
  if (!mailConfigured()) return 0;
  const unsent = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "confirmed"),
        isNull(orders.confirmationEmailAt),
        lt(orders.confirmationEmailAttempts, MAX_CONFIRMATION_ATTEMPTS),
        gt(orders.confirmedAt, new Date(now.getTime() - 7 * 86_400_000)),
      ),
    )
    .orderBy(asc(orders.confirmationEmailAttempts), asc(orders.confirmedAt))
    .limit(10);
  let sent = 0;
  for (const { id } of unsent) {
    if (!(await sendConfirmation(id))) break;
    sent += 1;
  }
  return sent;
}

/** Refreshes one order from the gateway, used when its customer opens the order page. */
export async function refreshOrder(order: Order, now = new Date()): Promise<void> {
  if (order.kind === "activity" && order.holdExpiresAt && order.holdExpiresAt <= now) {
    await closeLapsedOrder(order, now);
    return;
  }
  for (const charge of await liveCharges(order)) await applyPayment(charge);
}
