import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { activities, customers, orders, pages, payments } from "../db/schema";
import {
  type AsaasPayment,
  AsaasRejected,
  AsaasUnavailable,
  type BillingType,
  createCustomer,
  createPayment,
  createSubscription,
  paymentsByReference,
  subscriptionPayments,
  subscriptionsByReference,
} from "./asaas";
import { randomToken, sha256 } from "./crypto";
import { brasiliaDate, formatMoney } from "./format";
import { mailConfigured, sendMailWithin } from "./mail";
import { allowHit } from "./rate-limit";
import { seatsTaken } from "./seats";
import { getSetting, type SettingValue } from "./settings";

/** The terms in force are the published page; its last edit identifies the version a buyer accepted. */
async function termsVersion(): Promise<string> {
  const page = await db.query.pages.findFirst({ where: eq(pages.slug, "termos"), columns: { updatedAt: true } });
  if (!page) throw new Error("The terms page is missing");
  return page.updatedAt.toISOString();
}

/* ---------- Brazilian taxpayer ids ---------- */

/**
 * Validates a CPF (11 digits) or CNPJ (14 characters, numeric or the
 * alphanumeric format in force since July 2026: letters weigh charCode - 48).
 * Returns the normalized id (digits and uppercase letters) or null.
 */
export function normalizeTaxId(input: string): string | null {
  const value = input.toUpperCase().replace(/[.\-/\s]/g, "");
  if (/^\d{11}$/.test(value)) return validCpf(value) ? value : null;
  if (/^[0-9A-Z]{12}\d{2}$/.test(value)) return validCnpj(value) ? value : null;
  return null;
}

function validCpf(cpf: string): boolean {
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  const digits = [...cpf].map(Number);
  for (const length of [9, 10]) {
    const sum = digits.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    const check = ((sum * 10) % 11) % 10;
    if (check !== digits[length]) return false;
  }
  return true;
}

function validCnpj(cnpj: string): boolean {
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const values = [...cnpj].map((char) => char.charCodeAt(0) - 48);
  const weights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  for (const length of [12, 13]) {
    const sum = values.slice(0, length).reduce((total, value, index) => total + value * (weights[index + 13 - length] ?? 0), 0);
    const remainder = sum % 11;
    const check = remainder < 2 ? 0 : 11 - remainder;
    if (check !== values[length]) return false;
  }
  return true;
}

/* ---------- Form ---------- */

