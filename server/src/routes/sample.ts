// Opening, switching, leaving and resetting the sample accounts. Only a signed-in administrator gets through.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { inReal, inSample, run } from "../lib/db.js";
import { closeSample, openSample } from "../lib/auth.js";
import { conflict, forbidden } from "../lib/util.js";
import { audit } from "../lib/audit.js";
import { rebuildSample, samplePerson, sampleStatus } from "../services/sample.js";

export const sample = Router();
sample.use((req, _res, next) => ((req.admin ?? req.user)?.role === "admin" ? next() : next(forbidden("Only an administrator can open the sample accounts."))));

sample.get("/", h(() => sampleStatus()));
sample.post("/enter", h(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(["teacher", "student"]) }), req.body);
  const who = await samplePerson(role);
  if (!who) throw conflict("The sample account is missing. Start the sample afresh.");
  const admin = (req.admin ?? req.user)!;
  // It opens in the language the administrator is reading in, here or in the other sample account.
  const code = JSON.parse(req.user!.prefs_json || "{}").lang ?? "en";
  await inSample(async () => { await run("UPDATE users SET prefs_json=(COALESCE(NULLIF(prefs_json, ''), '{}')::jsonb || ?::jsonb)::text WHERE id=?", [JSON.stringify({ lang: code }), who.id]); await openSample(req, res, who.id); });
  await inReal(() => audit({ user: admin, ip: req.ip } as any, "sample.open", "sample", role));
  return { name: who.name };
}));
sample.post("/leave", h(async (_req, res) => { closeSample(res); return { ok: true }; }));
sample.post("/reset", h(async (req) => {
  await rebuildSample();
  await inReal(() => audit({ user: req.admin ?? req.user, ip: req.ip } as any, "sample.reset", "sample"));
  return sampleStatus();
}));
