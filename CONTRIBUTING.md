# Contributing

Contributions and bug reports are welcome.

## Local development

```bash
npm install
npm run typecheck
npm run build
npm run smoke
```

`npm run smoke` starts the server in-process in `DRY_RUN=true` mode on an ephemeral port and runs live mainnet reference-quote checks with zero API keys.

## Guidelines

- Keep the server dependency-free beyond the 10 active Siebly exchange SDKs.
- Reuse each Siebly SDK's exported TypeScript types rather than writing raw `fetch` calls or hardcoding exchange base URLs.
- Avoid breaking changes to the `POST /webhook` JSON schema or HTTP status codes.
- Run `npm run typecheck && npm run build && npm run smoke` before opening a pull request.
