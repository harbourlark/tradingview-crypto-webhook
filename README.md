# tradingview-crypto-webhook

Self-hosted TypeScript HTTP webhook server that receives TradingView alert JSON payloads, validates them, checks a live top-of-book reference quote and USD notional cap, and routes orders across 10 major crypto exchanges.

Built with Node.js 20+, zero web-framework dependencies, and the typed [Siebly](https://siebly.io) exchange SDKs ([siebly.com](https://siebly.com) | [docs.siebly.com](https://docs.siebly.com/)).

## Supported exchanges (10)

| Exchange | `exchange` value | Market type | SDK package | Documentation |
| --- | --- | --- | --- | --- |
| Hyperliquid | `hyperliquid` | Perpetuals | [`@siebly/hyperliquid-api`](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/) |
| Binance | `binance` | Spot | [`binance`](https://github.com/sieblyio/binance) | [docs.siebly.com](https://docs.siebly.com/) |
| Bybit | `bybit` | Spot | [`bybit-api`](https://github.com/sieblyio/bybit-api) | [docs.siebly.com](https://docs.siebly.com/) |
| OKX | `okx` | Spot | [`okx-api`](https://github.com/sieblyio/okx-api) | [docs.siebly.com](https://docs.siebly.com/) |
| Bitget | `bitget` | Spot | [`bitget-api`](https://github.com/sieblyio/bitget-api) | [docs.siebly.com](https://docs.siebly.com/) |
| KuCoin | `kucoin` | Spot | [`kucoin-api`](https://github.com/sieblyio/kucoin-api) | [docs.siebly.com](https://docs.siebly.com/) |
| Gate.io | `gate` | Spot | [`gateio-api`](https://github.com/sieblyio/gateio-api) | [docs.siebly.com](https://docs.siebly.com/) |
| Coinbase | `coinbase` | Spot | [`coinbase-api`](https://github.com/sieblyio/coinbase-api) | [docs.siebly.com](https://docs.siebly.com/) |
| Kraken | `kraken` | Spot | [`@siebly/kraken-api`](https://github.com/sieblyio/kraken-api) | [docs.siebly.com](https://docs.siebly.com/) |
| HTX | `htx` | Spot | [`@siebly/htx-api`](https://github.com/sieblyio/htx-api) | [docs.siebly.com](https://docs.siebly.com/) |

## Quick start (dry run, no API keys needed)

`DRY_RUN` defaults to `true`. In dry-run mode the server fetches a live top-of-book quote from the selected exchange, checks `MAX_NOTIONAL_USD`, and returns the exact typed SDK order object without placing an order.

```bash
git clone https://github.com/harbourlark/tradingview-crypto-webhook.git
cd tradingview-crypto-webhook
npm install
npm run build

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

## TradingView alert JSON format

TradingView webhooks do not let you set custom HTTP headers, so you can pass `secret` inside the JSON alert message (verified using constant-time `crypto.timingSafeEqual`).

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

Limit order example for OKX spot:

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

## Configuration

Copy `.env.example` and supply only the credentials for the exchanges you intend to trade. Set `DRY_RUN=false` only after verifying payloads against dry-run quotes or exchange testnets.

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBHOOK_SECRET` | required | Shared secret verified via `X-Webhook-Secret` or body `secret` |
| `HOST` | `127.0.0.1` | Bind address (place behind a TLS reverse proxy in production) |
| `PORT` | `8787` | HTTP listen port |
| `DRY_RUN` | `true` | Fetch live reference quote and return prepared payload without placing orders |
| `MAX_NOTIONAL_USD` | `500` | Reject non-reduceOnly orders whose estimated USD notional exceeds this cap (`0` disables) |

## API key security

When enabling live order routing (`DRY_RUN=false`):

- **Use strict IP whitelists** on every exchange API key so credentials are only accepted from your server's static IP address.
- **Grant only the minimum permissions required** for the capabilities you use (spot or perpetual trading only; never enable withdrawal or account transfer permissions).
- For Hyperliquid, use a dedicated agent/API wallet key rather than your main wallet key and test with `HYPERLIQUID_TESTNET=true` first.
- Serve `/webhook` behind HTTPS (such as Caddy or Nginx) and restrict inbound traffic to TradingView's published webhook IP addresses where possible.

## License

MIT
