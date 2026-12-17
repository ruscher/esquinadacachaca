import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "../db";
import { stockMovements, storeProducts, storeVariants } from "../db/schema";

/**
 * Shelf changes the team records by hand. Each one locks the SKU, writes the ledger
 * row and the running total in one transaction, and never lets the shelf drop below
 * what open quotes reserve. Sales are not recorded while requests are unpaid.
 */

export class StockRefused extends Error {}

export type ManualReason = "count" | "receipt" | "loss" | "return";

export const MANUAL_REASON_LABEL: Record<ManualReason, string> = {
  count: "Contagem (saldo apurado)",
  receipt: "Entrada de mercadoria",
  loss: "Perda ou quebra",
  return: "Devolução conferida",
};

/** `quantity` is the counted total for "count" and the number of bottles otherwise. Returns the new shelf total. */
export async function recordStock(variantId: string, reason: ManualReason, quantity: number, note: string, userId: string): Promise<number> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100_000) throw new StockRefused("Informe uma quantidade inteira válida.");
  if (reason !== "count" && quantity === 0) throw new StockRefused("Informe ao menos uma garrafa.");
  if (reason === "return" && note.length < 3) throw new StockRefused("Descreva a conferência da devolução antes de repor as garrafas.");
  return db.transaction(async (tx) => {
    const [variant] = await tx.select().from(storeVariants).where(eq(storeVariants.id, variantId)).for("no key update");
    if (!variant) throw new StockRefused("SKU não encontrado.");
    if (variant.onHand === null && reason !== "count") throw new StockRefused("Faça a contagem inicial deste SKU antes de registrar movimentos.");
    const current = variant.onHand ?? 0;
    let delta = quantity;
    if (reason === "count") delta = quantity - current;
    if (reason === "loss") delta = -quantity;
    const next = current + delta;
    if (next < variant.reserved) throw new StockRefused(`O saldo ficaria abaixo das ${variant.reserved} garrafa(s) reservadas em orçamentos.`);
    await tx.update(storeVariants).set({ onHand: next }).where(eq(storeVariants.id, variant.id));
    await tx.insert(stockMovements).values({ variantId: variant.id, reason, onHandDelta: delta, note: note || null, userId });
    return next;
  });
}

export type PriceChange = { variantId: string; sku: string; name: string; volumeMl: number; currentCents: number | null; partnerCents: number };

/** SKUs whose store price differs from the partner's reference price: the batch the administrator reviews. */
export async function pendingPartnerPrices(): Promise<PriceChange[]> {
  const rows = await db
    .select({
      variantId: storeVariants.id,
      sku: storeVariants.sku,
      name: storeProducts.name,
      volumeMl: storeVariants.volumeMl,
      currentCents: storeVariants.priceCents,
      partnerCents: storeVariants.partnerPriceCents,
    })
    .from(storeVariants)
    .innerJoin(storeProducts, eq(storeProducts.id, storeVariants.productId))
    .where(and(isNotNull(storeVariants.partnerPriceCents), sql`${storeVariants.priceCents} is distinct from ${storeVariants.partnerPriceCents}`))
    .orderBy(asc(storeProducts.sortOrder), asc(storeProducts.name), asc(storeVariants.volumeMl));
  return rows.flatMap((row) => (row.partnerCents === null ? [] : [{ ...row, partnerCents: row.partnerCents }]));
}

/**
 * Copies the partner price exactly onto the chosen SKUs. `seen` holds both prices each
 * SKU showed in the preview, so a catalog import or a price edited by someone else
 * between preview and approval is refused instead of approving a change nobody looked at.
 */
export async function approvePartnerPrices(seen: Map<string, { partnerCents: number; currentCents: number | null }>): Promise<PriceChange[]> {
  if (seen.size === 0) throw new StockRefused("Selecione ao menos um preço.");
  return db.transaction(async (tx) => {
    const ids = [...seen.keys()].sort();
    const rows = await tx
      .select({
        variantId: storeVariants.id,
        sku: storeVariants.sku,
        volumeMl: storeVariants.volumeMl,
        currentCents: storeVariants.priceCents,
        partnerCents: storeVariants.partnerPriceCents,
        name: storeProducts.name,
      })
      .from(storeVariants)
      .innerJoin(storeProducts, eq(storeProducts.id, storeVariants.productId))
      .where(inArray(storeVariants.id, ids))
      .orderBy(asc(storeVariants.id))
      .for("no key update", { of: storeVariants });
    if (rows.length !== ids.length) throw new StockRefused("Um dos SKUs não existe mais. Revise a lista.");
    const now = new Date();
    const applied: PriceChange[] = [];
    for (const row of rows) {
      const shown = seen.get(row.variantId);
      if (row.partnerCents === null || row.partnerCents !== shown?.partnerCents || row.currentCents !== shown.currentCents)
        throw new StockRefused(`O preço de ${row.sku} mudou desde a prévia. Revise a lista.`);
      await tx.update(storeVariants).set({ priceCents: row.partnerCents, priceConfirmedAt: now }).where(eq(storeVariants.id, row.variantId));
      applied.push({ ...row, partnerCents: row.partnerCents });
    }
    return applied;
  });
}
