# Security Policy

## Reporting a vulnerability

If you discover a security issue in `tradingview-crypto-webhook`, please open a private security advisory on GitHub rather than posting exploit details in a public issue.

## Production hardening checklist

- **Keep `DRY_RUN=true` until verified**: Test every alert payload against live reference quotes and exchange testnets before switching to `DRY_RUN=false`.
- **Use strict IP whitelists**: Restrict every exchange API key to the static egress IP address of the host running this server.
- **Grant minimum permissions**: Enable only spot or perpetual trading permissions as required. Never grant withdrawal, transfer, or sub-account permissions.
- **Dedicated Hyperliquid agent/API wallet**: Never place your primary wallet private key on a webhook host. Authorise a dedicated API wallet for order signing.
- **Enforce `MAX_NOTIONAL_USD`**: Keep a conservative per-order notional cap enabled so malformed or repeated TradingView alerts cannot size up beyond your intended limit.
- **Terminate TLS upstream**: Bind this server to `127.0.0.1` behind a reverse proxy (Caddy, Nginx, or Cloudflare Tunnel) and allowlist TradingView's published webhook source IP addresses where possible.
- **Use a high-entropy `WEBHOOK_SECRET`**: Generate at least 32 random bytes (`openssl rand -hex 32`) and rotate it if exposed.
