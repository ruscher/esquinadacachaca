import { E2E_DATABASE_URL } from "./databases";
import { resetDatabase } from "./global-setup";

export default async function setup(): Promise<void> {
  await resetDatabase(E2E_DATABASE_URL);
}
