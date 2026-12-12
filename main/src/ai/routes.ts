import type { IncomingMessage, Server, ServerResponse } from "http";
import { isTrusted } from "../local-guard";
import {
  AI_PROVIDERS,
  deleteKey,
  encryptionAvailable,
  keyStatus,
  readKey,
  saveKey,
  type AiProvider,
} from "./KeyStore";
import {
  analyzeWithClaude,
  claudeErrorStatus,
  CLAUDE_MODELS,
  DEFAULT_CLAUDE_MODEL,
} from "./anthropic";
import { analyzeWithOpenAi, listOpenAiModels } from "./openai";
import { analyzeWithGemini, listGeminiModels } from "./gemini";
import { systemPrompt } from "./prompt";
import { crawlGuidePage, guidePagesDir } from "./guide-page";
import { shell } from "electron";
import path from "path";
import { ProviderError } from "./types";

/**
 * Local endpoints of the AI build analysis:
 *   GET  /ai/status   -> which keys are saved (never the keys)
 *   POST /ai/key      {provider, key | null} -> save or remove a key
 *   POST /ai/models   {provider} -> model names of that account
 *   POST /ai/analyze  {provider, model, language, content} -> analysis
 *   POST /ai/guide-page {url} -> the guide page as Markdown (crawl4ai)
 *   POST /ai/show-file  {file} -> shows a generated guide page in Explorer
 * The key only leaves this process inside requests to the provider itself.
 */

const MAX_BODY = 2 * 1024 * 1024;
const MAX_CONTENT = 400_000;

async function readJson(
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new Error("too-large");
    chunks.push(chunk as Buffer);
  }
  const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  if (!parsed || typeof parsed !== "object") throw new Error("bad-request");
  return parsed as Record<string, unknown>;
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function providerOf(value: unknown): AiProvider {
  if (typeof value === "string" && AI_PROVIDERS.includes(value as AiProvider)) {
    return value as AiProvider;
  }
  throw new Error("bad-request");
}

/** Removes the key, and anything shaped like one, from an error text. */
function redact(text: string, key: string | null) {
  let out = key ? text.split(key).join("[key]") : text;
  out = out.replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-…");
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, "AIza…");
  return out.slice(0, 500);
}

function errorReply(e: unknown, key: string | null) {
  const status = e instanceof ProviderError ? e.status : claudeErrorStatus(e);
  const message = redact(e instanceof Error ? e.message : String(e), key);
  let code = "failed";
  if (status === 401 || status === 403) code = "invalid-key";
  else if (status === 429) code = "rate-limit";
  else if (status === 529 || status === 503) code = "overloaded";
  else if (status === 404) code = "model-not-found";
  else if (
    [
      "refusal",
      "max-tokens",
      "too-large",
      "bad-request",
      "encryption-unavailable",
    ].includes(message)
  ) {
    code = message;
  } else if (e instanceof SyntaxError) code = "bad-answer";
  return { error: code, message };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "GET" && url.pathname === "/ai/status") {
    send(res, 200, {
      keys: await keyStatus(),
      encryption: encryptionAvailable(),
      claudeModels: CLAUDE_MODELS,
      defaultClaudeModel: DEFAULT_CLAUDE_MODEL,
    });
    return;
  }
  if (req.method !== "POST") {
    send(res, 404, { error: "not-found" });
    return;
  }

  const body = await readJson(req);

  if (url.pathname === "/ai/guide-page") {
    try {
      const page = await crawlGuidePage(
        typeof body.url === "string" ? body.url.trim() : "",
      );
      send(res, 200, page);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const code = ["bad-url", "no-crawl4ai", "timeout"].includes(message)
        ? message
        : "crawl-failed";
      send(res, 502, { error: code, message: message.slice(0, 500) });
    }
    return;
  }
  if (url.pathname === "/ai/show-file") {
    // only files this app generated
    const file = path.resolve(typeof body.file === "string" ? body.file : "");
    if (path.dirname(file) !== path.resolve(guidePagesDir())) {
      throw new Error("bad-request");
    }
    shell.showItemInFolder(file);
    send(res, 200, {});
    return;
  }

  const provider = providerOf(body.provider);

  if (url.pathname === "/ai/key") {
    const key = typeof body.key === "string" ? body.key.trim() : null;
    if (key === null) {
      await deleteKey(provider);
    } else {
      if (!/^[\x21-\x7e]{20,400}$/.test(key)) throw new Error("bad-request");
      await saveKey(provider, key);
    }
    send(res, 200, { keys: await keyStatus() });
    return;
  }

  const key = await readKey(provider);
  if (!key) {
    send(res, 400, { error: "no-key", message: "" });
    return;
  }
  try {
    if (url.pathname === "/ai/models") {
      const models =
        provider === "openai"
          ? await listOpenAiModels(key)
          : provider === "google"
            ? await listGeminiModels(key)
            : CLAUDE_MODELS;
      send(res, 200, { models });
      return;
    }
    if (url.pathname === "/ai/analyze") {
      const content = typeof body.content === "string" ? body.content : "";
      const model = typeof body.model === "string" ? body.model : "";
      const language = typeof body.language === "string" ? body.language : "en";
      if (!content || content.length > MAX_CONTENT || !model) {
        throw new Error("bad-request");
      }
      const request = { model, content, system: systemPrompt(language) };
      const started = Date.now();
      const reply =
        provider === "openai"
          ? await analyzeWithOpenAi(key, request)
          : provider === "google"
            ? await analyzeWithGemini(key, request)
            : await analyzeWithClaude(key, request);
      send(res, 200, { ...reply, provider, ms: Date.now() - started });
      return;
    }
    send(res, 404, { error: "not-found" });
  } catch (e) {
    send(res, 502, errorReply(e, key));
  }
}

export function registerAiRoutes(server: Server) {
  server.addListener("request", (req, res) => {
    if (!req.url?.startsWith("/ai/")) return;
    res.setHeader("cache-control", "no-store");
    if (!isTrusted(req)) {
      send(res, 403, { error: "forbidden" });
      return;
    }
    handle(req, res).catch((e: unknown) => {
      if (!res.headersSent) send(res, 400, errorReply(e, null));
    });
  });
}
