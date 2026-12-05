import { getViteConfig } from "astro/config";

// Integration tests use their own database and the fake Asaas gateway
// (tests/support/fake-asaas.ts) on a fixed local port.
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://esquina:esquina-dev@127.0.0.1:54339/esquina_test";
export const FAKE_ASAAS_PORT = 39871;

// astro:env resolves from process.env (over .env files) when the config loads,
// so the test values are set here, before getViteConfig runs.
Object.assign(process.env, {
  DATABASE_URL: TEST_DATABASE_URL,
  SESSION_SECRET: "test-session-secret-with-at-least-32-characters",
  ASAAS_API_KEY: "test-key",
  ASAAS_ENVIRONMENT: "sandbox",
  ASAAS_BASE_URL: `http://127.0.0.1:${FAKE_ASAAS_PORT}/v3`,
  ASAAS_WEBHOOK_TOKEN: "test-webhook-token-0123456789abcdef0123",
  CRON_SECRET: "test-cron-secret",
  SMTP_HOST: "",
  BLOB_READ_WRITE_TOKEN: "",
});

export default getViteConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    globalSetup: ["tests/support/global-setup.ts"],
    fileParallelism: false,
  },
});
