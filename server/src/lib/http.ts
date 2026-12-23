import type { Request, Response, NextFunction, RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { badRequest, HttpError } from "./util.js";
import { config } from "./config.js";
import { inReal, inSample } from "./db.js";

type Req = Request<Record<string, string>>;
export const h = (fn: (req: Req, res: Response) => unknown): RequestHandler => async (req, res, next) => {
  try {
    // Said outright for every request: reading an upload can lose track of which side of the wall it began on.
    const out = await (req.sample ? inSample : inReal)(async () => fn(req as unknown as Req, res));
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) { next(e); }
};
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw badRequest(`${first.path.length ? first.path.join(".") + ": " : ""}${first.message}`, r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  return r.data;
}
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } });

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? `Files must be under ${config.maxUploadMb} MB.` : err.message, code: "upload" });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "That request is too large.", code: "too_large" });
  // PostgreSQL integrity violations (23505 unique, 23503 foreign key, 23514 check…): the request conflicts with stored data.
  if (/^23\d{3}$/.test(String(err?.code ?? "")) || String(err?.code ?? "").startsWith("SQLITE_CONSTRAINT")) {
    console.warn("[constraint]", req.method, req.path, err.message);
    return res.status(409).json({ error: "That conflicts with existing data (it may already exist).", code: "constraint" });
  }
  console.error("[error]", req.method, req.path, err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again.", code: "server" });
}
export const zDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "must be a valid date");
