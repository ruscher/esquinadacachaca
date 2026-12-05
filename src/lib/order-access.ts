import { eq } from "drizzle-orm";
import { db } from "../db";
import { activities, orders, payments } from "../db/schema";
import { safeEqual, sha256 } from "./crypto";

/**
 * The customer's order link carries a random token; only its hash is stored.
 * A wrong code or token answers exactly like a missing order.
 */
export async function orderForCustomer(code: string, token: string) {
  if (!/^EC-[A-Z0-9]{8}$/.test(code) || token.length < 20 || token.length > 100) return null;
  const order = await db.query.orders.findFirst({ where: eq(orders.code, code) });
  if (!order || !safeEqual(order.accessTokenHash, sha256(token))) return null;
  const [activity, charges] = await Promise.all([
    order.activityId ? db.query.activities.findFirst({ where: eq(activities.id, order.activityId) }) : null,
    db.select().from(payments).where(eq(payments.orderId, order.id)),
  ]);
  return { order, activity: activity ?? null, charges };
}
