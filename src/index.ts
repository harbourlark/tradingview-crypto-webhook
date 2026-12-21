#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { createWebhookServer } from "./server.js";

export { verifyWebhookSecret } from "./auth.js";
export { loadConfig, type WebhookServerConfig } from "./config.js";
export { AlertDeduplicator } from "./dedupe.js";
export { EXCHANGE_DESCRIPTORS, executeWebhookOrder, fetchReferenceQuote } from "./exchanges.js";
export { parseWebhookPayload } from "./schema.js";
export { createWebhookServer, type WebhookExecutor } from "./server.js";
export type {
  ExchangeDescriptor,
  ExchangeId,
  ExecutionReport,
  LiveReferenceQuote,
  OrderSide,
  OrderType,
  WebhookMetricsSnapshot,
  WebhookOrderRequest,
} from "./types.js";

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return false;
  }
}

function main(): void {
  const config = loadConfig();
  const server = createWebhookServer(config);

  server.listen(config.port, config.host, () => {
    const mode = config.dryRun ? "DRY_RUN (no live orders)" : "LIVE";
    console.log(
      `[tradingview-crypto-webhook] listening on http://${config.host}:${config.port} | mode=${mode} | maxNotionalUsd=${config.maxNotionalUsd} | dedupeTtlMs=${config.dedupeTtlMs}`,
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (isMainModule()) {
  main();
}
