import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { db } from "../../src/db";
import { activities, customers, orders, paymentEvents, payments, refunds, users } from "../../src/db/schema";
import { type CheckoutInput, CheckoutRefused, checkoutSchema, startActivityCheckout, startClubCheckout } from "../../src/lib/checkout";
import { parseForm } from "../../src/lib/forms";
import { closeCancelledActivity, refundCharge } from "../../src/lib/order-admin";
import { applyPayment, processEvent, reconcilePayments, storeEvent } from "../../src/lib/payment-sync";
import { POST as webhook } from "../../src/pages/api/asaas/webhook";
import { FAKE_ASAAS_PORT } from "../../vitest.config";
import { type FakeAsaas, startFakeAsaas } from "../support/fake-asaas";

const ORIGIN = "http://localhost:4321";
let gateway: FakeAsaas;
let staffId: string;
let cpfSequence = 100_000_000;

/** A valid CPF built with the Receita check-digit rule, distinct per call. */
function nextCpf(): string {
  const base = String(cpfSequence++).padStart(9, "0");
  const digits = [...base].map(Number);
  for (const length of [9, 10]) {
    const sum = digits.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    digits.push(((sum * 10) % 11) % 10);
  }
  return digits.join("");
}

function buyer(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    name: "Pessoa de Teste",
    email: `teste${cpfSequence}@example.com`,
    phone: "61999990000",
    taxId: nextCpf(),
    billingType: "PIX",
    installments: 1,
    acceptTerms: "on",
    adult: "on",
    ...overrides,
  };
}

async function openActivity(values: { capacity?: number | null; priceCents?: number } = {}) {
  const slug = `teste-${crypto.randomUUID().slice(0, 8)}`;
  const [row] = await db
    .insert(activities)
    .values({
      type: "course",
      slug,
      title: `Curso ${slug}`,
      summary: "Curso criado pelo teste de pagamentos.",
      description: "Descrição do curso criado pelo teste de pagamentos.",
      status: "open",
      priceCents: values.priceCents ?? 35_000,
      capacity: values.capacity === undefined ? 10 : values.capacity,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
    })
    .returning();
  if (!row) throw new Error("activity insert failed");
  return row;
}

async function orderByCode(code: string) {
  const order = await db.query.orders.findFirst({ where: eq(orders.code, code) });
  if (!order) throw new Error(`order ${code} not found`);
  return order;
}

async function chargeOf(orderId: string) {
  const charge = await db.query.payments.findFirst({ where: eq(payments.orderId, orderId) });
  if (!charge) throw new Error("charge not recorded");
  return charge;
}

async function pay(asaasPaymentId: string, status = "RECEIVED") {
  const fake = gateway.payments.get(asaasPaymentId);
  if (!fake) throw new Error("unknown fake payment");
  fake.status = status;
  fake.paymentDate = new Date().toISOString().slice(0, 10);
  fake.confirmedDate = fake.paymentDate;
  return applyPayment((await import("../../src/lib/asaas")).asaasPaymentSchema.parse(fake));
}

beforeAll(async () => {
  gateway = await startFakeAsaas(FAKE_ASAAS_PORT);
  const [staff] = await db
    .insert(users)
    .values({ email: `financeiro-${crypto.randomUUID()}@example.com`, name: "Financeiro de Teste", role: "financeiro", passwordHash: "scrypt$1$1$1$x$y" })
    .returning({ id: users.id });
  staffId = staff?.id ?? "";
});
afterAll(async () => {
  await gateway.close();
});
beforeEach(() => {
  gateway.failNext(0);
});

