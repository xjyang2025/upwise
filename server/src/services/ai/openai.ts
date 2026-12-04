// OpenAI-compatible chat-completions provider (OpenAI, Azure-compatible gateways, local servers).
import type { z } from "zod";
import { config } from "../../lib/config.js";
import { AiError, type AiRequest } from "./index.js";

export async function openaiJson<T extends z.ZodType>(req: AiRequest<T>) {
  if (req.parts.some((p) => p.type === "pdf")) throw new AiError("unsupported_input", "This provider can't read PDFs directly; text is extracted locally instead.");
  const content = req.parts.map((p) => p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${(p as any).mime};base64,${p.data.toString("base64")}` } });
  const body = {
    model: config.ai.openaiModel, max_tokens: req.maxTokens ?? 8000, response_format: { type: "json_object" },
    messages: [{ role: "system", content: req.system + "\nRespond with a single JSON object only." }, { role: "user", content }],
  };
  let last: unknown;
  for (let attempt = 0; attempt <= config.ai.maxRetries; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), config.ai.timeoutMs);
    try {
      const r = await fetch(`${config.ai.openaiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${config.ai.openaiKey}` }, body: JSON.stringify(body),
      });
      if (r.status === 401 || r.status === 403) throw new AiError("auth", "The OpenAI-compatible API key was rejected.");
      if (r.status === 429 || r.status >= 500) { last = new AiError(r.status === 429 ? "rate_limited" : "unavailable", `Provider returned ${r.status}.`, true); await sleep(r, attempt); continue; }
      if (!r.ok) throw new AiError("unsupported_input", `Provider rejected the request (${r.status}).`);
      const j: any = await r.json();
      const text = j.choices?.[0]?.message?.content ?? "";
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { throw new AiError("invalid_output", "The AI response wasn't valid JSON.", true); }
      const v = req.schema.safeParse(parsed);
      if (!v.success) throw new AiError("invalid_output", "The AI response didn't match the expected format.", true);
      return { data: v.data as z.infer<T>, model: j.model ?? config.ai.openaiModel, usage: { input: j.usage?.prompt_tokens, output: j.usage?.completion_tokens } };
    } catch (e: any) {
      if (e instanceof AiError && !e.retryable) throw e;
      last = e?.name === "AbortError" ? new AiError("unavailable", "The AI provider timed out.", true) : e;
      if (attempt < config.ai.maxRetries) await sleep(null, attempt);
    } finally { clearTimeout(timer); }
  }
  throw last instanceof AiError ? last : new AiError("unavailable", String((last as any)?.message ?? last), true);
}
function sleep(r: Response | null, attempt: number) {
  const ra = Number(r?.headers.get("retry-after"));
  return new Promise((res) => setTimeout(res, ra > 0 ? ra * 1000 : Math.min(20000, 1000 * 2 ** attempt + Math.random() * 300)));
}
