import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { verifyWebhookSecret } from "./auth.js";
import type { WebhookServerConfig } from "./config.js";
import { AlertDeduplicator } from "./dedupe.js";
import { EXCHANGE_DESCRIPTORS, executeWebhookOrder } from "./exchanges.js";
import { parseWebhookPayload } from "./schema.js";
import type { ExecutionReport, WebhookMetricsSnapshot, WebhookOrderRequest } from "./types.js";

const MAX_BODY_BYTES = 32 * 1024;

export type WebhookExecutor = (
  payload: WebhookOrderRequest,
  config: WebhookServerConfig,
) => Promise<ExecutionReport>;

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Request body exceeds 32 KB limit."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) {
        reject(new Error("Request body is empty."));
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error("Request body is not valid JSON."));
      }
    });

    req.on("error", reject);
  });
}

function extractBodySecret(rawBody: unknown): string | undefined {
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    return undefined;
  }
  const secret = (rawBody as Record<string, unknown>).secret;
  return typeof secret === "string" ? secret : undefined;
}

export function createWebhookServer(
  config: WebhookServerConfig,
  executor: WebhookExecutor = executeWebhookOrder,
): Server {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const deduplicator = new AlertDeduplicator(config.dedupeTtlMs);
  const allowedExchangeSet = config.allowedExchanges ? new Set(config.allowedExchanges) : undefined;
  const allowedSymbolSet = config.allowedSymbols
    ? new Set(config.allowedSymbols.map((s) => s.toUpperCase()))
    : undefined;

  const counters = {
    received: 0,
    accepted: 0,
    dryRun: 0,
    live: 0,
    rejectedAuth: 0,
    rejectedValidation: 0,
    rejectedGuardrail: 0,
    deduplicated: 0,
    failedExecution: 0,
  };
  const byExchange: Record<string, number> = {};

  return createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        dryRun: config.dryRun,
        maxNotionalUsd: config.maxNotionalUsd,
        allowedExchanges: config.allowedExchanges ?? null,
        allowedSymbols: config.allowedSymbols ?? null,
        dedupeTtlMs: config.dedupeTtlMs,
        exchangesSupported: EXCHANGE_DESCRIPTORS.length,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (method === "GET" && url.pathname === "/exchanges") {
      sendJson(res, 200, {
        count: EXCHANGE_DESCRIPTORS.length,
        exchanges: EXCHANGE_DESCRIPTORS,
      });
      return;
    }

    if (method === "GET" && url.pathname === "/metrics") {
      const snapshot: WebhookMetricsSnapshot = {
        ok: true,
        startedAt,
        uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
        counters: { ...counters },
        byExchange: { ...byExchange },
      };
      sendJson(res, 200, snapshot);
      return;
    }

    if (method === "POST" && url.pathname === "/webhook") {
      counters.received += 1;

      let rawBody: unknown;
      try {
        rawBody = await readJsonBody(req);
      } catch (err) {
        counters.rejectedValidation += 1;
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid request body.",
        });
        return;
      }

      const headerSecret =
        typeof req.headers["x-webhook-secret"] === "string"
          ? req.headers["x-webhook-secret"]
          : undefined;

      if (!verifyWebhookSecret(config.webhookSecret, headerSecret ?? extractBodySecret(rawBody))) {
        counters.rejectedAuth += 1;
        sendJson(res, 401, { ok: false, error: "Invalid webhook secret." });
        return;
      }

      let payload: WebhookOrderRequest;
      try {
        payload = parseWebhookPayload(rawBody);
      } catch (err) {
        counters.rejectedValidation += 1;
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid webhook payload.",
        });
        return;
      }

      if (allowedExchangeSet && !allowedExchangeSet.has(payload.exchange)) {
        counters.rejectedGuardrail += 1;
        sendJson(res, 403, {
          ok: false,
          error: `Exchange "${payload.exchange}" is not in ALLOWED_EXCHANGES.`,
        });
        return;
      }

      if (allowedSymbolSet && !allowedSymbolSet.has(payload.symbol.toUpperCase())) {
        counters.rejectedGuardrail += 1;
        sendJson(res, 403, {
          ok: false,
          error: `Symbol "${payload.symbol}" is not in ALLOWED_SYMBOLS.`,
        });
        return;
      }

      const dedupeId = payload.alertId ?? payload.clientOrderId;
      if (dedupeId && deduplicator.checkAndRemember(`${payload.exchange}:${dedupeId}`)) {
        counters.deduplicated += 1;
        sendJson(res, 409, {
          ok: false,
          deduplicated: true,
          error: `Duplicate alert "${dedupeId}" ignored within DEDUPE_TTL_MS (${config.dedupeTtlMs} ms).`,
        });
        return;
      }

      try {
        const report = await executor(payload, config);
        counters.accepted += 1;
        if (report.dryRun) counters.dryRun += 1;
        else counters.live += 1;
        byExchange[payload.exchange] = (byExchange[payload.exchange] ?? 0) + 1;
        sendJson(res, 200, { ok: true, report });
      } catch (err) {
        counters.failedExecution += 1;
        sendJson(res, 422, {
          ok: false,
          error: err instanceof Error ? err.message : "Order execution failed.",
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found." });
  });
}