describe("checkout", () => {
  test("price and description come from the database, not the form", async () => {
    const activity = await openActivity({ priceCents: 35_000 });
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...buyer(), installments: "1", price: "1", amountCents: "1", activityId: "x" })) form.set(key, String(value));
    const parsed = parseForm(form, checkoutSchema);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.data)).not.toContain("price");

    const result = await startActivityCheckout(activity.id, parsed.data, ORIGIN);
    const order = await orderByCode(result.code);
    expect(order.amountCents).toBe(35_000);
    const fake = [...gateway.payments.values()].find((payment) => payment.externalReference === order.id);
    expect(fake?.value).toBe(350);
    expect(result.redirect).toBeNull();
  });

  test("the last seat goes to exactly one of concurrent buyers", async () => {
    const activity = await openActivity({ capacity: 1 });
    const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => startActivityCheckout(activity.id, buyer(), ORIGIN)));
    const won = attempts.filter((attempt) => attempt.status === "fulfilled");
    const refused = attempts.filter((attempt) => attempt.status === "rejected");
    expect(won).toHaveLength(1);
    expect(refused).toHaveLength(7);
    for (const attempt of refused) expect((attempt as PromiseRejectedResult).reason).toBeInstanceOf(CheckoutRefused);
    const [held] = await db.select({ count: sql<number>`count(*)::int` }).from(orders).where(eq(orders.activityId, activity.id));
    expect(held?.count).toBe(1);
  });

  test("closed activities and disabled methods are refused", async () => {
    const activity = await openActivity();
    await db.update(activities).set({ status: "closed" }).where(eq(activities.id, activity.id));
    await expect(startActivityCheckout(activity.id, buyer(), ORIGIN)).rejects.toBeInstanceOf(CheckoutRefused);
    const second = await openActivity();
    await expect(startActivityCheckout(second.id, buyer({ billingType: "BOLETO" }), ORIGIN)).rejects.toThrow(/indisponível/);
    await expect(startActivityCheckout(second.id, buyer({ billingType: "PIX", installments: 3 }), ORIGIN)).rejects.toThrow(/cartão/);
  });

  test("one buyer cannot hold two seats of the same activity", async () => {
    const activity = await openActivity({ capacity: 5 });
    const person = buyer();
    await startActivityCheckout(activity.id, person, ORIGIN);
    await expect(startActivityCheckout(activity.id, { ...person, email: "outro@example.com" }, ORIGIN)).rejects.toThrow(/reserva em aberto/);
  });

  test("a later form with the same CPF does not take over earlier orders", async () => {
    const activity = await openActivity();
    const victim = buyer({ email: "vitima@example.com" });
    const first = await startActivityCheckout(activity.id, victim, ORIGIN);
    const other = await openActivity();
    await startActivityCheckout(other.id, { ...victim, email: "atacante@example.com", name: "Atacante" }, ORIGIN);
    const order = await orderByCode(first.code);
    expect(order.contactEmail).toBe("vitima@example.com");
    const customer = await db.query.customers.findFirst({ where: eq(customers.id, order.customerId) });
    expect(customer?.email).toBe("vitima@example.com");
  });

  test("card checkout redirects to the hosted Asaas invoice", async () => {
    const activity = await openActivity();
    const result = await startActivityCheckout(activity.id, buyer({ billingType: "CREDIT_CARD" }), ORIGIN);
    expect(result.redirect).toMatch(/^https:\/\/sandbox\.asaas\.com\/i\//);
  });

  test("gateway outage keeps the order for reconciliation, which cancels it when no charge exists", async () => {
    const activity = await openActivity({ capacity: 1 });
    // Both the charge request and the follow-up lookup fail: the outcome is unknown.
    gateway.failNext(2);
    const uncertain = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    expect(uncertain).toMatchObject({ code: expect.stringMatching(/^EC-/), redirect: null });
    const [pending] = await db.select().from(orders).where(eq(orders.activityId, activity.id));
    expect(pending?.status).toBe("pending");

    await db
      .update(orders)
      .set({ createdAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(orders.id, pending?.id ?? ""));
    gateway.failNext(1);
    await reconcilePayments();
    expect((await db.query.orders.findFirst({ where: eq(orders.id, pending?.id ?? "") }))?.status).toBe("pending");
    await reconcilePayments();
    const [after] = await db.select().from(orders).where(eq(orders.activityId, activity.id));
    expect(after?.status).toBe("cancelled");
  });
});

