import { RESULT_SCHEMA } from "./prompt";
import {
  ProviderError,
  type AnalysisReply,
  type AnalysisRequest,
} from "./types";

/** Google's Gemini API (key from Google AI Studio), called over REST. */
const API = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiError {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{ reason?: string }>;
  };
}

async function call<T>(apiKey: string, path: string, init?: RequestInit) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "x-goog-api-key": apiKey,
      "content-type": "application/json",
    },
  });
  const body = (await response.json().catch(() => ({}))) as T & GeminiError;
  if (!response.ok) {
    const err = body.error ?? {};
    const reasons = (err.details ?? []).map((d) => d.reason ?? "").join(" ");
    const text = `${err.message ?? `HTTP ${response.status}`} ${reasons}`;
    // an invalid key comes back as 400 with API_KEY_INVALID
    const status = /API_KEY_INVALID|API key not valid/i.test(text)
      ? 401
      : response.status;
    throw new ProviderError(text.trim(), status);
  }
  return body;
}

/** Text models of the account that can answer generateContent requests. */
export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const body = await call<{
      models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
      nextPageToken?: string;
    }>(
      apiKey,
      `/models?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
    );
    for (const model of body.models ?? []) {
      if (!model.supportedGenerationMethods?.includes("generateContent")) {
        continue;
      }
      const id = model.name.replace(/^models\//, "");
      if (
        id.startsWith("gemini-") &&
        !/(embedding|tts|image|live|audio|robotics|computer-use|aqa)/.test(id)
      ) {
        ids.push(id);
      }
    }
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return ids;
}

interface GeminiReply {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
  modelVersion?: string;
}

async function generate(
  apiKey: string,
  req: AnalysisRequest,
  withSchema: boolean,
) {
  const content = withSchema
    ? req.content
    : `${req.content}\n\nAnswer only with JSON that follows this JSON schema:\n${JSON.stringify(RESULT_SCHEMA)}`;
  return await call<GeminiReply>(
    apiKey,
    `/models/${encodeURIComponent(req.model)}:generateContent`,
    {
      method: "POST",
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: content }] }],
        generationConfig: {
          // thinking tokens count here too
          maxOutputTokens: 32768,
          responseMimeType: "application/json",
          ...(withSchema ? { responseJsonSchema: RESULT_SCHEMA } : {}),
        },
      }),
    },
  );
}

export async function analyzeWithGemini(
  apiKey: string,
  req: AnalysisRequest,
): Promise<AnalysisReply> {
  let body: GeminiReply;
  try {
    body = await generate(apiKey, req, true);
  } catch (e) {
    // the model may not take a response schema: describe it in the request
    if (
      e instanceof ProviderError &&
      e.status === 400 &&
      /schema/i.test(e.message)
    ) {
      body = await generate(apiKey, req, false);
    } else {
      throw e;
    }
  }

  if (body.promptFeedback?.blockReason) throw new Error("refusal");
  const candidate = body.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") throw new Error("max-tokens");
  if (
    candidate?.finishReason &&
    !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(candidate.finishReason)
  ) {
    throw new Error("refusal");
  }
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim()
    // some models wrap JSON in a code fence
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const usage = body.usageMetadata ?? {};
  return {
    result: JSON.parse(text) as unknown,
    model: body.modelVersion ?? req.model,
    inputTokens: usage.promptTokenCount ?? 0,
    outputTokens:
      (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
  };
}
