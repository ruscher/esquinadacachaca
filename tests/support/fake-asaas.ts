/**
 * In-memory stand-in for the Asaas v3 endpoints the site calls, served over
 * HTTP so the real client code (headers, JSON, errors) is exercised. Shapes
 * follow https://docs.asaas.com/reference; values are in reais like the API.
 * Control routes under /__ let tests pay, fail or inspect charges.
 */
import { createServer, type Server } from "node:http";

type Payment = {
  object: "payment";
  id: string;
  customer: string;
  subscription: string | null;
  value: number;
  netValue: number;
  billingType: string;
  status: string;
  dueDate: string;
  invoiceUrl: string;
  externalReference: string | null;
  deleted: boolean;
  paymentDate: string | null;
  confirmedDate: string | null;
  refunds: { value: number; status: string }[] | null;
};

export type FakeAsaas = {
  url: string;
  payments: Map<string, Payment>;
  customers: Map<string, Record<string, unknown>>;
  subscriptions: Map<
    string,
    { id: string; status: string; deleted: boolean; externalReference: string | null; customer: string; value: number; billingType: string }
  >;
  /** Next N requests answer 503 (gateway unavailable). */
  failNext: (count: number) => void;
  requests: { method: string; path: string; body: unknown }[];
  close: () => Promise<void>;
};

const today = () => new Date().toISOString().slice(0, 10);

