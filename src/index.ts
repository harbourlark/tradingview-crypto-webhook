#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { createWebhookServer } from "./server.js";

export { verifyWebhookSecret } from "./auth.js";
export { loadConfig, type WebhookServerConfig } from "./config.js";
export { EXCHANGE_DESCRIPTORS, executeWebhookOrder, fetchReferenceQuote } from "./exchanges.js";
export { parseWebhookPayload } from "./schema.js";
export { createWebhookServer } from "./server.js";
export type {
  ExchangeDescriptor,
  ExchangeId,
  ExecutionReport,
  LiveReferenceQuote,
  OrderSide,
  OrderType,
  WebhookOrderRequest,
} from "./types.js";

function main(): void {
  const config = loadConfig();
  const server = createWebhookServer(config);

  server.listen(config.port, config.host, () => {
    const mode = config.dryRun ? "DRY_RUN (no live orders)" : "LIVE";
    console.log(
      `[tradingview-crypto-webhook] listening on http://${config.host}:${config.port} | mode=${mode} | maxNotionalUsd=${config.maxNotionalUsd}`,
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry) {
  main();
}
