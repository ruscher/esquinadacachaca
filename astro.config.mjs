// @ts-check
import vercel from "@astrojs/vercel";
import { cacheVercel } from "@astrojs/vercel/cache";
import { defineConfig, envField } from "astro/config";

export default defineConfig({
  site: process.env.SITE_URL ?? "https://esquinadacachacadf.com.br",
  output: "server",
  trailingSlash: "never",
  adapter: vercel({ maxDuration: 30 }),
  // Public pages are rendered from the database and cached on Vercel's CDN;
  // admin edits purge them by tag (src/lib/cache.ts). Dev mode never caches.
  cache: { provider: cacheVercel() },
  // No Markdown code blocks: Shiki's inline styles would conflict with the CSP.
  markdown: { syntaxHighlight: false },
  devToolbar: { enabled: false },
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
  security: {
    checkOrigin: true,
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
        // Vite inlines the smallest Manrope subsets as data: URLs.
        "font-src 'self' data:",
        "connect-src 'self'",
        "frame-src https://www.openstreetmap.org",
        "form-action 'self' https://*.asaas.com",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
      ],
    },
  },
  image: { service: { entrypoint: "astro/assets/services/noop" } },
  env: {
    schema: {
      DATABASE_URL: envField.string({ context: "server", access: "secret" }),
      SESSION_SECRET: envField.string({ context: "server", access: "secret", min: 32 }),
      ASAAS_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      ASAAS_ENVIRONMENT: envField.enum({ context: "server", access: "secret", values: ["sandbox", "production"], default: "sandbox" }),
      ASAAS_BASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      ASAAS_WEBHOOK_TOKEN: envField.string({ context: "server", access: "secret", optional: true }),
      CRON_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
      SMTP_HOST: envField.string({ context: "server", access: "secret", optional: true }),
      SMTP_PORT: envField.number({ context: "server", access: "secret", default: 587 }),
      SMTP_USER: envField.string({ context: "server", access: "secret", optional: true }),
      SMTP_PASSWORD: envField.string({ context: "server", access: "secret", optional: true }),
      MAIL_FROM: envField.string({ context: "server", access: "secret", default: "Esquina da Cachaça <contato@esquinadacachacadf.com.br>" }),
      CONTACT_EMAIL: envField.string({ context: "server", access: "secret", default: "contato@esquinadacachacadf.com.br" }),
      BLOB_READ_WRITE_TOKEN: envField.string({ context: "server", access: "secret", optional: true }),
      UPLOAD_DIR: envField.string({ context: "server", access: "secret", default: ".data/uploads" }),
      // Store: the age provider ("simulator" only outside Vercel), the payment mode and the team inbox for requests.
      AGE_VERIFICATION_PROVIDER: envField.string({ context: "server", access: "secret", optional: true }),
      STORE_CHECKOUT_MODE: envField.string({ context: "server", access: "secret", optional: true }),
      STORE_ORDERS_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
