import { expect, test } from "@playwright/test";

test("admin routes require a session", async ({ page, request }) => {
  for (const path of ["/admin", "/admin/pedidos", "/admin/usuarios", "/admin/%70edidos", "/admin/pedidos/00000000-0000-0000-0000-000000000000"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(303);
    expect(response.headers().location, path).toMatch(/^\/admin\/entrar/);
  }
  for (const path of ["/admin/financeiro.csv?ano=2026", "/admin/newsletter.csv"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(303);
  }
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/entrar/);
});

test("wrong credentials are refused without revealing the account", async ({ page }) => {
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail").fill("ninguem@example.com");
  await page.getByLabel("Senha").fill("senha-errada-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
});

test("cross-site form posts are rejected", async ({ request }) => {
  const response = await request.post("/admin/entrar", {
    form: { email: "a@b.co", password: "x" },
    headers: { Origin: "https://attacker.example" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
});

test("cron and webhook endpoints refuse requests without their secrets", async ({ request }) => {
  expect((await request.get("/api/cron/payments")).status()).toBe(401);
  expect((await request.post("/api/asaas/webhook", { data: { id: "evt_1", event: "PAYMENT_RECEIVED" } })).status()).toBe(401);
});
