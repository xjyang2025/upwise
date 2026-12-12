// Upwise server: JSON API under /api, built client served from client/dist.
import path from "node:path";
import { config } from "./lib/config.js";
import { migrate, closeDb } from "./lib/db.js";
import { bootstrapAdmin } from "./lib/bootstrap.js";
import { startJobs, stopJobs } from "./services/jobs.js";
import { sweepExpired } from "./services/writing.js";
import { sendLessonReminders, sendOpeningNotices } from "./services/reminders.js";
import { createApp } from "./app.js";

export { createApp };

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("src", "index.ts"));
if (isMain) {
  await migrate();
  await bootstrapAdmin();
  const app = createApp();
  await startJobs();
  // A failed background task is logged; it must never take the whole site down.
  process.on("unhandledRejection", (e) => console.error("[unhandled]", e));
  const sweep = setInterval(async () => { try { await sweepExpired(); } catch (e) { console.error("[sweep]", e); }
    try { await sendLessonReminders(); } catch (e) { console.error("[reminders]", e); }
    try { await sendOpeningNotices(); } catch (e) { console.error("[opening notices]", e); } }, 15_000);
  const server = app.listen(config.port, () => console.log(`Upwise API on http://localhost:${config.port}`));
  const stop = () => { clearInterval(sweep); stopJobs(); server.close(() => { void closeDb().finally(() => process.exit(0)); }); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
