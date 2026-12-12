import Anthropic from "@anthropic-ai/sdk";
import { RESULT_SCHEMA } from "./prompt";
import type { AnalysisReply, AnalysisRequest } from "./types";

export const CLAUDE_MODELS = [
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "claude-fable-5-2",
];
export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

// models that accept the server-side refusal fallback ("default" routing)
const WITH_FALLBACK = new Set([
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
]);

export async function analyzeWithClaude(
  apiKey: string,
  req: AnalysisRequest,
): Promise<AnalysisReply> {
  const client = new Anthropic({ apiKey });
  const model = CLAUDE_MODELS.includes(req.model)
    ? req.model
    : DEFAULT_CLAUDE_MODEL;
  const useFallback = WITH_FALLBACK.has(model);

  const stream = client.beta.messages.stream({
    model,
    max_tokens: 64000,
    ...(useFallback
      ? {
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default" as const,
        }
      : {}),
    thinking: { type: "adaptive" },
    output_config: {
      effort: "high",
      format: { type: "json_schema", schema: RESULT_SCHEMA },
    },
    // the instructions are the same on every run: let them be cached
    cache_control: { type: "ephemeral" },
    system: req.system,
    messages: [{ role: "user", content: req.content }],
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("refusal");
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("max-tokens");
  }
  const text = message.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  return {
    result: JSON.parse(text) as unknown,
    model: message.model,
    inputTokens:
      message.usage.input_tokens +
      (message.usage.cache_read_input_tokens ?? 0) +
      (message.usage.cache_creation_input_tokens ?? 0),
    outputTokens: message.usage.output_tokens,
  };
}

/** HTTP status of an SDK error, to tell a bad key from a rate limit. */
export function claudeErrorStatus(e: unknown): number | undefined {
  return e instanceof Anthropic.APIError ? e.status : undefined;
}
