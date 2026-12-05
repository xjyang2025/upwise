// Runs every minute: submits timed essays whose time ran out, sends lesson alerts and restarts stuck background work.
import { scheduledTick } from "../../dist/netlify.mjs";

export default async (req: Request) => {
  let origin = process.env.URL ?? "";
  if (!origin) { try { origin = new URL(req.url).origin; } catch { /* no address: jobs then run here */ } }
  await scheduledTick(origin.replace(/\/+$/, ""));
};

export const config = { schedule: "* * * * *" };
