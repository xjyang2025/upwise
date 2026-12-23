// Sample data for local development. Every sample account uses the @upwise.demo domain.
// Usage: npm run seed            (resets the sample database named by DATABASE_URL)
//        npm run seed -- --keep  (only seeds if the database is empty)
// No password or code is stored in the repository: they are generated on each run (or taken from SEED_PASSWORD /
// SEED_CENTRE_CODE) and printed in the terminal. Refuses to run with NODE_ENV=production unless --force is given.
import crypto from "node:crypto";
import { migrate, one, all, insert, run, tx, exec, closeDb, dbSchema } from "./lib/db.js";
import { hashPassword } from "./lib/auth.js";
import { uid, nowIso, addDays, dayKey, dowOf, zonedTime, forEachAsync } from "./lib/util.js";
import { config } from "./lib/config.js";
import { saveSetting, DEFAULT_SETTINGS } from "./lib/settings.js";
import { storeFile } from "./services/storage.js";
import { analyse } from "./services/activities/concepts.js";
import { generateLocal } from "./services/activities/generate.js";
import { processSubmission, releaseSubmission } from "./services/marking/service.js";
import { grant, ensureStats, touchStreak, checkAchievements } from "./services/rewards.js";
import { seedTutoring } from "./seed-tutoring.js";
import { DEFAULT_ROOM, FREE_DEFAULTS } from "./services/catalog.js";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
  console.error("Refusing to seed sample data: NODE_ENV is production. This would replace the real database. Use --force only on a throwaway copy.");
  process.exit(1);
}
const rcode = (n: number) => Array.from({ length: n }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[crypto.randomInt(31)]).join("");
const keep = process.argv.includes("--keep");

// Never wipe a database that holds real people: only sample (@upwise.demo) accounts may be replaced.
const hasUsers = await one<{ n: number }>("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=? AND table_name='users'", [dbSchema || "public"]);
if (hasUsers?.n) {
  const real = await one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE email NOT LIKE '%@upwise.demo'");
  const throwaway = /^upwise_(e2e|test)/.test(dbSchema); // the test suites' own schemas
  if (real && real.n > 0 && !keep && !throwaway) {
    console.error(`Refusing to reset: this database has ${real.n} real account(s). Seeding only replaces sample data. Point DATABASE_URL at an empty or sample database.`);
    process.exit(1);
  }
}
if (!keep) { const sc = dbSchema || "public"; await exec(`DROP SCHEMA IF EXISTS ${sc} CASCADE; CREATE SCHEMA ${sc};`); }

await migrate();
if (keep && (await one<{ n: number }>("SELECT COUNT(*) n FROM users"))!.n > 0) { console.log("Database already has data; --keep given, nothing to do."); process.exit(0); }

export const DEMO_PASSWORD = process.env.SEED_PASSWORD || `Up${rcode(4).toLowerCase()}${crypto.randomInt(1000, 9999)}!`;
const CENTRE_CODE = process.env.SEED_CENTRE_CODE || `CTR-${rcode(5)}`;
const JOIN = { fr: `FR-${rcode(4)}`, en: `EN-${rcode(4)}`, am: `AM-${rcode(4)}` };
const tz = config.timezone;
const today = new Date().toISOString().slice(0, 10);
const hash = await hashPassword(DEMO_PASSWORD);
const ago = (days: number, h = 0) => new Date(Date.now() - days * 864e5 - h * 36e5).toISOString();
const ahead = (days: number, h = 0) => new Date(Date.now() + days * 864e5 + h * 36e5).toISOString();
let rnd = 20260520; const rand = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };

