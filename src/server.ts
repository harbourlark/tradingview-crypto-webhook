import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { verifyWebhookSecret } from "./auth.js";
import type { WebhookServerConfig } from "./config.js";
import { EXCHANGE_DESCRIPTORS, executeWebhookOrder } from "./exchanges.js";
import { parseWebhookPayload } from "./schema.js";

const MAX_BODY_BYTES = 32 * 1024;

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

export function createWebhookServer(config: WebhookServerConfig): Server {
  return createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        dryRun: config.dryRun,
        maxNotionalUsd: config.maxNotionalUsd,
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

    if (method === "POST" && url.pathname === "/webhook") {
      let rawBody: unknown;
      try {
        rawBody = await readJsonBody(req);
      } catch (err) {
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
        sendJson(res, 401, { ok: false, error: "Invalid webhook secret." });
        return;
      }

      let payload;
      try {
        payload = parseWebhookPayload(rawBody);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid webhook payload.",
        });
        return;
      }

      try {
        const report = await executeWebhookOrder(payload, config);
        sendJson(res, 200, { ok: true, report });
      } catch (err) {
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
