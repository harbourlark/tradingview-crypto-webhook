import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  AlertDeduplicator,
  EXCHANGE_DESCRIPTORS,
  createWebhookServer,
  loadConfig,
  parseWebhookPayload,
  verifyWebhookSecret,
} from "../dist/index.js";

const ALL_10_EXCHANGES = [
  "hyperliquid",
  "binance",
  "bybit",
  "okx",
  "bitget",
  "kucoin",
  "gate",
  "coinbase",
  "kraken",
  "htx",
];

describe("verifyWebhookSecret", () => {
  it("accepts exact matches and rejects mismatches or empty values", () => {
    assert.equal(verifyWebhookSecret("super-secret-123", "super-secret-123"), true);
    assert.equal(verifyWebhookSecret("super-secret-123", "super-secret-124"), false);
    assert.equal(verifyWebhookSecret("super-secret-123", "short"), false);
    assert.equal(verifyWebhookSecret("super-secret-123", undefined), false);
    assert.equal(verifyWebhookSecret("", "anything"), false);
  });
});

describe("parseWebhookPayload", () => {
  it("validates payloads across all 10 active Siebly exchanges", () => {
    for (const exchange of ALL_10_EXCHANGES) {
      const parsed = parseWebhookPayload({
        exchange,
        symbol: "BTC",
        side: "buy",
        type: "market",
        size: "0.01",
        alertId: `tv-${exchange}-1`,
      });
      assert.equal(parsed.exchange, exchange);
      assert.equal(parsed.symbol, "BTC");
      assert.equal(parsed.side, "buy");
      assert.equal(parsed.type, "market");
      assert.equal(parsed.size, "0.01");
      assert.equal(parsed.alertId, `tv-${exchange}-1`);
    }
  });

  it("rejects unsupported exchanges, non-positive sizes, and limit orders without price", () => {
    assert.throws(() => parseWebhookPayload({ exchange: "unknown", symbol: "BTC", side: "buy", size: "1" }), /Unsupported exchange/);
    assert.throws(() => parseWebhookPayload({ exchange: "hyperliquid", symbol: "BTC", side: "buy", size: "0" }), /positive number/);
    assert.throws(() => parseWebhookPayload({ exchange: "hyperliquid", symbol: "BTC", side: "buy", type: "limit", size: "0.1" }), /price must be a positive number/);
  });
});

describe("loadConfig", () => {
  it("parses allowlists, dedupe TTL, and rejects invalid config", () => {
    const cfg = loadConfig({
      WEBHOOK_SECRET: "test-secret",
      ALLOWED_EXCHANGES: "hyperliquid, binance",
      ALLOWED_SYMBOLS: "btc, eth-usdt",
      DEDUPE_TTL_MS: "15000",
    });
    assert.deepEqual(cfg.allowedExchanges, ["hyperliquid", "binance"]);
    assert.deepEqual(cfg.allowedSymbols, ["BTC", "ETH-USDT"]);
    assert.equal(cfg.dedupeTtlMs, 15000);
    assert.equal(cfg.dryRun, true);

    assert.throws(() => loadConfig({}), /WEBHOOK_SECRET is required/);
    assert.throws(() => loadConfig({ WEBHOOK_SECRET: "s", PORT: "99999" }), /PORT must be an integer/);
    assert.throws(() => loadConfig({ WEBHOOK_SECRET: "s", ALLOWED_EXCHANGES: "hyperliquid,nope" }), /unsupported exchange/);
  });
});

describe("AlertDeduplicator", () => {
  it("blocks duplicate keys within TTL and allows them after expiry", () => {
    const dedupe = new AlertDeduplicator(1000);
    assert.equal(dedupe.checkAndRemember("hyperliquid:alert-1", 1000), false);
    assert.equal(dedupe.checkAndRemember("hyperliquid:alert-1", 1500), true);
    assert.equal(dedupe.checkAndRemember("hyperliquid:alert-1", 2001), false);
  });
});

