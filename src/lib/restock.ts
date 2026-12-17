import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { restockAlerts, storeProducts, storeVariants } from "../db/schema";
import { randomToken, safeEqual, sha256 } from "./crypto";
import { mailConfigured, sendMailWithin } from "./mail";

/** Consent text version for "Avise-me quando voltar"; bump it when the wording changes. */
export const RESTOCK_CONSENT = "2026-12-17";

/** Subscribes an e-mail to one SKU; subscribing again renews a cancelled subscription. */
export async function subscribeRestock(variantId: string, email: string): Promise<void> {
  const tokenHash = sha256(randomToken());
  await db
    .insert(restockAlerts)
    .values({ variantId, email, consentVersion: RESTOCK_CONSENT, tokenHash })
    .onConflictDoUpdate({
      target: [restockAlerts.variantId, restockAlerts.email],
      set: { consentVersion: RESTOCK_CONSENT, unsubscribedAt: null, notifiedAt: null },
    });
}

export async function unsubscribeRestock(id: string, token: string): Promise<boolean> {
  const alert = await db.query.restockAlerts.findFirst({ where: eq(restockAlerts.id, id) });
  if (!alert || !safeEqual(alert.tokenHash, sha256(token))) return false;
  await db.update(restockAlerts).set({ unsubscribedAt: new Date() }).where(eq(restockAlerts.id, id));
  return true;
}

/**
 * Tells every active subscriber of a SKU that it is back, once. Each message carries a
 * fresh unsubscribe token, stored only as a hash. Returns how many were sent.
 */
export async function sendRestockAlerts(variantId: string, origin: string): Promise<number> {
  if (!mailConfigured()) return 0;
  const [variant] = await db
    .select({ sku: storeVariants.sku, volumeMl: storeVariants.volumeMl, name: storeProducts.name, slug: storeProducts.slug })
    .from(storeVariants)
    .innerJoin(storeProducts, eq(storeProducts.id, storeVariants.productId))
    .where(eq(storeVariants.id, variantId));
  if (!variant) return 0;
  const waiting = await db
    .select()
    .from(restockAlerts)
    .where(and(eq(restockAlerts.variantId, variantId), isNull(restockAlerts.notifiedAt), isNull(restockAlerts.unsubscribedAt)));
  let sent = 0;
  for (const alert of waiting) {
    const token = randomToken();
    await db
      .update(restockAlerts)
      .set({ tokenHash: sha256(token) })
      .where(eq(restockAlerts.id, alert.id));
    const delivered = await sendMailWithin(
      {
        to: alert.email,
        subject: `${variant.name} ${variant.volumeMl} mL voltou à loja`,
        paragraphs: [
          `O rótulo ${variant.name} (${variant.volumeMl} mL) que você pediu para acompanhar está disponível de novo na loja da Esquina da Cachaça.`,
          `Para não receber mais este aviso: ${new URL(`/avisos/sair?id=${alert.id}&t=${token}`, origin)}`,
        ],
        action: { label: "Ver o rótulo", url: new URL(`/loja/produto/${variant.slug}`, origin).toString() },
      },
      4000,
    );
    if (delivered) {
      await db.update(restockAlerts).set({ notifiedAt: new Date() }).where(eq(restockAlerts.id, alert.id));
      sent++;
    }
  }
  return sent;
}
