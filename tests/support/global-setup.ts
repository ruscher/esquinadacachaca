import { execFileSync } from "node:child_process";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { TEST_DATABASE_URL } from "./databases";

/** Recreates a disposable database with the migrations and the real content seed. */
export async function resetDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);
  // Dropped on every run, so only a database named for tests is accepted.
  if (!/^[a-z0-9_]+_(test|e2e)$/.test(name)) throw new Error(`Refusing to recreate "${name}": the name must end in _test or _e2e`);
  const server = postgres(url.replace(/\/[^/]+$/, "/postgres"), { max: 1, onnotice: () => {} });
  await server.unsafe(`drop database if exists "${name}" with (force)`);
  await server.unsafe(`create database "${name}"`);
  // A disposable database needs no durable commits; waiting on WAL flushes stalls tests on slow disks.
  await server.unsafe(`alter database "${name}" set synchronous_commit = off`);
  await server.end();
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "database/migrations" });
  await client.end();
  execFileSync(process.execPath, ["database/seed.ts"], { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}

export default async function setup(): Promise<void> {
  await resetDatabase(TEST_DATABASE_URL);
}