export const checkoutSchema = z.object({
  name: z.string().trim().min(5, "Informe o nome completo.").max(120),
  email: z.email("Informe um e-mail válido.").trim().toLowerCase().max(254),
  phone: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .pipe(z.string().regex(/^\d{10,11}$/, "Informe o celular com DDD.")),
  taxId: z.string().transform((value, context) => {
    const normalized = normalizeTaxId(value);
    if (!normalized) {
      context.addIssue({ code: "custom", message: "Informe um CPF ou CNPJ válido." });
      return z.NEVER;
    }
    return normalized;
  }),
  billingType: z.enum(["PIX", "CREDIT_CARD", "BOLETO"], "Escolha a forma de pagamento."),
  installments: z.coerce.number().int().min(1).max(12).default(1),
  acceptTerms: z.literal("on", "É preciso aceitar os termos."),
  adult: z.literal("on", "A compra é permitida somente para maiores de 18 anos."),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export function availableMethods(payments: SettingValue<"payments">, startsAt: Date | null): BillingType[] {
  const methods: BillingType[] = [];
  if (payments.pix) methods.push("PIX");
  if (payments.creditCard) methods.push("CREDIT_CARD");
  // A boleto clears in up to three business days: only offer it with time to spare.
  const boletoWindow = (2 + payments.boletoHoldDays + 1) * 86_400_000;
  if (payments.boleto && (!startsAt || startsAt.getTime() - Date.now() > boletoWindow)) methods.push("BOLETO");
  return methods;
}

function holdUntil(billingType: BillingType, payments: SettingValue<"payments">, now: Date): Date {
  if (billingType === "BOLETO") return new Date(now.getTime() + (2 + payments.boletoHoldDays) * 86_400_000);
  return new Date(now.getTime() + payments.holdMinutes * 60_000);
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function orderCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `EC-${Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("")}`;
}

export class CheckoutRefused extends Error {}

export type CheckoutResult = { code: string; token: string; redirect: string | null };

/**
 * The customer record is created once per CPF/CNPJ and never rewritten from a
 * form: anyone can type a CPF, so each order keeps its own contact instead.
 */
async function findOrCreateCustomer(executor: Pick<typeof db, "insert" | "select">, input: CheckoutInput) {
  await executor.insert(customers).values({ name: input.name, email: input.email, cpfCnpj: input.taxId, phone: input.phone }).onConflictDoNothing();
  // Row lock: concurrent checkouts with one CPF/CNPJ queue here, so the duplicate checks below hold.
  const [customer] = await executor.select().from(customers).where(eq(customers.cpfCnpj, input.taxId)).for("update");
  if (!customer) throw new Error("Customer insert returned no row");
  return customer;
}

const orderContact = (input: CheckoutInput) => ({ contactName: input.name, contactEmail: input.email, contactPhone: input.phone });

async function ensureAsaasCustomer(customer: typeof customers.$inferSelect): Promise<string> {
  if (customer.asaasCustomerId) return customer.asaasCustomerId;
  const created = await createCustomer({
    name: customer.name,
    cpfCnpj: customer.cpfCnpj,
    email: customer.email,
    mobilePhone: customer.phone ?? undefined,
    externalReference: customer.id,
  });
  // Two first purchases at once may both create one; the first stored id wins.
  await db
    .update(customers)
    .set({ asaasCustomerId: created.id })
    .where(and(eq(customers.id, customer.id), isNull(customers.asaasCustomerId)));
  const stored = await db.query.customers.findFirst({ where: eq(customers.id, customer.id), columns: { asaasCustomerId: true } });
  return stored?.asaasCustomerId ?? created.id;
}

export function orderUrl(origin: string, code: string, token: string): string {
  return new URL(`/pedido/${code}?t=${encodeURIComponent(token)}`, origin).href;
}

const ORDER_MAIL_WAIT_MS = 5_000;

/**
 * Sends the buyer the private link to the order page, the only way back to an
 * unpaid charge once the tab is closed. A failed send is logged, never fatal.
 */
export async function mailOrderLink(code: string, link: string): Promise<void> {
  const order = await db.query.orders.findFirst({ where: eq(orders.code, code) });
  if (!order || !mailConfigured()) return;
  // Anyone can type any address in a checkout form: cap what one inbox receives.
  if (!(await allowHit("order-mail", order.contactEmail, 5, 86_400))) return;
  const firstName = order.contactName.split(" ")[0] ?? order.contactName;
  const hold = order.holdExpiresAt
    ? `A vaga fica reservada até ${order.holdExpiresAt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}.`
    : "A adesão é confirmada quando o Asaas registrar o primeiro pagamento.";
  try {
    await sendMailWithin(
      {
        to: order.contactEmail,
        subject: `Pedido ${order.code}: ${order.description}`,
        paragraphs: [
          `Olá, ${firstName}!`,
          `Recebemos seu pedido ${order.code} (${order.description}, ${formatMoney(order.amountCents)}).`,
          hold,
          "Pelo link abaixo você acompanha o pedido e conclui o pagamento. Não o compartilhe.",
        ],
        action: { label: "Ver meu pedido", url: link },
      },
      ORDER_MAIL_WAIT_MS,
    );
  } catch (error) {
    console.error(`Order link e-mail failed for order ${order.code}: ${(error as Error).message}`);
  }
}

export async function recordPayment(orderId: string, payment: AsaasPayment, executor: Pick<typeof db, "insert"> = db): Promise<void> {
  const values = {
    orderId,
    asaasPaymentId: payment.id,
    status: payment.status,
    billingType: payment.billingType,
    valueCents: payment.value,
    netValueCents: payment.netValue ?? null,
    dueDate: payment.dueDate,
    invoiceUrl: payment.invoiceUrl ?? null,
    paidAt: payment.confirmedDate || payment.paymentDate ? new Date(`${payment.confirmedDate ?? payment.paymentDate}T12:00:00-03:00`) : null,
    refundedCents: (payment.refunds ?? []).filter((refund) => refund.status !== "CANCELLED").reduce((sum, refund) => sum + refund.value, 0),
    deleted: payment.deleted,
  };
  // Two processors may fetch the same charge at different moments: an older
  // snapshot never takes a paid or refunded charge back, nor lowers refunds.
  const settled = sql`${payments.status} in ('CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH', 'REFUNDED') and excluded.status in ('PENDING', 'OVERDUE', 'AWAITING_RISK_ANALYSIS')`;
  await executor
    .insert(payments)
    .values(values)
    .onConflictDoUpdate({
      target: payments.asaasPaymentId,
      set: {
        ...values,
        status: sql`case when ${settled} then ${payments.status} else excluded.status end`,
        paidAt: sql`coalesce(excluded.paid_at, ${payments.paidAt})`,
        refundedCents: sql`greatest(excluded.refunded_cents, ${payments.refundedCents})`,
        updatedAt: new Date(),
      },
    });
}

/** Ends an order whose charge could not be created, releasing its seat. */
async function abandon(orderId: string, note: string): Promise<void> {
  await db
    .update(orders)
    .set({ status: "cancelled", closedAt: new Date(), reviewNote: note })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")));
}

/**
 * Reserves a seat and opens the charge. The price, availability and payment
 * methods come only from the database; the form supplies who pays and how.
 */
export async function startActivityCheckout(activityId: string, input: CheckoutInput, origin: string): Promise<CheckoutResult> {
  const [paymentSettings, terms] = await Promise.all([getSetting("payments"), termsVersion()]);
  const token = randomToken();
  const now = new Date();

  const order = await db.transaction(async (tx) => {
    // Row lock: concurrent buyers of the same activity queue here, so the seat count below is exact.
    const [activity] = await tx.select().from(activities).where(eq(activities.id, activityId)).for("update");
    if (activity?.status !== "open" || activity.priceCents === null) throw new CheckoutRefused("As inscrições para esta atividade não estão abertas.");
    if (activity.startsAt && activity.startsAt <= now) throw new CheckoutRefused("Esta atividade já começou.");
    if (activity.registrationClosesAt && activity.registrationClosesAt <= now) throw new CheckoutRefused("As inscrições foram encerradas.");
    if (!availableMethods(paymentSettings, activity.startsAt).includes(input.billingType)) throw new CheckoutRefused("Forma de pagamento indisponível.");
    if (input.billingType !== "CREDIT_CARD" && input.installments > 1) throw new CheckoutRefused("Parcelamento somente no cartão de crédito.");
    if (input.installments > activity.maxInstallments) throw new CheckoutRefused(`Parcelamento em até ${activity.maxInstallments}x.`);
    if (activity.capacity !== null && (await seatsTaken(tx, activity.id, now)) >= activity.capacity) {
      throw new CheckoutRefused("As vagas se esgotaram.");
    }
    const customer = await findOrCreateCustomer(tx, input);
    const [openHold] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.activityId, activity.id), eq(orders.customerId, customer.id), eq(orders.status, "pending"), gt(orders.holdExpiresAt, now)));
    if (openHold)
      throw new CheckoutRefused(
        "Já existe uma reserva em aberto para este CPF/CNPJ nesta atividade. Conclua o pagamento pelo link do pedido ou aguarde o prazo da reserva.",
      );
    const [created] = await tx
      .insert(orders)
      .values({
        code: orderCode(),
        customerId: customer.id,
        kind: "activity",
        activityId: activity.id,
        description: activity.title,
        ...orderContact(input),
        amountCents: activity.priceCents,
        installments: input.installments,
        billingType: input.billingType,
        holdExpiresAt: holdUntil(input.billingType, paymentSettings, now),
        accessTokenHash: sha256(token),
        termsVersion: terms,
        termsAcceptedAt: now,
        adultConfirmed: true,
      })
      .returning();
    if (!created) throw new Error("Order insert returned no row");
    return { ...created, customer };
  });

  const successUrl = orderUrl(origin, order.code, token);
  try {
    const asaasCustomer = await ensureAsaasCustomer(order.customer);
    const payment = await createPayment({
      customer: asaasCustomer,
      billingType: input.billingType,
      valueCents: order.amountCents,
      // Pix and card fall due on the day the hold ends, so OVERDUE never precedes it.
      dueDate: input.billingType === "BOLETO" ? brasiliaDate(2) : brasiliaDate(0, order.holdExpiresAt ?? new Date()),
      description: `${order.description} (pedido ${order.code})`,
      externalReference: order.id,
      installments: order.installments,
      successUrl,
    });
    await recordPayment(order.id, payment);
    return { code: order.code, token, redirect: input.billingType === "PIX" ? null : (payment.invoiceUrl ?? null) };
  } catch (error) {
    if (error instanceof AsaasUnavailable) {
      // The charge may exist: look it up before giving the seat back.
      const existing = await paymentsByReference(order.id).catch((lookupError: unknown) => {
        if (lookupError instanceof AsaasUnavailable) return null;
        throw lookupError;
      });
      const found = existing?.find((payment) => !payment.deleted);
      if (found) {
        await recordPayment(order.id, found);
        return { code: order.code, token, redirect: input.billingType === "PIX" ? null : (found.invoiceUrl ?? null) };
      }
      // Unknown outcome: the order stays pending; its page shows the charge once
      // the cron finds it, or the cancellation if it never existed.
      if (existing === null) return { code: order.code, token, redirect: null };
      await abandon(order.id, "O Asaas não respondeu ao criar a cobrança");
      throw new CheckoutRefused("O sistema de pagamento não respondeu. Tente novamente em alguns minutos.");
    }
    await abandon(order.id, error instanceof AsaasRejected ? error.message : "Falha ao criar a cobrança");
    if (error instanceof AsaasRejected) throw new CheckoutRefused("O sistema de pagamento recusou os dados. Confira o CPF/CNPJ, o e-mail e o celular.");
    throw error;
  }
}

