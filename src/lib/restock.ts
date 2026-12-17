import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { partners, restockAlerts, storeProducts, storeVariants } from "../db/schema";
import { mailConfigured, sendMailWithin } from "./mail";
import { offerOf } from "./store";

/**
 * "Avise-me quando voltar": a subscription lives until its one notice is delivered, then the
 * row is deleted, so the table only ever holds people waiting. Withdrawing earlier goes through
 * the contact page, since nothing is sent before the notice.
 */

/** Consent text version for "Avise-me quando voltar"; bump it when the wording changes. */
export const RESTOCK_CONSENT = "2026-12-17";

export async function subscribeRestock(variantId: string, email: string): Promise<void> {
  await db
    .insert(restockAlerts)
    .values({ variantId, email, consentVersion: RESTOCK_CONSENT })
    .onConflictDoUpdate({ target: [restockAlerts.variantId, restockAlerts.email], set: { consentVersion: RESTOCK_CONSENT } });
}

export class RestockRefused extends Error {}

/**
 * Tells every subscriber of a SKU that it is back, once each. Refuses while the storefront
 * would still show the SKU as unavailable. Returns how many were sent.
 */
export async function sendRestockAlerts(variantId: string, origin: string): Promise<number> {
  const [row] = await db
    .select({
      variant: storeVariants,
      name: storeProducts.name,
      slug: storeProducts.slug,
      published: storeProducts.published,
      partnerPublished: partners.published,
    })
    .from(storeVariants)
    .innerJoin(storeProducts, eq(storeProducts.id, storeVariants.productId))
    .innerJoin(partners, eq(partners.id, storeProducts.partnerId))
    .where(eq(storeVariants.id, variantId));
  if (!row || offerOf({ published: row.published && row.partnerPublished }, row.variant).state === "unavailable")
    throw new RestockRefused("O SKU ainda aparece indisponível na loja: confira se está à venda, publicado e com saldo livre.");
  if (!mailConfigured()) throw new RestockRefused("O envio de e-mails (SMTP) não está configurado.");
  const { variant } = row;
  const waiting = await db.select().from(restockAlerts).where(eq(restockAlerts.variantId, variantId));
  let sent = 0;
  for (const alert of waiting) {
    const delivered = await sendMailWithin(
      {
        to: alert.email,
        subject: `${row.name} ${variant.volumeMl} mL voltou à loja`,
        paragraphs: [
          `O rótulo ${row.name} (${variant.volumeMl} mL) que você pediu para acompanhar está disponível de novo na loja da Esquina da Cachaça.`,
          "Este foi o único aviso: sua inscrição foi encerrada.",
        ],
        action: { label: "Ver o rótulo", url: new URL(`/loja/produto/${row.slug}`, origin).toString() },
      },
      4000,
    );
    if (delivered) {
      await db.delete(restockAlerts).where(and(eq(restockAlerts.id, alert.id), eq(restockAlerts.variantId, variantId)));
      sent++;
    }
  }
  return sent;
}
