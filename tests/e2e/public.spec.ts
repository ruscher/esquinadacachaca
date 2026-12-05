import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const PAGES = [
  "/",
  "/a-esquina",
  "/restaurante",
  "/cardapio",
  "/bar-lamparina",
  "/emporio",
  "/fundadores",
  "/cursos",
  "/agenda",
  "/clube",
  "/pingou-noticia",
  "/pingou-noticia/parceria-com-a-anpaq",
  "/galeria",
  "/parceiros",
  "/contato",
  "/privacidade",
  "/consumo-responsavel",
];

/** Collects console errors (CSP violations included) while the page loads. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const path of PAGES) {
  test(`${path} renders cleanly and passes axe WCAG 2.2 AA @cross`, async ({ page }) => {
    const errors = watchErrors(page);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("client-requested content is in place", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Comida brasileira harmonizada com cachaça.");
  await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Pingou Notícia" })).toBeAttached();
  await expect(page.getByRole("link", { name: "contato@esquinadacachacadf.com.br" }).first()).toBeVisible();

  await page.goto("/restaurante");
  await expect(page.locator("h1")).toHaveText("Comida brasileira harmonizada com as melhores cachaças do Brasil");

  await page.goto("/cursos");
  await expect(page.getByText("Fique atento à nossa agenda de cursos exclusivos.")).toBeVisible();

  await page.goto("/fundadores");
  const names = await page.locator("main h2").allTextContents();
  expect(names).toContain("Diego Peixoto Jacob");
  expect(names).not.toContain("Cid Faria");
  await expect(page.getByText("estagiário do chef Erick Jacquin")).toBeVisible();

  for (const path of ["/", "/a-esquina", "/cursos", "/clube", "/restaurante"]) {
    await page.goto(path);
    const text = (await page.locator("body").textContent()) ?? "";
    expect(text, path).not.toMatch(/dia do cachaceiro/i);
    expect(text, path).not.toMatch(/R\$\s*350/);
    expect(text, path).not.toMatch(/abertura dia 13/i);
  }
});

test("unknown pages answer 404 with the brand page", async ({ page }) => {
  const response = await page.goto("/pagina-que-nao-existe");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toContainText("não está no cardápio");
  expect((await page.goto("/cursos/nao-existe"))?.status()).toBe(404);
});

test("security headers and CSP are sent", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe-inline");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
});

test("mobile menu opens, closes and navigates @mobile", async ({ page }) => {
  await page.goto("/");
  const menu = page.locator("#site-menu");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await menu.getByRole("link", { name: "Restaurante" }).click();
  await expect(page).toHaveURL(/\/restaurante$/);
});

test("gallery lightbox works with the keyboard", async ({ page }) => {
  await page.goto("/galeria");
  const first = page.locator("[data-gallery] a").first();
  await first.click();
  const dialog = page.locator("dialog[data-lightbox]");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".lightbox__counter")).toContainText("1 de");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator(".lightbox__counter")).toContainText("2 de");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(first).toBeFocused();
});

test("contact form validates, stores and confirms", async ({ page }) => {
  await page.goto("/contato");
  await page.getByRole("button", { name: /Enviar mensagem/ }).click();
  await expect(page.locator(".field-error").first()).toBeVisible();
  await page.locator("#name").fill("Visitante de Teste");
  await page.locator("#email").fill("visitante@example.com");
  await page.locator("#message").fill("Gostaria de reservar uma mesa para dez pessoas.");
  await page.locator("main form input[name=consent]").check();
  await page.getByRole("button", { name: /Enviar mensagem/ }).click();
  await expect(page).toHaveURL(/enviado=1/);
  await expect(page.locator("main").getByRole("status")).toContainText("Mensagem enviada");
});

test("news search filters results", async ({ page }) => {
  await page.goto("/pingou-noticia?q=ANPAQ");
  await expect(page.locator("main").getByRole("status")).toContainText("1 resultado");
  await page.goto("/pingou-noticia?q=inexistente-xyz");
  await expect(page.getByText("Nenhuma notícia encontrada")).toBeVisible();
});