async function user(name: string, role: "student" | "teacher" | "admin", extra: any = {}) {
  const id = uid("u_");
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@upwise.demo`;
  await insert("users", { id, email, name, role, password_hash: hash, status: "active", created_at: ago(70), onboarded_at: role === "student" && !extra.onboarded ? null : ago(70) });
  if (role === "student") { await insert("student_profiles", { user_id: id, year_level: extra.year ?? "Year 10", guardian_name: extra.guardian ?? null, guardian_email: extra.guardianEmail ?? null, onboarded: extra.onboarded ? 1 : 0 }); await ensureStats(id); }
  if (role === "teacher") await insert("teacher_profiles", { user_id: id, subjects: extra.subjects ?? null, bio: extra.bio ?? null });
  return { id, email, name };
}

const result = await tx(async () => {
  await saveSetting("centre", { ...DEFAULT_SETTINGS.centre, name: "Brightside Tutors (sample)", centreCode: CENTRE_CODE, demo: true } as any, "seed");

  const grace = await user("Grace Ho", "admin");
  const rachel = await user("Rachel Tan", "teacher", { subjects: "French, English", bio: "Languages teacher who loves a good debate." });
  const daniel = await user("Daniel Koh", "teacher", { subjects: "Additional Mathematics", bio: "Maths, puzzles and badminton." });
  const S = Object.fromEntries([
    ["mei", await user("Mei Chen", "student", { guardian: "Linda Chen", guardianEmail: "linda.chen@upwise.demo", onboarded: true })],
    ["aisha", await user("Aisha Rahman", "student", { guardian: "Farid Rahman", guardianEmail: "farid.rahman@upwise.demo" })],
    ["arjun", await user("Arjun Mehta", "student", { year: "Year 11" })],
    ["danielo", await user("Daniel Ong", "student")],
    ["lucas", await user("Lucas Moreau", "student", { year: "Year 11" })],
    ["priya", await user("Priya Nair", "student")],
    ["sofia", await user("Sofia Lim", "student", { year: "Year 9" })],
    ["ethan", await user("Ethan Tan", "student", { guardian: "Joyce Tan", guardianEmail: "joyce.tan@upwise.demo" })],
    ["hana", await user("Hana Sato", "student")],
    ["noah", await user("Noah Williams", "student", { year: "Year 9" })],
    ["zara", await user("Zara Khan", "student", { year: "Year 11" })],
    ["chloe", await user("Chloe Ng", "student")],
    ["oliver", await user("Oliver Grant", "student", { year: "Year 8", onboarded: true })],
    ["ravi", await user("Ravi Kumar", "student", { year: "Year 11" })],
  ]) as Record<string, { id: string; name: string; email: string }>;

  // ── courses, topics, classes, lessons
  // English meets today, whatever day the sample is made, so the teacher's desk always has a lesson on it.
  const dow = dowOf(today);
  const COURSES = [
    { key: "fr", code: "FR-IG", name: "IGCSE French", subject: "French", colour: "lilac", icon: "globe", teacher: rachel.id, join: JOIN.fr, day: (dow + 5) % 7, time: "16:30", room: "Room 2", fee: 48000, feeMode: "term",
      students: ["mei", "aisha", "lucas", "sofia", "hana", "noah", "chloe"],
      topics: [["La vie quotidienne", ["Ma routine : les verbes pronominaux", "Les repas et la nourriture", "L'heure et l'emploi du temps"]], ["Ma famille et mes amis", ["Décrire sa famille", "Les adjectifs et l'accord", "Oral : présenter un ami"]], ["Ma ville et ma région", ["En ville : les lieux", "Donner des directions", "Ville ou campagne ?"]], ["Les vacances", ["Le passé composé avec avoir", "Le passé composé avec être", "Écrire une carte postale"]], ["L'école et l'avenir", ["Le système scolaire", "Mes projets : le futur simple", "Lettre de candidature"]]] },
    { key: "en", code: "EN-IG", name: "IGCSE English Language", subject: "English", colour: "info", icon: "book", teacher: rachel.id, join: JOIN.en, day: dow, time: "17:00", room: "Room 1", fee: 4500, feeMode: "lesson",
      students: ["mei", "arjun", "danielo", "priya", "ethan", "zara", "hana", "chloe"],
      topics: [["Reading for meaning", ["Explicit and implicit ideas", "Skimming and scanning", "Summary skills"]], ["Language analysis", ["Writer's effects: word choice", "Imagery and figurative language", "Paper 1 Question 2 practice"]], ["Directed writing", ["Writing a formal letter", "Writing a speech", "Using ideas from the reading text"]], ["Descriptive writing", ["Sensory detail", "Structure and pace", "Timed descriptive piece"]], ["Narrative writing", ["Planning a story", "Characters and dialogue", "Endings that work"]]] },
    { key: "am", code: "AM-IG", name: "IGCSE Additional Mathematics", subject: "Mathematics", colour: "success", icon: "calc", teacher: daniel.id, join: JOIN.am, day: (dow + 2) % 7, time: "10:00", room: "Room 3", fee: 20000, feeMode: "month",
      students: ["mei", "aisha", "arjun", "danielo", "lucas", "priya", "ethan", "ravi"],
      topics: [["Functions", ["Domain, range and mappings", "Composite and inverse functions", "Modulus functions"]], ["Quadratic functions", ["Completing the square", "The discriminant", "Quadratic inequalities"]], ["Factors of polynomials", ["Factor and remainder theorems", "Solving cubic equations"]], ["Simultaneous equations", ["Linear and non-linear pairs", "Problem solving with simultaneous equations"]], ["Indices and surds", ["Laws of indices", "Rationalising surds"]], ["Logarithms and exponentials", ["Laws of logarithms", "Solving exponential equations"]]] },
  ] as const;
  const termStart = addDays(today, -49), termEnd = addDays(today, 63);
  const C: Record<string, any> = {};
  for (const c of COURSES) {
    const courseId = uid("c_");
    await insert("courses", { id: courseId, code: c.code, name: c.name, subject: c.subject, level: "IGCSE", colour: c.colour, icon: c.icon, description: `${c.name} — weekly small-group class.`, grading_json: JSON.stringify({ homework: 40, quiz: 20, exam: 30, essay: 10 }), created_at: ago(70) });
    const topicIds: string[] = [];
    for (const [i, [title]] of c.topics.entries()) { const id = uid("t_"); topicIds.push(id); await insert("topics", { id, course_id: courseId, title, position: i }); }
    const classId = uid("k_");
    await insert("classes", { id: classId, course_id: courseId, name: `${c.subject} · ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][c.day]} ${c.time}`, teacher_id: c.teacher, room: c.room, day_of_week: c.day, start_time: c.time, duration_min: 90, term_start: termStart, term_end: termEnd, join_code: c.join, fee_cents: c.fee, fee_mode: c.feeMode, created_at: ago(70) });
    for (const s of c.students) await insert("enrolments", { id: uid("en_"), class_id: classId, student_id: S[s].id, start_date: termStart });
    // Lessons: each topic's lesson list in order, weekly.
    const plan = c.topics.flatMap(([_, ls], ti) => ls.map((t) => ({ title: t, topic: topicIds[ti] })));
    let day = termStart; while (dowOf(day) !== c.day) day = addDays(day, 1);
    const lessons: any[] = [];
    for (let i = 0; day <= termEnd && i < plan.length; day = addDays(day, 7), i++) {
      const start = zonedTime(day, c.time, tz), end = new Date(start.getTime() + 90 * 60_000);
      const l = { id: uid("l_"), class_id: classId, topic_id: plan[i].topic, title: plan[i].title, starts_at: start.toISOString(), ends_at: end.toISOString(), room: c.room, status: end < new Date() ? "completed" : "scheduled", objectives: null as string | null };
      await insert("lessons", { ...l, series_at: l.starts_at }); lessons.push(l);
    }
    C[c.key] = { courseId, classId, topicIds, lessons, teacher: c.teacher, students: c.students.map((s) => S[s].id), name: c.name };
  }

  // ── attendance for past lessons (Mei misses one Add Maths lesson to show the catch-up radar)
  for (const [key, c] of Object.entries(C)) {
    for (const [li, l] of c.lessons.entries()) {
      if (new Date(l.ends_at) > new Date()) continue;
      if (key === "en" && li === c.lessons.filter((x: any) => new Date(x.ends_at) < new Date()).length - 1) continue; // latest English lesson: attendance not yet taken (work queue)
      for (const sid of c.students) {
        let status = rand() < 0.86 ? "present" : rand() < 0.5 ? "late" : rand() < 0.6 ? "absent" : "excused";
        if (key === "am" && sid === S.mei.id) status = li === 4 ? "absent" : "present";
        if (sid === S.danielo.id && rand() < 0.35) status = "absent";
        await insert("attendance", { lesson_id: l.id, student_id: sid, status, recorded_by: c.teacher, recorded_at: l.ends_at });
      }
      await run("UPDATE lessons SET attendance_recorded_at=? WHERE id=?", [l.ends_at, l.id]);
    }
  }
  return { grace, rachel, daniel, S, C };
});

const { grace, rachel, daniel, S, C } = result;

// ── materials (pasted text so the demo works without uploads; real uploads go through the same pipeline)
const QUAD = `Quadratic functions — revision notes

