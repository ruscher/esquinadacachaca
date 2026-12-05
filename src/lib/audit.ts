import type { APIContext } from "astro";
import { db } from "../db";
import { auditLogs } from "../db/schema";

/**
 * Records an administrative action. `detail` names what changed (fields,
 * statuses, amounts), never personal data or secrets.
 */
export async function audit(context: Pick<APIContext, "locals">, action: string, entity: string, entityId: string | null, detail?: Record<string, unknown>) {
  await db.insert(auditLogs).values({ userId: context.locals.session?.user.id ?? null, action, entity, entityId, detail: detail ?? null });
}