describe("HTTP webhook server", () => {
  let server;
  let baseUrl;

  const stubExecutor = async (payload, cfg) => ({
    dryRun: payload.dryRun ?? cfg.dryRun,
    exchange: payload.exchange,
    sdk: EXCHANGE_DESCRIPTORS.find((d) => d.id === payload.exchange)?.sdk ?? "unknown",
    symbol: payload.symbol,
    side: payload.side,
    type: payload.type,
    size: payload.size,
    price: payload.price,
    referenceQuote: {
      exchange: payload.exchange,
      resolvedSymbol: payload.symbol,
      bestBid: 99990,
      bestAsk: 100010,
      midPrice: 100000,
      latencyMs: 5,
    },
    estimatedNotionalUsd: Number(payload.size) * 100000,
    preparedOrder: { symbol: payload.symbol, side: payload.side, size: payload.size },
    timestamp: new Date().toISOString(),
  });

  before(async () => {
    const config = loadConfig({
      WEBHOOK_SECRET: "unit-test-secret",
      DRY_RUN: "true",
      ALLOWED_EXCHANGES: "hyperliquid,binance",
      ALLOWED_SYMBOLS: "BTC,BTCUSDT",
      DEDUPE_TTL_MS: "60000",
    });
    server = createWebhookServer(config, stubExecutor);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("serves /health and /exchanges with all 10 active Siebly SDKs", async () => {
    const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.exchangesSupported, 10);
    assert.deepEqual(health.allowedExchanges, ["hyperliquid", "binance"]);

    const exchanges = await fetch(`${baseUrl}/exchanges`).then((r) => r.json());
    assert.equal(exchanges.count, 10);
    assert.deepEqual(
      exchanges.exchanges.map((e) => e.id),
      ALL_10_EXCHANGES,
    );
  });

  it("enforces auth (401), schema validation (400), guardrails (403), deduplication (409), and records /metrics", async () => {
    const post = (body, secret = "unit-test-secret") =>
      fetch(`${baseUrl}/webhook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(secret ? { "x-webhook-secret": secret } : {}),
        },
        body: JSON.stringify(body),
      });

    // 401 bad secret
    const r401 = await post({ exchange: "hyperliquid", symbol: "BTC", side: "buy", size: "0.001" }, "wrong");
    assert.equal(r401.status, 401);

    // 400 invalid payload
    const r400 = await post({ exchange: "hyperliquid", symbol: "BTC", side: "hold", size: "0.001" });
    assert.equal(r400.status, 400);

    // 403 disallowed exchange
    const r403Ex = await post({ exchange: "okx", symbol: "BTC", side: "buy", size: "0.001" });
    assert.equal(r403Ex.status, 403);

    // 403 disallowed symbol
    const r403Sym = await post({ exchange: "hyperliquid", symbol: "SOL", side: "buy", size: "0.001" });
    assert.equal(r403Sym.status, 403);

    // 200 accepted
    const r200 = await post({
      exchange: "hyperliquid",
      symbol: "BTC",
      side: "buy",
      type: "market",
      size: "0.001",
      alertId: "tv-alert-42",
    });
    assert.equal(r200.status, 200);
    const body200 = await r200.json();
    assert.equal(body200.ok, true);
    assert.equal(body200.report.sdk, "@siebly/hyperliquid-api");

    // 409 duplicate alertId
    const r409 = await post({
      exchange: "hyperliquid",
      symbol: "BTC",
      side: "buy",
      type: "market",
      size: "0.001",
      alertId: "tv-alert-42",
    });
    assert.equal(r409.status, 409);
    const body409 = await r409.json();
    assert.equal(body409.deduplicated, true);

    // /metrics reflects all events
    const metrics = await fetch(`${baseUrl}/metrics`).then((r) => r.json());
    assert.equal(metrics.ok, true);
    assert.equal(metrics.counters.received, 6);
    assert.equal(metrics.counters.accepted, 1);
    assert.equal(metrics.counters.dryRun, 1);
    assert.equal(metrics.counters.rejectedAuth, 1);
    assert.equal(metrics.counters.rejectedValidation, 1);
    assert.equal(metrics.counters.rejectedGuardrail, 2);
    assert.equal(metrics.counters.deduplicated, 1);
    assert.equal(metrics.byExchange.hyperliquid, 1);
  });
});
