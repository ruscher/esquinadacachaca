import { expect, type Locator, test } from "@playwright/test";

const TORRESMO = "/images/photos/torresmo-cobre-";
const TORRESMO_ALT = "Torresmo dourado com limão, pimentas vermelhas e ervas em uma panela de cobre sobre mesa de madeira";
const OLD_PAN = "/images/photos/charcutaria-";

/** Scrolls a lazy image into view, waits until it decoded and returns the file the browser picked. */
async function loadedSource(image: Locator): Promise<string> {
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => (element.complete ? element.naturalWidth : 0))).toBeGreaterThan(0);
  return image.evaluate((element: HTMLImageElement) => element.currentSrc);
}

async function photoSources(container: Locator): Promise<string[]> {
  return container.locator("img").evaluateAll((images) => images.map((image) => (image as HTMLImageElement).getAttribute("src") ?? ""));
}

test("home restaurant section shows the torresmo @cross", async ({ page }) => {
  await page.goto("/");
  const section = page.locator(".restaurant");
  const photo = section.locator(".restaurant__media img");
  expect(await loadedSource(photo)).toContain(TORRESMO);
  await expect(photo).toHaveAttribute("alt", TORRESMO_ALT);
  await expect(section.getByRole("link", { name: "Conheça o restaurante" })).toHaveAttribute("href", "/restaurante");
  await expect(section.getByRole("link", { name: "Reservar mesa" })).toHaveAttribute("href", /wa\.me|whatsapp/);
  // The opening photo stays the dining room.
  expect(await loadedSource(page.locator(".hero__photo img"))).toContain("/images/photos/salao-prateleiras-");
  expect((await photoSources(page.locator(".moments"))).some((src) => src.includes(TORRESMO))).toBe(false);
  expect((await photoSources(page.locator("main"))).some((src) => src.includes(OLD_PAN))).toBe(false);
});

test("restaurant page pairs the torresmo with the dining-room cover @cross", async ({ page }) => {
  await page.goto("/restaurante");
  expect(await loadedSource(page.locator(".page-hero__photo img"))).toContain("/images/photos/salao-amplo-");
  const trio = page.locator(".intro__photos img");
  await expect(trio).toHaveCount(3);
  expect(await loadedSource(trio.first())).toContain(TORRESMO);
  await expect(trio.first()).toHaveAttribute("alt", TORRESMO_ALT);
  for (const image of await trio.all()) expect(await loadedSource(image)).not.toBe("");
  expect((await photoSources(page.locator("main"))).some((src) => src.includes(OLD_PAN))).toBe(false);
});

test("A Esquina restaurant card shows the torresmo @cross", async ({ page }) => {
  await page.goto("/a-esquina");
  const card = page.locator(".space", { has: page.getByRole("link", { name: "Restaurante", exact: true }) });
  const photo = card.locator("img");
  expect(await loadedSource(photo)).toContain(TORRESMO);
  await expect(photo).toHaveAttribute("alt", TORRESMO_ALT);
});

test("gallery opens the torresmo in the lightbox @cross", async ({ page }) => {
  await page.goto("/galeria");
  const album = page.locator("#o-espaco");
  expect((await photoSources(album)).some((src) => src.includes(OLD_PAN))).toBe(false);
  const link = album.locator("[data-gallery] a", { has: page.locator(`img[alt="${TORRESMO_ALT}"]`) });
  await expect(link).toHaveCount(1);
  expect(await loadedSource(link.locator("img"))).toContain(TORRESMO);

  await link.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog[data-lightbox]");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("figcaption")).toHaveText(TORRESMO_ALT);
  const enlarged = dialog.locator("img");
  await expect(enlarged).toHaveAttribute("alt", TORRESMO_ALT);
  expect(await loadedSource(enlarged)).toContain(TORRESMO);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(link).toBeFocused();
});

test("home torresmo frame stays wide on phones @mobile", async ({ page }) => {
  await page.goto("/");
  const media = page.locator(".restaurant__media");
  expect(await loadedSource(media.locator("img"))).toContain(TORRESMO);
  const box = await media.boundingBox();
  // The 3:4 original would stand taller than wide; the stacked layout trims it to 4:3.
  expect(box && box.height / box.width).toBeCloseTo(0.75, 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
