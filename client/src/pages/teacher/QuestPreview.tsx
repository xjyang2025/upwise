// The quest map as a student sees it, for the tutor. It reads the same data as the student's own page and saves nothing.
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Empty, Icon, PageHeader, Query, Window } from "../../components/ui";
import { QuestMap, WeekStops, type Maps } from "../student/Activities";
import { useT } from "../../lib/i18n";

export default function TQuestPreview() { const t = useT();
  const [sp, setSp] = useSearchParams(), id = sp.get("class"), as = sp.get("as") ?? "";
  const put = (x: Record<string, string | null>) => { const n = new URLSearchParams(sp); Object.entries(x).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  const tutor = useQuery<any>({ queryKey: ["quest-map", id], queryFn: () => api.get(`/classes/${id}/quest-map`), enabled: !!id });
  const q = useQuery<Maps>({ queryKey: ["quest-map", id, "preview", as], queryFn: () => api.get(`/classes/${id}/quest-map/preview${as ? `?student_id=${as}` : ""}`), enabled: !!id });
  const back = `/teach/quest-map${id ? `?class=${id}${sp.get("stage") ? `&stage=${sp.get("stage")}` : ""}` : ""}`, people: any[] = tutor.data?.students ?? [], who = people.find((p) => p.id === as);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back={back} title="Quest map preview" sub={tutor.data && (tutor.data.course_name === tutor.data.class_name ? tutor.data.class_name : `${tutor.data.course_name} · ${tutor.data.class_name}`)}
        actions={<label className="flex items-center gap-2 font-semibold">{t("View as")}<select className="input w-auto max-w-[16rem] truncate" value={as} onChange={(e) => put({ as: e.target.value || null, map: null, stage: null })}><option value="">{t("A new student")}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>} />
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-info-soft px-4 py-3" role="note"><Icon name="eye" size={17} /><span className="min-w-0 flex-1"><b>{t("Student preview.")}</b> {who ? t("This is what {name} sees now. Nothing you do here is saved.", { name: who.name }) : t("This is what someone who has just joined sees. Nothing you do here is saved.")}</span></div>
      <Query q={q}>{(d) => d.maps.some((m) => m.stages.some((s) => s.stops.length || s.hidden.length)) ? <><WeekStops d={d} preview={sp.toString()} /><QuestMap key={as} d={d} sp={sp} put={put} preview={sp.toString()} /></>
        : <Window title="Quest map" icon="map" bar="lilac-soft"><Empty title="No stops yet" icon="puzzle" action={<Link className="btn btn-primary" to={back}>{t("Back to the map")}</Link>}>{t("Publish a game to this class and it becomes the first stop.")}</Empty></Window>}</Query>
    </div>
  );
}
