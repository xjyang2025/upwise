// The private-tuition half of the sample: one-to-one students at changing times, lesson notes, a request to move a
// lesson, a pet that needs its dinner, and progress reports.
import { all, insert, run, update } from "./lib/db.js";
import { addDays, uid, zonedTime } from "./lib/util.js";
import { config } from "./lib/config.js";
import { compile, draft } from "./services/reports.js";
import { grant } from "./services/rewards.js";

type Who = { id: string; name: string };
export async function seedTutoring({ rachel, S, C, ago, centre }: { rachel: Who; S: Record<string, Who>; C: Record<string, any>; ago: (d: number, h?: number) => string; centre: string }) {
  const today = new Date().toISOString().slice(0, 10), at = (d: number, hhmm: string) => zonedTime(addDays(today, d), hhmm, config.timezone);
  const solo = async (courseId: string, who: Who, name: string, code: string, min: number, room: string, link: string | null) => {
    const id = uid("k_");
    await insert("classes", { id, course_id: courseId, name, teacher_id: rachel.id, room, link_url: link, format: "solo", duration_min: min, join_code: code + "-" + id.slice(-4).toUpperCase(), fee_cents: 0, alert_min: 30, created_at: ago(60) });
    await insert("enrolments", { id: uid("en_"), class_id: id, student_id: who.id, start_date: addDays(today, -56) });
    return id;
  };
  type L = [number, string, number, string, string?, { status?: string; effort?: number; well?: string; next?: string; secret?: string }?];
  const book = async (classId: string, who: Who, room: string, link: string | null, topics: string[], list: L[]) => {
    const ids: string[] = [];
    for (const [d, time, min, title, recap, fb] of list) {
      const id = uid("l_"), s = at(d, time), e = new Date(+s + min * 60_000), past = d < 0; ids.push(id);
      await insert("lessons", { id, class_id: classId, title, topic_id: topics.length ? topics[Math.min(topics.length - 1, Math.floor((ids.length - 1) / 3))] : null, starts_at: s.toISOString(), ends_at: e.toISOString(), room, link_url: link, status: past ? "completed" : "scheduled", recap: recap ?? null, attendance_recorded_at: past ? e.toISOString() : null });
      if (past) await insert("attendance", { lesson_id: id, student_id: who.id, status: fb?.status ?? "present", recorded_by: rachel.id, recorded_at: e.toISOString(), note: fb?.status === "excused" ? "Family trip, told in advance" : null });
      if (fb?.well || fb?.next) await insert("lesson_feedback", { lesson_id: id, student_id: who.id, effort: fb.effort ?? null, went_well: fb.well ?? null, next_step: fb.next ?? null, private_note: fb.secret ?? null, updated_by: rachel.id, updated_at: e.toISOString() });
    }
    return ids;
  };

  // Oliver learns Chinese on video calls, whenever his swimming timetable allows.
  const zh = uid("c_"), topics: string[] = [];
  await insert("courses", { id: zh, code: "CN-1", name: "Chinese for beginners", subject: "Chinese", colour: "warn", icon: "globe", description: "One-to-one Mandarin: speaking first, characters little by little.", grading_json: JSON.stringify({ homework: 40, quiz: 20, exam: 30, essay: 10 }), created_at: ago(60) });
  for (const [i, title] of ["Greetings and introductions", "Numbers, dates and time", "Ordering food"].entries()) { const id = uid("t_"); topics.push(id); await insert("topics", { id, course_id: zh, title, position: i }); }
  const meet = "https://meet.example.com/oliver-chinese";
  const ok = await solo(zh, S.oliver, "Oliver Grant · Chinese", "CN", 45, "Online", meet);
  const ol = await book(ok, S.oliver, "Online", meet, topics, [
    [-52, "16:00", 45, "Hello and goodbye", "Greetings, and the four tones with one syllable each.", { effort: 4, well: "Brave from the first minute. Tones one and four are clear.", next: "Tone three: let the voice dip before it rises." }],
    [-44, "18:30", 45, "Saying your name", "我叫… and 你叫什么名字？ as a real conversation.", { effort: 4, well: "Introduced himself without looking at his notes." }],
    [-39, "09:30", 60, "Family words", "妈妈, 爸爸, 哥哥, 妹妹 and measure word 个.", { effort: 3, well: "Good memory for family words.", next: "Write 我 and 你 five times with the right stroke order." }],
    [-30, "16:00", 45, "Numbers to 100", "Counting, phone numbers and prices.", { effort: 5, well: "Fast and accurate with numbers up to 100.", next: "Practise telling the time with 点 and 半." }],
    [-23, "17:15", 45, "Days and dates", undefined, { status: "excused" }],
    [-17, "18:30", 45, "Telling the time", "Times on the clock and a simple daily routine.", { effort: 4, well: "Asks questions in Chinese when he's stuck.", next: "Say the time before the action: 我七点起床." }],
    [-9, "10:00", 60, "At the noodle shop", "Ordering with 我要… and 多少钱？ using a real menu.", { effort: 5, well: "Ordered a whole meal in role play with natural rhythm.", next: "Learn eight food characters from the menu.", secret: "Loses focus after 45 minutes. Keep hour-long lessons for Saturdays." }],
    [-3, "16:45", 45, "Polite requests", "请, 可以…吗？ and saying no kindly.", { effort: 4, well: "Used 请 without a reminder.", next: "Record a 30-second order and send it before Thursday." }],
    [2, "18:30", 45, "Ordering for a friend"], [6, "09:30", 60, "Market day role play"], [13, "16:00", 45, "Review and mini test"],
  ]);
  await run("UPDATE lessons SET slides_json=? WHERE id=?", [JSON.stringify([{ title: "Ordering food: slides", url: "https://slides.example.com/ordering-food" }, { title: "Menu pictures", url: "https://slides.example.com/menu-pictures" }]), ol[8]]);
  await run("UPDATE lessons SET objectives=? WHERE id=?", ["Buy three things and ask the price.\nSlides: https://slides.example.com/market-day", ol[9]]); // a link typed the old way, to try moving it
  const marks: [string, string, number, number, number, number][] = [["Tone listening check", "quiz", 0, 47, 13, 20], ["Introduce yourself: voice note", "homework", 0, 36, 16, 20], ["Numbers dictation", "quiz", 1, 27, 18, 20], ["My day in six sentences", "homework", 1, 14, 21, 25], ["Menu characters", "quiz", 2, 5, 17, 20]];
  for (const [title, category, topic, days, score, max] of marks) {
    const id = uid("a_");
    await insert("assignments", { id, course_id: zh, topic_id: topics[topic], title, kind: "offline", category, max_marks: max, due_at: ago(days), status: "published", published_at: ago(days + 6), show_answers: 1, max_attempts: 1, allow_late: 1, created_by: rachel.id, created_at: ago(days + 6) });
    await insert("assignment_classes", { assignment_id: id, class_id: ok });
    await insert("submissions", { id: uid("sub_"), assignment_id: id, student_id: S.oliver.id, status: "released", submitted_at: ago(days, 3), submit_reason: "Submitted by student", score, max_score: max, marked_by: rachel.id, released_at: ago(days - 1), feedback: "Marked together in the lesson.", created_at: ago(days, 3), updated_at: ago(days - 1) });
  }
  await insert("reschedule_requests", { id: uid("rq_"), lesson_id: ol[8], student_id: S.oliver.id, reason: "We have an extra swim practice that evening. Sorry!", options_json: JSON.stringify([at(3, "17:00").toISOString(), at(4, "10:00").toISOString()]), created_at: ago(0, 4) });
  await insert("notifications", { id: uid("n_"), user_id: rachel.id, type: "lesson", title: "Oliver Grant asked to move a lesson", body: `Oliver Grant · Chinese`, link: `/teach/lessons/${ol[8]}`, created_at: ago(0, 4) });

  // Mei has extra French speaking on top of her class, booked around everything else.
  const mk = await solo(C.fr.courseId, S.mei, "Mei Chen · French speaking", "FS", 30, "Online", "https://meet.example.com/mei-french");
  await book(mk, S.mei, "Online", "https://meet.example.com/mei-french", [C.fr.topicIds[1], C.fr.topicIds[2]], [
    [-26, "19:00", 30, "Describing my family", "Two-minute talk about family, then questions.", { effort: 4, well: "Good range of adjectives, nearly all agreed correctly.", next: "Swap « il y a » for two other openings." }],
    [-12, "18:15", 30, "Asking the way", "Role play: lost near the station.", { effort: 5, well: "Kept going after a mistake instead of switching to English.", next: "Practise « au » and « à la » with places in town." }],
    [-5, "19:30", 30, "Photo card practice", "Described two photos and gave an opinion on each.", { effort: 4, well: "Opinions with reasons, using « parce que » and « car ».", next: "Add one sentence in the past tense to every answer." }],
    [3, "19:00", 30, "Photo card: past tense"], [8, "17:30", 30, "Mock speaking test"],
  ]);

  // Everyone pays their own way: Oliver in packs of ten lessons, Mei per lesson for speaking practice.
  const rec = { recorded_by: rachel.id, created_at: ago(30) }, month = today.slice(0, 7);
  await insert("fee_plans", { id: uid("fpl_"), class_id: ok, student_id: S.oliver.id, from_month: "2020-01", fee_mode: "custom", fee_cents: 0, note: "10 lessons at a time, paid in advance", own: 1, created_by: rachel.id, created_at: ago(56) });
  await insert("fee_adjustments", { id: uid("fa_"), class_id: ok, student_id: S.oliver.id, month: null, amount_cents: 45000, note: "10 lessons", ...rec });
  await insert("fee_payments", { id: uid("fp_"), class_id: ok, student_id: S.oliver.id, month: null, amount_cents: 30000, method: "transfer", paid_on: addDays(today, -20), note: "First part", ...rec });
  await run("UPDATE classes SET fee_mode='lesson', fee_cents=3500 WHERE id=?", [mk]);
  await insert("fee_payments", { id: uid("fp_"), class_id: mk, student_id: S.mei.id, month, amount_cents: 3500, method: "cash", paid_on: today, note: null, ...rec });

  // What happened in class lessons: a shared recap for each, and a word for Mei on a few.
  const RECAP: Record<string, string[]> = {
    en: ["Told apart what a text says and what it suggests, using three short adverts.", "Timed skimming, then scanning for facts in a travel article.", "Cut a 300-word passage to 90 words without losing the point.", "Looked at how one verb can change the mood of a sentence.", "Similes and metaphors in a storm scene, and what each one adds.", "Planned and wrote a full Question 2 answer in 20 minutes."],
    fr: ["Reflexive verbs in the present tense, with a morning routine.", "Food vocabulary and « du, de la, des ».", "Telling the time and talking about a school timetable.", "Describing family members: age, looks and character.", "Making adjectives agree, and the ones that go before the noun.", "Each student introduced a friend for one minute."],
  };
  for (const key of ["en", "fr"]) {
    const done = (C[key].lessons as any[]).filter((l) => new Date(l.ends_at) < new Date());
    for (const [i, l] of done.entries()) if (RECAP[key][i]) await update("lessons", l.id, { recap: RECAP[key][i] });
    const last = done[done.length - 2];
    if (last) await insert("lesson_feedback", { lesson_id: last.id, student_id: S.mei.id, effort: 4, went_well: key === "en" ? "Chose short, precise quotations and explained them well." : "Clear accent, and she corrected her own agreement mistakes.", next_step: key === "en" ? "Say what the reader feels, not only what the writer does." : "Learn five adjectives that go before the noun.", updated_by: rachel.id, updated_at: last.ends_at });
  }
  // Mochi is on day six of the feeding streak and getting hungry; Arjun's pet shows a tutor what neglect looks like.
  const yesterday = addDays(today, -1);
  await run("UPDATE pets SET hunger=34, health=82, happiness=70, energy=74, needs_at=?, care_streak=6, best_care_streak=6, fed_day=?, last_event=NULL WHERE student_id=?", [new Date().toISOString(), yesterday, S.mei.id]);
  await insert("pets", { student_id: S.arjun.id, name: "Biscuit", species: "dog", breed: "dog_corgi", personality: "brave", hunger: 4, health: 24, happiness: 30, energy: 60, needs_at: new Date().toISOString(), adopted_at: ago(40) });
  await grant(S.oliver.id, "sample:welcome", 120, 60, "Welcome");

  // Contacts, and two reports: one shared with a parent, one still being written.
  for (const [who, name, email, phone] of [["oliver", "Hannah Grant", "hannah.grant@upwise.demo", "+65 5550 0142"], ["mei", "Linda Chen", "linda.chen@upwise.demo", "+65 5550 0117"]]) await run("UPDATE student_profiles SET guardian_name=?, guardian_email=?, guardian_phone=? WHERE user_id=?", [name, email, phone, S[who].id]);
  const report = async (who: Who, lang: "en" | "zh", days: number, extra: (c: ReturnType<typeof draft>) => void, share: string | null, when: number) => {
    const ids = (await all<any>("SELECT e.class_id FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE e.student_id=? AND k.teacher_id=?", [who.id, rachel.id])).map((x) => x.class_id), from = addDays(today, -days);
    const data = await compile(who.id, ids, from, today, rachel.name, centre), content = draft(data, lang); extra(content);
    await insert("reports", { id: uid("rp_"), student_id: who.id, author_id: rachel.id, title: lang === "zh" ? "学习进度报告" : "Progress report", period_from: from, period_to: today, lang, class_ids_json: JSON.stringify(ids), data_json: JSON.stringify(data), content_json: JSON.stringify(content), share_token: share, views: share ? 2 : 0, last_viewed_at: share ? ago(0, 20) : null, created_at: ago(when), updated_at: ago(when) });
  };
  await report(S.oliver, "en", 60, (c) => { c.message = "Oliver has gone from single words to ordering a whole meal in Chinese. He is at his best in shorter lessons, so let's keep most of them at 45 minutes.\n\nIf you'd like to help at home, ask him to order dinner in Chinese once a week."; }, `sample-${uid("").replace(/\W/g, "").slice(0, 20)}`, 1);
  await report(S.mei, "zh", 60, (c) => { c.message = "美的课堂表现一直很稳定，写作进步尤其明显。接下来我们会多练习口语中的过去时。"; }, null, 0.2);
}
