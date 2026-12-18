import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import postgres from "postgres";
import { E2E_FAKE_ASAAS_PORT } from "../../playwright.config";
import { createAdmin, signIn, type TestAdmin } from "../support/admin-session";
import { E2E_DATABASE_URL } from "../support/databases";

const sql = postgres(E2E_DATABASE_URL, { max: 1 });
let admin: TestAdmin;

test.beforeAll(async () => {
  admin = await createAdmin(sql);
});
test.afterAll(async () => {
  await sql.end();
});

test.describe.configure({ mode: "serial", timeout: 120_000 });

async function gatewayCalls(page: Page): Promise<number> {
  const response = await page.request.get(`http://127.0.0.1:${E2E_FAKE_ASAAS_PORT}/v3/__calls`);
  return ((await response.json()) as { count: number }).count;
}

async function passAgeCheck(page: Page, result: "Simular maior de 18" | "Simular menor de 18") {
  await page.goto("/loja");
  await expect(page).toHaveURL(/\/loja\/idade\?voltar=/);
  await page.getByRole("button", { name: "Verificar minha idade" }).click();
  await expect(page).toHaveURL(/\/loja\/idade\/simulador/);
  await page.getByRole("button", { name: result }).click();
}

async function adultVisitor(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await passAgeCheck(page, "Simular maior de 18");
  await expect(page).toHaveURL(/\/loja$/);
  return page;
}

const variant = async (sku: string) =>
  (
    await sql<{ price_cents: number | null; on_hand: number | null; reserved: number }[]>`
    select price_cents, on_hand, reserved from store_variants where sku = ${sku}`
  )[0];

test("a minor is refused and the store stays closed", async ({ page }) => {
  await passAgeCheck(page, "Simular menor de 18");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.location.pathname)).toBe("/loja/idade/retorno");
  const again = await page.goto("/loja/produto/remedin-prata");
  expect(again?.url()).toContain("/loja/idade?voltar=");
});

test("an adult sends a request without payment and the team answers it", async ({ browser }) => {
  const team = await (await browser.newContext()).newPage();
  await signIn(team, sql, admin);

  // The administrator approves one reference price and counts the shelf.
  await team.goto("/admin/loja/precos");
  await team.getByLabel("Aprovar REM-PRA-50", { exact: true }).check();
  await team.getByLabel(/Conferi os valores marcados/).check();
  await team.getByRole("button", { name: "Aprovar preços marcados" }).click();
  await expect(team.getByText("Alterações salvas.")).toBeVisible();
  expect((await variant("REM-PRA-50"))?.price_cents).toBe(1250);

  const [prata] = await sql<{ id: string; variant_id: string }[]>`
    select p.id, v.id as variant_id from store_products p join store_variants v on v.product_id = p.id where v.sku = 'REM-PRA-50'`;
  await team.goto(`/admin/loja/produtos/${prata?.id}`);
  await team.locator(`#reason-${prata?.variant_id}`).selectOption("count");
  await team.locator(`#quantity-${prata?.variant_id}`).fill("10");
  await team
    .locator("form", { has: team.locator(`#quantity-${prata?.variant_id}`) })
    .getByRole("button", { name: "Registrar movimento" })
    .click();
  await expect(team.getByText("Alterações salvas.")).toBeVisible();
  expect(await variant("REM-PRA-50")).toMatchObject({ on_hand: 10, reserved: 0 });

  const callsBefore = await gatewayCalls(team);

  // A priced, counted bottle and an unpriced one go into the same request.
  const customer = await adultVisitor(browser);
  await customer.goto("/loja/produto/remedin-prata?volume=50");
  await customer.getByLabel("Quantidade").fill("2");
  await customer.getByRole("button", { name: "Adicionar ao carrinho" }).click();
  await expect(customer).toHaveURL(/\/loja\/carrinho/);
  await customer.goto("/loja/produto/remedin-amburana?volume=750");
  await customer.getByRole("button", { name: "Adicionar para orçamento" }).click();
  await expect(customer.getByText("Subtotal conhecido: R$ 25,00")).toBeVisible();
  await expect(customer.getByText(/1 item aguarda preço ou saldo/)).toBeVisible();

  await customer.getByRole("link", { name: "Continuar", exact: true }).click();
  await customer.getByLabel("Retirar na Esquina (sem frete)").check();
  await customer.getByLabel("Nome").fill("Cliente E2E");
  await customer.getByLabel("Telefone ou WhatsApp").fill("(61) 99999-0000");
  await customer.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(customer.getByText("Total a confirmar no orçamento da equipe.")).toBeVisible();
  await customer.getByLabel(/Li as condições da solicitação/).check();
  await customer.getByLabel(/maior de 18 anos, com documento/).check();
  await customer.getByRole("button", { name: "Enviar pedido sem pagamento" }).click();

  await expect(customer.getByRole("heading", { level: 1 })).toHaveText("Pedido recebido · aguardando análise");
  const code = (await customer.locator(".eyebrow").first().textContent())?.match(/LJ-[A-Z0-9]{8}/)?.[0];
  expect(code).toBeTruthy();
  const privateLink = (await customer.locator(".order__link").textContent()) ?? "";
  expect(privateLink).toContain("?t=");
  await customer.goto(`/loja/pedido/${code}`);
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText("Pedido recebido · aguardando análise");
  await expect(customer.getByText("Pagamento: não iniciado. Nenhum valor foi cobrado.")).toBeVisible();

  // Without SMTP the request still reaches the queue, and nothing touched the gateway.
  expect(await gatewayCalls(team)).toBe(callsBefore);
  const [order] = await sql<{ id: string; notified_at: Date | null; payment_status: string }[]>`
    select id, notified_at, payment_status from store_orders where code = ${code ?? ""}`;
  expect(order).toMatchObject({ notified_at: null, payment_status: "not_started" });

  // The private link opened before the age check keeps its token out of the check's URL.
  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(new URL(privateLink).pathname + new URL(privateLink).search);
  await expect(elsewhere).toHaveURL(/\/loja\/idade\?voltar=/);
  expect(elsewhere.url()).not.toContain("t%3D");
  await elsewhere.getByRole("button", { name: "Verificar minha idade" }).click();
  await elsewhere.getByRole("button", { name: "Simular maior de 18" }).click();
  await expect(elsewhere).toHaveURL(new RegExp(`/loja/pedido/${code}$`));
  await expect(elsewhere.getByRole("heading", { level: 1 })).toHaveText("Pedido recebido · aguardando análise");

  // Knowing the protocol is not enough to read it.
  const stranger = await adultVisitor(browser);
  expect((await stranger.goto(`/loja/pedido/${code}`))?.status()).toBe(404);
  expect((await stranger.goto(`/loja/pedido/${code}?t=${"x".repeat(43)}`))?.status()).toBe(404);

  // The team answers with a written quote and reserves the counted bottles.
  await team.goto("/admin/loja?situacao=open");
  await team.getByRole("link", { name: code ?? "" }).click();
  await team.getByLabel("Produtos (R$)").fill("135,00");
  await team.getByLabel(/Reservar as garrafas contadas/).check();
  await team.getByLabel("Mensagem ao cliente").fill("Amburana 750 mL disponível na loja; retirada a partir de amanhã.");
  await team.getByRole("button", { name: "Enviar orçamento" }).click();
  await expect(team.getByText("Alterações salvas.")).toBeVisible();
  expect((await variant("REM-PRA-50"))?.reserved).toBe(2);

  await customer.reload();
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText("Orçamento enviado");
  await expect(customer.getByText("Total: R$ 135,00")).toBeVisible();
  await customer.getByRole("button", { name: "Confirmo meu interesse" }).click();
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText("Interesse confirmado");

  // Cancelling gives the reservation back once.
  await team.reload();
  await team.getByLabel("Motivo do cancelamento (o cliente vê)").fill("Cliente desistiu por telefone.");
  await team.getByLabel(/Cancelar e liberar as reservas/).check();
  await team.getByRole("button", { name: "Cancelar pedido" }).click();
  await expect(team.getByText("Alterações salvas.")).toBeVisible();
  expect(await variant("REM-PRA-50")).toMatchObject({ on_hand: 10, reserved: 0 });
  expect(await gatewayCalls(team)).toBe(callsBefore);
});

