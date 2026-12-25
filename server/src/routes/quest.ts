// The quest map: what a student sees, boss levels (the server deals and marks every question), and the tutor's controls.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, insert, lock, one, run, tx } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, notFound, nowIso, parseJson, uid } from "../lib/util.js";
import { studentClassIds, teachesClass } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { getSettings } from "../lib/settings.js";
import { itemQuestion, scoreItem, studentView } from "../services/activities/play.js";
import { BOSS, MAIN, classMaps, mapBase, mapSettings, mapsFor, stageQuestions, studentMaps, type BossItem } from "../services/quest.js";
import { bump, checkAchievements, grant, touchStreak } from "../services/rewards.js";
import { petEvent, petView } from "../services/pets.js";
import { saveMistake } from "./activities.js";

export const quest = Router();
const student = requireRole("student"), staff = requireRole("teacher", "admin");

quest.get("/quest-maps", student, h(async (req) => {
  const pet = await petView(req.user!.id), R = (await getSettings()).rewards;
  return { ...await mapsFor(req.user!.id), pet: pet && { name: pet.name, breed: pet.breed, hat: pet.hat, accessory: pet.accessory }, boss: { ...BOSS, ...R.bossWin }, game: R.activityComplete };
}));

// ───────────── boss level
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
/** Question number n. A small stage starts again from the top when its questions run out. */
const nth = (at: any): BossItem => { const items = parseJson<BossItem[]>(at.items_json, []); return items[Number(at.position) % items.length]; };
const dealt = (at: any) => { const q = nth(at); return { ...studentView(q.kind, { items: [{ ...q.item, id: "q" }] }, `${at.id}:${at.position}`).items[0], kind: q.kind }; };
const state = (at: any) => ({ attempt_id: at.id, number: Number(at.position) + 1, correct: Number(at.correct), hearts: BOSS.hearts - Number(at.wrong), to_win: BOSS.toWin, status: at.status });

async function bossStage(classId: string, stage: string, sid: string) {
  if (!(await studentClassIds(sid)).includes(classId)) throw notFound("Boss level not found.");
  const base = await mapBase(classId);
  const s = base && (await studentMaps(base, [sid])).get(sid)!.find((x) => x.key === stage);
  const stop = s?.stops.find((p) => p.boss);
  if (!s || !stop) throw notFound("Boss level not found.");
  return { title: s.title, course_name: base!.course_name, stop };
}
const Which = z.object({ class_id: z.string(), stage: z.string() });

quest.post("/quest-boss/start", student, h(async (req) => {
  const b = parse(Which, req.body), sid = req.user!.id, info = await bossStage(b.class_id, b.stage, sid);
  if (!info.stop.open) throw badRequest("Earn at least 1 star on every stop in this stage to face the boss.");
  const at = await tx(async () => {
    await lock(`boss:${b.class_id}:${b.stage}:${sid}`);
    const open = await one<any>("SELECT * FROM boss_attempts WHERE class_id=? AND stage=? AND student_id=? AND status='active'", [b.class_id, b.stage, sid]);
    if (open) return open;
    const items = shuffle(await stageQuestions(b.class_id, b.stage)).slice(0, 20);
    const id = uid("bs_");
    await insert("boss_attempts", { id, class_id: b.class_id, stage: b.stage, student_id: sid, items_json: JSON.stringify(items), started_at: nowIso() });
    return (await one<any>("SELECT * FROM boss_attempts WHERE id=?", [id]))!;
  });
  return { ...state(at), title: info.title, course_name: info.course_name, question: dealt(at) };
}));

quest.post("/quest-boss/:id/answer", student, h(async (req) => {
  const sid = req.user!.id, b = parse(z.object({ number: z.number().int(), answer: z.any() }), req.body);
  const own = await one<any>("SELECT * FROM boss_attempts WHERE id=? AND student_id=?", [req.params.id, sid]);
  if (!own) throw notFound("Boss level not found.");
  await bossStage(own.class_id, own.stage, sid); // still in the class, and the boss is still there
  const r = await tx(async () => {
    await lock(`boss:${own.class_id}:${own.stage}:${sid}`);
    const at = (await one<any>("SELECT * FROM boss_attempts WHERE id=?", [own.id]))!;
    if (at.status !== "active") throw badRequest("This boss level has finished. Start again to keep practising.");
    if (Number(at.position) + 1 !== b.number) throw badRequest("That question was already answered. Refresh the page to carry on.");
    const q = nth(at), res = scoreItem(q.kind, q.item, b.answer, { exactSpelling: q.exact });
    // An answer only a teacher could judge costs nothing and wins nothing: another question comes instead.
    const correct = Number(at.correct) + (res.correct ? 1 : 0), wrong = Number(at.wrong) + (res.correct || res.review ? 0 : 1);
    const status = correct >= BOSS.toWin ? "won" : wrong >= BOSS.hearts ? "lost" : "active";
    await run("UPDATE boss_attempts SET position=position+1, correct=?, wrong=?, status=?, finished_at=? WHERE id=?", [correct, wrong, status, status === "active" ? null : nowIso(), at.id]);
    if (!res.correct && !res.review) {
      const x = await one<any>("SELECT id, course_id, topic_id FROM activities WHERE id=?", [q.ref.activity]);
      const text = q.kind === "mcq" ? (Array.isArray(b.answer) ? b.answer : []).map((o: string) => q.item.options.find((p: any) => p.id === o)?.text).filter(Boolean).join(", ") : b.answer;
      if (x) await saveMistake(sid, q.ref.type === "flashcards" ? "flashcard" : "activity", x, { ...q.item, id: q.ref.id }, itemQuestion(q.kind, q.item), text);
    }
    const next = (await one<any>("SELECT * FROM boss_attempts WHERE id=?", [at.id]))!;
    const feedback = { ...res, id: "q", uncounted: res.review };
    return { ...state(next), feedback, question: status === "active" ? dealt(next) : null };
  });
  if (r.status === "active") return r;
  const rewards: { xp: number; coins: number } | null = r.status === "won" ? (await getSettings()).rewards.bossWin : null;
  await touchStreak(sid); await bump(sid, "activity");
  // Pays once per stage, however often it is replayed.
  const paid = !!rewards && await grant(sid, `boss:${own.stage === "other" ? own.class_id : own.stage}`, rewards.xp, rewards.coins, "Beat a boss level", 5);
  if (r.status === "won") await petEvent(sid, "celebrate");
  await checkAchievements(sid);
  return { ...r, reward: paid ? rewards : null };
}));

