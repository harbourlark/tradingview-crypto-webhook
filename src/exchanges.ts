import { randomUUID } from "node:crypto";
import {
  RestClient as HyperliquidClient,
  type SubmitLimitOrderRequest,
  type SubmitMarketOrderRequest,
} from "@siebly/hyperliquid-api";
import {
  MainClient as BinanceClient,
  type NewSpotOrderParams,
} from "binance";
import {
  RestClientV5 as BybitClient,
  type OrderParamsV5,
} from "bybit-api";
import {
  RestClient as OkxClient,
  type OrderRequest as OkxOrderRequest,
} from "okx-api";
import {
  RestClientV2 as BitgetClient,
  type SpotOrderRequestV2 as BitgetSpotOrderRequest,
} from "bitget-api";
import {
  SpotClient as KucoinSpotClient,
  type SubmitOrderRequest as KucoinSpotOrderRequest,
} from "kucoin-api";
import {
  RestClient as GateClient,
  type SubmitSpotOrderReq as GateSpotOrderRequest,
} from "gateio-api";
import {
  CBAdvancedTradeClient,
  type SubmitAdvTradeOrderRequest as CoinbaseOrderRequest,
} from "coinbase-api";
import {
  SpotClient as KrakenSpotClient,
  type SpotSubmitOrderParams as KrakenSpotOrderParams,
} from "@siebly/kraken-api";
import {
  SpotClient as HtxSpotClient,
  type SpotV1OrderPlaceReq as HtxSpotOrderRequest,
} from "@siebly/htx-api";
import type { WebhookServerConfig } from "./config.js";
import type {
  ExchangeDescriptor,
  ExchangeId,
  ExecutionReport,
  LiveReferenceQuote,
  WebhookOrderRequest,
} from "./types.js";

export const EXCHANGE_DESCRIPTORS: readonly ExchangeDescriptor[] = [
  {
    id: "hyperliquid",
    name: "Hyperliquid",
    sdk: "@siebly/hyperliquid-api",
    exampleSymbol: "BTC",
    marketType: "perpetual",
    docsUrl: "https://docs.siebly.com/hyperliquid/",
  },
  {
    id: "binance",
    name: "Binance",
    sdk: "binance",
    exampleSymbol: "BTCUSDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "bybit",
    name: "Bybit",
    sdk: "bybit-api",
    exampleSymbol: "BTCUSDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "okx",
    name: "OKX",
    sdk: "okx-api",
    exampleSymbol: "BTC-USDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "bitget",
    name: "Bitget",
    sdk: "bitget-api",
    exampleSymbol: "BTCUSDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "kucoin",
    name: "KuCoin",
    sdk: "kucoin-api",
    exampleSymbol: "BTC-USDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "gate",
    name: "Gate.io",
    sdk: "gateio-api",
    exampleSymbol: "BTC_USDT",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "coinbase",
    name: "Coinbase",
    sdk: "coinbase-api",
    exampleSymbol: "BTC-USD",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "kraken",
    name: "Kraken",
    sdk: "@siebly/kraken-api",
    exampleSymbol: "XBTUSD",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
  {
    id: "htx",
    name: "HTX",
    sdk: "@siebly/htx-api",
    exampleSymbol: "btcusdt",
    marketType: "spot",
    docsUrl: "https://docs.siebly.com/",
  },
];

function getDescriptor(exchange: ExchangeId): ExchangeDescriptor {
  const found = EXCHANGE_DESCRIPTORS.find((d) => d.id === exchange);
  if (!found) {
    throw new Error(`Unknown exchange: ${exchange}`);
  }
  return found;
}

function normalizeBase(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, "");
}

