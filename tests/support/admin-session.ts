import { expect, type Page } from "@playwright/test";
import type { Sql } from "postgres";
import { E2E_SESSION_SECRET } from "../../playwright.config";
import { hashPassword, newTotpSecret, seal, totpCode } from "../../src/lib/crypto";

export type TestAdmin = { email: string; password: string; secret: string };

/** A user with two-step verification already enabled, so sign-in lands on the panel. */
export async function createAdmin(sql: Sql, role: "admin" | "operacional" | "editor" | "financeiro" = "admin"): Promise<TestAdmin> {
  const admin = { email: `e2e-${role}-${Date.now()}@example.com`, password: "senha-de-teste-bem-longa", secret: newTotpSecret() };
  await sql`insert into users (email, name, role, password_hash, totp_secret, totp_enabled_at)
    values (${admin.email}, ${`E2E ${role}`}, ${role}, ${await hashPassword(admin.password)}, ${seal(admin.secret, E2E_SESSION_SECRET)}, now())`;
  return admin;
}

export async function signIn(page: Page, sql: Sql, admin: TestAdmin): Promise<void> {
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail").fill(admin.email);
  await page.getByLabel("Senha").fill(admin.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/verificacao/);
  // A code is accepted once per 30 s step; wait for a fresh step if a previous sign-in used this one.
  const used = await sql<{ step: number | null }[]>`select totp_last_step as step from users where email = ${admin.email}`;
  let step = Math.floor(Date.now() / 30_000);
  const last = used[0]?.step ?? null;
  if (last !== null && last >= step) {
    await page.waitForTimeout((last + 1) * 30_000 - Date.now() + 500);
    step = last + 1;
  }
  await page.getByLabel("Código").fill(totpCode(admin.secret, step));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}