describe("payment state", () => {
  test("a received payment confirms the order once, even when the event repeats", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    const charge = await chargeOf(order.id);
    const fake = gateway.payments.get(charge.asaasPaymentId);
    if (!fake) throw new Error("fake payment missing");
    fake.status = "RECEIVED";
    fake.paymentDate = fake.confirmedDate = new Date().toISOString().slice(0, 10);

    const event = { id: `evt_${crypto.randomUUID()}`, event: "PAYMENT_RECEIVED", payment: { id: fake.id, creditCard: { creditCardToken: "secret-token" } } };
    expect(await storeEvent(event)).toBe(true);
    expect(await storeEvent(event)).toBe(false);
    await processEvent(event.id);
    await processEvent(event.id);

    const confirmed = await orderByCode(code);
    expect(confirmed.status).toBe("confirmed");
    const rows = await db.select().from(paymentEvents).where(eq(paymentEvents.asaasEventId, event.id));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0]?.payload)).not.toContain("secret-token");
  });

  test("a stale event delivered after payment leaves the order confirmed", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    const charge = await chargeOf(order.id);
    await pay(charge.asaasPaymentId);
    const late = { id: `evt_${crypto.randomUUID()}`, event: "PAYMENT_CREATED", payment: { id: charge.asaasPaymentId } };
    await storeEvent(late);
    await processEvent(late.id);
    expect((await orderByCode(code)).status).toBe("confirmed");
  });

  test("an expired hold releases the seat and deletes the open charge", async () => {
    const activity = await openActivity({ capacity: 1 });
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    const charge = await chargeOf(order.id);
    await db
      .update(orders)
      .set({ holdExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, order.id));

    await reconcilePayments();
    expect((await orderByCode(code)).status).toBe("expired");
    expect(gateway.payments.get(charge.asaasPaymentId)?.deleted).toBe(true);
    await expect(startActivityCheckout(activity.id, buyer(), ORIGIN)).resolves.toMatchObject({ code: expect.stringMatching(/^EC-/) });
  });

  test("payment after the hold, with the seat taken, becomes a conflict", async () => {
    const activity = await openActivity({ capacity: 1 });
    const first = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const firstOrder = await orderByCode(first.code);
    const firstCharge = await chargeOf(firstOrder.id);
    await db
      .update(orders)
      .set({ holdExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, firstOrder.id));
    await startActivityCheckout(activity.id, buyer(), ORIGIN);

    const transition = await pay(firstCharge.asaasPaymentId);
    expect(transition?.to).toBe("conflict");
  });

  test("payment after the hold, with a seat free, confirms", async () => {
    const activity = await openActivity({ capacity: 2 });
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    await db
      .update(orders)
      .set({ holdExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, order.id));
    const transition = await pay((await chargeOf(order.id)).asaasPaymentId);
    expect(transition?.to).toBe("confirmed");
  });

  test("payment for a cancelled activity is flagged, not confirmed", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    await db.update(activities).set({ status: "cancelled" }).where(eq(activities.id, activity.id));
    const transition = await pay((await chargeOf(order.id)).asaasPaymentId);
    expect(transition?.to).toBe("conflict");
  });

  test("an overdue charge inside its hold keeps the order pending", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    await pay((await chargeOf(order.id)).asaasPaymentId, "OVERDUE");
    expect((await orderByCode(code)).status).toBe("pending");
  });

  test("a full refund marks the registration refunded", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    const charge = await chargeOf(order.id);
    await pay(charge.asaasPaymentId);
    const paid = await chargeOf(order.id);
    await expect(refundCharge(order.id, paid.id, paid.valueCents + 1, "acima do saldo", staffId)).rejects.toThrow(/saldo/);
    const doubleClick = await Promise.allSettled([
      refundCharge(order.id, paid.id, paid.valueCents, "Desistência no prazo legal", staffId),
      refundCharge(order.id, paid.id, paid.valueCents, "Desistência no prazo legal", staffId),
    ]);
    expect(doubleClick.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(gateway.payments.get(charge.asaasPaymentId)?.refunds).toHaveLength(1);
    expect((await orderByCode(code)).status).toBe("refunded");
  });

  test("the Clube subscription confirms on its first payment", async () => {
    const { code } = await startClubCheckout(buyer(), ORIGIN);
    const order = await orderByCode(code);
    expect(order.kind).toBe("club");
    expect(order.asaasSubscriptionId).toMatch(/^sub_/);
    const charge = await chargeOf(order.id);
    expect(charge.valueCents).toBe(8_900);
    const transition = await pay(charge.asaasPaymentId);
    expect(transition?.to).toBe("confirmed");

    // A cancelled membership never comes back when an old payment event is replayed.
    await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, order.id));
    const replay = await pay(charge.asaasPaymentId);
    expect(replay).toBeNull();
    expect((await orderByCode(code)).status).toBe("cancelled");
  });

  test("a refunded Clube order ends its subscription", async () => {
    const { code } = await startClubCheckout(buyer(), ORIGIN);
    const order = await orderByCode(code);
    await pay((await chargeOf(order.id)).asaasPaymentId);
    const paid = await chargeOf(order.id);
    await refundCharge(order.id, paid.id, paid.valueCents, "Desistência no prazo legal", staffId);
    expect((await orderByCode(code)).status).toBe("refunded");
    expect(gateway.subscriptions.get(order.asaasSubscriptionId ?? "")?.deleted).toBe(true);
  });

  test("an overdue first Clube charge leaves the sign-up to reconciliation", async () => {
    const { code } = await startClubCheckout(buyer(), ORIGIN);
    const order = await orderByCode(code);
    await pay((await chargeOf(order.id)).asaasPaymentId, "OVERDUE");
    expect((await orderByCode(code)).status).toBe("pending");
    expect(gateway.subscriptions.get(order.asaasSubscriptionId ?? "")?.deleted).toBe(false);
  });

  test("a Clube charge paid after the membership ended needs a person", async () => {
    const { code } = await startClubCheckout(buyer(), ORIGIN);
    const order = await orderByCode(code);
    await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, order.id));
    const transition = await pay((await chargeOf(order.id)).asaasPaymentId);
    expect(transition?.to).toBe("conflict");
  });

  test("one CPF cannot hold two Clube sign-ups", async () => {
    const member = buyer();
    await startClubCheckout(member, ORIGIN);
    await expect(startClubCheckout({ ...member, email: "outra@example.com" }, ORIGIN)).rejects.toThrow(CheckoutRefused);
  });

  test("a double submit with one CPF opens one Clube subscription", async () => {
    const member = buyer();
    // A returning customer: no insert conflict serializes the two requests.
    await db.insert(customers).values({ name: member.name, email: member.email, cpfCnpj: member.taxId, phone: member.phone });
    const attempts = await Promise.allSettled([startClubCheckout(member, ORIGIN), startClubCheckout(member, ORIGIN)]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
  });

  test("cancelling an activity while the gateway is down leaves unpaid orders pending", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    await db.update(activities).set({ status: "cancelled" }).where(eq(activities.id, activity.id));
    gateway.failNext(1);
    expect(await closeCancelledActivity(activity.id)).toBe(0);
    expect((await orderByCode(code)).status).toBe("pending");
  });

  test("an unsettled refund blocks its amount only while its outcome can still land", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    await pay((await chargeOf(order.id)).asaasPaymentId);
    const paid = await chargeOf(order.id);
    const [inFlight] = await db
      .insert(refunds)
      .values({ paymentId: paid.id, amountCents: paid.valueCents, reason: "sem resposta", requestedBy: staffId })
      .returning();
    await expect(refundCharge(order.id, paid.id, paid.valueCents, "Desistência", staffId)).rejects.toThrow(/saldo/);
    // The gateway never received it: once the window passes, its refunded total (zero) decides.
    await db
      .update(refunds)
      .set({ createdAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(refunds.id, inFlight?.id ?? ""));
    await refundCharge(order.id, paid.id, paid.valueCents, "Desistência", staffId);
    expect(gateway.payments.get(paid.asaasPaymentId)?.refunds).toHaveLength(1);
  });

  test("cancelling an activity closes unpaid orders and flags paid ones", async () => {
    const activity = await openActivity();
    const unpaid = await orderByCode((await startActivityCheckout(activity.id, buyer(), ORIGIN)).code);
    const paidOrder = await orderByCode((await startActivityCheckout(activity.id, buyer(), ORIGIN)).code);
    await pay((await chargeOf(paidOrder.id)).asaasPaymentId);
    await db.update(activities).set({ status: "cancelled" }).where(eq(activities.id, activity.id));
    expect(await closeCancelledActivity(activity.id)).toBe(1);
    expect((await orderByCode(unpaid.code)).status).toBe("cancelled");
    expect(gateway.payments.get((await chargeOf(unpaid.id)).asaasPaymentId)?.deleted).toBe(true);
    const flagged = await orderByCode(paidOrder.code);
    expect(flagged.status).toBe("conflict");
    expect(flagged.reviewNote).toContain("Atividade cancelada");
  });
});

