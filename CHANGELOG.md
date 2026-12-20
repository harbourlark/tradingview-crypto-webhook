# Changelog

## 0.1.1 (2026-12-20)

- Fixed `src/index.ts` entry detection with `realpathSync` so programmatic imports (`import { createWebhookServer } from "tradingview-crypto-webhook"`) and symlinked CLI bins behave reliably.
- Hardened `POST /webhook` in `src/server.ts` to verify `WEBHOOK_SECRET` before schema validation so unauthenticated requests always receive `401 Unauthorized`.
- Added live mainnet dry-run smoke test (`examples/smoke-webhook.mjs`, `npm run smoke`) and TradingView Pine Script v6 alert helper (`examples/pinescript-alert.pine`).
- Expanded documentation with architecture overview, HTTP API and status-code reference, programmatic usage, troubleshooting, `SECURITY.md`, and `CONTRIBUTING.md`.

## 0.1.0 (2026-12-20)

- Initial release supporting TradingView alert JSON routing across all 10 active Siebly crypto exchange SDKs (`@siebly/hyperliquid-api`, `binance`, `bybit-api`, `okx-api`, `bitget-api`, `kucoin-api`, `gateio-api`, `coinbase-api`, `@siebly/kraken-api`, and `@siebly/htx-api`).
