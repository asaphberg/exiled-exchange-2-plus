export interface AnalysisRequest {
  model: string;
  system: string;
  content: string;
}

export interface AnalysisReply {
  result: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** An error from a provider, with its HTTP status when there is one. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}