/** Opens a monthly Clube subscription; the first charge is due today. */
export async function startClubCheckout(input: CheckoutInput, origin: string): Promise<CheckoutResult> {
  const [club, paymentSettings, terms] = await Promise.all([getSetting("club"), getSetting("payments"), termsVersion()]);
  if (!club.enabled) throw new CheckoutRefused("As adesões ao Clube estão fechadas no momento.");
  if (!availableMethods(paymentSettings, null).includes(input.billingType)) throw new CheckoutRefused("Forma de pagamento indisponível.");
  if (input.installments !== 1) throw new CheckoutRefused("A assinatura é cobrada mês a mês, sem parcelamento.");
  const token = randomToken();
  const now = new Date();

  const order = await db.transaction(async (tx) => {
    const customer = await findOrCreateCustomer(tx, input);
    const [membership] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.kind, "club"), eq(orders.customerId, customer.id), inArray(orders.status, ["pending", "confirmed"])));
    if (membership) throw new CheckoutRefused("Já existe uma adesão ao Clube para este CPF/CNPJ. Use o link do pedido ou fale conosco.");
    const [created] = await tx
      .insert(orders)
      .values({
        code: orderCode(),
        customerId: customer.id,
        kind: "club",
        description: "Clube Esquina da Cachaça (assinatura mensal)",
        ...orderContact(input),
        amountCents: club.priceCents,
        billingType: input.billingType,
        accessTokenHash: sha256(token),
        termsVersion: terms,
        termsAcceptedAt: now,
        adultConfirmed: true,
      })
      .returning();
    if (!created) throw new Error("Order insert returned no row");
    return { ...created, customer };
  });

  try {
    const asaasCustomer = await ensureAsaasCustomer(order.customer);
    let subscription: { id: string } | undefined;
    try {
      subscription = await createSubscription({
        customer: asaasCustomer,
        billingType: input.billingType,
        valueCents: order.amountCents,
        nextDueDate: brasiliaDate(0),
        description: `Clube Esquina da Cachaça (pedido ${order.code})`,
        externalReference: order.id,
        successUrl: orderUrl(origin, order.code, token),
      });
    } catch (error) {
      if (!(error instanceof AsaasUnavailable)) throw error;
      subscription = (await subscriptionsByReference(order.id)).find((item) => !item.deleted);
      if (!subscription) throw error;
    }
    await db.update(orders).set({ asaasSubscriptionId: subscription.id }).where(eq(orders.id, order.id));
    const [first] = (await subscriptionPayments(subscription.id)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (first) await recordPayment(order.id, first);
    return { code: order.code, token, redirect: input.billingType === "PIX" || !first ? null : (first.invoiceUrl ?? null) };
  } catch (error) {
    // Unknown outcome: the payment cron looks the subscription up by this order.
    if (error instanceof AsaasUnavailable) return { code: order.code, token, redirect: null };
    await abandon(order.id, error instanceof AsaasRejected ? error.message : "Falha ao criar a assinatura");
    if (error instanceof AsaasRejected) throw new CheckoutRefused("O sistema de pagamento recusou os dados. Confira o CPF/CNPJ, o e-mail e o celular.");
    throw error;
  }
}