function formatSymbol(exchange: ExchangeId, rawSymbol: string): string {
  const cleaned = rawSymbol.trim();
  const base = normalizeBase(cleaned);
  switch (exchange) {
    case "hyperliquid":
      return base;
    case "binance":
    case "bybit":
    case "bitget":
      return cleaned.includes("USDT") || cleaned.includes("USDC")
        ? cleaned.toUpperCase().replace(/[-/_]/g, "")
        : `${base}USDT`;
    case "okx":
    case "kucoin":
      return cleaned.includes("-") ? cleaned.toUpperCase() : `${base}-USDT`;
    case "gate":
      return cleaned.includes("_") ? cleaned.toUpperCase() : `${base}_USDT`;
    case "coinbase":
      return cleaned.includes("-") ? cleaned.toUpperCase() : `${base}-USD`;
    case "kraken": {
      if (cleaned.toUpperCase().endsWith("USD") || cleaned.toUpperCase().endsWith("USDT")) {
        return cleaned.toUpperCase().replace(/[-/_]/g, "");
      }
      const krakenBase = base === "BTC" ? "XBT" : base;
      return `${krakenBase}USD`;
    }
    case "htx":
      return cleaned.toLowerCase().endsWith("usdt")
        ? cleaned.toLowerCase().replace(/[-/_]/g, "")
        : `${base.toLowerCase()}usdt`;
  }
}

function requireCredential(value: string | undefined, envName: string): string {
  if (!value) {
    throw new Error(`Missing required environment variable ${envName} for live order submission.`);
  }
  return value;
}

export async function fetchReferenceQuote(
  exchange: ExchangeId,
  rawSymbol: string,
  config: WebhookServerConfig,
): Promise<LiveReferenceQuote> {
  const started = performance.now();
  const symbol = formatSymbol(exchange, rawSymbol);

  let bestBid = 0;
  let bestAsk = 0;
  let resolvedSymbol = symbol;

  switch (exchange) {
    case "hyperliquid": {
      const client = new HyperliquidClient({ testnet: config.hyperliquidTestnet });
      const book = await client.getOrderBook({ coin: symbol });
      if (!book?.levels?.[0]?.[0] || !book.levels[1]?.[0]) {
        throw new Error(`No order book liquidity returned for ${symbol} on Hyperliquid.`);
      }
      bestBid = Number(book.levels[0][0].px);
      bestAsk = Number(book.levels[1][0].px);
      resolvedSymbol = `${symbol}-PERP`;
      break;
    }

    case "binance": {
      const client = new BinanceClient();
      const book = await client.getOrderBook({ symbol, limit: 5 });
      bestBid = Number(book.bids[0]?.[0]);
      bestAsk = Number(book.asks[0]?.[0]);
      break;
    }

    case "bybit": {
      const client = new BybitClient({ testnet: config.bybitTestnet });
      const res = await client.getOrderbook({ category: "spot", symbol, limit: 5 });
      bestBid = Number(res.result.b[0]?.[0]);
      bestAsk = Number(res.result.a[0]?.[0]);
      break;
    }

    case "okx": {
      const client = new OkxClient();
      const books = await client.getOrderBook({ instId: symbol, sz: "5" });
      const first = books[0];
      if (!first) throw new Error(`No order book returned for ${symbol} on OKX.`);
      bestBid = Number(first.bids[0]?.[0]);
      bestAsk = Number(first.asks[0]?.[0]);
      break;
    }

    case "bitget": {
      const client = new BitgetClient();
      const res = await client.getSpotOrderBookDepth({ symbol, type: "step0", limit: "5" });
      bestBid = Number(res.data.bids[0]?.[0]);
      bestAsk = Number(res.data.asks[0]?.[0]);
      break;
    }

    case "kucoin": {
      const client = new KucoinSpotClient();
      const res = await client.getOrderBookLevel100({ symbol });
      bestBid = Number(res.data.bids[0]?.[0]);
      bestAsk = Number(res.data.asks[0]?.[0]);
      break;
    }

    case "gate": {
      const client = new GateClient();
      const book = await client.getSpotOrderBook({ currency_pair: symbol, limit: 5 });
      bestBid = Number(book.bids[0]?.[0]);
      bestAsk = Number(book.asks[0]?.[0]);
      break;
    }

    case "coinbase": {
      const client = new CBAdvancedTradeClient();
      const res = await client.getPublicProductBook({ product_id: symbol, limit: 5 });
      bestBid = Number(res.pricebook.bids[0]?.price);
      bestAsk = Number(res.pricebook.asks[0]?.price);
      break;
    }

    case "kraken": {
      const client = new KrakenSpotClient();
      const res = await client.getOrderBook({ pair: symbol, count: 5 });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) throw new Error(`No order book returned for ${symbol} on Kraken.`);
      const book = res.result[pairKey];
      resolvedSymbol = pairKey;
      bestBid = Number(book.bids[0]?.[0]);
      bestAsk = Number(book.asks[0]?.[0]);
      break;
    }

    case "htx": {
      const client = new HtxSpotClient();
      const res = await client.getMarketDepth({ symbol, type: "step0", depth: 5 });
      bestBid = Number(res.tick.bids[0]?.[0]);
      bestAsk = Number(res.tick.asks[0]?.[0]);
      break;
    }
  }

  if (!Number.isFinite(bestBid) || !Number.isFinite(bestAsk) || bestBid <= 0 || bestAsk <= 0) {
    throw new Error(`Invalid top-of-book quote for ${symbol} on ${exchange}.`);
  }

  return {
    exchange,
    resolvedSymbol,
    bestBid,
    bestAsk,
    midPrice: Number(((bestBid + bestAsk) / 2).toFixed(8)),
    latencyMs: Math.round(performance.now() - started),
  };
}

