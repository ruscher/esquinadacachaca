import { and, eq, gt, or, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db";
import { orders } from "../db/schema";

/**
 * Seats held by an activity: confirmed orders plus pending ones whose hold has
 * not expired. Inside the checkout transaction the activity row is locked first
 * (`for update`), so two buyers of the last seat are serialized.
 */
export async function seatsTaken(executor: Database | Transaction, activityId: string, now = new Date()): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.activityId, activityId), or(eq(orders.status, "confirmed"), and(eq(orders.status, "pending"), gt(orders.holdExpiresAt, now)))));
  return row?.count ?? 0;
}
