import { defineConfig, devices } from "@playwright/test";
import { E2E_DATABASE_URL } from "./tests/support/databases";

// End-to-end runs against the production build (scripts/serve-build.mjs) with a
// disposable database and the fake Asaas gateway. Run `pnpm build` first.
export const E2E_PORT = 4331;
export const E2E_FAKE_ASAAS_PORT = 39872;
export const E2E_WEBHOOK_TOKEN = "e2e-webhook-token-0123456789abcdef012345";
export const E2E_SESSION_SECRET = "e2e-session-secret-with-at-least-32-characters";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "tests/support/e2e-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${E2E_PORT}`, trace: "retain-on-failure", locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: /@mobile/ },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, grep: /@cross/ },
    { name: "webkit", use: { ...devices["iPhone 15"] }, grep: /@cross|@mobile/ },
  ],
  webServer: [
    { command: `node tests/support/run-fake-asaas.ts ${E2E_FAKE_ASAAS_PORT}`, port: E2E_FAKE_ASAAS_PORT, reuseExistingServer: false },
    {
      command: `node scripts/serve-build.mjs ${E2E_PORT}`,
      port: E2E_PORT,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: E2E_DATABASE_URL,
        SESSION_SECRET: E2E_SESSION_SECRET,
        ASAAS_API_KEY: "test-key",
        ASAAS_ENVIRONMENT: "sandbox",
        ASAAS_BASE_URL: `http://127.0.0.1:${E2E_FAKE_ASAAS_PORT}/v3`,
        ASAAS_WEBHOOK_TOKEN: E2E_WEBHOOK_TOKEN,
        CRON_SECRET: "e2e-cron-secret",
        SITE_URL: `http://127.0.0.1:${E2E_PORT}`,
        AGE_VERIFICATION_PROVIDER: "simulator",
        STORE_ORDERS_EMAIL: "loja@example.com",
      },
    },
  ],
});
