// Choose a course's topic while making something, or name a new one on the spot.
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useT } from "../lib/i18n";
import { Field } from "./ui";

export interface TopicChoice { /** A topic's id, "" for none, or "new" to make one called `name`. */ id: string; name: string }
/** The id to save. Makes the new topic first when one was typed. */
export const topicId = async (course: string, v: TopicChoice): Promise<string | null> => (v.id === "new" ? (await api.post(`/courses/${course}/topics`, { title: v.name.trim() })).id : v.id || null);

export function TopicField({ course, value, onChange, hint }: { course: string; value: TopicChoice; onChange: (v: TopicChoice) => void; hint?: string }) { const t = useT();
  const courses = useQuery<any[]>({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  const topics: any[] = courses.data?.find((c) => c.id === course)?.topics ?? [];
  return <div className={value.id === "new" ? "grid gap-3 sm:grid-cols-2" : ""}>
    <Field label="Topic" hint={hint}><select className="input" disabled={!course} value={value.id} onChange={(e) => onChange({ id: e.target.value, name: "" })}>
      <option value="">{t("No topic")}</option>{topics.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}<option value="new">{t("New topic…")}</option></select></Field>
    {value.id === "new" && <Field label="Name of the new topic"><input className="input" autoFocus maxLength={160} value={value.name} onChange={(e) => onChange({ id: "new", name: e.target.value })} /></Field>}
  </div>;
}
