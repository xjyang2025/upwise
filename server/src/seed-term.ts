// The second half of the sample centre: enough past work, marks and messages for every screen to show a real term.
import { insert, one, run } from "./lib/db.js";
import { uid, forEachAsync } from "./lib/util.js";
import { storeFile } from "./services/storage.js";
import { processSubmission, releaseSubmission } from "./services/marking/service.js";
import { analyse } from "./services/activities/concepts.js";
import { checkAchievements } from "./services/rewards.js";

type Who = { id: string; name: string };
type Ctx = { grace: Who; rachel: Who; daniel: Who; S: Record<string, Who>; C: Record<string, any>; rubricId: string; rand: () => number; ago: (d: number, h?: number) => string; ahead: (d: number, h?: number) => string };

// How each student tends to do, and which way they are heading over the term (percentage points per piece of work).
const ABILITY: Record<string, [number, number]> = {
  mei: [78, 2.5], aisha: [84, 0.5], arjun: [66, -4], danielo: [52, 1], lucas: [71, 1.5], priya: [80, 1], sofia: [68, 3],
  ethan: [58, 3.5], hana: [88, 0], noah: [55, -2], zara: [74, 2], chloe: [70, 0.5], ravi: [63, 2],
};
// Homework that never arrived, so "missing work" and the hand-in rate have something true to show.
const MISSED = new Set(["fr:3:noah", "fr:2:sofia", "en:1:danielo", "en:3:danielo", "en:3:arjun", "am:2:danielo", "am:3:ravi"]);
const PAST: Record<string, { title: string; category: string; topic: number; max: number; days: number; note: string }[]> = {
  fr: [
    { title: "Vocab test: daily routine", category: "quiz", topic: 0, max: 20, days: 41, note: "Spelling test in class." },
    { title: "My family: 80-word paragraph", category: "homework", topic: 1, max: 20, days: 34, note: "Use at least five adjectives with the right agreement." },
    { title: "Listening paper: around town", category: "exam", topic: 2, max: 40, days: 20, note: "Paper 1 practice, done in class." },
    { title: "Directions role play", category: "homework", topic: 2, max: 15, days: 13, note: "Record a one-minute dialogue with a partner." },
  ],
  en: [
    { title: "Summary skills: urban foxes", category: "homework", topic: 0, max: 25, days: 38, note: "Summarise the passage in 120 words." },
    { title: "Reading quiz: implicit ideas", category: "quiz", topic: 0, max: 20, days: 31, note: "Ten short questions, done in class." },
    { title: "Paper 1 Question 2: The Storm", category: "exam", topic: 1, max: 15, days: 19, note: "Timed, one side of A4." },
    { title: "Formal letter to the council", category: "homework", topic: 2, max: 25, days: 11, note: "Persuade the council to keep the library open." },
  ],
  am: [
    { title: "Functions worksheet", category: "homework", topic: 0, max: 30, days: 40, note: "Questions 1 to 12." },
    { title: "Composite functions quiz", category: "quiz", topic: 0, max: 20, days: 33, note: "No calculators." },
    { title: "Completing the square", category: "homework", topic: 1, max: 24, days: 24, note: "Show every step." },
    { title: "Mid-term paper", category: "exam", topic: 1, max: 60, days: 14, note: "Functions and quadratics." },
  ],
};
const PRAISE = ["Strong work. Your method is easy to follow.", "A clear improvement on last time. Keep going.", "Good effort. Read the question once more before you answer.", "Nearly there. Let's go over the second half together.", "Please see me for ten minutes before the next lesson, and we'll fix this together."];

const paras = (t: string) => t.trim().split(/\n\s*\n/).map((p) => p.trim().replace(/\s*\n\s*/g, " "));
const html = (t: string) => paras(t).map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("");
const words = (t: string) => t.trim().split(/\s+/).length;

