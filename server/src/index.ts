// Upwise server: JSON API under /api, built client served from client/dist.
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import fs from "node:fs";
import path from "node:path";
import { config } from "./lib/config.js";
import { migrate, closeDb } from "./lib/db.js";
import { bootstrapAdmin } from "./lib/bootstrap.js";
import { loadUser, requireAuth, csrfGuard } from "./lib/auth.js";
import { errorHandler } from "./lib/http.js";
import { startJobs, stopJobs } from "./services/jobs.js";
import { sweepExpired } from "./services/writing.js";
import { sendLessonReminders } from "./services/reminders.js";
import { auth } from "./routes/auth.js";
import { academics } from "./routes/academics.js";
import { content } from "./routes/content.js";
import { assignments } from "./routes/assignments.js";
import { activities } from "./routes/activities.js";
import { student } from "./routes/student.js";
import { teacher } from "./routes/teacher.js";
import { comms } from "./routes/comms.js";
import { admin } from "./routes/admin.js";
import "./services/marking/service.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: { directives: { "default-src": ["'self'"], "img-src": ["'self'", "data:", "blob:"], "style-src": ["'self'", "'unsafe-inline'"], "font-src": ["'self'", "data:"], "worker-src": ["'self'"], "manifest-src": ["'self'"], "frame-src": ["'self'", "blob:"], "object-src": ["'self'", "blob:"] } },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use((req, res, next) => { res.setHeader("X-Server-Time", new Date().toISOString()); next(); });
  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use("/api", loadUser, csrfGuard);
  // Every tab and window shares one sign-in. If this window still shows someone else (another window signed in
  // as a different person, or signed out), say so instead of answering as if it were that other person.
  app.use("/api", (req, res, next) => {
    const shown = req.headers["x-upwise-user"];
    if (typeof shown === "string" && !req.path.startsWith("/auth/") && shown !== (req.user?.id ?? ""))
      return res.status(409).json({ error: "You've signed in as someone else in another window. Switching to their pages…", code: "session_changed" });
    next();
  });
  app.use("/api/auth", auth);
  // Accounts created with a temporary password must choose their own before changing anything else.
  app.use("/api", (req, res, next) => (req.user?.must_change_password && !["GET", "HEAD"].includes(req.method)
    ? res.status(403).json({ error: "Please choose a new password first (Settings).", code: "must_change_password" }) : next()));
  app.use("/api", requireAuth, academics, content, assignments, activities, comms);
  app.use("/api", requireAuth, (req, res, next) => (req.user!.role === "student" ? student(req, res, next) : next()));
  app.use("/api", requireAuth, (req, res, next) => (req.user!.role !== "student" ? teacher(req, res, next) : next()));
  app.use("/api", requireAuth, (req, res, next) => (req.user!.role === "admin" ? admin(req, res, next) : next()));
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found.", code: "not_found" }));
  if (fs.existsSync(config.publicDir)) {
    // The service worker must be re-checked on every visit so app updates reach installed copies.
    app.get("/sw.js", (_req, res) => { res.set("Cache-Control", "no-cache"); res.set("Service-Worker-Allowed", "/"); res.sendFile(path.join(config.publicDir, "sw.js")); });
    // Hashed build files never change; everything else (icons, manifest) is versioned by a ?v= query.
    app.use("/assets", express.static(path.join(config.publicDir, "assets"), { maxAge: "365d", immutable: true }));
    app.use(express.static(config.publicDir, { index: false, maxAge: "1h" }));
    // The page itself is always re-checked so a new logo or release shows up on the next visit.
    app.get(/^(?!\/api).*/, (_req, res) => { res.set("Cache-Control", "no-cache"); res.sendFile(path.join(config.publicDir, "index.html")); });
  }
  app.use(errorHandler);
  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("src", "index.ts"));
if (isMain) {
  await migrate();
  await bootstrapAdmin();
  const app = createApp();
  await startJobs();
  // A failed background task is logged; it must never take the whole site down.
  process.on("unhandledRejection", (e) => console.error("[unhandled]", e));
  const sweep = setInterval(async () => { try { await sweepExpired(); } catch (e) { console.error("[sweep]", e); }
    try { await sendLessonReminders(); } catch (e) { console.error("[reminders]", e); } }, 15_000);
  const server = app.listen(config.port, () => console.log(`Upwise API on http://localhost:${config.port}`));
  const stop = () => { clearInterval(sweep); stopJobs(); server.close(() => { void closeDb().finally(() => process.exit(0)); }); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
