import type { ExchangeId, OrderSide, OrderType, WebhookOrderRequest } from "./types.js";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asPositiveDecimalString(value: unknown, field: string): string {
  const str = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  const num = Number(str);
  if (!str || !Number.isFinite(num) || num <= 0) {
    throw new Error(`${field} must be a positive number.`);
  }
  return str;
}

export function parseWebhookPayload(raw: unknown): WebhookOrderRequest {
  if (!isRecord(raw)) {
    throw new Error("Webhook body must be a JSON object.");
  }

  const exchangeRaw = typeof raw.exchange === "string" ? raw.exchange.trim().toLowerCase() : "";
  if (!VALID_EXCHANGES.has(exchangeRaw as ExchangeId)) {
    throw new Error(
      `Unsupported exchange "${exchangeRaw}". Expected one of: ${Array.from(VALID_EXCHANGES).join(", ")}.`,
    );
  }
  const exchange = exchangeRaw as ExchangeId;

  const symbol = typeof raw.symbol === "string" ? raw.symbol.trim() : "";
  if (!symbol || symbol.length > 32) {
    throw new Error("symbol must be a non-empty string up to 32 characters.");
  }

  const sideRaw = typeof raw.side === "string" ? raw.side.trim().toLowerCase() : "";
  if (sideRaw !== "buy" && sideRaw !== "sell") {
    throw new Error('side must be "buy" or "sell".');
  }
  const side: OrderSide = sideRaw;

  const typeRaw = typeof raw.type === "string" ? raw.type.trim().toLowerCase() : "market";
  if (typeRaw !== "market" && typeRaw !== "limit") {
    throw new Error('type must be "market" or "limit".');
  }
  const type: OrderType = typeRaw;

  const size = asPositiveDecimalString(raw.size, "size");

  let price: string | undefined;
  if (type === "limit") {
    price = asPositiveDecimalString(raw.price, "price");
  } else if (raw.price !== undefined && raw.price !== null && raw.price !== "") {
    price = asPositiveDecimalString(raw.price, "price");
  }

  const reduceOnly = typeof raw.reduceOnly === "boolean" ? raw.reduceOnly : undefined;
  const clientOrderId =
    typeof raw.clientOrderId === "string" && raw.clientOrderId.trim() !== ""
      ? raw.clientOrderId.trim().slice(0, 64)
      : undefined;
  const alertId =
    typeof raw.alertId === "string" && raw.alertId.trim() !== ""
      ? raw.alertId.trim().slice(0, 128)
      : undefined;
  const dryRun = typeof raw.dryRun === "boolean" ? raw.dryRun : undefined;
  const secret = typeof raw.secret === "string" ? raw.secret : undefined;

  return {
    exchange,
    symbol,
    side,
    type,
    size,
    price,
    reduceOnly,
    clientOrderId,
    alertId,
    dryRun,
    secret,
  };
}
