// Some sentences are written by the server with a name or number inside (work queue, flags, notifications).
// They are matched here so they can be shown in the reader's language; anything unknown is shown as written.
import { currentLang, tr } from "./i18n";

const P: [RegExp, string][] = [
  [/^Attendance (?<n>\d+)%$/, "Attendance {n}%"], [/^Average (?<n>\d+)%$/, "Average {n}%"], [/^(?<n>\d+) homework missing$/, "{n} homework missing"], [/^Catch up: (?<title>.+)$/, "Catch up: {title}"],
  [/^Missed (?<n>\d+) lessons? — review the lesson materials$/, "Missed lessons: {n}. Review the lesson materials"], [/^(?<n>\d+) homework not handed in$/, "{n} homework not handed in"], [/^Scores average (?<n>\d+)% — more practice will help$/, "Scores average {n}%. More practice will help"],
  [/^(?<n>\d+) to review: (?<title>.+)$/, "{n} to review: {title}"], [/^(?<n>\d+) marked, not sent: (?<title>.+)$/, "{n} marked, not sent: {title}"], [/^(?<n>\d+) missing: (?<title>.+)$/, "{n} missing: {title}"],
  [/^Not published: (?<title>.+)$/, "Not published: {title}"], [/^Confirm answer key: (?<title>.+)$/, "Confirm answer key: {title}"], [/^Review generated activity: (?<title>.+)$/, "Review generated activity: {title}"], [/^Take attendance: (?<title>.+)$/, "Take attendance: {title}"],
  [/^(?<name>.+) is writing: (?<title>.+)$/, "{name} is writing: {title}"], [/^(?<name>.+) is working on: (?<title>.+)$/, "{name} is working on: {title}"], [/^Time's up: (?<title>.+)$/, "Time's up: {title}"], [/^More time: (?<title>.+)$/, "More time: {title}"], [/^(?<n>\d+) extra minutes\. (?<reason>.+)$/, "{n} extra minutes. {reason}"], [/^(?<name>.+) asked to move a lesson$/, "{name} asked to move a lesson"],
  [/^Lesson moved: (?<title>.+)$/, "Lesson moved: {title}"], [/^Lesson booked: (?<when>.+)$/, "Lesson booked: {when}"], [/^(?<n>\d+) lessons booked: (?<title>.+)$/, "{n} lessons booked: {title}"], [/^Lesson cancelled: (?<title>.+)$/, "Lesson cancelled: {title}"], [/^Lesson back on: (?<title>.+)$/, "Lesson back on: {title}"],
  [/^Achievement unlocked: (?<title>.+)$/, "Achievement unlocked: {title}"], [/^New activity: (?<title>.+)$/, "New activity: {title}"], [/^(?<n>\d+) new activities$/, "{n} new activities"], [/^(?<names>.+) and (?<n>\d+) more$/, "{names} and {n} more"], [/^These can't be published yet: (?<names>.+)$/, "These can't be published yet: {names}"], [/^These have no questions yet: (?<names>.+)$/, "These have no questions yet: {names}"], [/^New material: (?<title>.+)$/, "New material: {title}"], [/^New homework: (?<title>.+)$/, "New homework: {title}"], [/^Marked: (?<title>.+)$/, "Marked: {title}"],
  [/^(?<name>.+) handed in: (?<title>.+)$/, "{name} handed in: {title}"], [/^Level up! You're now level (?<n>\d+)$/, "Level up! You're now level {n}"], [/^(?:New message|Message) from (?<name>.+)$/, "New message from {name}"], [/^(?<name>.+) joined (?<title>.+)$/, "{name} joined {title}"], [/^You've joined (?<title>.+)$/, "You've joined {title}"], [/^Exam scheduled: (?<title>.+)$/, "Exam scheduled: {title}"], [/^Due (?<n>.+): (?<title>.+)$/, "Due {n}: {title}"],
  [/^Your tutor can't move this lesson: (?<title>.+)$/, "Your tutor can't move this lesson: {title}"], [/^Feedback from your lesson: (?<title>.+)$/, "Feedback from your lesson: {title}"],
  [/^Feedback from (?<name>.+)$/, "Feedback from {name}"],
  [/^(?<name>.+) is double-booked$/, "{name} is double-booked"],
  [/^Work on: (?<title>.+)$/, "Work on: {title}"], [/^Review (?<n>\d+) mistake cards$/, "Review {n} mistake cards"], [/^Review: (?<title>.+)$/, "Review: {title}"], [/^Revise for (?<title>.+)$/, "Revise for {title}"], [/^(?<n>\d+) card is due for review$/, "{n} card is due for review"], [/^(?<n>\d+) cards are due for review$/, "{n} cards are due for review"], [/^Exam on (?<when>.+)$/, "Exam on {when}"], [/^Due (?<when>.+)$/, "Due {when}"],
];
/** "Every 2 weeks on Mon, Thu at 16:30 · until 24 Feb 2027" */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const zhDay = (s: string) => s.replace(/^(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})$/, (all, d, m, y) => MON.includes(m) ? `${y}年${MON.indexOf(m) + 1}月${d}日` : all);
const REPEAT = /^Every (?:(\d+) )?(day|week|month)s?(?: on (?:day (\d+)|([A-Z][A-Za-z, &]+?)))?(?: at (\d\d:\d\d))?(?: · until (.+))?$/;
const repeatZh = (m: RegExpExecArray) => { const [, n, unit, day, days, at, until] = m;
  const base = `每${n && n !== "1" ? `${n} ` : ""}${unit === "day" ? "天" : unit === "week" ? "周" : n ? "个月" : "月"}`;
  return `${base}${day ? ` ${day} 日` : ""}${days ? ` ${days.split(/, | & | and /).map((d) => tr(d)).join("、")}` : ""}${at ? ` ${at}` : ""}${until ? ` · 至 ${zhDay(until)}` : ""}`; };
export function srv(s: string | null | undefined): string {
  if (!s) return "";
  const whole = tr(s);
  if (whole !== s || currentLang() === "en") return whole;
  const rep = REPEAT.exec(s); if (rep) return repeatZh(rep);
  for (const [re, key] of P) { const m = re.exec(s); if (m) return tr(key, m.groups as Record<string, string>); }
  const cut = s.indexOf(": "); // "Topic: reason", where only the reason is ours
  if (cut > 0) { const rest = s.slice(cut + 2), out = srv(rest); if (out !== rest) return `${s.slice(0, cut)}：${out}`; }
  return s;
}
