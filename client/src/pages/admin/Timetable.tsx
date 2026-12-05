// Centre-wide weekly timetable with double-booking detection (teacher or room).
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtTime } from "../../lib/format";
import { COLOUR_SOFT, Icon, PageHeader, Query } from "../../components/ui";

const monday = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export default function Timetable() {
  const [start, setStart] = useState(() => monday(new Date()));
  const end = new Date(start.getTime() + 7 * 864e5);
  const q = useQuery({ queryKey: ["timetable", start.toISOString()], queryFn: () => api.get(`/timetable?from=${start.toISOString()}&to=${end.toISOString()}`) });
  const shift = (n: number) => setStart(new Date(start.getTime() + n * 7 * 864e5));
  return (
    <div className="space-y-4">
      <PageHeader icon="calendar" tone="sky" title="Timetable" sub={`${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${new Date(end.getTime() - 1).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
        actions={<><button className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="Previous week">‹</button><button className="btn btn-soft btn-sm" onClick={() => setStart(monday(new Date()))}>This week</button><button className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label="Next week">›</button></>} />
      <Query q={q}>{(d: any) => <Week d={d} start={start} />}</Query>
    </div>
  );
}

function Week({ d, start }: { d: any; start: Date }) {
  const clash = useMemo(() => { const m: Record<string, string[]> = {}; for (const c of d.conflicts) { (m[c.a] ??= []).push(c.reason); (m[c.b] ??= []).push(c.reason); } return m; }, [d]);
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 864e5));
  return (
    <>
      {d.conflicts.length > 0 && <div className="card bg-danger-soft p-3 text-sm"><p className="font-semibold">{d.conflicts.length} clash{d.conflicts.length > 1 ? "es" : ""} this week</p><ul className="list-disc pl-5">{[...new Set(d.conflicts.map((c: any) => c.reason))].map((r: any) => <li key={r}>{r}</li>)}</ul></div>}
      <div className="grid gap-2 md:grid-cols-7">
        {days.map((day) => {
          const ls = d.lessons.filter((l: any) => new Date(l.starts_at).toDateString() === day.toDateString());
          return (
            <div key={day.toISOString()} className="card min-h-[120px] p-2">
              <p className={`mb-2 text-xs font-semibold uppercase ${day.toDateString() === new Date().toDateString() ? "text-primary-ink" : "text-muted"}`}>{day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</p>
              <div className="space-y-1.5">{ls.map((l: any) => (
                <Link key={l.id} to={`/teach/lessons/${l.id}`} className={`block pxc border-2 p-1.5 text-xs ${clash[l.id] ? "border-danger" : "border-transparent"} ${COLOUR_SOFT[l.colour] ?? "bg-sunken"}`} title={clash[l.id]?.join("; ")}>
                  <b>{fmtTime(l.starts_at)}–{fmtTime(l.ends_at)}</b><span className="block truncate font-semibold">{l.class_name}</span><span className="block truncate text-muted">{l.teacher_name ?? "No teacher"}{l.room ? ` · ${l.room}` : ""}</span>
                  {clash[l.id] && <span className="flex items-center gap-1 font-semibold text-danger-ink"><Icon name="alert" size={12} />Clash</span>}
                </Link>))}
                {!ls.length && <p className="text-xs text-faint">—</p>}</div>
            </div>);
        })}
      </div>
    </>
  );
}
