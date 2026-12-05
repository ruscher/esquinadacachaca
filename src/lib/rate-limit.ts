import { sql } from "drizzle-orm";
import { db } from "../db";
import { sha256 } from "./crypto";

/**
 * Fixed-window counter shared by every function instance (serverless memory is
 * not). Returns false once `limit` hits arrive inside `windowSeconds`.
 * Callers pass identifiers such as an IP or e-mail; only their hash is stored.
 */
export async function allowHit(action: string, identifier: string, limit: number, windowSeconds: number): Promise<boolean> {
  const key = `${action}:${sha256(identifier.toLowerCase())}`;
  const window = `${windowSeconds} seconds`;
  const rows = await db.execute<{ hits: number }>(sql`
    insert into rate_limits (key, window_start, hits) values (${key}, now(), 1)
    on conflict (key) do update set
      hits = case when rate_limits.window_start < now() - ${window}::interval then 1 else rate_limits.hits + 1 end,
      window_start = case when rate_limits.window_start < now() - ${window}::interval then now() else rate_limits.window_start end
    returning hits`);
  return (rows[0]?.hits ?? 0) <= limit;
}

export async function clearHits(action: string, identifier: string): Promise<void> {
  await db.execute(sql`delete from rate_limits where key = ${`${action}:${sha256(identifier.toLowerCase())}`}`);
}
