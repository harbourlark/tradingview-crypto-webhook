# Changelog

## 0.2.0 (2026-12-21)

- Added `GET /metrics` endpoint reporting server uptime, request counters, guardrail rejections, deduplications, and accepted order counts per exchange.
- Added alert deduplication (`AlertDeduplicator`, `DEDUPE_TTL_MS`, default 60000 ms) keyed by `alertId` or `clientOrderId`, returning HTTP `409 Conflict` on duplicate TradingView webhook retries.
- Added optional `ALLOWED_EXCHANGES` and `ALLOWED_SYMBOLS` allowlist guardrails returning HTTP `403 Forbidden` for disallowed targets.
- Added a full `node:test` unit and HTTP integration test suite (`npm test`) covering all 10 active Siebly exchanges, authentication, guardrails, deduplication, and metrics, and wired `npm test` into GitHub Actions CI.

## 0.1.1 (2026-12-20)

- Fixed `src/index.ts` entry detection with `realpathSync` so programmatic imports (`import { createWebhookServer } from "tradingview-crypto-webhook"`) and symlinked CLI bins behave reliably.
- Hardened `POST /webhook` in `src/server.ts` to verify `WEBHOOK_SECRET` before schema validation so unauthenticated requests always receive `401 Unauthorized`.
- Added live mainnet dry-run smoke test (`examples/smoke-webhook.mjs`, `npm run smoke`) and TradingView Pine Script v6 alert helper (`examples/pinescript-alert.pine`).
- Expanded documentation with architecture overview, HTTP API and status-code reference, programmatic usage, troubleshooting, `SECURITY.md`, and `CONTRIBUTING.md`.

## 0.1.0 (2026-12-20)

- Initial release supporting TradingView alert JSON routing across all 10 active Siebly crypto exchange SDKs (`@siebly/hyperliquid-api`, `binance`, `bybit-api`, `okx-api`, `bitget-api`, `kucoin-api`, `gateio-api`, `coinbase-api`, `@siebly/kraken-api`, and `@siebly/htx-api`).
