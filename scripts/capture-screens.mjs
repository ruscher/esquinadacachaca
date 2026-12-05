// Full-page screenshots of the main pages at the reference viewports, for
// visual review (docs/screenshots). Scrolls each page first so lazy images
// and scroll-driven effects settle. Needs a running site:
//   node scripts/capture-screens.mjs http://127.0.0.1:4330 docs/screenshots [page ...]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [base = "http://127.0.0.1:4330", out = "docs/screenshots", ...only] = process.argv.slice(2);
const VIEWPORTS = [
  [360, 800],
  [390, 844],
  [768, 1024],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
];
const PAGES = only.length ? only : ["/", "/a-esquina", "/restaurante", "/fundadores", "/cursos", "/clube", "/pingou-noticia", "/galeria", "/contato"];

const browser = await chromium.launch();
for (const [width, height] of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "pt-BR" });
  const page = await context.newPage();
  const folder = join(out, `${width}x${height}`);
  mkdirSync(folder, { recursive: true });
  for (const path of PAGES) {
    await page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const name = path === "/" ? "inicio" : path.slice(1).replaceAll("/", "_");
    await page.screenshot({ path: join(folder, `${name}.jpg`), fullPage: true, type: "jpeg", quality: 55 });
    console.log(`${width}x${height} ${path}${overflow > 0 ? ` HORIZONTAL OVERFLOW ${overflow}px` : ""}`);
  }
  await context.close();
}
await browser.close();