describe("webhook endpoint", () => {
  const call = (body: string, token?: string) =>
    webhook({
      request: new Request("http://localhost/api/asaas/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "asaas-access-token": token } : {}) },
        body,
      }),
    } as Parameters<typeof webhook>[0]);

  test("refuses missing or wrong tokens and malformed bodies", async () => {
    expect((await call("{}")).status).toBe(401);
    expect((await call("{}", "wrong-token-wrong-token-wrong-token")).status).toBe(401);
    expect((await call("not json", "test-webhook-token-0123456789abcdef0123")).status).toBe(400);
    expect((await call(JSON.stringify({ event: "PAYMENT_RECEIVED" }), "test-webhook-token-0123456789abcdef0123")).status).toBe(400);
  });

  test("accepts a valid event and answers 200 to its redelivery", async () => {
    const activity = await openActivity();
    const { code } = await startActivityCheckout(activity.id, buyer(), ORIGIN);
    const order = await orderByCode(code);
    const charge = await chargeOf(order.id);
    const fake = gateway.payments.get(charge.asaasPaymentId);
    if (!fake) throw new Error("fake payment missing");
    fake.status = "CONFIRMED";
    fake.confirmedDate = new Date().toISOString().slice(0, 10);
    const body = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, event: "PAYMENT_CONFIRMED", payment: { id: fake.id } });
    expect((await call(body, "test-webhook-token-0123456789abcdef0123")).status).toBe(200);
    expect((await call(body, "test-webhook-token-0123456789abcdef0123")).status).toBe(200);
    expect((await orderByCode(code)).status).toBe("confirmed");
  });
});