A quadratic function is a function of the form f(x) = ax² + bx + c where a is not zero.
The vertex is the turning point of the graph of a quadratic function.
The discriminant is the value b² − 4ac, which tells us how many real roots a quadratic equation has.
The axis of symmetry is the vertical line x = −b/(2a) that passes through the vertex.
A root is a value of x that makes f(x) equal to zero.
Completing the square is a method that rewrites ax² + bx + c in the form a(x + p)² + q.

If the discriminant is positive, the equation has two distinct real roots.
If the discriminant is zero, the equation has one repeated real root.
If the discriminant is negative, the equation has no real roots.
When a is positive the parabola opens upwards and the vertex is a minimum point.
When a is negative the parabola opens downwards and the vertex is a maximum point.

How to solve a quadratic inequality:
1. Rearrange the inequality so that one side is zero.
2. Factorise the quadratic expression or find its roots.
3. Sketch the graph and mark the roots on the x-axis.
4. Read off the range of x values that satisfy the inequality.

Types of turning point:
Minimum points: a > 0, U-shaped graph, lowest value of the function
Maximum points: a < 0, n-shaped graph, highest value of the function`;
const LANG = `Language analysis toolkit — Paper 1 Question 2

A simile is a comparison that uses "like" or "as" to show how two things are similar.
A metaphor is a comparison that says one thing is another thing.
Personification is giving human qualities to something that is not human.
Alliteration is the repetition of the same sound at the start of nearby words.
Onomatopoeia is a word that imitates the sound it describes.
Connotation is the idea or feeling a word suggests beyond its literal meaning.
Imagery is descriptive language that appeals to the senses.
Tone is the attitude or mood the writer creates through word choice.

