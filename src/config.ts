import type { ExchangeId } from "./types.js";

const VALID_EXCHANGES = new Set<ExchangeId>([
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
]);

export interface WebhookServerConfig {
  host: string;
  port: number;
  webhookSecret: string;
  dryRun: boolean;
  maxNotionalUsd: number;
  allowedExchanges?: ExchangeId[];
  allowedSymbols?: string[];
  dedupeTtlMs: number;
  hyperliquidPrivateKey?: string;
  hyperliquidAccountAddress?: string;
  hyperliquidTestnet: boolean;
  binanceApiKey?: string;
  binanceApiSecret?: string;
  bybitApiKey?: string;
  bybitApiSecret?: string;
  bybitTestnet: boolean;
  okxApiKey?: string;
  okxApiSecret?: string;
  okxApiPass?: string;
  bitgetApiKey?: string;
  bitgetApiSecret?: string;
  bitgetApiPass?: string;
  kucoinApiKey?: string;
  kucoinApiSecret?: string;
  kucoinApiPass?: string;
  gateApiKey?: string;
  gateApiSecret?: string;
  coinbaseApiKey?: string;
  coinbaseApiSecret?: string;
  krakenApiKey?: string;
  krakenApiSecret?: string;
  htxApiKey?: string;
  htxApiSecret?: string;
  htxAccountId?: string;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  return value.trim().toLowerCase() === "true" || value.trim() === "1";
}

function parsePositiveNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function optEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const val = env[key]?.trim();
  return val ? val : undefined;
}

function parseCsvList(value: string | undefined): string[] | undefined {
  if (!value || !value.trim()) return undefined;
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function parseAllowedExchanges(value: string | undefined): ExchangeId[] | undefined {
  const items = parseCsvList(value);
  if (!items) return undefined;
  const result: ExchangeId[] = [];
  for (const item of items) {
    const normalized = item.toLowerCase() as ExchangeId;
    if (!VALID_EXCHANGES.has(normalized)) {
      throw new Error(
        `ALLOWED_EXCHANGES contains unsupported exchange "${item}". Expected one of: ${Array.from(VALID_EXCHANGES).join(", ")}.`,
      );
    }
    if (!result.includes(normalized)) {
      result.push(normalized);
    }
  }
  return result;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WebhookServerConfig {
  const webhookSecret = optEnv(env, "WEBHOOK_SECRET") ?? "";
  if (!webhookSecret) {
    throw new Error("WEBHOOK_SECRET is required.");
  }

  const port = Number(env.PORT ?? "8787");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return {
    host: optEnv(env, "HOST") ?? "127.0.0.1",
    port,
    webhookSecret,
    dryRun: parseBool(env.DRY_RUN, true),
    maxNotionalUsd: parsePositiveNumber(env.MAX_NOTIONAL_USD, 500),
    allowedExchanges: parseAllowedExchanges(env.ALLOWED_EXCHANGES),
    allowedSymbols: parseCsvList(env.ALLOWED_SYMBOLS)?.map((s) => s.toUpperCase()),
    dedupeTtlMs: parsePositiveNumber(env.DEDUPE_TTL_MS, 60000),
    hyperliquidPrivateKey: optEnv(env, "HYPERLIQUID_PRIVATE_KEY"),
    hyperliquidAccountAddress: optEnv(env, "HYPERLIQUID_ACCOUNT_ADDRESS"),
    hyperliquidTestnet: parseBool(env.HYPERLIQUID_TESTNET, true),
    binanceApiKey: optEnv(env, "BINANCE_API_KEY"),
    binanceApiSecret: optEnv(env, "BINANCE_API_SECRET"),
    bybitApiKey: optEnv(env, "BYBIT_API_KEY"),
    bybitApiSecret: optEnv(env, "BYBIT_API_SECRET"),
    bybitTestnet: parseBool(env.BYBIT_TESTNET, false),
    okxApiKey: optEnv(env, "OKX_API_KEY"),
    okxApiSecret: optEnv(env, "OKX_API_SECRET"),
    okxApiPass: optEnv(env, "OKX_API_PASS"),
    bitgetApiKey: optEnv(env, "BITGET_API_KEY"),
    bitgetApiSecret: optEnv(env, "BITGET_API_SECRET"),
    bitgetApiPass: optEnv(env, "BITGET_API_PASS"),
    kucoinApiKey: optEnv(env, "KUCOIN_API_KEY"),
    kucoinApiSecret: optEnv(env, "KUCOIN_API_SECRET"),
    kucoinApiPass: optEnv(env, "KUCOIN_API_PASS"),
    gateApiKey: optEnv(env, "GATE_API_KEY"),
    gateApiSecret: optEnv(env, "GATE_API_SECRET"),
    coinbaseApiKey: optEnv(env, "COINBASE_API_KEY"),
    coinbaseApiSecret: optEnv(env, "COINBASE_API_SECRET"),
    krakenApiKey: optEnv(env, "KRAKEN_API_KEY"),
    krakenApiSecret: optEnv(env, "KRAKEN_API_SECRET"),
    htxApiKey: optEnv(env, "HTX_API_KEY"),
    htxApiSecret: optEnv(env, "HTX_API_SECRET"),
    htxAccountId: optEnv(env, "HTX_ACCOUNT_ID"),
  };
}
