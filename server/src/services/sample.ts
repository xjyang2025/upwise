// The administrator's sample accounts: a made-up tutor and one of their students, to try Upwise with. Everything they
// touch is in a database schema of its own (lib/db.ts), so no real count, class, payment, report or email can include it.
import crypto from "node:crypto";
import { exec, inReal, inSample, migrate, one, sampleSchema, tx } from "../lib/db.js";
import { forgetSettings } from "../lib/settings.js";
import { buildSampleCentre, randomCode } from "../sample-centre.js";

const PEOPLE = { teacher: "rachel.tan@upwise.demo", student: "mei.chen@upwise.demo" } as const;
export type SampleRole = keyof typeof PEOPLE;

export const sampleMade = () => inReal(async () => !!await one("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='users'", [sampleSchema]));
export async function sampleStatus() {
  if (!await sampleMade()) return { ready: false, made_at: null };
  return { ready: true, made_at: (await inSample(() => one<any>("SELECT MIN(applied_at) v FROM schema_migrations")))?.v ?? null };
}

let building: Promise<void> | null = null, checked = false;
/** Make the sample from nothing, or start it afresh. All or nothing: if it fails, what was there stays. */
export function rebuildSample(): Promise<void> {
  building ??= inSample(() => tx(async () => {
    await exec(`DROP SCHEMA IF EXISTS ${sampleSchema} CASCADE`);
    await migrate();
    forgetSettings();
    // Nobody is told this password, and the sign-in page never looks in here.
    await buildSampleCentre({ password: crypto.randomBytes(24).toString("base64url"), centreCode: randomCode(10) });
  })).then(() => { checked = true; }).finally(() => { building = null; inSample(forgetSettings); });
  return building;
}
/** The person to become, making the sample on first use and bringing an older one up to date. */
export async function samplePerson(role: SampleRole) {
  const find = () => inSample(() => one<{ id: string; name: string }>("SELECT id, name FROM users WHERE email=? AND role=? AND status='active'", [PEOPLE[role], role]));
  if (building) await building;
  if (!await sampleMade()) await rebuildSample();
  else if (!checked) { await inSample(migrate); checked = true; }
  return (await find())!;
}
