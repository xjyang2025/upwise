// Provider-agnostic AI layer. All AI calls happen server-side and go through aiJson().
// - Providers are configured by env (AI_PROVIDER = anthropic | openai | none); nothing is hard-coded.
// - Output is always validated against a Zod schema; invalid output is an error, never silently used.
// - Every call is logged to ai_calls (purpose, provider, latency, tokens, outcome).
// - Callers must treat results as *suggestions* that a teacher reviews.
import type { z } from "zod";
import { config } from "../../lib/config.js";
import { insert } from "../../lib/db.js";
import { nowIso, uid } from "../../lib/util.js";
import { anthropicJson } from "./anthropic.js";
import { openaiJson } from "./openai.js";

export type AiPart = { type: "text"; text: string } | { type: "pdf"; data: Buffer } | { type: "image"; data: Buffer; mime: "image/png" | "image/jpeg" | "image/webp" };
export interface AiRequest<T extends z.ZodType> {
  purpose: string;
  system: string;
  parts: AiPart[];
  schema: T;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
  userId?: string;
}
export interface AiResult<T> { data: T; provider: string; model: string }

export class AiError extends Error {
  constructor(public code: "not_configured" | "rate_limited" | "auth" | "refused" | "invalid_output" | "unsupported_input" | "unavailable" | "too_large", message: string, public retryable = false) { super(message); }
}

export function aiStatus() {
  const p = config.ai.provider;
  if (p === "anthropic") return config.ai.anthropicKey ? { configured: true, provider: "anthropic", model: config.ai.anthropicModel, vision: true, pdf: true } : { configured: false, provider: "anthropic", reason: "ANTHROPIC_API_KEY is not set." };
  if (p === "openai") return config.ai.openaiKey ? { configured: true, provider: "openai", model: config.ai.openaiModel, vision: true, pdf: false } : { configured: false, provider: "openai", reason: "OPENAI_API_KEY is not set." };
  return { configured: false, provider: "none", reason: "No AI provider is configured (set AI_PROVIDER in .env). Built-in local engines are used instead." };
}
export const aiAvailable = () => aiStatus().configured;

export async function aiJson<T extends z.ZodType>(req: AiRequest<T>): Promise<AiResult<z.infer<T>>> {
  const st = aiStatus();
  if (!st.configured) throw new AiError("not_configured", st.reason ?? "AI is not configured.");
  const started = Date.now();
  const log = async (status: string, extra: Record<string, unknown> = {}) => await insert("ai_calls", {
    id: uid("ai_"), purpose: req.purpose, provider: st.provider, model: (st as any).model ?? null, status,
    latency_ms: Date.now() - started, user_id: req.userId ?? null, created_at: nowIso(), ...extra,
  });
  try {
    const r = st.provider === "anthropic" ? await anthropicJson(req) : await openaiJson(req);
    await log("ok", { input_tokens: r.usage?.input ?? null, output_tokens: r.usage?.output ?? null });
    return { data: r.data, provider: st.provider, model: r.model };
  } catch (e: any) {
    const err = e instanceof AiError ? e : new AiError("unavailable", `AI service error: ${e?.message ?? e}`, true);
    await log("error", { error: `${err.code}: ${err.message}`.slice(0, 500) });
    throw err;
  }
}
