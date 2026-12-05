import { and, asc, eq, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { activities, customers, orders, paymentEvents, payments } from "../db/schema";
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
} from "./asaas";
import { recordPayment } from "./checkout";
import { formatMoney } from "./format";
import { MailNotConfigured, sendMail } from "./mail";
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

/**
 * Brings an order in line with the current state of one of its charges. It is
 * idempotent and depends only on that state, never on event order: replays,
 * duplicates and late events converge to the same result.
 */
export async function applyPayment(payment: AsaasPayment): Promise<Transition> {
  const order = await findOrder(payment);
  if (!order) return null;
  await recordPayment(order.id, payment);

  const transition = await db.transaction(async (tx) => {
    // Lock order: activity before order, as the checkout does, so the two never deadlock.
    if (order.activityId) await tx.select({ id: activities.id }).from(activities).where(eq(activities.id, order.activityId)).for("update");
    const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (!current) return null;
    const now = new Date();
    const paid = PAID_STATUSES.has(payment.status) && !payment.deleted;
    let to: Order["status"] = current.status;
    let note: string | undefined;

    if (paid && ["pending", "expired", "cancelled"].includes(current.status)) {
      const holdValid = current.status === "pending" && (!current.holdExpiresAt || current.holdExpiresAt > now);
      if (current.kind === "club" || holdValid) {
        to = "confirmed";
      } else {
        const [activity] = current.activityId ? await tx.select().from(activities).where(eq(activities.id, current.activityId)) : [];
        const taken = activity?.capacity ? await seatsTaken(tx, activity.id, now) : 0;
        const seatFree = !activity?.capacity || taken < activity.capacity;
        to = seatFree ? "confirmed" : "conflict";
        note = seatFree
          ? "Pagamento recebido após o prazo de reserva; havia vaga e a inscrição foi confirmada."
          : "Pagamento recebido após o prazo de reserva e sem vagas: reembolsar ou ampliar as vagas.";
      }
    } else if (payment.status === "REFUNDED" && current.kind === "activity" && ["confirmed", "conflict"].includes(current.status)) {
      to = "refunded";
    } else if ((payment.status === "OVERDUE" || payment.deleted) && current.status === "pending") {
      to = current.kind === "club" ? "expired" : payment.deleted ? "cancelled" : "expired";
    } else if (payment.status.startsWith("CHARGEBACK") || payment.status === "AWAITING_CHARGEBACK_REVERSAL") {
      note = `Contestação no cartão (${payment.status}).`;
    }

    if (to === current.status && !note) return null;
    await tx
      .update(orders)
      .set({
        status: to,
        reviewNote: note ?? current.reviewNote,
        confirmedAt: to === "confirmed" ? (current.confirmedAt ?? now) : current.confirmedAt,
        closedAt: ["expired", "cancelled", "refunded"].includes(to) ? now : null,
      })
      .where(eq(orders.id, current.id));
    return { orderId: current.id, from: current.status, to, note };
  });

  if (transition?.to === "confirmed" && transition.from !== "confirmed") await sendConfirmation(transition.orderId);
  if (transition?.to === "expired" && order.kind === "club" && order.asaasSubscriptionId) await endSubscription(order);
  return transition;
}

async function endSubscription(order: Order): Promise<void> {
  try {
    await deleteSubscription(order.asaasSubscriptionId as string);
  } catch (error) {
    if (!(error instanceof AsaasRejected || error instanceof AsaasUnavailable)) throw error;
    await db.update(orders).set({ reviewNote: "A assinatura não foi removida no Asaas: remova manualmente." }).where(eq(orders.id, order.id));
  }
}

