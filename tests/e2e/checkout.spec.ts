import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { E2E_FAKE_ASAAS_PORT, E2E_WEBHOOK_TOKEN } from "../../playwright.config";
import { E2E_DATABASE_URL } from "../support/databases";

const sql = postgres(E2E_DATABASE_URL, { max: 1 });
test.afterAll(async () => {
  await sql.end();
});

test("Pix registration from the course page to the confirmed order @cross", async ({ page, request, browserName }) => {
  const slug = `curso-e2e-${browserName}-${Date.now()}`;
  await sql`insert into activities (type, slug, title, summary, description, status, price_cents, capacity, starts_at, location)
    values ('course', ${slug}, 'Curso de Harmonização E2E', 'Harmonização de cachaças com pratos brasileiros.', 'Programa completo do curso de teste.', 'open', 25000, 12, now() + interval '20 days', 'Esquina da Cachaça')`;

  await page.goto(`/cursos/${slug}`);
  await expect(page.locator("h1")).toHaveText("Curso de Harmonização E2E");
  await page.locator("#name").fill("Comprador de Teste");
  await page.locator("#email").fill("comprador@example.com");
  await page.locator("#phone").fill("(61) 99999-0000");
  await page.locator("#taxId").fill("529.982.247-25");
  await page.locator("input[name=billingType][value=PIX]").check();
  await page.locator("input[name=adult]").check();
  await page.locator("input[name=acceptTerms]").check();
  await page.getByRole("button", { name: /Ir para o pagamento/ }).click();

  await expect(page).toHaveURL(/\/pedido\/EC-[A-Z0-9]{8}\?t=/);
  await expect(page.locator("h1")).toHaveText("Aguardando pagamento");
  await expect(page.getByLabel("Pix copia e cola")).toHaveValue(/br\.gov\.bcb\.pix/);

  const [charge] = await sql<{ asaas_payment_id: string }[]>`select p.asaas_payment_id from payments p
    join orders o on o.id = p.order_id join activities a on a.id = o.activity_id where a.slug = ${slug}`;
  expect(charge).toBeTruthy();
  await request.post(`http://127.0.0.1:${E2E_FAKE_ASAAS_PORT}/v3/__pay/${charge?.asaas_payment_id}`, { data: { status: "RECEIVED" } });
  const delivered = await request.post("/api/asaas/webhook", {
    headers: { "asaas-access-token": E2E_WEBHOOK_TOKEN },
    data: { id: `evt_${slug}`, event: "PAYMENT_RECEIVED", payment: { id: charge?.asaas_payment_id } },
  });
  expect(delivered.status()).toBe(200);

  await page.reload();
  await expect(page.locator("h1")).toHaveText("Inscrição confirmada");
});

test("a tampered order link is not found", async ({ page }) => {
  const response = await page.goto("/pedido/EC-ABCDEFGH?t=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  expect(response?.status()).toBe(404);
});
