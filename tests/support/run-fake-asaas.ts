// Standalone fake gateway for the end-to-end run: node tests/support/run-fake-asaas.ts <port>
import { startFakeAsaas } from "./fake-asaas.ts";

const gateway = await startFakeAsaas(Number(process.argv[2] ?? 39872));
console.log(`Fake Asaas at ${gateway.url}`);
