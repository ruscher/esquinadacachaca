import { expect, type Page, test } from "@playwright/test";
import postgres from "postgres";
import { E2E_SESSION_SECRET } from "../../playwright.config";
import { hashPassword, newTotpSecret, seal, totpCode } from "../../src/lib/crypto";
import { E2E_DATABASE_URL } from "../support/databases";

const sql = postgres(E2E_DATABASE_URL, { max: 1 });
const EMAIL = `admin-${Date.now()}@example.com`;
const PASSWORD = "senha-de-teste-bem-longa";
const SECRET = newTotpSecret();

test.beforeAll(async () => {
  await sql`insert into users (email, name, role, password_hash, totp_secret, totp_enabled_at)
    values (${EMAIL}, 'Admin E2E', 'admin', ${await hashPassword(PASSWORD)}, ${seal(SECRET, E2E_SESSION_SECRET)}, now())`;
});
test.afterAll(async () => {
  await sql.end();
});

async function signIn(page: Page) {
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/verificacao/);
  // A code is accepted once per 30 s step; wait for a fresh step if a previous test used this one.
  const used = await sql<{ step: number | null }[]>`select totp_last_step as step from users where email = ${EMAIL}`;
  let step = Math.floor(Date.now() / 30_000);
  if (used[0]?.step !== null && used[0]?.step !== undefined && used[0].step >= step) {
    await page.waitForTimeout((used[0].step + 1) * 30_000 - Date.now() + 500);
    step = used[0].step + 1;
  }
  await page.getByLabel("Código").fill(totpCode(SECRET, step));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

// Each sign-in may wait up to 30 s for a fresh TOTP step (codes are single-use).
test.describe.configure({ mode: "serial", timeout: 90_000 });

test("every panel screen loads for an administrator", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  for (const path of [
    "/admin",
    "/admin/pedidos",
    "/admin/clientes",
    "/admin/clientes?q=teste",
    "/admin/financeiro",
    "/admin/atividades",
    "/admin/atividades/nova",
    "/admin/mensagens",
    "/admin/noticias",
    "/admin/noticias/nova",
    "/admin/paginas",
    "/admin/paginas/privacidade",
    "/admin/fundadores",
    "/admin/fundadores/novo",
    "/admin/parceiros",
    "/admin/parceiros/novo",
    "/admin/cardapio",
    "/admin/galeria",
    "/admin/midia",
    "/admin/newsletter",
    "/admin/configuracoes",
    "/admin/configuracoes?aba=pagamentos",
    "/admin/usuarios",
    "/admin/auditoria",
    "/admin/conta",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator("h1"), path).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("content edits reach the public site", async ({ page }) => {
  await signIn(page);

  await page.goto("/admin/noticias/nova");
  await page.locator("#field-title").fill("Nova turma de harmonização anunciada");
  await page.locator("#field-excerpt").fill("A Esquina anuncia uma nova turma de harmonização com cachaças.");
  await page
    .locator("#field-body")
    .fill("A nova turma reúne pratos brasileiros e cachaças de alambique em aulas práticas.\n\n- Aulas práticas\n- Turmas reduzidas");
  await page.locator("#field-publishedAt").fill("2026-12-01T10:00");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(/\/admin\/noticias\?ok=criado/);
  await page.goto("/pingou-noticia/nova-turma-de-harmonizacao-anunciada");
  await expect(page.locator("h1")).toHaveText("Nova turma de harmonização anunciada");
  await expect(page.locator(".prose li")).toHaveCount(2);

  await page.goto("/admin/atividades/nova");
  await page.locator("#field-title").fill("Degustação de cachaças envelhecidas");
  await page.locator("#field-summary").fill("Seis cachaças, seis madeiras, uma noite de prova guiada.");
  await page.locator("#field-description").fill("Prova guiada de cachaças envelhecidas em madeiras brasileiras e carvalho.");
  await page.locator("#field-type").selectOption("event");
  await page.locator("#field-status").selectOption("open");
  await page.locator("#field-startsAt").fill("2027-03-10T19:00");
  await page.locator("#field-capacity").fill("20");
  await page.locator("#field-price").fill("120,00");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(/\/admin\/atividades\?ok=criado/);
  await page.goto("/agenda/degustacao-de-cachacas-envelhecidas");
  await expect(page.locator(".register__price")).toHaveText("R$ 120,00");

  await page.goto("/admin/atividades/nova");
  await page.locator("#field-title").fill("Curso sem preço");
  await page.locator("#field-summary").fill("Tentativa de abrir inscrições sem preço.");
  await page.locator("#field-description").fill("Esta atividade não pode abrir inscrições sem preço definido.");
  await page.locator("#field-status").selectOption("open");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator("#field-price-error")).toContainText("Defina o preço");

  await page.goto("/admin/configuracoes?aba=site");
  await page.locator("#field-phoneDisplay").fill("(61) 98191-0353");
  await page.locator("#field-directions").fill("Na comercial da 704/705 Norte, no andar de cima do Esquina Mineira.");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(/ok=salvo/);
  await page.goto("/contato");
  await expect(page.getByText("no andar de cima do Esquina Mineira.")).toBeVisible();
});

test("uploads without Blob storage fail with an explicit message", async ({ page }) => {
  // The production build refuses local disk (read-only on Vercel); processing is covered in tests/integration/media.test.ts.
  await signIn(page);
  await page.goto("/admin/midia");
  await page.locator("#file").setInputFiles("public/brand/og-default.jpg");
  await page.locator("#alt").fill("Assinatura da Esquina da Cachaça sobre fundo verde");
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.locator(".notice--error")).toContainText("BLOB_READ_WRITE_TOKEN");
});

test("a provisional password leads to the password change, then to 2FA enrollment", async ({ page }) => {
  const email = `novo-admin-${Date.now()}@example.com`;
  await sql`insert into users (email, name, role, password_hash, password_change_required)
    values (${email}, 'Novo Admin E2E', 'admin', ${await hashPassword(PASSWORD)}, true)`;
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/admin\/conta$/);
  await page.goto("/admin/pedidos");
  await expect(page).toHaveURL(/\/admin\/conta$/);
  await page.getByLabel("Senha atual").fill(PASSWORD);
  await page.getByLabel("Nova senha").fill("outra-senha-bem-longa-2026");
  await page.getByLabel("Repita a senha").fill("outra-senha-bem-longa-2027");
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.locator("#field-confirm-error")).toContainText("não coincidem");
  await expect(page.getByLabel("Repita a senha")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Senha atual").fill(PASSWORD);
  await page.getByLabel("Nova senha").fill("outra-senha-bem-longa-2026");
  await page.getByLabel("Repita a senha").fill("outra-senha-bem-longa-2026");
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page).toHaveURL(/\/admin\/conta\/2fa$/);
  const qr = page.getByRole("img", { name: /QR Code/ });
  await expect(qr).toBeVisible();
  expect(await qr.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
});

test("editors cannot reach finance or users", async ({ page }) => {
  const email = `editor-${Date.now()}@example.com`;
  await sql`insert into users (email, name, role, password_hash) values (${email}, 'Editor E2E', 'editor', ${await hashPassword(PASSWORD)})`;
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  for (const path of ["/admin/financeiro", "/admin/usuarios", "/admin/pedidos", "/admin/auditoria", "/admin/financeiro.csv?ano=2026"]) {
    expect((await page.goto(path))?.status(), path).toBe(403);
  }
  expect((await page.goto("/admin/noticias"))?.status()).toBe(200);
  await expect(page.getByRole("navigation", { name: "Painel" }).getByRole("link", { name: "Financeiro" })).toHaveCount(0);
});
