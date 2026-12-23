// How a class is learning: marks over time, topics to reteach, attendance, and each student's direction.
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Avatar, Empty, PageHeader, Query, Section, Stat } from "../../components/ui";
import { BarRows, Change, Columns, Sparkline, TrendChart } from "../../components/Charts";
import { Flow, Wide } from "../../components/Flow";

export default function Insights() { const t = useT();
  const [sp, setSp] = useSearchParams();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<any[]>("/classes") });
  const id = sp.get("class") ?? [...(classes.data ?? [])].sort((a, b) => b.students - a.students)[0]?.id;
  const q = useQuery({ queryKey: ["analytics", id], queryFn: () => api.get<any>(`/teach/analytics/${id}`), enabled: !!id });
  if (classes.data && !classes.data.length) return <><PageHeader title="Insights" /><Empty title="No classes yet" icon="chart">{t("Once you have a class with marked work, its progress shows here.")}</Empty></>;
  return (
    <div className="space-y-5">
      <PageHeader title="Insights" sub="From released marks, registers and practice." actions={<select className="input w-auto min-w-[14rem] max-w-full truncate" aria-label={t("Class")} value={id ?? ""} onChange={(e) => setSp({ class: e.target.value }, { replace: true })}>{(classes.data ?? []).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>} />
      <Query q={q}>{(d) => {
        const marked = d.assignments.filter((a: any) => a.average !== null), weak = [...d.topics].filter((x: any) => x.mastery !== null && x.mastery < 70).sort((a: any, b: any) => a.mastery - b.mastery);
        const falling = d.students.filter((s: any) => s.change !== null && s.change <= -8);
        const facts: [string, number | null, string][] = [["Class average", d.summary.average, "from released marks"], ["Attendance", d.summary.attendance, "of lessons so far"], ["Homework handed in", d.summary.handed_in, d.on_time.total ? t("{n} of {total} on time", { n: d.on_time.on_time, total: d.on_time.total }) : ""]];
        return <>
          <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">{facts.map(([l, v, n], i) => <Stat key={l} label={l} value={v === null ? "–" : `${v}%`} sub={n} icon={["chart", "users", "inbox"][i]} tone={["sage", "butter", "peach"][i]} />)}</div>
          {(weak.length > 0 || falling.length > 0) && <div className="rounded-2xl bg-butter-soft px-5 py-4 text-[0.9375rem]"><h2 className="h3">{t("What to look at first")}</h2><ul className="mt-1.5 list-disc space-y-1 pl-5">{weak[0] && <li>{t("{topic} is the weakest topic, at {n}%.", { topic: weak[0].title, n: weak[0].mastery })}{weak[0].catchup > 0 && ` ${t(weak[0].catchup === 1 ? "1 student needs to catch up." : "{n} students need to catch up.", { n: weak[0].catchup })}`}</li>}{falling.length > 0 && <li>{t("Marks are slipping for {names}.", { names: falling.map((s: any) => s.name).join(", ") })}</li>}</ul></div>}
          <Flow>
            <Wide><Section icon="trend" tone="sage" title="Average mark by assignment">{marked.length ? <TrendChart label={t("Average mark by assignment")} points={marked.map((a: any) => ({ label: a.title, value: a.average, note: fmtDate(a.due_at), detail: t("{n} of {total} handed in", { n: a.handed_in, total: a.expected }) }))} /> : <Empty compact title="No released marks yet" icon="chart" />}</Section></Wide>
            <Section icon="users" tone="butter" title="Attendance by lesson">{d.lessons.length ? <Columns label={t("Attendance by lesson")} max={100} unit="%" height={190} items={d.lessons.slice(-14).map((l: any) => ({ label: fmtDate(l.starts_at), value: l.rate ?? 0, title: `${l.title} · ${fmtDate(l.starts_at)} · ${l.rate}%` }))} /> : <Empty compact title="No registers taken yet" icon="users" />}</Section>
            <Wide always><Section icon="users" tone="sky" title="Students"><table className="tbl lg:[&_td]:px-1.5 lg:[&_th]:whitespace-normal lg:[&_th]:px-1.5"><thead><tr><th className="!pl-0">{t("Student")}</th><th className="text-right">{t("Average")}</th><th>{t("Marks over time")}</th><th>{t("Change")}</th><th className="text-right">{t("Attendance")}</th><th className="text-right">{t("Missing work")}</th><th className="!pr-0 text-right">{t("Practice")}</th></tr></thead><tbody>{d.students.map((s: any) => <tr key={s.id}>
            <td className="!pl-0"><Link to={`/teach/students/${s.id}`} className="flex items-center gap-3 font-semibold hover:underline"><Avatar name={s.name} size={34} />{s.name}</Link></td><td className="num text-right">{s.average === null ? "–" : `${s.average}%`}</td><td><Sparkline values={s.scores} /></td><td><Change v={s.change} /></td><td className="num text-right">{s.attendance === null ? "–" : `${s.attendance}%`}</td><td className={`num text-right ${s.missing ? "text-danger-ink" : ""}`}>{s.missing}</td><td className="num !pr-0 text-right">{s.practice}</td></tr>)}</tbody></table></Section></Wide>
            <Section icon="book" tone="lilac" title="Topics" sub="Average of marked work and practice">{d.topics.length ? <BarRows rows={d.topics.map((x: any) => ({ id: x.id, label: x.title, value: x.mastery, tone: x.mastery !== null && x.mastery < 60 ? "danger" : x.mastery !== null && x.mastery < 70 ? "warn" : "primary", note: x.catchup ? t(x.catchup === 1 ? "1 student needs to catch up." : "{n} students need to catch up.", { n: x.catchup }) : undefined }))} /> : <Empty compact title="No topics yet" icon="book" />}</Section>
            <Section icon="inbox" tone="peach" title="Homework handed in">{d.assignments.length ? <BarRows rows={d.assignments.slice(-5).reverse().map((a: any) => ({ id: a.id, label: <Link to={`/teach/assignments/${a.id}`} className="hover:underline">{a.title}</Link>, value: a.expected ? Math.round((a.handed_in / a.expected) * 100) : null, note: `${t("{n} of {total} handed in", { n: a.handed_in, total: a.expected })}${a.late ? ` · ${t("{n} late", { n: a.late })}` : ""}` }))} /> : <Empty compact title="No homework set yet" icon="note" />}</Section>
          </Flow>
        </>; }}</Query>
    </div>
  );
}