test("a partner with store labels is hidden, not deleted", async ({ browser }) => {
  const team = await (await browser.newContext()).newPage();
  await signIn(team, sql, admin);
  const [remedin] = await sql<{ id: string }[]>`select id from partners where slug = 'cachaca-remedin'`;
  await team.goto(`/admin/parceiros/${remedin?.id}`);
  await team.getByLabel(/Confirmo a remoção definitiva/).check();
  const response = await Promise.all([
    team.waitForResponse((reply) => reply.request().method() === "POST"),
    team.getByRole("button", { name: "Remover" }).click(),
  ]);
  expect(response[0].status()).toBe(409);
  await expect(team.getByRole("alert")).toContainText("não pode ser removido");
  expect(await sql`select 1 from partners where id = ${remedin?.id ?? ""}`).toHaveLength(1);
});

async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return results.violations.map((violation) => `${page.url()} ${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
}

test("store screens pass axe WCAG 2.2 AA @cross", async ({ browser, page }) => {
  await page.goto("/loja/idade");
  const violations = await axeViolations(page);
  const customer = await adultVisitor(browser);
  const errors: string[] = [];
  customer.on("pageerror", (error) => errors.push(error.message));
  for (const path of ["/loja", "/loja?madeira=amburana&ordem=nome", "/loja/produto/remedin-amburana", "/loja/parceiros/cachaca-remedin", "/loja/carrinho"]) {
    await customer.goto(path);
    await expect(customer.locator("h1")).toHaveCount(1);
    violations.push(...(await axeViolations(customer)));
  }
  await customer.goto("/loja/produto/remedin-amburana?volume=750");
  await customer.getByRole("button", { name: "Adicionar para orçamento" }).click();
  violations.push(...(await axeViolations(customer)));
  await customer.goto("/loja/checkout");
  await customer.getByLabel("Nome").fill("Cliente E2E");
  await customer.getByLabel("Telefone ou WhatsApp").fill("61999990000");
  await customer.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(customer.getByRole("heading", { name: "Revisão" })).toBeVisible();
  violations.push(...(await axeViolations(customer)));
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});
