import { ASAAS_WEBHOOK_TOKEN } from "astro:env/server";
import type { APIRoute } from "astro";
import { safeEqual } from "../../../lib/crypto";
import { processEvent, storeEvent, webhookSchema } from "../../../lib/payment-sync";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Asaas webhook (https://docs.asaas.com/docs/sobre-os-webhooks). The event is
 * persisted before answering 200, so a crash after that point loses nothing:
 * the payment cron retries unprocessed rows.
 */
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get("asaas-access-token") ?? "";
  if (!ASAAS_WEBHOOK_TOKEN || !safeEqual(token, ASAAS_WEBHOOK_TOKEN)) return new Response(null, { status: 401 });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = webhookSchema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 400 });

  const fresh = await storeEvent(parsed.data);
  if (fresh) await processEvent(parsed.data.id);
  return Response.json({ received: true });
};