export async function executeWebhookOrder(
  payload: WebhookOrderRequest,
  config: WebhookServerConfig,
): Promise<ExecutionReport> {
  const descriptor = getDescriptor(payload.exchange);
  const symbol = formatSymbol(payload.exchange, payload.symbol);
  const referenceQuote = await fetchReferenceQuote(payload.exchange, symbol, config);

  const refPrice = payload.type === "limit" && payload.price ? Number(payload.price) : referenceQuote.midPrice;
  const estimatedNotionalUsd = Number((Number(payload.size) * refPrice).toFixed(4));

  if (
    !payload.reduceOnly &&
    config.maxNotionalUsd > 0 &&
    estimatedNotionalUsd > config.maxNotionalUsd
  ) {
    throw new Error(
      `Estimated order notional ($${estimatedNotionalUsd.toFixed(2)}) exceeds MAX_NOTIONAL_USD ($${config.maxNotionalUsd}).`,
    );
  }

  const dryRun = config.dryRun || payload.dryRun === true;
  const clientOrderId = payload.clientOrderId ?? `tv-${randomUUID().slice(0, 12)}`;

  let preparedOrder: Record<string, unknown>;
  let exchangeResponse: unknown;

  switch (payload.exchange) {
    case "hyperliquid": {
      if (payload.type === "limit" && payload.price) {
        const order: SubmitLimitOrderRequest = {
          symbol,
          side: payload.side,
          size: payload.size,
          price: payload.price,
          reduceOnly: payload.reduceOnly,
          clientOrderId: payload.clientOrderId,
        };
        preparedOrder = { ...order };
        if (!dryRun) {
          const client = new HyperliquidClient({
            testnet: config.hyperliquidTestnet,
            privateKey: requireCredential(config.hyperliquidPrivateKey, "HYPERLIQUID_PRIVATE_KEY"),
            accountAddress: config.hyperliquidAccountAddress,
          });
          exchangeResponse = await client.submitLimitOrder(order);
        }
      } else {
        const order: SubmitMarketOrderRequest = {
          symbol,
          side: payload.side,
          size: payload.size,
          reduceOnly: payload.reduceOnly,
          clientOrderId: payload.clientOrderId,
        };
        preparedOrder = { ...order };
        if (!dryRun) {
          const client = new HyperliquidClient({
            testnet: config.hyperliquidTestnet,
            privateKey: requireCredential(config.hyperliquidPrivateKey, "HYPERLIQUID_PRIVATE_KEY"),
            accountAddress: config.hyperliquidAccountAddress,
          });
          exchangeResponse = await client.submitMarketOrder(order);
        }
      }
      break;
    }

    case "binance": {
      if (payload.type === "limit" && payload.price) {
        const order: NewSpotOrderParams<"LIMIT"> = {
          symbol,
          side: payload.side === "buy" ? "BUY" : "SELL",
          type: "LIMIT",
          timeInForce: "GTC",
          quantity: payload.size,
          price: payload.price,
          newClientOrderId: clientOrderId,
        };
        preparedOrder = { ...order };
        if (!dryRun) {
          const client = new BinanceClient({
            api_key: requireCredential(config.binanceApiKey, "BINANCE_API_KEY"),
            api_secret: requireCredential(config.binanceApiSecret, "BINANCE_API_SECRET"),
          });
          exchangeResponse = await client.submitNewOrder(order);
        }
      } else {
        const order: NewSpotOrderParams<"MARKET"> = {
          symbol,
          side: payload.side === "buy" ? "BUY" : "SELL",
          type: "MARKET",
          quantity: payload.size,
          newClientOrderId: clientOrderId,
        };
        preparedOrder = { ...order };
        if (!dryRun) {
          const client = new BinanceClient({
            api_key: requireCredential(config.binanceApiKey, "BINANCE_API_KEY"),
            api_secret: requireCredential(config.binanceApiSecret, "BINANCE_API_SECRET"),
          });
          exchangeResponse = await client.submitNewOrder(order);
        }
      }
      break;
    }

    case "bybit": {
      const order: OrderParamsV5 = {
        category: "spot",
        symbol,
        side: payload.side === "buy" ? "Buy" : "Sell",
        orderType: payload.type === "limit" ? "Limit" : "Market",
        qty: payload.size,
        ...(payload.type === "limit" && payload.price ? { price: payload.price, timeInForce: "GTC" } : {}),
        orderLinkId: clientOrderId,
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new BybitClient({
          key: requireCredential(config.bybitApiKey, "BYBIT_API_KEY"),
          secret: requireCredential(config.bybitApiSecret, "BYBIT_API_SECRET"),
          testnet: config.bybitTestnet,
        });
        exchangeResponse = await client.submitOrder(order);
      }
      break;
    }

    case "okx": {
      const order: OkxOrderRequest = {
        instId: symbol,
        tdMode: "cash",
        side: payload.side,
        ordType: payload.type,
        sz: payload.size,
        ...(payload.type === "limit" && payload.price ? { px: payload.price } : { tgtCcy: "base_ccy" }),
        clOrdId: clientOrderId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 32),
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new OkxClient({
          apiKey: requireCredential(config.okxApiKey, "OKX_API_KEY"),
          apiSecret: requireCredential(config.okxApiSecret, "OKX_API_SECRET"),
          apiPass: requireCredential(config.okxApiPass, "OKX_API_PASS"),
        });
        exchangeResponse = await client.submitOrder(order);
      }
      break;
    }

    case "bitget": {
      const order: BitgetSpotOrderRequest = {
        symbol,
        side: payload.side,
        orderType: payload.type,
        force: "gtc",
        size: payload.size,
        ...(payload.type === "limit" && payload.price ? { price: payload.price } : {}),
        clientOid: clientOrderId,
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new BitgetClient({
          apiKey: requireCredential(config.bitgetApiKey, "BITGET_API_KEY"),
          apiSecret: requireCredential(config.bitgetApiSecret, "BITGET_API_SECRET"),
          apiPass: requireCredential(config.bitgetApiPass, "BITGET_API_PASS"),
        });
        exchangeResponse = await client.spotSubmitOrder(order);
      }
      break;
    }

    case "kucoin": {
      const order: KucoinSpotOrderRequest = {
        clientOid: clientOrderId,
        side: payload.side,
        symbol,
        type: payload.type,
        size: payload.size,
        ...(payload.type === "limit" && payload.price ? { price: payload.price, timeInForce: "GTC" } : {}),
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new KucoinSpotClient({
          apiKey: requireCredential(config.kucoinApiKey, "KUCOIN_API_KEY"),
          apiSecret: requireCredential(config.kucoinApiSecret, "KUCOIN_API_SECRET"),
          apiPassphrase: requireCredential(config.kucoinApiPass, "KUCOIN_API_PASS"),
        });
        exchangeResponse = await client.submitOrder(order);
      }
      break;
    }

    case "gate": {
      const order: GateSpotOrderRequest = {
        currency_pair: symbol,
        side: payload.side,
        type: payload.type,
        amount: payload.size,
        ...(payload.type === "limit" && payload.price
          ? { price: payload.price, time_in_force: "gtc" }
          : { time_in_force: "ioc" }),
        text: `t-${clientOrderId.slice(0, 26)}`,
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new GateClient({
          apiKey: requireCredential(config.gateApiKey, "GATE_API_KEY"),
          apiSecret: requireCredential(config.gateApiSecret, "GATE_API_SECRET"),
        });
        exchangeResponse = await client.submitSpotOrder(order);
      }
      break;
    }

    case "coinbase": {
      const order: CoinbaseOrderRequest = {
        client_order_id: clientOrderId,
        product_id: symbol,
        side: payload.side === "buy" ? "BUY" : "SELL",
        order_configuration:
          payload.type === "limit" && payload.price
            ? {
                limit_limit_gtc: {
                  base_size: payload.size,
                  limit_price: payload.price,
                },
              }
            : {
                market_market_ioc: {
                  base_size: payload.size,
                },
              },
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new CBAdvancedTradeClient({
          apiKey: requireCredential(config.coinbaseApiKey, "COINBASE_API_KEY"),
          apiSecret: requireCredential(config.coinbaseApiSecret, "COINBASE_API_SECRET"),
        });
        exchangeResponse = await client.submitOrder(order);
      }
      break;
    }

    case "kraken": {
      const order: KrakenSpotOrderParams = {
        pair: symbol,
        type: payload.side,
        ordertype: payload.type,
        volume: payload.size,
        ...(payload.type === "limit" && payload.price ? { price: payload.price } : {}),
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const client = new KrakenSpotClient({
          apiKey: requireCredential(config.krakenApiKey, "KRAKEN_API_KEY"),
          apiSecret: requireCredential(config.krakenApiSecret, "KRAKEN_API_SECRET"),
        });
        exchangeResponse = await client.submitOrder(order);
      }
      break;
    }

    case "htx": {
      const htxOrderType =
        payload.side === "buy"
          ? payload.type === "limit"
            ? "buy-limit"
            : "buy-market"
          : payload.type === "limit"
            ? "sell-limit"
            : "sell-market";

      const order: HtxSpotOrderRequest = {
        "account-id": config.htxAccountId ?? "DRY_RUN_ACCOUNT_ID",
        symbol,
        type: htxOrderType,
        amount: payload.size,
        ...(payload.type === "limit" && payload.price ? { price: payload.price } : {}),
        "client-order-id": clientOrderId,
      };
      preparedOrder = { ...order };
      if (!dryRun) {
        const accountId = requireCredential(config.htxAccountId, "HTX_ACCOUNT_ID");
        const client = new HtxSpotClient({
          apiKey: requireCredential(config.htxApiKey, "HTX_API_KEY"),
          apiSecret: requireCredential(config.htxApiSecret, "HTX_API_SECRET"),
        });
        exchangeResponse = await client.submitOrder({ ...order, "account-id": accountId });
      }
      break;
    }
  }

  return {
    dryRun,
    exchange: payload.exchange,
    sdk: descriptor.sdk,
    symbol,
    side: payload.side,
    type: payload.type,
    size: payload.size,
    price: payload.price,
    referenceQuote,
    estimatedNotionalUsd,
    preparedOrder,
    exchangeResponse,
    timestamp: new Date().toISOString(),
  };
}
