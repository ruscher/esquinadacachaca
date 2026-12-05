import { execFileSync } from "node:child_process";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { TEST_DATABASE_URL } from "../../vitest.config";

/** Fresh schema and content for each run: migrations, then the real seed. */
export default async function setup(): Promise<void> {
  const name = new URL(TEST_DATABASE_URL).pathname.slice(1);
  // Recreated on every run, so only a database named for tests is accepted.
  if (!/^[a-z0-9_]+_test$/.test(name)) throw new Error(`Refusing to recreate "${name}": the test database name must end in _test`);
  const server = postgres(TEST_DATABASE_URL.replace(/\/[^/]+$/, "/postgres"), { max: 1, onnotice: () => {} });
  await server.unsafe(`drop database if exists "${name}" with (force)`);
  await server.unsafe(`create database "${name}"`);
  await server.end();
  const client = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "database/migrations" });
  await client.end();
  execFileSync(process.execPath, ["database/seed.ts"], { env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: "inherit" });
}
