// Student dashboard: only what matters today — homework that's due, upcoming classes, new marks and notices.
// Practice, the pet and daily missions have their own pages (missions live on the Learning journey).
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dueLabel, fmtDate, fmtDateTime, fmtTime, pct, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, PageHeader, Query, TILE, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

export default function StudentHome() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  return (
    <Query q={q}>{(d: any) => {
      const first = user?.name.split(" ")[0] ?? "";
      const todo = d.due.filter((a: any) => !a.submitted);
      const next = d.next_lessons[0];
      const summary = [
        todo.length ? t(todo.length === 1 ? "{n} piece of homework to do" : "{n} pieces of homework to do", { n: todo.length }) : t("No homework to do"),
        next ? t("next class {when}", { when: fmtDateTime(next.starts_at) }) : null,
      ].filter(Boolean).join(" · ");
      return (
        <div className="fit flex flex-col gap-4">
          <div className="shrink-0" data-tour="home-hero">
            <PageHeader icon="home" tone="primary" eyebrow={greeting()} title={t("Hi, {name}!", { name: first })} sub={summary}
              actions={todo[0] && <Link to={`/homework/${todo[0].id}`} className="btn btn-primary"><Icon name="play" size={14} />{t("Continue:")} {todo[0].title.length > 28 ? todo[0].title.slice(0, 27) + "…" : todo[0].title}</Link>} />
            {d.catchup?.length > 0 && (
              <Link to="/journey" className="-mt-2 flex items-center gap-2 rounded-2xl bg-warn-soft px-3 py-2 text-sm font-medium text-warn-ink" style={{ border: "1.5px solid rgb(var(--warn) / .45)" }}>
                <Icon name="alert" size={14} /><span className="min-w-0 flex-1 truncate">{t(d.catchup.length === 1 ? "1 topic to catch up on: {names}" : "{n} topics to catch up on: {names}", { n: d.catchup.length, names: d.catchup.map((c: any) => c.title).join(", ") })}</span><Icon name="arrow" size={12} />
              </Link>
            )}
          </div>

          {/* One row of four panels: phones read them in order (homework, classes, marks, notices); laptops show two by two. */}
          <div className="row row-fill row-stretch g-4">
            <div className="col-lg-7"><Window tour="home-due" title="Homework" icon="note" bar="peach-soft" fill bodyClass="p-3" actions={<Link to="/homework" className="btn-quiet !py-0.5 text-xs">{t("All homework")}</Link>}>
                {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" compact /> : (
                  <ul className="space-y-2">{d.due.map((a: any) => (
                    <li key={a.id}><Link to={`/homework/${a.id}`} className="row-item">
                      <IconTile name={a.kind === "essay" ? "pencil" : a.kind === "offline" ? "file" : "note"} tone={TILE[a.colour] ?? "primary"} size={36} />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.title}</span><span className="block truncate text-xs text-muted">{a.course_name} · {a.kind === "essay" ? t("Writing") : a.kind === "offline" ? t("On paper") : t("Online")}</span></span>
                      {a.submitted ? <Chip tone="success">{t("Handed in")}</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}
                    </Link></li>))}</ul>
                )}
              </Window></div>
            <div className="col-lg-5"><Window tour="home-classes" title="Upcoming classes" icon="calendar" bar="sky-soft" fill bodyClass="p-3" actions={<Link to="/calendar" className="btn-quiet !py-0.5 text-xs">{t("Calendar")}</Link>}>
                {d.next_lessons.length === 0 ? <Empty compact title="No upcoming lessons" icon="calendar" /> : <ul className="space-y-1.5">{d.next_lessons.map((l: any) => (
                  <li key={l.id} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-sunken">
                    <span className={`grid w-12 shrink-0 place-items-center rounded-xl py-1 text-white ${COLOUR_BG[l.colour] ?? "bg-primary"}`}><span className="font-pixel text-[0.9375rem] leading-none">{fmtTime(l.starts_at)}</span></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{l.class_name ?? l.title}</span><span className="block truncate text-xs text-muted">{fmtDate(l.starts_at)}{l.room ? ` · ${l.room}` : ""}{l.class_name && l.title ? ` · ${l.title}` : ""}</span></span>
                    {l.link_url && <a className="btn btn-soft btn-sm btn-icon" href={l.link_url} target="_blank" rel="noopener noreferrer" aria-label={t("Join link")} title={t("Join link")}><Icon name="link" size={13} /></a>}
                  </li>))}</ul>}
              </Window></div>
            <div className="col-lg-7"><Window title="New marks" icon="chart" bar="sage-soft" fill bodyClass="p-3" actions={<Link to="/grades" className="btn-quiet !py-0.5 text-xs">{t("All grades")}</Link>}>
                {d.grades.length === 0 ? <p className="text-sm text-muted">{t("No marked work returned yet.")}</p> : <ul className="space-y-1.5">{d.grades.map((g: any) => (
                  <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="row-item justify-between !py-2"><span className="min-w-0"><span className="block truncate text-sm font-semibold">{g.title}</span><span className="text-xs text-muted">{relTime(g.released_at)}</span></span><span className="font-pixel text-xl text-primary-ink">{pct(g.score, g.max_score)}%</span></Link></li>))}</ul>}
              </Window></div>
            <div className="col-lg-5"><Window title="Announcements" icon="pin" bar="pink-soft" fill bodyClass="p-3" actions={<Link to="/announcements" className="btn-quiet !py-0.5 text-xs">{t("See all")}</Link>}>
                {!d.announcements?.length ? <p className="text-sm text-muted">{t("No announcements right now.")}</p> : <ul className="space-y-2">{d.announcements.slice(0, 3).map((a: any) => (
                  <li key={a.id} className="rounded-xl bg-butter-soft/60 px-3 py-2"><div className="flex items-center gap-1.5 text-sm font-semibold">{!!a.pinned && <span className="text-pink-ink" title={t("Pinned")}><Icon name="pin" size={12} /></span>}<span className="truncate">{a.title}</span></div><p className="line-clamp-2 text-xs text-muted">{a.body}</p></li>))}</ul>}
              </Window></div>
          </div>
        </div>
      );
    }}</Query>
  );
}
