import { DATABASE_URL } from "astro:env/server";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// One small pool per function instance; `prepare: false` keeps it compatible
// with transaction-mode poolers (Neon, Supabase, PgBouncer).
const client = postgres(DATABASE_URL, { max: 5, prepare: false, idle_timeout: 20 });

export const db = drizzle(client, { schema });
export type Database = typeof db;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
