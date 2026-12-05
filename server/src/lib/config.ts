import path from "node:path";
import fs from "node:fs";

// Minimal .env loader (no dependency): KEY=VALUE lines, # comments.
const envFile = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const env = (k: string, d = "") => process.env[k] || d;
/** True inside a serverless function (Netlify Functions run on AWS Lambda): no long-running process, read-only disk except /tmp. */
export const serverless = !!process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.UPWISE_SERVERLESS === "true";

export const config = {
  port: Number(env("PORT", "4000")),
  nodeEnv: env("NODE_ENV", "development"),
  dataDir: path.resolve(env("UPWISE_DATA_DIR", serverless ? "/tmp/upwise" : "./data")),
  publicDir: path.resolve(env("UPWISE_PUBLIC_DIR", "../client/dist")),
  sessionDays: Number(env("SESSION_DAYS", "14")),
  cookieSecure: env("COOKIE_SECURE", serverless ? "true" : "false") === "true",
  // Netlify Functions accept request bodies up to about 6 MB (sent base64-encoded), so uploads there are capped at 4 MB.
  maxUploadMb: Math.min(Number(env("MAX_UPLOAD_MB", serverless ? "4" : "25")), serverless ? 4 : Infinity),
  timezone: env("CENTRE_TIMEZONE", "Asia/Singapore"),
  // The site's public address, used in links sent by email (password resets).
  // Render sets RENDER_EXTERNAL_URL and Netlify sets URL (the site's main address) themselves.
  publicUrl: (env("PUBLIC_URL") || env("RENDER_EXTERNAL_URL") || env("URL") || "").replace(/\/+$/, ""),
  ai: {
    provider: env("AI_PROVIDER", "none") as "anthropic" | "openai" | "none",
    anthropicKey: env("ANTHROPIC_API_KEY"),
    anthropicModel: env("ANTHROPIC_MODEL", "claude-opus-5-5"),
    openaiKey: env("OPENAI_API_KEY"),
    openaiBaseUrl: env("OPENAI_BASE_URL", "https://api.openai.com/v1"),
    openaiModel: env("OPENAI_MODEL", "gpt-4o-mini"),
    timeoutMs: Number(env("AI_TIMEOUT_MS", "90000")),
    maxRetries: Number(env("AI_MAX_RETRIES", "3")),
  },
  smtp: {
    host: env("SMTP_HOST"),
    port: Number(env("SMTP_PORT", "587")),
    user: env("SMTP_USER"),
    pass: env("SMTP_PASS"),
    from: env("SMTP_FROM", "Upwise <no-reply@example.com>"),
  },
  ocr: { enabled: env("OCR_ENABLED", "true") !== "false", lang: env("OCR_LANG", "eng") },
};
fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(path.join(config.dataDir, "files"), { recursive: true });
