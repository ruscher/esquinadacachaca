/**
 * Creates the first administrator: `pnpm admin:create email@dominio "Nome"`.
 * Prints a one-time password; the panel then requires a new password change
 * by choice and enrollment of two-step verification before anything else.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema.ts";
import { hashPassword, randomToken } from "../src/lib/crypto.ts";

const [email, ...nameParts] = process.argv.slice(2);
const name = nameParts.join(" ").trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 3) {
  console.error('Uso: pnpm admin:create email@dominio.com.br "Nome Completo"');
  process.exit(2);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = postgres(url, { max: 1 });
try {
  const password = randomToken(15);
  await drizzle(client, { schema })
    .insert(schema.users)
    .values({ email: email.trim().toLowerCase(), name, role: "admin", passwordHash: await hashPassword(password) });
  console.log(`Administrador criado: ${email}\nSenha provisória (exibida uma única vez): ${password}`);
} finally {
  await client.end();
}