How to answer a language analysis question:
1. Select a short, precise quotation from the passage.
2. Identify the technique or word class the writer uses.
3. Explain the connotations of the key words.
4. Explore the effect on the reader and link it to the writer's purpose.

Effective analysis uses short quotations and explores more than one meaning of a word.
Weak answers simply name techniques without explaining their effect on the reader.`;
const FR = `Vocabulaire : la routine quotidienne

Se réveiller means to wake up.
Se lever means to get up.
Se doucher means to have a shower.
S'habiller means to get dressed.
Se brosser les dents means to brush your teeth.
Se coucher means to go to bed.
Le petit-déjeuner means breakfast.
Le déjeuner means lunch.

Reflexive verbs use a reflexive pronoun such as me, te, se, nous or vous before the verb.
In the passé composé, reflexive verbs always take être as the auxiliary verb.`;

const materials: Record<string, string> = {};
for (const [key, title, kind, text, topicIdx] of [["am", "Quadratic functions — revision notes", "notes", QUAD, 1], ["en", "Language analysis toolkit", "guide", LANG, 1], ["fr", "Vocabulaire : la routine quotidienne", "vocabulary", FR, 0]] as const) {
  const c = C[key];
  const id = uid("m_");
  const f = await storeFile(Buffer.from(text, "utf8"), `${title}.txt`, c.teacher, "material", ["txt"]);
  await insert("materials", { id, course_id: c.courseId, topic_id: c.topicIds[topicIdx], lesson_id: c.lessons.find((l: any) => l.topic_id === c.topicIds[topicIdx])?.id ?? null, title, kind, file_id: f.id, visible: 1, uploaded_by: c.teacher, created_at: ago(20), analysis_status: "done", analysis_json: JSON.stringify(analyse(text)) });
  materials[key] = id;
}
// Mei opens the French vocab sheet
await run("INSERT INTO material_views (material_id, student_id, first_at, last_at, count) VALUES (?,?,?,?,1)", [materials.fr, S.mei.id, ago(6), ago(6)]);

// ── activities generated by the built-in engine, reviewed and published by teachers
async function activity(key: string, type: any, title: string, publish: boolean, count = 8) {
  const c = C[key];
  const txt = key === "am" ? QUAD : key === "en" ? LANG : FR;
  const r = generateLocal(analyse(txt), { type, count, difficulty: "medium", engine: "local", seed: 11 });
  const id = uid("x_");
  await insert("activities", { id, course_id: c.courseId, topic_id: c.topicIds[key === "fr" ? 0 : 1], material_id: materials[key], title, type, purpose: "practice", difficulty: "medium", status: publish ? "published" : "draft", settings_json: JSON.stringify({ ...r.settings, notes: r.notes }), content_json: JSON.stringify(r.content), generated_by: r.engine, created_by: c.teacher, created_at: ago(9), updated_at: ago(9), published_at: publish ? ago(8) : null });
  if (publish) await insert("activity_classes", { activity_id: id, class_id: c.classId, due_at: null, published_at: ago(8) });
  return id;
}
const actAmMcq = await activity("am", "mcq", "Quadratics quick quiz", true, 6);
await activity("am", "flashcards", "Quadratics key terms", true);
await activity("am", "ordering", "Solving quadratic inequalities — put the steps in order", true);
await activity("en", "crossword", "Language techniques crossword", true);
await activity("en", "matching", "Match the technique", true);
await activity("fr", "flashcards", "La routine — flashcards", true);
await activity("fr", "wordsearch", "Mots cachés : la routine", false);
await activity("am", "truefalse", "Discriminant: true or false?", false);

// Some students already played the quadratics quiz
for (const [sid, correctRatio] of [[S.aisha.id, 1], [S.arjun.id, 0.5], [S.lucas.id, 0.83]] as const) {
  const x = (await one<any>("SELECT * FROM activities WHERE id=?", [actAmMcq]))!;
  const items = JSON.parse(x.content_json).items;
  const results = items.map((it: any, i: number) => ({ id: it.id, correct: i / items.length < correctRatio, score: i / items.length < correctRatio ? 1 : 0, max: 1 }));
  const score = results.reduce((t: number, r: any) => t + r.score, 0);
  await insert("activity_attempts", { id: uid("at_"), activity_id: actAmMcq, student_id: sid, started_at: ago(5, 1), finished_at: ago(5), score, max_score: items.length, time_spent_sec: 240, results_json: JSON.stringify({ results, score, max: items.length }) });
}

// ── answer key (confirmed) + marked homework
const keyId = uid("ak_");
const KEY = `Quadratics Homework 1 — answer key
1. x = 3 [1]
2. (x - 2)^2 + 1 [2]
3. 17 [1]
4. B [1]
5. -1 < x < 4 [2]
6. 2.5 cm [1]
7. Explain why the equation x^2 + 4x + 5 = 0 has no real roots. Accept: the discriminant is negative (16 - 20 = -4 < 0) [2]`;
const keyFile = await storeFile(Buffer.from(KEY, "utf8"), "Quadratics HW1 answer key.txt", daniel.id, "answer_key", ["txt"]);
await insert("answer_keys", { id: keyId, title: "Quadratics Homework 1", course_id: C.am.courseId, owner_id: daniel.id, source_file_id: keyFile.id, status: "confirmed", extraction_method: "local:txt", confirmed_at: ago(15), confirmed_by: daniel.id, created_at: ago(16), updated_at: ago(15) });
const ITEMS = [
  { label: "1", prompt: "Solve x² − 6x + 9 = 0.", qtype: "numeric", answer: "3", alternatives: ["x = 3"], marks: 1 },
  { label: "2", prompt: "Write x² − 4x + 5 in the form (x − p)² + q.", qtype: "math", answer: "(x - 2)^2 + 1", alternatives: [], marks: 2 },
  { label: "3", prompt: "Find the discriminant of 2x² + 3x − 1.", qtype: "numeric", answer: "17", alternatives: [], marks: 1 },
  { label: "4", prompt: "Which graph has a maximum point?", qtype: "mcq", answer: "B", alternatives: [], marks: 1, options: [{ id: "A", text: "y = x² + 2" }, { id: "B", text: "y = −2x² + 1" }, { id: "C", text: "y = 3x² − x" }, { id: "D", text: "y = (x − 1)²" }] },
  { label: "5", prompt: "Solve x² − 3x − 4 < 0.", qtype: "short", answer: "-1 < x < 4", alternatives: ["−1 < x < 4", "x > -1 and x < 4"], marks: 2 },
  { label: "6", prompt: "A rectangle's width is w cm and area 10 cm². If length = 4w − 5... find w (to 1 d.p.).", qtype: "numeric", answer: "2.5", alternatives: [], marks: 1, unit: "cm", unit_required: false, tolerance: 0.05 },
  { label: "7", prompt: "Explain why x² + 4x + 5 = 0 has no real roots.", qtype: "subjective", answer: "The discriminant is negative (16 − 20 = −4 < 0), so there are no real roots.", alternatives: [], marks: 2, manual_only: true, rubric: "1 mark: computes discriminant = −4. 1 mark: states negative discriminant means no real roots." },
];
await forEachAsync(ITEMS, async (it: any, i) => await insert("key_items", { id: uid("ki_"), answer_key_id: keyId, position: i, label: it.label, prompt: it.prompt, qtype: it.qtype, options_json: it.options ? JSON.stringify(it.options) : null, answer: it.answer, alternatives_json: JSON.stringify(it.alternatives), marks: it.marks, unit: it.unit ?? null, unit_required: !!it.unit_required, tolerance: it.tolerance ?? null, manual_only: !!it.manual_only, rubric: it.rubric ?? null, explanation: it.label === "3" ? "b² − 4ac = 9 − 4(2)(−1) = 17" : null, review_status: "ready", confidence: 1 }));
const totalMarks = ITEMS.reduce((t, i) => t + i.marks, 0);

async function assignment(key: string, a: any) {
  const id = uid("a_");
  await insert("assignments", { id, course_id: C[key].courseId, created_by: C[key].teacher, created_at: ago(18), status: "published", published_at: ago(17), show_answers: 1, max_attempts: 1, allow_late: 1, ...a });
  await insert("assignment_classes", { assignment_id: id, class_id: C[key].classId });
  return id;
}
const hw1 = await assignment("am", { title: "Quadratics Homework 1", topic_id: C.am.topicIds[1], kind: "questions", category: "homework", answer_key_id: keyId, max_marks: totalMarks, due_at: ago(7), late_penalty_pct: 10, instructions: "Show your working on paper; type your final answers here." });
const answersBy: Record<string, Record<string, string>> = {
  [S.mei.id]: { "1": "x=3", "2": "(x-2)^2+1", "3": "17", "4": "B", "5": "-1<x<4", "6": "2.5", "7": "b²-4ac = 16-20 = -4 which is less than 0 so no real roots" },
  [S.aisha.id]: { "1": "3", "2": "x^2-4x+4+1", "3": "17", "4": "b", "5": "x between -1 and 4", "6": "2.5cm", "7": "Because discriminant < 0" },
  [S.arjun.id]: { "1": "-3", "2": "(x+2)^2+1", "3": "-17", "4": "A", "5": "x<4", "6": "2.6", "7": "it cant be factorised" },
  [S.lucas.id]: { "1": "3", "2": "(x - 2)² + 1", "3": "17", "4": "B", "5": "-1 < x < 4", "6": "25", "7": "" },
  [S.priya.id]: { "1": "x = 3", "2": "(x-2)^2 + 1", "3": "seventeen", "4": "B", "5": "−1<x<4", "6": "2.5", "7": "16-20 is negative so the graph never crosses the x-axis" },
};
for (const [sid, ans] of Object.entries(answersBy)) {
  const subId = uid("sub_");
  const late = sid === S.lucas.id;
  await insert("submissions", { id: subId, assignment_id: hw1, student_id: sid, status: "submitted", answers_json: JSON.stringify(ans), submitted_at: late ? ago(6) : ago(8), is_late: late ? 1 : 0, submit_reason: "Submitted by student", max_score: totalMarks, created_at: ago(9), updated_at: ago(8) });
  await processSubmission(subId, null);
}
// Daniel Koh has reviewed and released Mei's and Aisha's work; the rest wait in his marking queue.
for (const sid of [S.mei.id, S.aisha.id]) {
  const sub = (await one<any>("SELECT id FROM submissions WHERE assignment_id=? AND student_id=?", [hw1, sid]))!;
  for (const r of await all<any>("SELECT ar.*, k.marks max, k.label FROM answer_results ar JOIN key_items k ON k.id=ar.item_id WHERE ar.submission_id=? AND ar.final_marks IS NULL", [sub.id])) {
    const m = r.label === "7" ? (sid === S.mei.id ? 2 : 1) : r.label === "5" ? 2 : r.suggested_marks ?? 0;
    await run("UPDATE answer_results SET final_marks=?, final_result=?, reviewed_by=?, reviewed_at=?, feedback=? WHERE id=?", [m, m >= r.max ? "correct" : m <= 0 ? "incorrect" : "partial", daniel.id, ago(3), r.label === "7" && sid === S.aisha.id ? "Show the calculation: b² − 4ac = 16 − 20 = −4." : null, r.id]);
  }
  await run("UPDATE submissions SET status='ready', feedback=? WHERE id=?", [sid === S.mei.id ? "Excellent, clear working throughout." : "Good work — remember to show the discriminant calculation.", sub.id]);
  await releaseSubmission(sub.id, daniel.id);
  await run("UPDATE submissions SET released_at=? WHERE id=?", [ago(3), sub.id]);
}

// Upcoming homework (Add Maths, due in 3 days) and an English timed essay (due in 5 days)
await assignment("am", { title: "Discriminant practice", topic_id: C.am.topicIds[1], kind: "questions", category: "homework", answer_key_id: keyId, max_marks: totalMarks, due_at: ahead(3), instructions: "Same skills as Homework 1 — aim for full marks this time!" });
const rubricId = uid("rb_");
await insert("rubrics", { id: rubricId, title: "Descriptive writing (IGCSE)", owner_id: rachel.id, created_at: ago(20), criteria_json: JSON.stringify([
  { id: "content", label: "Content & structure", description: "Ideas are developed, engaging and well organised.", max: 16 },
  { id: "style", label: "Style & accuracy", description: "Varied vocabulary and sentences; accurate spelling and punctuation.", max: 24 },
]) });
await assignment("en", { title: "Timed descriptive piece: A market at dawn", topic_id: C.en.topicIds[3], kind: "essay", category: "essay", rubric_id: rubricId, max_marks: 40, due_at: ahead(5), instructions: "Write a descriptive piece. Focus on sensory detail and structure.",
  essay_json: JSON.stringify({ prompt: "Describe a busy market at dawn, as the stalls are being set up.", min_words: 350, max_words: 600, time_limit_min: 45, auto_submit: true, grace_min: 1, allow_pause: false, allow_resume: true, formats: ["online", "upload"] }) });
await assignment("fr", { title: "Écrire une carte postale (paper)", topic_id: C.fr.topicIds[3], kind: "offline", category: "homework", max_marks: 20, due_at: ahead(9), instructions: "Write a 90-word postcard in class. Bring it on Tuesday." });

// ── gamification state: Mei is an engaged student with a cat called Mochi
for (const [sid, days] of [[S.mei.id, 9], [S.aisha.id, 4], [S.priya.id, 2]] as const) {
  await run("UPDATE student_stats SET streak=?, longest_streak=?, last_active_date=? WHERE student_id=?", [days, days, today, sid]);
}
await grant(S.mei.id, "seed:welcome", 380, 260, "Welcome bonus (demo)");
await grant(S.aisha.id, "seed:welcome", 220, 120, "Welcome bonus (demo)");
await insert("pets", { student_id: S.mei.id, name: "Mochi", species: "cat", breed: "cat_tabby", personality: "curious", accessory: "acc_flower", hunger: 72, happiness: 84, energy: 66, needs_at: nowIso(), bond_xp: 140, adopted_at: ago(30) });
for (const code of [...FREE_DEFAULTS, "cat_tabby", "acc_flower", "hat_cap", "toy_yarn", "flat_bunting", "flat_bed_basket", "flat_wall_shelf"]) await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [S.mei.id, code, ago(20)]);
await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,4,?)", [S.mei.id, "food_fish", ago(2)]);
await insert("rooms", { student_id: S.mei.id, layout_json: JSON.stringify({ ...DEFAULT_ROOM, hang: "flat_bunting", bed: "flat_bed_basket" }), updated_at: ago(10) });
for (const sid of Object.values(S).map((s) => s.id)) await checkAchievements(sid);

// Mistake notebook + planner for Mei
await insert("mistakes", { id: uid("mk_"), student_id: S.mei.id, source_type: "manual", source_id: "seed1", item_ref: "1", course_id: C.fr.courseId, topic_id: C.fr.topicIds[3], question: "Passé composé of 'aller' with 'elle'", my_answer: "elle a allé", correct_answer: "elle est allée", explanation: "Aller takes être; the past participle agrees with the subject.", due_at: ago(1), created_at: ago(4) });
await insert("planner_tasks", { id: uid("pt_"), student_id: S.mei.id, title: "Revise completing the square", kind: "revision", course_id: C.am.courseId, scheduled_at: ahead(1, 2), duration_min: 30, status: "todo", created_at: ago(1) });

// ── communication & calendar
await insert("announcements", { id: uid("an_"), class_id: null, author_id: grace.id, title: "Welcome to the sample", body: "Everyone here is made up. Hand things in, mark them, feed the pet: nothing you do affects real students.", pinned: 1, created_at: ago(14) });
await insert("announcements", { id: uid("an_"), class_id: C.am.classId, author_id: daniel.id, title: "Mock exam in two weeks", body: "Paper 1 mock covering functions and quadratics. Use the practice activities to prepare!", pinned: 0, created_at: ago(2) });
await insert("events", { id: uid("ev_"), title: "Add Maths Paper 1 mock", type: "exam", class_id: C.am.classId, starts_at: ahead(14), ends_at: ahead(14, 2), created_by: daniel.id, created_at: ago(2) });
await insert("events", { id: uid("ev_"), title: "Centre closed — public holiday", type: "holiday", class_id: null, starts_at: ahead(20), created_by: grace.id, created_at: ago(10) });
const th = uid("th_");
await insert("threads", { id: th, subject: "Question about Homework 1", created_by: S.mei.id, created_at: ago(4), updated_at: ago(3) });
await insert("thread_participants", { thread_id: th, user_id: S.mei.id, last_read_at: ago(3) });
await insert("thread_participants", { thread_id: th, user_id: daniel.id, last_read_at: ago(3) });
await insert("messages", { id: uid("ms_"), thread_id: th, sender_id: S.mei.id, body: "Hi Mr Koh, for Q5 should we write the answer as an inequality?", created_at: ago(4) });
await insert("messages", { id: uid("ms_"), thread_id: th, sender_id: daniel.id, body: "Yes — e.g. −1 < x < 4. Good question!", created_at: ago(3) });
// Fees: English is charged per lesson attended, Maths per month and French per term.
await insert("fee_payments", { id: uid("fp_"), class_id: null, month: today.slice(0, 7), student_id: S.mei.id, amount_cents: 20000, method: "paynow", paid_on: today, recorded_by: grace.id, created_at: ago(1) });
await insert("fee_payments", { id: uid("fp_"), class_id: C.fr.classId, student_id: S.mei.id, amount_cents: 48000, method: "transfer", paid_on: addDays(today, -40), recorded_by: grace.id, created_at: ago(40) });
await touchStreak(S.mei.id);

// ── a term's worth of history: past marks, essays to grade, a self-marking quiz, web links and class conversation
const { seedTerm } = await import("./seed-term.js");
await seedTerm({ grace, rachel, daniel, S, C, rubricId, rand, ago, ahead });
await seedTutoring({ rachel, S, C, ago, centre: "Brightside Tutors (sample)" });
// Everything above is placed relative to now; give deadlines, exams and plans the tidy times a person would choose.
for (const a of await all<any>("SELECT id, due_at FROM assignments WHERE due_at IS NOT NULL")) await run("UPDATE assignments SET due_at=? WHERE id=?", [zonedTime(dayKey(a.due_at, tz), "20:00", tz).toISOString(), a.id]);
for (const e of await all<any>("SELECT id, starts_at, ends_at FROM events")) { const s = zonedTime(dayKey(e.starts_at, tz), "14:00", tz); await run("UPDATE events SET starts_at=?, ends_at=? WHERE id=?", [s.toISOString(), e.ends_at ? new Date(s.getTime() + 2 * 36e5).toISOString() : null, e.id]); }
for (const p of await all<any>("SELECT id, scheduled_at FROM planner_tasks WHERE scheduled_at IS NOT NULL")) await run("UPDATE planner_tasks SET scheduled_at=? WHERE id=?", [zonedTime(dayKey(p.scheduled_at, tz), "19:30", tz).toISOString(), p.id]);

console.log(`\nSeeded sample data for local development. Password for every sample account: ${DEMO_PASSWORD}\n`);
for (const u of [grace, rachel, daniel, ...Object.values(S)]) console.log(`  ${((await one<any>("SELECT role FROM users WHERE id=?", [u.id]))!.role).padEnd(8)} ${u.email}`);
console.log(`\nClass join codes: ${JOIN.fr} (French), ${JOIN.en} (English), ${JOIN.am} (Add Maths). Teacher sign-up code: ${CENTRE_CODE}`);
if (process.env.UPWISE_BOOT !== "demo") await closeDb();
