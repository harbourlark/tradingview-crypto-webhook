export type ExchangeId =
  | "hyperliquid"
  | "binance"
  | "bybit"
  | "okx"
  | "bitget"
  | "kucoin"
  | "gate"
  | "coinbase"
  | "kraken"
  | "htx";

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit";

export interface WebhookOrderRequest {
  exchange: ExchangeId;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  size: string;
  price?: string;
  reduceOnly?: boolean;
  clientOrderId?: string;
  alertId?: string;
  dryRun?: boolean;
  secret?: string;
}

export interface ExchangeDescriptor {
  id: ExchangeId;
  name: string;
  sdk: string;
  exampleSymbol: string;
  marketType: "perpetual" | "spot";
  docsUrl: string;
}

export interface LiveReferenceQuote {
  exchange: ExchangeId;
  resolvedSymbol: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  latencyMs: number;
}

export interface ExecutionReport {
  dryRun: boolean;
  exchange: ExchangeId;
  sdk: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  size: string;
  price?: string;
  referenceQuote: LiveReferenceQuote;
  estimatedNotionalUsd: number;
  preparedOrder: Record<string, unknown>;
  exchangeResponse?: unknown;
  timestamp: string;
}

export interface WebhookMetricsSnapshot {
  ok: true;
  startedAt: string;
  uptimeSeconds: number;
  counters: {
    received: number;
    accepted: number;
    dryRun: number;
    live: number;
    rejectedAuth: number;
    rejectedValidation: number;
    rejectedGuardrail: number;
    deduplicated: number;
    failedExecution: number;
  };
  byExchange: Record<string, number>;
}