export async function startFakeAsaas(port = 0): Promise<FakeAsaas> {
  const payments = new Map<string, Payment>();
  const customers = new Map<string, Record<string, unknown>>();
  const subscriptions: FakeAsaas["subscriptions"] = new Map();
  const requests: FakeAsaas["requests"] = [];
  let failures = 0;
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}_${(++sequence).toString().padStart(6, "0")}`;

  const newPayment = (input: {
    customer: string;
    value: number;
    billingType: string;
    dueDate: string;
    externalReference: string | null;
    subscription?: string | null;
  }): Payment => {
    const id = nextId("pay");
    const payment: Payment = {
      object: "payment",
      id,
      customer: input.customer,
      subscription: input.subscription ?? null,
      value: input.value,
      netValue: Math.round(input.value * 0.97 * 100) / 100,
      billingType: input.billingType,
      status: "PENDING",
      dueDate: input.dueDate,
      invoiceUrl: `https://sandbox.asaas.com/i/${id}`,
      externalReference: input.externalReference,
      deleted: false,
      paymentDate: null,
      confirmedDate: null,
      refunds: null,
    };
    payments.set(id, payment);
    return payment;
  };

  const server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const url = new URL(request.url ?? "/", "http://fake");
    const path = url.pathname.replace(/^\/v3/, "");
    const method = request.method ?? "GET";
    requests.push({ method, path: `${path}${url.search}`, body });
    const send = (status: number, payload: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(payload));
    };

    if (!path.startsWith("/__")) {
      if (request.headers.access_token !== "test-key")
        return send(401, { errors: [{ code: "invalid_access_token", description: "A chave de API fornecida é inválida" }] });
      if (failures > 0) {
        failures -= 1;
        return send(503, {});
      }
    }

    let match: RegExpMatchArray | null = null;
    const at = (pattern: RegExp) => {
      match = path.match(pattern);
      return match !== null;
    };
    if (method === "POST" && path === "/customers") {
      if (typeof body.cpfCnpj !== "string" || body.cpfCnpj.length < 11)
        return send(400, { errors: [{ code: "invalid_cpfCnpj", description: "CPF/CNPJ inválido" }] });
      const customer = { id: nextId("cus"), ...body };
      customers.set(customer.id, customer);
      return send(200, customer);
    }
    if (method === "POST" && path === "/payments") {
      const value = typeof body.totalValue === "number" ? body.totalValue : (body.value as number);
      return send(
        200,
        newPayment({
          customer: String(body.customer),
          value,
          billingType: String(body.billingType),
          dueDate: String(body.dueDate),
          externalReference: (body.externalReference as string) ?? null,
        }),
      );
    }
    if (method === "GET" && path === "/payments") {
      const reference = url.searchParams.get("externalReference");
      return send(200, { data: [...payments.values()].filter((payment) => payment.externalReference === reference) });
    }
    if (at(/^\/payments\/([\w]+)$/)) {
      const payment = payments.get(match?.[1] ?? "");
      if (!payment) return send(404, { errors: [{ code: "not_found", description: "Cobrança não encontrada" }] });
      if (method === "GET") return send(200, payment);
      if (method === "DELETE") {
        if (["CONFIRMED", "RECEIVED"].includes(payment.status)) return send(400, { errors: [{ code: "invalid_action", description: "Cobrança já paga" }] });
        payment.deleted = true;
        return send(200, { deleted: true, id: payment.id });
      }
    }
    if (method === "GET" && at(/^\/payments\/([\w]+)\/pixQrCode$/)) {
      const payment = payments.get(match?.[1] ?? "");
      if (!payment) return send(404, { errors: [{ code: "not_found" }] });
      return send(200, {
        encodedImage: "iVBORw0KGgo=",
        payload: `00020126580014br.gov.bcb.pix0136${payment.id}5204000053039865802BR`,
        expirationDate: `${payment.dueDate} 23:59:59`,
      });
    }
    if (method === "POST" && at(/^\/payments\/([\w]+)\/refund$/)) {
      const payment = payments.get(match?.[1] ?? "");
      if (!payment || !["CONFIRMED", "RECEIVED"].includes(payment.status))
        return send(400, { errors: [{ code: "invalid_action", description: "Cobrança não pode ser estornada" }] });
      const value = typeof body.value === "number" ? body.value : payment.value;
      payment.refunds = [...(payment.refunds ?? []), { value, status: "DONE" }];
      const refunded = payment.refunds.reduce((sum, refund) => sum + refund.value, 0);
      if (refunded >= payment.value) payment.status = "REFUNDED";
      return send(200, payment);
    }
    if (method === "POST" && path === "/subscriptions") {
      const id = nextId("sub");
      subscriptions.set(id, {
        id,
        status: "ACTIVE",
        deleted: false,
        externalReference: (body.externalReference as string) ?? null,
        customer: String(body.customer),
        value: body.value as number,
        billingType: String(body.billingType),
      });
      newPayment({
        customer: String(body.customer),
        value: body.value as number,
        billingType: String(body.billingType),
        dueDate: String(body.nextDueDate),
        externalReference: (body.externalReference as string) ?? null,
        subscription: id,
      });
      return send(200, subscriptions.get(id));
    }
    if (method === "GET" && path === "/subscriptions") {
      const reference = url.searchParams.get("externalReference");
      return send(200, { data: [...subscriptions.values()].filter((subscription) => subscription.externalReference === reference) });
    }
    if (method === "GET" && at(/^\/subscriptions\/([\w]+)\/payments$/)) {
      return send(200, { data: [...payments.values()].filter((payment) => payment.subscription === match?.[1]) });
    }
    if (method === "DELETE" && at(/^\/subscriptions\/([\w]+)$/)) {
      const subscription = subscriptions.get(match?.[1] ?? "");
      if (!subscription) return send(404, { errors: [{ code: "not_found" }] });
      subscription.deleted = true;
      subscription.status = "INACTIVE";
      return send(200, { deleted: true, id: subscription.id });
    }

    // Test controls.
    if (method === "POST" && at(/^\/__pay\/([\w]+)$/)) {
      const payment = payments.get(match?.[1] ?? "");
      if (!payment) return send(404, {});
      payment.status = String(body.status ?? "RECEIVED");
      payment.paymentDate = today();
      payment.confirmedDate = today();
      return send(200, payment);
    }
    if (method === "POST" && at(/^\/__status\/([\w]+)$/)) {
      const payment = payments.get(match?.[1] ?? "");
      if (!payment) return send(404, {});
      payment.status = String(body.status);
      return send(200, payment);
    }
    if (method === "GET" && path === "/__payments") return send(200, [...payments.values()]);
    // Gateway calls only: control requests start with "/__".
    if (method === "GET" && path === "/__calls") return send(200, { count: requests.filter((entry) => !entry.path.startsWith("/__")).length });
    return send(404, { errors: [{ code: "not_found", description: `${method} ${path}` }] });
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return {
    url: `http://127.0.0.1:${actualPort}/v3`,
    payments,
    customers,
    subscriptions,
    failNext: (count) => {
      failures = count;
    },
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
