import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createWebhookServer } from "../dist/index.js";

const secret = randomBytes(24).toString("hex");
const config = {
  host: "127.0.0.1",
  port: 0,
  webhookSecret: secret,
  dryRun: true,
  maxNotionalUsd: 500,
  hyperliquidTestnet: false,
  bybitTestnet: false,
};

const server = createWebhookServer(config);

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object", "Server failed to bind an ephemeral port.");
const baseUrl = `http://127.0.0.1:${address.port}`;

let passed = 0;

async function check(name, fn) {
  const start = Date.now();
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name} (${Date.now() - start}ms)`);
}

try {
  await check("GET /health reports dryRun and 10 supported exchanges", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.dryRun, true);
    assert.equal(data.exchangesSupported, 10);
  });

  await check("GET /exchanges returns all 10 active Siebly SDKs", async () => {
    const res = await fetch(`${baseUrl}/exchanges`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.count, 10);
    const sdks = new Set(data.exchanges.map((e) => e.sdk));
    for (const expected of [
      "@siebly/hyperliquid-api",
      "binance",
      "bybit-api",
      "okx-api",
      "bitget-api",
      "kucoin-api",
      "gateio-api",
      "coinbase-api",
      "@siebly/kraken-api",
      "@siebly/htx-api",
    ]) {
      assert.ok(sdks.has(expected), `Missing SDK: ${expected}`);
    }
  });

  await check("POST /webhook rejects missing or wrong secret with 401 before schema validation", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": "wrong-secret" },
      body: JSON.stringify({ exchange: "not-a-real-exchange" }),
    });
    assert.equal(res.status, 401);
    const data = await res.json();
    assert.equal(data.ok, false);
  });

  await check("POST /webhook rejects invalid payload with 400 once authenticated", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({ exchange: "unknown", symbol: "BTC", side: "buy", type: "market", size: "0.01" }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.ok, false);
  });

  await check("POST /webhook dry-run on Hyperliquid fetches live mainnet quote (header secret)", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({
        exchange: "hyperliquid",
        symbol: "BTC",
        side: "buy",
        type: "market",
        size: "0.001",
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.report.dryRun, true);
    assert.equal(data.report.sdk, "@siebly/hyperliquid-api");
    assert.ok(data.report.referenceQuote.midPrice > 0, "Expected positive BTC midPrice");
    assert.ok(data.report.estimatedNotionalUsd > 0 && data.report.estimatedNotionalUsd <= 500);
  });

  await check("POST /webhook dry-run on OKX fetches live mainnet quote (TradingView body secret)", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        secret,
        exchange: "okx",
        symbol: "ETH-USDT",
        side: "buy",
        type: "limit",
        size: "0.01",
        price: "2000",
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.report.sdk, "okx-api");
    assert.ok(data.report.referenceQuote.midPrice > 0, "Expected positive ETH-USDT midPrice");
  });

  await check("POST /webhook dry-run on Kraken fetches live mainnet quote", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({
        exchange: "kraken",
        symbol: "XBTUSD",
        side: "sell",
        type: "market",
        size: "0.001",
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.report.sdk, "@siebly/kraken-api");
    assert.ok(data.report.referenceQuote.midPrice > 0, "Expected positive XBTUSD midPrice");
  });

  await check("POST /webhook enforces MAX_NOTIONAL_USD guardrail with 422", async () => {
    const res = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({
        exchange: "hyperliquid",
        symbol: "BTC",
        side: "buy",
        type: "market",
        size: "10",
      }),
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.equal(data.ok, false);
    assert.match(data.error, /MAX_NOTIONAL_USD|notional/i);
  });

  await check("GET /unknown returns 404", async () => {
    const res = await fetch(`${baseUrl}/unknown`);
    assert.equal(res.status, 404);
  });

  console.log(`\nAll ${passed} live mainnet dry-run smoke checks passed.`);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
