// The pet shop: what is sold, to whom, and what students keep.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_shop_${process.pid}`;
const { migrate, insert, run, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { CATALOG, FREE_DEFAULTS, isSold, roomSlot, suits } = await import("../src/services/catalog.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`, now = new Date().toISOString(), jar: Record<string, string> = {};
const call = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", cookie: jar[who] ?? "", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
for (const id of ["cat", "dog", "old", "admin"]) {
  await insert("users", { id, email: `${id}@example.test`, password_hash: await hashPassword("Longenough1!"), name: id, role: id === "admin" ? "admin" : "student", created_at: now });
  if (id !== "admin") { await insert("student_profiles", { user_id: id }); await insert("student_stats", { student_id: id, coins: 5000, xp: 100000 }); }
  const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${id}@example.test`, password: "Longenough1!" }) });
  jar[id] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
const own = (who: string, code: string) => run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [who, code, now]);
let n = 0;
const buy = (who: string, item_code: string) => call(who, "POST", "/shop/buy", { item_code, request_id: `request-${++n}` });
const shelf = async (who: string) => ((await call(who, "GET", "/shop")).body.items as any[]).filter((i) => i.for_sale).map((i) => i.code as string);

test("each room section sells at most 15 items, and free starter pieces aren't sold", () => {
  const sold = CATALOG.filter(isSold), count = (...slots: string[]) => sold.filter((i) => slots.includes(roomSlot(i) ?? "")).length;
  for (const slots of [["window", "wall", "hang"], ["storage", "side", "table", "rug"], ["plant", "trail"], ["bed", "tower", "bowls", "corner", "toys"]]) { const c = count(...slots); assert.ok(c > 0 && c <= 15, `${slots}: ${c}`); }
  assert.ok(FREE_DEFAULTS.every((c) => !sold.some((i) => i.code === c)));
});
test("both animals have food and a toy to buy", () => {
  for (const sp of ["cat", "dog"]) for (const cat of ["food", "toy"]) assert.ok(CATALOG.some((i) => isSold(i) && i.category === cat && suits(i, sp)), `${sp} ${cat}`);
});
test("nothing for one animal can be bought before choosing a pet", async () => {
  const r = await buy("cat", "dog_corgi"); assert.equal(r.status, 400); assert.match(r.body.error, /Adopt a pet first/);
});
test("cat owners aren't shown or sold dog things, and the other way round", async () => {
  assert.equal((await call("cat", "POST", "/pet/adopt", { name: "Mochi", species: "cat", breed: "cat_tabby", personality: "calm" })).status, 200);
  assert.equal((await call("dog", "POST", "/pet/adopt", { name: "Biscuit", species: "dog", breed: "dog_corgi", personality: "calm" })).status, 200);
  const cat = await shelf("cat"), dog = await shelf("dog");
  for (const c of ["food_fish", "toy_yarn", "cat_calico", "flat_post_rose"]) { assert.ok(cat.includes(c), c); assert.ok(!dog.includes(c), c); }
  for (const c of ["food_cookie", "toy_ball", "dog_golden", "flat_kennel"]) { assert.ok(dog.includes(c), c); assert.ok(!cat.includes(c), c); }
  for (const c of ["food_cake", "flat_desk", "acc_satin", "acc_heart"]) assert.ok(cat.includes(c) && dog.includes(c), c);
  for (const c of ["dog_golden", "toy_ball", "flat_kennel"]) { const r = await buy("cat", c); assert.equal(r.status, 400); assert.match(r.body.error, /different animal/); }
  assert.equal((await buy("dog", "flat_kennel")).status, 200); assert.equal((await buy("cat", "acc_satin")).status, 200);
});
test("the animal can't be changed, but another breed of it can be bought and worn", async () => {
  await own("cat", "dog_corgi");
  assert.equal((await call("cat", "PATCH", "/pet", { breed: "dog_corgi" })).status, 400);
  assert.equal((await call("cat", "PATCH", "/pet", { breed: "cat_calico" })).status, 400, "not bought yet");
  assert.equal((await buy("cat", "cat_calico")).status, 200);
  const r = await call("cat", "PATCH", "/pet", { breed: "cat_calico" }); assert.equal(r.status, 200); assert.equal(r.body.pet.species, "cat");
});
test("a pet whose old look is gone picks a new one of the same animal", async () => {
  await insert("pets", { student_id: "old", name: "Rex", species: "dog", breed: "dog_beagle", personality: "calm", adopted_at: now, needs_at: now });
  assert.equal((await call("old", "PATCH", "/pet", { breed: "cat_tabby" })).status, 400);
  assert.equal((await call("old", "PATCH", "/pet", { breed: "dog_collie" })).status, 200);
  await run("UPDATE pets SET species='rabbit', breed='rabbit_white' WHERE student_id='old'");
  assert.equal((await call("old", "PATCH", "/pet", { breed: "cat_tabby" })).status, 200, "rabbits are no longer here, so either animal is fine");
});
test("retired and other-animal items can't be bought, and stay usable for whoever owns them", async () => {
  assert.match((await buy("cat", "hat_cap")).body.error, /isn't for sale/); assert.match((await buy("cat", "flat_cave")).body.error, /isn't for sale/);
  for (const c of ["hat_cap", "food_carrot", "flat_cave", "flat_jump_hoop"]) await own("cat", c);
  const all = (await call("cat", "GET", "/shop")).body.items as any[];
  for (const c of ["hat_cap", "food_carrot", "flat_cave", "flat_jump_hoop"]) { const i = all.find((x) => x.code === c); assert.equal(i?.owned, 1, c); assert.equal(i.for_sale, false, c); }
  assert.equal((await call("cat", "POST", "/pet/equip", { slot: "hat", item_code: "hat_cap" })).body.pet.hat, "hat_cap");
  const room = (await call("cat", "PUT", "/room", { layout: { bed: "flat_cave", tower: "flat_jump_hoop" } })).body.room; assert.equal(room.bed, "flat_cave"); assert.equal(room.tower, "flat_jump_hoop");
  assert.equal((await call("cat", "POST", "/pet/care", { action: "feed", item_code: "food_carrot" })).status, 200);
});
test("settings list only what can be sold, and still save when a retired item has its own price", async () => {
  const s = (await call("admin", "GET", "/admin/settings")).body, codes = s.catalog.map((i: any) => i.code);
  assert.ok(codes.includes("flat_desk")); assert.ok(!codes.includes("hat_cap")); assert.ok(!codes.includes("flat_wall_cream"));
  assert.equal((await call("admin", "PUT", "/admin/settings", { pets: { ...s.settings.pets, lockSpecies: false }, shop: { disabled: [], priceOverrides: { hat_cap: 5, flat_desk: 10 } } })).status, 200);
  assert.equal((await buy("cat", "hat_cap")).status, 400); assert.equal((await call("cat", "PATCH", "/pet", { breed: "dog_corgi" })).status, 400);
});