const PLACE: Record<string, string> = {
  mei: `The first thing you notice about my grandmother's kitchen is the sound. The clock ticks too loudly, the kettle hums before it whistles, and somewhere behind the rice cooker a radio is always whispering the news to nobody.

Light comes in sideways. It slides over the sink and lands on a row of glass jars, so that the dried chillies glow like small red lanterns and the star anise looks almost expensive. If you stand on the step stool, which I am too tall for now, you can see the whole street through the steam on the window.

She never measures anything. Her hands move from jar to pan as if they are remembering something without her. Garlic goes in and the air changes at once; it becomes warm and sharp and a little bit golden. "Taste," she says, and holds out the spoon, and it is never a question.

When everyone has eaten, the kitchen goes quiet in stages. The radio is switched off. The kettle sighs. The tiles, still wet, hold a second, wobbling kitchen upside down. I stay to dry the plates because I have worked out that this is when she tells the best stories, with her back to me, talking to the tap.`,
  priya: `The bus station at six in the morning belongs to people who do not want to be awake. They stand in a crooked line under the yellow lights, holding coffee like it is medicine.

A bus arrives with a long, tired breath. Its doors fold open and nobody moves for a second, as if we have all forgotten what buses are for. Then the line shuffles forward. Cards beep, bags bump and a small boy in an enormous school coat asks his father if the bus is asleep.

Rain has made the ground shine. Every light is there twice, once in the air and once in the puddles, and when a wheel rolls through, the second city breaks apart and slowly puts itself together again.

By seven it is a different place. It is loud and quick and full of elbows. But I like it best before that, when the whole station seems to be waiting for someone to say good morning first.`,
  arjun: `The park is very big and green. There are lots of trees and people go there every day. It is a nice place to go when you are bored.

In the morning there is people running and walking there dogs. The sun is shining and the birds are singing. The grass is wet and it feels cold on my feet like ice.

In the middle there is a lake. The water is blue and calm and there are ducks on it. Sometimes children throw bread. The ducks fight over the bread and it is funny.

At night the park is dark and quiet. The trees look like monsters and it is a bit scary. I like the park because it is peaceful and I can play football with my friends.`,
  hana: `Nobody plans to visit the lost property office. You arrive there by accident, the same way everything else did.

Shelves run from the floor to the ceiling, and each one is a sentence with the ending missing. A single red shoe. Eleven umbrellas, leaning together like gossips. A violin case that the man behind the counter has never opened, because, he says, it isn't his to be disappointed by.

He writes everything down in a green ledger. His pen scratches; the strip light hums a note just below hearing; dust turns over lazily in the gap where the blind does not quite meet the sill. When I describe my scarf he does not look up. "Grey," he repeats, tasting the word. "We have a great deal of grey."

It is there, of course, folded more neatly than I have ever folded it. I sign my name. As the door closes behind me I hear the lamp click off, and I imagine the umbrellas starting to talk again.`,
  chloe: `My favourite place is the library near my house. When you walk in, the noise of the road disappears like somebody has turned down the volume.

It smells of paper and floor polish. The carpets are soft and brown and swallow your footsteps. By the window there is one armchair that everybody wants, with a worn patch on each arm where hundreds of elbows have rested.

Old men read newspapers and turn the pages carefully, as if the news might wake up. A girl with purple headphones is building a wall of textbooks around herself. Somewhere a printer coughs.

I come here when my house is too full. I pretend I am studying but really I am listening to all the quiet, which is not empty at all when you pay attention to it.`,
};
const ESSAY_NOTES: Record<string, { scores: [number, number]; feedback: string; comments: [string, string][] }> = {
  mei: { scores: [14, 20], feedback: "This is lovely, controlled writing. The structure follows the light and the sound of the room, and the ending lets the reader work something out alone. Next time, vary the openings of your sentences: many begin with 'The' or 'She'.",
    comments: [["the dried chillies glow like small red lanterns", "A precise simile that fits the setting. This is exactly the kind of image to aim for."], ["The kettle sighs.", "A very short sentence, used at the right moment."]] },
  hana: { scores: [15, 23], feedback: "Outstanding. You trust the reader and never explain the joke. Your semicolons are doing real work.", comments: [["each one is a sentence with the ending missing", "What a line. It gives the whole piece its idea."]] },
};

