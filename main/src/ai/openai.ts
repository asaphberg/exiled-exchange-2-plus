import { RESULT_SCHEMA } from "./prompt";
import {
  ProviderError,
  type AnalysisReply,
  type AnalysisRequest,
} from "./types";

const API = "https://api.openai.com/v1";

interface OpenAiError {
  error?: { message?: string };
}

async function call<T>(apiKey: string, path: string, init?: RequestInit) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "authorization": `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
  });
  const body = (await response.json().catch(() => ({}))) as T & OpenAiError;
  if (!response.ok) {
    throw new ProviderError(
      body.error?.message ?? `HTTP ${response.status}`,
      response.status,
    );
  }
  return body;
}

/** Chat models of the account, newest names first. */
export async function listOpenAiModels(apiKey: string): Promise<string[]> {
  const body = await call<{ data?: Array<{ id: string }> }>(apiKey, "/models");
  return (body.data ?? [])
    .map((m) => m.id)
    .filter(
      (id) =>
        /^(gpt-|o\d|chatgpt)/.test(id) &&
        !/(audio|realtime|tts|transcribe|image|search|embedding|instruct|moderation|codex)/.test(
          id,
        ),
    )
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

export async function analyzeWithOpenAi(
  apiKey: string,
  req: AnalysisRequest,
): Promise<AnalysisReply> {
  const body = await call<{
    model: string;
    choices: Array<{
      finish_reason: string;
      message: { content: string | null; refusal?: string | null };
    }>;
    usage?: { prompt_tokens: number; completion_tokens: number };
  }>(apiKey, "/chat/completions", {
    method: "POST",
    body: JSON.stringify({
      model: req.model,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.content },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "build_analysis",
          strict: true,
          schema: RESULT_SCHEMA,
        },
      },
      max_completion_tokens: 32000,
    }),
  });
  const choice = body.choices[0];
  if (choice?.message.refusal) throw new Error("refusal");
  if (choice?.finish_reason === "length") throw new Error("max-tokens");
  return {
    result: JSON.parse(choice?.message.content ?? "") as unknown,
    model: body.model,
    inputTokens: body.usage?.prompt_tokens ?? 0,
    outputTokens: body.usage?.completion_tokens ?? 0,
  };
}
