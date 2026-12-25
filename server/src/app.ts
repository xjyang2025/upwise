// The Express app: JSON API under /api and the built client. Started by src/index.ts (Docker, Render, your own server).
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import fs from "node:fs";
import path from "node:path";
import { config } from "./lib/config.js";
import { loadUser, requireAuth, csrfGuard, sampleMode } from "./lib/auth.js";
import { errorHandler } from "./lib/http.js";
import { auth } from "./routes/auth.js";
import { academics } from "./routes/academics.js";
import { content } from "./routes/content.js";
import { assignments } from "./routes/assignments.js";
import { activities } from "./routes/activities.js";
import { quest } from "./routes/quest.js";
import { library } from "./routes/library.js";
import { student } from "./routes/student.js";
import { teacher } from "./routes/teacher.js";
import { comms } from "./routes/comms.js";
import { shared, tutoring } from "./routes/tutoring.js";
import { search } from "./routes/search.js";
import { admin } from "./routes/admin.js";
import { feedback } from "./routes/feedback.js";
import { sample } from "./routes/sample.js";
import { payments } from "./routes/payments.js";
import "./services/marking/service.js";

/** The players a tutor's video links open in (lib/video.ts). Links to video files can be on any https site. */
const VIDEO_SITES = ["https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://player.bilibili.com", "https://drive.google.com"];

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: { directives: { "default-src": ["'self'"], "img-src": ["'self'", "data:", "blob:"], "style-src": ["'self'", "'unsafe-inline'"], "font-src": ["'self'", "data:"], "worker-src": ["'self'"], "manifest-src": ["'self'"], "frame-src": ["'self'", "blob:", ...VIDEO_SITES], "media-src": ["'self'", "blob:", "https:"], "object-src": ["'self'", "blob:"] } },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use("/api", loadUser, sampleMode, csrfGuard);
  // Every tab and window shares one sign-in. If this window still shows someone else (another window signed in
  // as a different person, or signed out), say so instead of answering as if it were that other person.
  app.use("/api", (req, res, next) => {
    const shown = req.headers["x-upwise-user"];
    if (typeof shown === "string" && !req.path.startsWith("/auth/") && shown !== (req.user?.id ?? ""))
      return res.status(409).json({ error: "You've signed in as someone else in another window. Switching to their pages…", code: "session_changed" });
    next();
  });
  app.use("/api/sample", requireAuth, sample);
  app.use("/api/auth", auth);
  app.use("/api", shared); // reports opened from a parent's link: no account needed
  // Accounts created with a temporary password must choose their own before changing anything else.
  app.use("/api", (req, res, next) => (req.user?.must_change_password && !["GET", "HEAD"].includes(req.method)
    ? res.status(403).json({ error: "Please choose a new password first (Settings).", code: "must_change_password" }) : next()));
  app.use("/api", requireAuth, academics, library, content, assignments, activities, quest, comms, search, tutoring, payments, feedback);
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