export async function seedTerm({ grace, rachel, daniel, S, C, rubricId, rand, ago, ahead }: Ctx) {
  const keyOf = (id: string) => Object.keys(S).find((k) => S[k].id === id)!;
  const add = async (key: string, a: any, days = 18) => {
    const id = uid("a_");
    await insert("assignments", { id, course_id: C[key].courseId, created_by: C[key].teacher, created_at: ago(days), status: "published", published_at: ago(days), show_answers: 1, max_attempts: 1, allow_late: 1, ...a });
    await insert("assignment_classes", { assignment_id: id, class_id: C[key].classId });
    return id;
  };

  // ── marks across the term
  for (const [key, list] of Object.entries(PAST)) for (const [i, w] of list.entries()) {
    const id = await add(key, { title: w.title, topic_id: C[key].topicIds[w.topic], kind: "offline", category: w.category, max_marks: w.max, due_at: ago(w.days), instructions: w.note }, w.days + 6);
    for (const sid of C[key].students as string[]) {
      const who = keyOf(sid);
      if (MISSED.has(`${key}:${i}:${who}`)) continue;
      const [base, slope] = ABILITY[who];
      const pct = Math.max(22, Math.min(100, base + slope * i + (rand() - 0.5) * 14 + (w.category === "exam" ? -4 : 0)));
      const late = rand() < 0.08;
      await insert("submissions", { id: uid("sub_"), assignment_id: id, student_id: sid, status: "released", submitted_at: ago(w.days - (late ? 1 : 0)), is_late: late ? 1 : 0, submit_reason: "Handed in on paper",
        score: Math.round((pct / 100) * w.max * 2) / 2, max_score: w.max, marked_by: C[key].teacher, released_at: ago(w.days - 3), feedback: PRAISE[pct >= 82 ? 0 : pct >= 72 ? 1 : pct >= 62 ? 2 : pct >= 50 ? 3 : 4], created_at: ago(w.days), updated_at: ago(w.days - 3) });
    }
  }

  // ── a descriptive essay: two marked with comments, three waiting for Rachel
  const essay = await add("en", { title: "Describe a place you know well", topic_id: C.en.topicIds[3], kind: "essay", category: "essay", rubric_id: rubricId, max_marks: 40, due_at: ago(2), instructions: "Choose one place and make the reader see, hear and smell it.",
    essay_json: JSON.stringify({ prompt: "Describe a place you know well at a particular time of day.", min_words: 120, max_words: 600, time_limit_min: null, auto_submit: false, grace_min: 0, allow_pause: true, allow_resume: true, formats: ["online", "upload"] }) }, 10);
  for (const [i, [who, text]] of Object.entries(PLACE).entries()) {
    const id = uid("sub_"), done = ESSAY_NOTES[who], sid = S[who].id;
    await insert("submissions", { id, assignment_id: essay, student_id: sid, status: done ? "ready" : "needs_review", submitted_at: ago(3, i), submit_reason: "Submitted by student", text_html: html(text), text_plain: paras(text).join("\n\n"), word_count: words(text), max_score: 40,
      ...(done ? { score: done.scores[0] + done.scores[1], rubric_scores_json: JSON.stringify({ content: done.scores[0], style: done.scores[1] }), feedback: done.feedback, marked_by: rachel.id } : {}), created_at: ago(4), updated_at: ago(3, i) });
    for (const [quote, body] of done?.comments ?? []) await insert("submission_comments", { id: uid("cm_"), submission_id: id, author_id: rachel.id, quote, body, created_at: ago(1) });
    if (done) { await releaseSubmission(id, rachel.id); await run("UPDATE submissions SET released_at=? WHERE id=?", [ago(1), id]); }
  }

  // ── a self-marking French quiz: confirmed key, some answers in, still open for Mei
  const KEY: [string, string, string, string, string[], number, { id: string; text: string }[]?][] = [
    ["1", "What does « se réveiller » mean?", "mcq", "A", [], 1, [{ id: "A", text: "to wake up" }, { id: "B", text: "to get dressed" }, { id: "C", text: "to have breakfast" }, { id: "D", text: "to go to bed" }]],
    ["2", "Complete: Je ___ lève à sept heures.", "short", "me", ["je me lève", "m'"], 1],
    ["3", "Translate into French: breakfast", "short", "le petit-déjeuner", ["petit-déjeuner", "le petit déjeuner", "petit déjeuner"], 1],
    ["4", "Reflexive verbs in the passé composé take which auxiliary?", "mcq", "B", [], 1, [{ id: "A", text: "avoir" }, { id: "B", text: "être" }, { id: "C", text: "aller" }, { id: "D", text: "faire" }]],
    ["5", "Put into the passé composé: Elle se couche.", "short", "Elle s'est couchée", ["s'est couchée", "elle s’est couchée"], 2],
    ["6", "At what time is « sept heures et demie »? Use the form 7:30.", "short", "7:30", ["07:30", "7.30", "half past seven"], 1],
  ];
  const keyId = uid("ak_");
  const file = await storeFile(Buffer.from(KEY.map(([l, , , a, , m]) => `${l}. ${a} [${m}]`).join("\n"), "utf8"), "Daily routine quiz key.txt", rachel.id, "answer_key", ["txt"]);
  await insert("answer_keys", { id: keyId, title: "Quiz: la routine quotidienne", course_id: C.fr.courseId, owner_id: rachel.id, source_file_id: file.id, status: "confirmed", extraction_method: "local:txt", confirmed_at: ago(6), confirmed_by: rachel.id, created_at: ago(7), updated_at: ago(6) });
  await forEachAsync(KEY, async ([label, prompt, qtype, answer, alternatives, marks, options], i) => { await insert("key_items", { id: uid("ki_"), answer_key_id: keyId, position: i, label, prompt, qtype, options_json: options ? JSON.stringify(options) : null, answer, alternatives_json: JSON.stringify(alternatives), marks, unit_required: false, manual_only: false }); });
  const quiz = await add("fr", { title: "Quiz: la routine quotidienne", topic_id: C.fr.topicIds[0], kind: "questions", category: "quiz", answer_key_id: keyId, max_marks: 7, due_at: ahead(2), instructions: "Six quick questions. You'll see your result once your teacher has released it." }, 5);
  const QUIZ: Record<string, string[]> = { aisha: ["A", "me", "le petit-déjeuner", "B", "Elle s'est couchée", "7:30"], hana: ["A", "me", "petit déjeuner", "B", "Elle s'est couchée", "7:30"], lucas: ["A", "me", "le dejeuner", "B", "Elle s'est couché", "7:30"], noah: ["B", "se", "le petit-déjeuner", "A", "Elle a couché", "6:30"] };
  for (const [who, a] of Object.entries(QUIZ)) {
    const id = uid("sub_");
    await insert("submissions", { id, assignment_id: quiz, student_id: S[who].id, status: "submitted", answers_json: JSON.stringify(Object.fromEntries(a.map((x, i) => [String(i + 1), x]))), submitted_at: ago(0, 5), submit_reason: "Submitted by student", max_score: 7, created_at: ago(0, 6), updated_at: ago(0, 5) });
    await processSubmission(id, null);
  }

  // ── more to read: links open the real site, notes open inside Upwise
  const NOTES = `Writing a speech that people remember

A hook is an opening line that makes the audience want to hear more.
A rhetorical question is a question asked for effect rather than for an answer.
A list of three is a group of three words or phrases that builds rhythm.
Direct address is speaking to the audience using the word you.
A counter-argument is an opposing view that the speaker raises and then answers.

How to plan a speech in ten minutes:
1. Decide what you want the audience to do when you finish.
2. Write your last line first.
3. Choose three reasons and put the strongest one last.
4. Add one counter-argument and answer it politely.
5. Open with a hook that belongs to this audience.`;
  const MATS: [string, string, string, number, string | null, string | null, string, number][] = [
    ["en", "Writing a speech that people remember", "guide", 2, NOTES, null, "A one-page planner for directed writing.", 9],
    ["en", "BBC Bitesize: GCSE English Language", "reading", 0, null, "https://www.bbc.co.uk/bitesize/subjects/zr9d7ty", "Extra reading and short videos.", 16],
    ["am", "Desmos graphing calculator", "other", 1, null, "https://www.desmos.com/calculator", "Drag a, b and c to see how a quadratic changes.", 12],
    ["am", "Khan Academy: quadratics", "reading", 1, null, "https://www.khanacademy.org/math/algebra", "Worked examples if you missed a lesson.", 22],
    ["fr", "TV5MONDE: apprendre le français", "reading", 2, null, "https://apprendre.tv5monde.com/", "Short news clips with exercises.", 15],
  ];
  for (const [key, title, kind, topic, text, link, description, days] of MATS) await insert("materials", { id: uid("m_"), course_id: C[key].courseId, topic_id: C[key].topicIds[topic], title, kind, description, body_text: text, link_url: link, visible: 1, uploaded_by: C[key].teacher, created_at: ago(days), analysis_status: text ? "done" : "none", analysis_json: text ? JSON.stringify(analyse(text)) : null });

  // ── notices and messages
  await insert("announcements", { id: uid("an_"), class_id: C.en.classId, author_id: rachel.id, title: "Bring a photo on Wednesday", body: "Find one photo of a place that matters to you. We'll use it to plan our timed descriptive piece.", pinned: 0, created_at: ago(1) });
  await insert("announcements", { id: uid("an_"), class_id: C.fr.classId, author_id: rachel.id, title: "Quiz open until the weekend", body: "Six questions on daily routine. It takes about ten minutes, and the flashcards are good practice first.", pinned: 0, created_at: ago(0, 7) });
  await insert("events", { id: uid("ev_"), title: "French speaking practice", type: "exam", class_id: C.fr.classId, starts_at: ahead(11), ends_at: ahead(11, 1), created_by: rachel.id, created_at: ago(3) });
  const talk = async (a: Who, b: Who, subject: string, lines: [Who, string, number][], unreadFor: Who | null) => {
    const id = uid("th_");
    await insert("threads", { id, subject, created_by: a.id, created_at: ago(lines[0][2]), updated_at: ago(lines[lines.length - 1][2]) });
    for (const p of [a, b]) await insert("thread_participants", { thread_id: id, user_id: p.id, last_read_at: p.id === unreadFor?.id ? ago(lines[lines.length - 1][2] + 0.01) : ago(0) });
    for (const [who, body, d] of lines) await insert("messages", { id: uid("ms_"), thread_id: id, sender_id: who.id, body, created_at: ago(d) });
  };
  await talk(S.mei, rachel, "Timed writing: can I plan first?", [[S.mei, "Hi Ms Tan, does the timer start when I open the essay or when I start typing?", 1.2], [rachel, "When you press Start writing. Read the task and plan on paper first, then begin when you're ready.", 1], [S.mei, "Great, thank you! I'll do it tomorrow after dinner.", 0.9], [rachel, "Good plan. Aim for five minutes at the end to check your spelling.", 0.2]], S.mei);
  await talk(S.chloe, rachel, "Did my essay go through?", [[S.chloe, "Hello Ms Tan, I handed in my place essay last night but I'm not sure it worked. Can you see it?", 0.3]], rachel);

  // ── a little practice history, so pets, streaks and practice counts aren't all zero
  for (const [who, days] of [["hana", 12], ["zara", 3], ["ethan", 5], ["chloe", 1]] as const) await run("UPDATE student_stats SET streak=?, longest_streak=?, last_active_date=? WHERE student_id=?", [days, days, new Date().toISOString().slice(0, 10), S[who].id]);
  const acts = [["fr", "La routine — flashcards"], ["en", "Match the technique"]] as const;
  for (const [key, title] of acts) {
    const x = (await one<any>("SELECT id, content_json FROM activities WHERE title=?", [title]))!;
    const n = Math.max(1, JSON.parse(x.content_json).items?.length ?? 6);
    for (const sid of C[key].students as string[]) {
      if (rand() < 0.35) continue;
      const ratio = Math.min(1, ABILITY[keyOf(sid)][0] / 100 + rand() * 0.15), score = Math.round(n * ratio), d = 1 + rand() * 9;
      await insert("activity_attempts", { id: uid("at_"), activity_id: x.id, student_id: sid, started_at: ago(d, 0.1), finished_at: ago(d), score, max_score: n, time_spent_sec: Math.round(120 + rand() * 200), results_json: JSON.stringify({ results: [], score, max: n }) });
    }
  }
  // What students get told about when they sign in.
  for (const [title, body, link, d] of [["New quiz in French", "Quiz: la routine quotidienne is due soon.", `/homework/${quiz}`, 0.3]] as const)
    await insert("notifications", { id: uid("n_"), user_id: S.mei.id, type: "homework", title, body, link, created_at: ago(d) });
  for (const s of Object.values(S)) await checkAchievements(s.id);
  void grace; void daniel;
}
