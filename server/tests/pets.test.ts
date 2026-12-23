import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_SCHEMA = `upwise_test_pets_${process.pid}`;
const { migrate, insert, one, run, exec, closeDb } = await import("../src/lib/db.js");
const P = await import("../src/services/pets.js");
const { grant, touchStreak } = await import("../src/services/rewards.js");
await migrate();
after(async () => { await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });

const T0 = Date.parse("2027-03-01T00:00:00Z");
const at = (days: number) => new Date(T0 + days * 864e5);
for (const id of ["s1", "s2", "s3"]) await insert("users", { id, email: `${id}@example.test`, password_hash: "x", name: id, role: "student", created_at: at(-90).toISOString() });
const pet = (over: any = {}) => ({ hunger: 100, happiness: 90, energy: 90, health: 100, asleep: 0, critical: 0, needs_at: at(0).toISOString(), adopted_at: at(-60).toISOString(), ...over });
const stage = (p: any, days: number) => P.stageFor(P.needsNow(p, at(days)));

test("neglect goes in steps: fine for a day, hungry, poorly, then critical after most of a week", () => {
  assert.equal(stage(pet(), 0.5), "thriving");
  assert.equal(stage(pet(), 1), "thriving"); assert.equal(stage(pet(), 1.8), "hungry");
  assert.notEqual(stage(pet(), 3), "critical"); assert.equal(stage(pet(), 4.5), "poorly");
  assert.equal(stage(pet(), 5), "poorly"); assert.equal(stage(pet(), 7), "critical");
});
test("a pet never dies, however long it is left", () => { const n = P.needsNow(pet(), at(400)); assert.equal(n.health, P.RULES.criticalFloor); assert.equal(n.critical, true); });
test("a paused pet doesn't change, and carries on afterwards", () => {
  const p = pet({ paused_from: at(0).toISOString(), paused_until: at(10).toISOString() });
  assert.equal(Math.round(P.needsNow(p, at(9.9)).hunger), 100); assert.equal(Math.round(P.needsNow(p, at(10.5)).hunger), 76);
});
test("new pets can't fall ill at once, and gentle pets never do", () => {
  assert.equal(P.needsNow(pet({ hunger: 0, adopted_at: at(0).toISOString() }), at(2.9)).health, 100);
  assert.equal(P.needsNow(pet(), at(30), true).health, 100);
});
test("health climbs again while the pet is fed", () => { const n = P.needsNow(pet({ health: 50 }), at(1)); assert.ok(n.health > 65 && n.health < 75); });
test("a sleeping pet wakes up rested by itself", () => { const n = P.needsNow(pet({ energy: 10, asleep: 1 }), at(0.5)); assert.equal(n.asleep, false); });

const adopt = (id: string, over: any = {}) => insert("pets", { student_id: id, name: "Mochi", species: "cat", breed: "cat_tabby", personality: "calm", adopted_at: at(-90).toISOString(), needs_at: new Date().toISOString(), ...over });
const daysAgo = (n: number) => P.petToday(new Date(Date.now() - n * 864e5));

test("three care days bring a critical pet home, and learning is part of each one", async () => {
  await adopt("s1", { critical: 1, health: 15, hunger: 10 });
  await P.petFed("s1"); assert.equal((await P.petView("s1"))!.recovery!.done, 0, "a meal alone isn't a care day");
  await touchStreak("s1"); assert.equal((await P.petView("s1"))!.recovery!.done, 1);
  await touchStreak("s1"); assert.equal((await P.petView("s1"))!.recovery!.done, 1, "one per day");
  await run("UPDATE pets SET recovery_days=2, recovery_day=? WHERE student_id='s1'", [daysAgo(1)]);
  await touchStreak("s1");
  const v = (await P.petView("s1"))!; assert.equal(v.recovery, null); assert.ok(v.health >= 75); assert.equal(v.stage === "critical", false);
});
test("feeding streaks survive one missed day with a rest day, pay at milestones, and end after a long gap", async () => {
  await adopt("s2", { fed_day: daysAgo(2), care_streak: 6, best_care_streak: 6, rest_days: 1 });
  const r = await P.petFed("s2"); assert.equal(r.streak, 7); assert.deepEqual(r.reward, { coins: 40, food: 2 });
  assert.equal((await P.petFed("s2")).streak, 0, "a second meal the same day doesn't count again");
  await run("UPDATE pets SET fed_day=?, rest_days=1 WHERE student_id='s2'", [daysAgo(5)]); assert.equal((await P.petView("s2"))!.streak, 0);
});
test("learning earns food; an empty cupboard gets one free bowl a day", async () => {
  await adopt("s3", { hunger: 20 });
  assert.equal((await P.petView("s3"))!.free_bowl, true);
  await P.freeBowl("s3"); await assert.rejects(P.freeBowl("s3"));
  await grant("s3", "hw:a1", 30, 15, "Submitted"); assert.equal((await one<any>("SELECT qty FROM inventory WHERE student_id='s3' AND item_code='food_fish'")).qty, 2);
  await grant("s3", "hw:a1", 30, 15, "Submitted"); assert.equal((await one<any>("SELECT qty FROM inventory WHERE student_id='s3' AND item_code='food_fish'")).qty, 2, "paid once");
});
test("a break has a monthly allowance and unused days come back", async () => {
  await P.pausePet("s3", 6, "student"); assert.equal((await P.petView("s3"))!.paused, true);
  await P.resumePet("s3"); assert.equal((await P.petView("s3"))!.paused, false); assert.equal((await P.petView("s3"))!.pause_left, 9);
  await assert.rejects(P.pausePet("s3", 10, "student"));
});
