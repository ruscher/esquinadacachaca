import { ASAAS_API_KEY, ASAAS_BASE_URL, ASAAS_ENVIRONMENT } from "astro:env/server";
import { z } from "zod";

/**
 * Asaas REST API v3 (https://docs.asaas.com/reference). Authentication is the
 * `access_token` header; accounts created after 13/06/2024 also require a
 * User-Agent. Amounts cross this boundary in reais and are converted to cents.
 */
const BASE_URL = { sandbox: "https://api-sandbox.asaas.com/v3", production: "https://api.asaas.com/v3" } as const;
const TIMEOUT_MS = 15_000;

export class AsaasNotConfigured extends Error {
  constructor() {
    super("ASAAS_API_KEY is not set");
  }
}

/** The request may or may not have reached Asaas (timeout, network, 5xx). */
export class AsaasUnavailable extends Error {}

/** Asaas answered and refused the request (4xx); `errors` carries its descriptions. */
export class AsaasRejected extends Error {
  constructor(
    readonly status: number,
    readonly errors: { code?: string | undefined; description?: string | undefined }[],
  ) {
    super(`Asaas rejected the request (${status}): ${errors.map((error) => error.description ?? error.code).join("; ")}`);
  }
}

export function asaasConfigured(): boolean {
  return Boolean(ASAAS_API_KEY);
}

function baseUrl(): string {
  // ASAAS_BASE_URL points the sandbox client at a local fake gateway in tests.
  if (!ASAAS_BASE_URL) return BASE_URL[ASAAS_ENVIRONMENT];
  if (ASAAS_ENVIRONMENT === "production") throw new Error("ASAAS_BASE_URL is only allowed with ASAAS_ENVIRONMENT=sandbox");
  return ASAAS_BASE_URL;
}

async function request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  if (!ASAAS_API_KEY) throw new AsaasNotConfigured();
  let response: Response;
  try {
    const init: RequestInit = {
      method,
      headers: { access_token: ASAAS_API_KEY, "Content-Type": "application/json", "User-Agent": "EsquinaDaCachaca/1.0" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    response = await fetch(`${baseUrl()}${path}`, init);
  } catch (error) {
    throw new AsaasUnavailable(`Asaas request failed: ${(error as Error).name}`, { cause: error });
  }
  if (response.status >= 500 || response.status === 429) throw new AsaasUnavailable(`Asaas answered ${response.status}`);
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = z.object({ errors: z.array(z.object({ code: z.string().optional(), description: z.string().optional() })) }).safeParse(payload);
    throw new AsaasRejected(response.status, parsed.success ? parsed.data.errors : []);
  }
  return schema.parse(payload);
}

const reais = z.number().transform((value) => Math.round(value * 100));

export const asaasPaymentSchema = z.object({
  id: z.string(),
  customer: z.string(),
  subscription: z.string().nullish(),
  value: reais,
  netValue: reais.nullish(),
  billingType: z.string(),
  status: z.string(),
  dueDate: z.string(),
  invoiceUrl: z.string().nullish(),
  externalReference: z.string().nullish(),
  deleted: z.boolean().default(false),
  paymentDate: z.string().nullish(),
  confirmedDate: z.string().nullish(),
  refunds: z.array(z.object({ value: reais, status: z.string().optional() })).nullish(),
});
export type AsaasPayment = z.infer<typeof asaasPaymentSchema>;

const subscriptionSchema = z.object({ id: z.string(), status: z.string(), deleted: z.boolean().default(false) });
const listSchema = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });

export type BillingType = "PIX" | "CREDIT_CARD" | "BOLETO";

export async function createCustomer(input: { name: string; cpfCnpj: string; email: string; mobilePhone?: string | undefined; externalReference: string }) {
  // Asaas e-mails go to the customer record, which the first buyer of a CPF
  // defines; the site sends its own messages to each order's contact instead.
  return request("POST", "/customers", z.object({ id: z.string() }), { ...input, notificationDisabled: true });
}

export async function createPayment(input: {
  customer: string;
  billingType: BillingType;
  valueCents: number;
  dueDate: string;
  description: string;
  externalReference: string;
  installments: number;
  successUrl: string;
}): Promise<AsaasPayment> {
  const value = input.valueCents / 100;
  const body: Record<string, unknown> = {
    customer: input.customer,
    billingType: input.billingType,
    dueDate: input.dueDate,
    description: input.description.slice(0, 500),
    externalReference: input.externalReference,
    callback: { successUrl: input.successUrl, autoRedirect: true },
  };
  if (input.billingType === "CREDIT_CARD" && input.installments > 1) {
    body.installmentCount = input.installments;
    body.totalValue = value;
  } else {
    body.value = value;
  }
  return request("POST", "/payments", asaasPaymentSchema, body);
}

export async function getPayment(id: string): Promise<AsaasPayment> {
  return request("GET", `/payments/${encodeURIComponent(id)}`, asaasPaymentSchema);
}

/** Finds charges already created for an order, after an ambiguous failure. */
export async function paymentsByReference(externalReference: string): Promise<AsaasPayment[]> {
  const query = new URLSearchParams({ externalReference, limit: "100" });
  return (await request("GET", `/payments?${query}`, listSchema(asaasPaymentSchema))).data;
}

export async function deletePayment(id: string): Promise<void> {
  await request("DELETE", `/payments/${encodeURIComponent(id)}`, z.object({ deleted: z.boolean() }));
}

export async function pixQrCode(id: string) {
  return request(
    "GET",
    `/payments/${encodeURIComponent(id)}/pixQrCode`,
    z.object({ encodedImage: z.string(), payload: z.string(), expirationDate: z.string().nullish() }),
  );
}

export async function refundPayment(id: string, valueCents: number, description: string): Promise<AsaasPayment> {
  return request("POST", `/payments/${encodeURIComponent(id)}/refund`, asaasPaymentSchema, {
    value: valueCents / 100,
    description: description.slice(0, 500),
  });
}

export async function createSubscription(input: {
  customer: string;
  billingType: BillingType;
  valueCents: number;
  nextDueDate: string;
  description: string;
  externalReference: string;
  successUrl: string;
}) {
  return request("POST", "/subscriptions", subscriptionSchema, {
    customer: input.customer,
    billingType: input.billingType,
    value: input.valueCents / 100,
    nextDueDate: input.nextDueDate,
    cycle: "MONTHLY",
    description: input.description.slice(0, 500),
    externalReference: input.externalReference,
    callback: { successUrl: input.successUrl, autoRedirect: true },
  });
}

export async function subscriptionsByReference(externalReference: string) {
  const query = new URLSearchParams({ externalReference, limit: "10" });
  return (await request("GET", `/subscriptions?${query}`, listSchema(subscriptionSchema))).data;
}

export async function subscriptionPayments(id: string): Promise<AsaasPayment[]> {
  return (await request("GET", `/subscriptions/${encodeURIComponent(id)}/payments`, listSchema(asaasPaymentSchema))).data;
}

export async function deleteSubscription(id: string): Promise<void> {
  await request("DELETE", `/subscriptions/${encodeURIComponent(id)}`, z.object({ deleted: z.boolean() }));
}

/** Payment states in which the money is (or was) with the merchant. */
export const PAID_STATUSES = new Set(["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"]);
export const REFUND_STATUSES = new Set(["REFUNDED", "REFUND_REQUESTED", "REFUND_IN_PROGRESS"]);