// ───────────── tutor
async function mine(req: any) {
  if (!await teachesClass(req.user, req.params.id)) throw notFound("Class not found.");
  const base = await mapBase(req.params.id);
  if (!base) throw notFound("Class not found.");
  return base;
}
quest.get("/classes/:id/quest-map", staff, h(async (req) => {
  const base = await mine(req);
  const people = await all<any>("SELECT u.id, u.name FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? AND e.status='active' AND u.status='active' ORDER BY u.name", [base.class_id]);
  const maps = await studentMaps(base, people.map((p) => p.id));
    return { class_id: base.class_id, class_name: base.class_name, course_name: base.course_name, colour: base.colour, course_id: base.course_id, maps: base.settings.paths, stages: base.stages, needs: BOSS,
    students: people.map((p) => { const st = maps.get(p.id)!;
      return { ...p, stars: st.reduce((n, s) => n + s.stops.reduce((m, x) => m + x.stars, 0), 0),
        stages: Object.fromEntries(st.map((s) => { const now = s.stops.find((x) => x.id === s.next); return [s.key, { open: s.open, now: now ? { boss: now.boss, title: now.title } : null, done: s.stops.length > 0 && s.stops.every((x) => x.stars), locked: s.stops.some((x) => !x.open) }]; })) }; }) };
}));
quest.put("/classes/:id/quest-map", staff, h(async (req) => {
  const base = await mine(req);
  const b = parse(z.object({ pass_pct: z.union([z.literal(40), z.literal(60), z.literal(80)]).optional(), boss: z.boolean().optional(), any_order: z.boolean().optional(), map: z.string().default(MAIN),
    order: z.array(z.string()).max(500).optional(), hidden: z.array(z.string()).max(500).optional() }), req.body);
  const real = new Set(base.stages.flatMap((s) => s.games.map((g) => g.id)));
  const clean = (xs: string[]) => Array.from(new Set(xs)).filter((x) => real.has(x));
  if (!base.settings.paths.some((p) => p.id === b.map)) throw notFound("That map isn't there any more. Refresh the page.");
  await tx(async () => {
    await lock(`quest-map:${base.class_id}`);
    const old = await mapSettings(base.class_id), main = old.paths[0], put = { pass_pct: b.pass_pct, boss: b.boss, any_order: b.any_order };
    const change = <T extends object>(x: T): T => ({ ...x, ...Object.fromEntries(Object.entries(put).filter(([, v]) => v !== undefined)) });
    // The order and what's off the map belong to the class; the rules belong to one map.
    if (b.map === MAIN || b.order || b.hidden) {
      const now = b.map === MAIN ? change(main) : main;
      await run(`INSERT INTO quest_maps (class_id, pass_pct, boss, any_order, order_json, hidden_json, updated_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(class_id) DO UPDATE SET pass_pct=excluded.pass_pct, boss=excluded.boss, any_order=excluded.any_order, order_json=excluded.order_json, hidden_json=excluded.hidden_json, updated_at=excluded.updated_at`,
        [base.class_id, now.pass_pct, now.boss ? 1 : 0, now.any_order ? 1 : 0, JSON.stringify(clean(b.order ?? old.order)), JSON.stringify(clean(b.hidden ?? old.hidden)), nowIso()]);
    }
    const own = b.map !== MAIN && old.paths.find((p) => p.id === b.map);
    if (own) { const now = change(own); await run("UPDATE quest_paths SET pass_pct=?, boss=?, any_order=? WHERE id=?", [now.pass_pct, now.boss ? 1 : 0, now.any_order ? 1 : 0, own.id]); }
  });
  await audit(req, "quest_map.update", "class", base.class_id, { fields: Object.keys(b) });
  return { ok: true };
}));

