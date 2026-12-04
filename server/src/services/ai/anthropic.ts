import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { config } from "../../lib/config.js";
import { AiError, type AiRequest } from "./index.js";

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ apiKey: config.ai.anthropicKey, maxRetries: config.ai.maxRetries, timeout: config.ai.timeoutMs }));

export async function anthropicJson<T extends z.ZodType>(req: AiRequest<T>) {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  // Documents and images go before the instructions.
  for (const p of req.parts) {
    if (p.type === "pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data.toString("base64") } });
    else if (p.type === "image") content.push({ type: "image", source: { type: "base64", media_type: p.mime, data: p.data.toString("base64") } });
  }
  for (const p of req.parts) if (p.type === "text") content.push({ type: "text", text: p.text });
  try {
    const res = await getClient().beta.messages.parse({
      model: config.ai.anthropicModel,
      max_tokens: req.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // re-run on a fallback model if a safety classifier declines
      system: req.system,
      output_config: { effort: req.effort ?? "medium", format: betaZodOutputFormat(req.schema) },
      messages: [{ role: "user", content }],
    });
    if (res.stop_reason === "refusal") throw new AiError("refused", "The AI model declined this request. Please review the content manually.");
    if (res.stop_reason === "max_tokens") throw new AiError("too_large", "The AI response was cut off — try a smaller document or fewer questions.", false);
    if (res.parsed_output == null) throw new AiError("invalid_output", "The AI response didn't match the expected format.", true);
    return { data: res.parsed_output as z.infer<T>, model: res.model, usage: { input: res.usage.input_tokens, output: res.usage.output_tokens } };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError("auth", "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
    if (e instanceof Anthropic.RateLimitError) throw new AiError("rate_limited", "The AI provider is rate-limiting requests. The job will retry shortly.", true);
    if (e instanceof Anthropic.BadRequestError) throw new AiError("unsupported_input", `The AI provider rejected the request: ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new AiError("unavailable", `AI provider error (${e.status ?? "network"}).`, true);
    throw e;
  }
}
