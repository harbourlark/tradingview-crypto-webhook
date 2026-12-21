# tradingview-crypto-webhook

[![CI](https://github.com/harbourlark/tradingview-crypto-webhook/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/tradingview-crypto-webhook/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/tradingview-crypto-webhook.svg)](https://www.npmjs.com/package/tradingview-crypto-webhook)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](./LICENSE)

Self-hosted TypeScript HTTP webhook server that receives TradingView alert JSON payloads, verifies a shared secret in constant time, checks a live top-of-book reference quote against a USD notional cap, and routes spot or perpetual orders across 10 major crypto exchanges.

Built on Node.js 20+ with zero web-framework dependencies and the typed [Siebly](https://siebly.io) exchange SDKs ([siebly.com](https://siebly.com) | [docs.siebly.com](https://docs.siebly.com/)).

## Architecture

```text
TradingView Alert (JSON POST)
        |
        v
HTTPS Reverse Proxy (Caddy / Nginx + TradingView IP allowlist)
        |
        v
tradingview-crypto-webhook (Node.js http server on 127.0.0.1:8787)
  1. Constant-time secret check (X-Webhook-Secret header or body.secret)
  2. Strict JSON schema validation (exchange, symbol, side, type, size, price)
  3. Live top-of-book quote lookup via the target Siebly SDK
  4. MAX_NOTIONAL_USD guardrail check (bypassed only when reduceOnly: true)
  5. DRY_RUN report return (default) OR live typed SDK order submission
        |
        v
10 Active Siebly Exchange SDKs
(Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken, HTX)
```

## Supported exchanges (10)

Every active Siebly SDK is wired in with its native exported TypeScript request types:

| Exchange | `exchange` value | Market type | Example symbol | SDK package | Documentation |
| --- | --- | --- | --- | --- | --- |
| Hyperliquid | `hyperliquid` | Perpetuals | `BTC` | [`@siebly/hyperliquid-api`](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | `binance` | Spot | `BTCUSDT` | [`binance`](https://github.com/tiagosiebler/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | `bybit` | Spot | `BTCUSDT` | [`bybit-api`](https://github.com/tiagosiebler/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | `okx` | Spot | `BTC-USDT` | [`okx-api`](https://github.com/tiagosiebler/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | `bitget` | Spot | `BTCUSDT` | [`bitget-api`](https://github.com/tiagosiebler/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | `kucoin` | Spot | `BTC-USDT` | [`kucoin-api`](https://github.com/tiagosiebler/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate.io | `gate` | Spot | `BTC_USDT` | [`gateio-api`](https://github.com/tiagosiebler/gateio-api) | [docs.siebly.com/gateio/](https://docs.siebly.com/gateio/) |
| Coinbase | `coinbase` | Spot | `BTC-USD` | [`coinbase-api`](https://github.com/tiagosiebler/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | `kraken` | Spot | `XBTUSD` | [`@siebly/kraken-api`](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | `htx` | Spot | `btcusdt` | [`@siebly/htx-api`](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

## Quick start (dry run, no API keys needed)

`DRY_RUN` defaults to `true`. In dry-run mode the server fetches a live top-of-book quote from the selected exchange, verifies `MAX_NOTIONAL_USD`, and returns the exact typed SDK order object without placing an order.

Run directly from npm with `npx`:

```bash
WEBHOOK_SECRET="change-me-to-a-long-random-secret" npx -y tradingview-crypto-webhook
```

Or run from source:

```bash
git clone https://github.com/harbourlark/tradingview-crypto-webhook.git
cd tradingview-crypto-webhook
npm install
npm run build

# Run the live mainnet dry-run smoke suite (zero API keys required)
npm run smoke

# Start the HTTP server locally
WEBHOOK_SECRET="change-me-to-a-long-random-secret" npm start
```

Test the running server with `curl`:

```bash
# Health check
curl http://127.0.0.1:8787/health

# List all 10 supported exchanges
curl http://127.0.0.1:8787/exchanges

# Dry-run a Hyperliquid perpetual market order
curl -X POST http://127.0.0.1:8787/webhook \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: change-me-to-a-long-random-secret" \
  -d '{"exchange":"hyperliquid","symbol":"ETH","side":"buy","type":"market","size":"0.05"}'
```

## HTTP API reference

| Method & path | Auth required | Description |
| --- | --- | --- |
| `GET /health` | No | Returns `{ ok, dryRun, maxNotionalUsd, exchangesSupported, timestamp }`. |
| `GET /metrics` | Server uptime, request counters, guardrail rejections, deduplications, and per-exchange accepted counts |
| `GET /exchanges` | No | Lists all 10 exchange descriptors, SDK names, example symbols, and docs URLs. |
| `POST /webhook` | Yes | Validates secret and alert payload, checks live quote and notional cap, and returns `ExecutionReport`. |

### Status codes

| Status | Meaning |
| --- | --- |
| `200` | Request succeeded (dry-run report returned or live order submitted). |
| `400` | Empty/malformed JSON body, body larger than 32 KB, or schema validation failure. |
| `403` | Exchange or symbol blocked by `ALLOWED_EXCHANGES` or `ALLOWED_SYMBOLS` |
| `409` | Duplicate `alertId` or `clientOrderId` ignored within `DEDUPE_TTL_MS` |
| `401` | Missing or invalid `X-Webhook-Secret` header and JSON `secret` field. |
| `404` | Unknown route or method. |
| `422` | Order rejected by `MAX_NOTIONAL_USD`, missing exchange credentials, or exchange API error. |

## TradingView alert JSON payload

TradingView webhooks do not allow custom HTTP headers, so pass `secret` inside the JSON alert message. Both `X-Webhook-Secret` and body `secret` are checked with constant-time `crypto.timingSafeEqual`.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `secret` | `string` | Yes (if no header) | Must match `WEBHOOK_SECRET`. |
| `exchange` | `string` | Yes | One of the 10 `exchange` IDs in the table above. |
| `symbol` | `string` | Yes | Exchange-native symbol (e.g. `BTC`, `BTCUSDT`, `BTC-USDT`, `XBTUSD`). |
| `side` | `"buy" \| "sell"` | Yes | Order direction. |
| `type` | `"market" \| "limit"` | No | Defaults to `"market"`. |
| `size` | `string \| number` | Yes | Positive base-asset quantity. |
| `price` | `string \| number` | Limit orders | Required when `type` is `"limit"`. |
| `reduceOnly` | `boolean` | No | Supported for Hyperliquid perpetuals; bypasses `MAX_NOTIONAL_USD` cap. |
| `clientOrderId` | `string` | No | Optional client order ID (trimmed to 64 characters). |
| `dryRun` | `boolean` | No | Forces dry-run mode per request when set to `true`. |

### TradingView alert examples

Hyperliquid perpetual market order:

```json
{
  "secret": "change-me-to-a-long-random-secret",
  "exchange": "hyperliquid",
  "symbol": "{{ticker}}",
  "side": "{{strategy.order.action}}",
  "type": "market",
  "size": "{{strategy.order.contracts}}"
}
```

OKX spot limit order:

```json
{
  "secret": "change-me-to-a-long-random-secret",
  "exchange": "okx",
  "symbol": "ETH-USDT",
  "side": "buy",
  "type": "limit",
  "size": "0.1",
  "price": "2400"
}
```

A ready-to-adapt TradingView Pine Script v6 alert helper is included in [`examples/pinescript-alert.pine`](./examples/pinescript-alert.pine).

## Programmatic usage

You can embed the server or call `executeWebhookOrder` / `fetchReferenceQuote` directly from your own TypeScript service without auto-starting the CLI:

```ts
import { createWebhookServer, loadConfig } from "tradingview-crypto-webhook";

const config = loadConfig();
const server = createWebhookServer(config);

server.listen(config.port, config.host, () => {
  console.log(`Webhook server listening on http://${config.host}:${config.port}`);
});
```

## Configuration

Copy [`.env.example`](./.env.example) and set only the credentials for the exchanges you plan to trade.

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBHOOK_SECRET` | required | Shared secret verified via `X-Webhook-Secret` or body `secret`. |
| `HOST` | `127.0.0.1` | Bind address (run behind an HTTPS reverse proxy in production). |
| `PORT` | `8787` | HTTP listen port. |
| `DRY_RUN` | `true` | Fetch live reference quote and return prepared payload without placing orders. |
| `ALLOWED_EXCHANGES` | _(all 10)_ | Optional comma-separated allowlist of exchange IDs |
| `ALLOWED_SYMBOLS` | _(any)_ | Optional comma-separated allowlist of symbols (case-insensitive) |
| `DEDUPE_TTL_MS` | `60000` | Alert deduplication window in ms keyed by `alertId` or `clientOrderId` (`0` disables) |
| `MAX_NOTIONAL_USD` | `500` | Reject non-reduceOnly orders whose estimated USD notional exceeds this cap (`0` disables). |
| `HYPERLIQUID_TESTNET` | `false` | Route Hyperliquid requests to testnet when `true`. |
| `BYBIT_TESTNET` | `false` | Route Bybit requests to testnet when `true`. |

Exchange credential environment variables (`HYPERLIQUID_PRIVATE_KEY`, `BINANCE_API_KEY`, `OKX_API_KEY`, etc.) are listed in [`.env.example`](./.env.example).

## API key security

When enabling live order routing (`DRY_RUN=false`):

- **Use strict IP whitelists** on every exchange API key so credentials are accepted only from your server's static IP address.
- **Grant only the minimum permissions required** for the capabilities you use (spot or perpetual trading only; never enable withdrawals or transfers).
- For Hyperliquid, use a dedicated agent/API wallet key rather than your primary wallet key, and verify on testnet (`HYPERLIQUID_TESTNET=true`) first.
- Serve `/webhook` behind HTTPS (such as Caddy or Nginx) and restrict inbound traffic to TradingView's published webhook IP addresses where possible.
- See [`SECURITY.md`](./SECURITY.md) for the full production hardening checklist.

## Troubleshooting

- **`401 Invalid webhook secret`**: Confirm `WEBHOOK_SECRET` matches either the `X-Webhook-Secret` header or the top-level `secret` property in the JSON body.
- **`422` notional cap exceeded**: Increase `MAX_NOTIONAL_USD` deliberately, lower `size`, or set `reduceOnly: true` for position-closing Hyperliquid orders.
- **Geo-restricted exchange REST calls**: Some exchanges restrict public or trading endpoints by server region. Run the webhook host in a permitted region for the exchanges you trade.
- **Symbol mismatch**: Check `GET /exchanges` for each exchange's expected symbol convention (for example `BTC` on Hyperliquid vs `BTC-USDT` on OKX and `XBTUSD` on Kraken).

## Related Siebly open-source tools

- [`tradingview-hyperliquid-webhook`](https://github.com/harbourlark/tradingview-hyperliquid-webhook) - Hyperliquid-focused TradingView webhook server with position close and `cancel_cloid` actions.
- [`hyperliquid-api-mcp`](https://github.com/harbourlark/hyperliquid-api-mcp) - MCP server for Hyperliquid perpetuals, L2 order books, funding, and vault metrics.
- [`crypto-exchange-mcp-server`](https://github.com/harbourlark/crypto-exchange-mcp-server) - Cross-exchange MCP server covering all 10 active Siebly SDKs.
- [`hyperliquid-cli`](https://github.com/harbourlark/hyperliquid-cli) - Terminal CLI for Hyperliquid market data, order books, and funding rates.
- [`hyperliquid-live-chart`](https://github.com/harbourlark/hyperliquid-live-chart) - Real-time Lightweight Charts v5 candlestick and order-book viewer on `@siebly/hyperliquid-api`.

Full SDK documentation: [docs.siebly.com](https://docs.siebly.com/) | [siebly.io](https://siebly.io) | [siebly.com](https://siebly.com)

## License

MIT
