// Disposable databases recreated by the test runs (see resetDatabase).
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://esquina:esquina-dev@127.0.0.1:54339/esquina_test";
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://esquina:esquina-dev@127.0.0.1:54339/esquina_e2e";