/** Confirmation e-mail; a missing SMTP setup leaves `confirmationEmailAt` empty for the panel to show. */
export async function sendConfirmation(orderId: string): Promise<boolean> {
  const [row] = await db
    .select({ order: orders, customer: customers, activity: activities })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .leftJoin(activities, eq(activities.id, orders.activityId))
    .where(eq(orders.id, orderId));
  if (!row || row.order.confirmationEmailAt) return false;
  const { order, customer, activity } = row;
  const firstName = customer.name.split(" ")[0] ?? customer.name;
  const paragraphs =
    order.kind === "club"
      ? [
          `Olá, ${firstName}!`,
          `Sua assinatura do Clube Esquina da Cachaça está confirmada (pedido ${order.code}). As próximas mensalidades de ${formatMoney(order.amountCents)} serão cobradas pelo Asaas a cada mês.`,
          "Apresente este e-mail ou seu documento na Esquina para retirar os benefícios de boas-vindas.",
        ]
      : [
          `Olá, ${firstName}!`,
          `Sua inscrição em "${order.description}" está confirmada (pedido ${order.code}, ${formatMoney(order.amountCents)}).`,
          activity?.startsAt
            ? `Data: ${activity.startsAt.toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Sao_Paulo" })}${activity.location ? `, ${activity.location}` : ""}.`
            : "Avisaremos a data por e-mail.",
          "Leve um documento com foto: atividades com bebidas alcoólicas são exclusivas para maiores de 18 anos.",
        ];
  try {
    await sendMail({ to: customer.email, subject: `Confirmado: ${order.description}`, paragraphs });
  } catch (error) {
    if (error instanceof MailNotConfigured) return false;
    throw error;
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
        .where(and(eq(orders.asaasSubscriptionId, event.subscription.id), ne(orders.status, "cancelled")));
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

/**
 * Run by the cron endpoint: retries failed events, closes expired holds (and
 * their charges, so a late payment cannot arrive) and settles orders whose
 * charge creation had an unknown outcome.
 */
export async function reconcilePayments(now = new Date()): Promise<{ events: number; expired: number; settled: number }> {
  const pendingEvents = await db
    .select({ asaasEventId: paymentEvents.asaasEventId })
    .from(paymentEvents)
    .where(and(isNull(paymentEvents.processedAt), lt(paymentEvents.attempts, MAX_EVENT_ATTEMPTS)))
    .orderBy(asc(paymentEvents.receivedAt))
    .limit(50);
  for (const event of pendingEvents) await processEvent(event.asaasEventId);

  const lapsed = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, "pending"), eq(orders.kind, "activity"), lt(orders.holdExpiresAt, now)))
    .limit(50);
  let expired = 0;
  for (const order of lapsed) {
    let paid = false;
    const closed = await gatewayStep(async () => {
      const charges = await db.select().from(payments).where(eq(payments.orderId, order.id));
      for (const charge of charges) {
        const fresh = await getPayment(charge.asaasPaymentId);
        if (PAID_STATUSES.has(fresh.status)) {
          await applyPayment(fresh);
          paid = true;
        } else if (!fresh.deleted) {
          await deletePayment(fresh.id);
        }
      }
    });
    if (closed && !paid) {
      await db
        .update(orders)
        .set({ status: "expired", closedAt: now })
        .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
      expired += 1;
    }
  }

  // Charge creation with an unknown outcome leaves a pending order without payments.
  const orphans = await db
    .select({ order: orders })
    .from(orders)
    .leftJoin(payments, eq(payments.orderId, orders.id))
    .where(and(eq(orders.status, "pending"), isNull(payments.id), lt(orders.createdAt, new Date(now.getTime() - 10 * 60_000))))
    .limit(20);
  let settled = 0;
  for (const { order } of orphans) {
    const done = await gatewayStep(async () => {
      const found = order.asaasSubscriptionId ? await subscriptionPayments(order.asaasSubscriptionId) : await paymentsByReference(order.id);
      const live = found.filter((payment) => !payment.deleted);
      for (const payment of live) await applyPayment(payment);
      if (live.length === 0) {
        await db
          .update(orders)
          .set({ status: "cancelled", closedAt: now, reviewNote: "Cobrança não criada no Asaas." })
          .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
      }
    });
    if (done) settled += 1;
  }

  // Club sign-ups whose first charge was never paid within 3 days.
  const staleClub = await db
    .select()
    .from(orders)
    .where(and(eq(orders.kind, "club"), eq(orders.status, "pending"), lt(orders.createdAt, new Date(now.getTime() - 3 * 86_400_000))))
    .limit(20);
  for (const order of staleClub) {
    await db
      .update(orders)
      .set({ status: "expired", closedAt: now })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
    if (order.asaasSubscriptionId) await endSubscription(order);
  }

  await db.execute(sql`delete from rate_limits where window_start < now() - interval '1 day'`);
  return { events: pendingEvents.length, expired: expired + staleClub.length, settled };
}

/** Refreshes one order from the gateway, used when its customer opens the order page. */
export async function refreshOrder(order: Order): Promise<void> {
  const charges = await db.select().from(payments).where(eq(payments.orderId, order.id));
  for (const charge of charges) {
    if (PAID_STATUSES.has(charge.status) || charge.deleted) continue;
    await applyPayment(await getPayment(charge.asaasPaymentId));
  }
}
