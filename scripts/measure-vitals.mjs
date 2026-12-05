// Lab measurement of Core Web Vitals proxies on a running build: LCP, CLS,
// transferred bytes and script bytes per page, on an emulated mid-range phone
// (Slow 4G-like network, 4x CPU slowdown). Not field data.
//   node scripts/measure-vitals.mjs http://127.0.0.1:4330 [page ...]
import { chromium, devices } from "@playwright/test";

const [base = "http://127.0.0.1:4330", ...only] = process.argv.slice(2);
const PAGES = only.length ? only : ["/", "/restaurante", "/fundadores", "/cursos", "/pingou-noticia", "/galeria", "/contato"];
const browser = await chromium.launch();
const rows = [];
for (const path of PAGES) {
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let bytes = 0;
  let scripts = 0;
  cdp.on("Network.loadingFinished", (event) => {
    bytes += event.encodedDataLength;
  });
  page.on("response", async (response) => {
    if (response.request().resourceType() === "script") scripts += Number(response.headers()["content-length"] ?? 0) || (await response.body()).length;
  });
  await page.addInitScript(() => {
    window.__vitals = { lcp: 0, cls: 0 };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__vitals.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__vitals.cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(new URL(path, base).href, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const vitals = await page.evaluate(() => window.__vitals);
  const ttfb = await page.evaluate(() => performance.getEntriesByType("navigation")[0].responseStart);
  rows.push({
    page: path,
    ttfb: Math.round(ttfb),
    lcp: Math.round(vitals.lcp),
    cls: vitals.cls.toFixed(3),
    kb: Math.round(bytes / 1024),
    jsKb: Math.round(scripts / 1024),
  });
  await context.close();
}
await browser.close();
console.table(rows);