// Named maps: a class can keep, say, a video series and its grammar topics on separate maps, each with its own rules.
const MapBody = z.object({ name: z.string().trim().min(1, "Give the map a name.").max(60), topics: z.array(z.string()).max(500).default([]) });
/** Put exactly these topics on a named map. The ones it lets go of return to the class's first map. */
async function place(classId: string, id: string, topics: string[], base: { stages: { key: string }[] }) {
  await run("DELETE FROM quest_path_stages WHERE class_id=? AND path_id=?", [classId, id]);
  const real = new Set([...base.stages.map((s) => s.key), "other"]);
  for (const t of new Set(topics)) if (real.has(t)) await run("INSERT INTO quest_path_stages (class_id, stage, path_id) VALUES (?,?,?) ON CONFLICT(class_id, stage) DO UPDATE SET path_id=excluded.path_id", [classId, t, id]);
}
quest.post("/classes/:id/quest-map/maps", staff, h(async (req) => {
  const base = await mine(req), b = parse(MapBody, req.body);
  if (!b.topics.length) throw badRequest("Choose at least one topic for this map.");
  if (base.settings.paths.length >= 20) throw badRequest("A class can have up to 20 maps.");
  const id = uid("qm_"), rule = base.settings.paths[0];
  await tx(async () => {
    await lock(`quest-map:${base.class_id}`);
    await insert("quest_paths", { id, class_id: base.class_id, name: b.name, pass_pct: rule.pass_pct, boss: rule.boss ? 1 : 0, any_order: rule.any_order ? 1 : 0, created_at: nowIso() });
    await place(base.class_id, id, b.topics, base);
  });
  await audit(req, "quest_map.create", "class", base.class_id, { map: id });
  return { id };
}));
quest.put("/classes/:id/quest-map/maps/:map", staff, h(async (req) => {
  const base = await mine(req), b = parse(MapBody, req.body), id = req.params.map;
  if (!base.settings.paths.some((p) => p.id === id)) throw notFound("That map isn't there any more. Refresh the page.");
  if (id !== MAIN && !b.topics.length) throw badRequest("Choose at least one topic for this map.");
  await tx(async () => {
    await lock(`quest-map:${base.class_id}`);
    if (id === MAIN) return void await run("INSERT INTO quest_maps (class_id, name, updated_at) VALUES (?,?,?) ON CONFLICT(class_id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at", [base.class_id, b.name, nowIso()]);
    await run("UPDATE quest_paths SET name=? WHERE id=?", [b.name, id]);
    await place(base.class_id, id, b.topics, base);
  });
  await audit(req, "quest_map.update", "class", base.class_id, { map: id });
  return { ok: true };
}));
/** Its topics go back to the class's first map. Games, stars and boss wins are untouched. */
quest.delete("/classes/:id/quest-map/maps/:map", staff, h(async (req) => {
  const base = await mine(req);
  if (req.params.map === MAIN || !base.settings.paths.some((p) => p.id === req.params.map)) throw notFound("That map isn't there any more. Refresh the page.");
  await run("DELETE FROM quest_paths WHERE id=? AND class_id=?", [req.params.map, base.class_id]);
  await audit(req, "quest_map.delete", "class", base.class_id, { map: req.params.map });
  return { ok: true };
}));
/** The student's own page, for the tutor to look at. Without a student: how it looks to someone who has just joined. */
quest.get("/classes/:id/quest-map/preview", staff, h(async (req) => {
  const base = await mine(req), sid = typeof req.query.student_id === "string" ? req.query.student_id : "";
  if (sid && !await one("SELECT 1 FROM enrolments WHERE class_id=? AND student_id=? AND status='active'", [base.class_id, sid])) throw notFound("Student not found.");
  const { maps, week } = await classMaps(base, sid), R = (await getSettings()).rewards, pet = sid ? await one<any>("SELECT name, breed, hat, accessory FROM pets WHERE student_id=?", [sid]) : null;
  return { maps, weeks: week ? [week] : [], pet: pet ?? null, boss: { ...BOSS, ...R.bossWin }, game: R.activityComplete };
}));
/** Let one student into their next locked stop of a stage, whatever they scored before it. */
quest.post("/classes/:id/quest-map/unlock", staff, h(async (req) => {
  const base = await mine(req), b = parse(z.object({ student_id: z.string(), stage: z.string() }), req.body);
  if (!await one("SELECT 1 FROM enrolments WHERE class_id=? AND student_id=? AND status='active'", [base.class_id, b.student_id])) throw notFound("Student not found.");
  const stop = (await studentMaps(base, [b.student_id])).get(b.student_id)!.find((s) => s.key === b.stage)?.stops.find((p) => !p.open);
  if (!stop) throw badRequest("Every stop in this stage is already open for this student.");
  await run("INSERT INTO quest_unlocks (class_id, student_id, stop, created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", [base.class_id, b.student_id, stop.id, nowIso()]);
  await audit(req, "quest_map.unlock", "class", base.class_id, { student_id: b.student_id, stop: stop.id });
  return { boss: stop.boss, title: stop.title };
}));
