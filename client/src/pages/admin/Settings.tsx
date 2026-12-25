// Centre settings: identity & sign-up, marking safety, reward values, daily missions, pets and shop.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Field, Icon, PageHeader, Query, Section, Tabs, useToast } from "../../components/ui";
import { useT } from "../../lib/i18n";

const REWARD_LABEL: Record<string, string> = { homeworkSubmit: "Hand in homework", homeworkOnTime: "On time bonus", homeworkGreat: "Great result bonus", essaySubmit: "Submit an essay", lessonAttended: "Come to a lesson", activityComplete: "Finish an activity", activityPerfect: "Perfect activity bonus", bossWin: "Beat a boss level", mistakeMastered: "Master a mistake", plannerTask: "Complete a planner task" };

export default function AdminSettings() {
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.get("/admin/settings") });
  return <Query q={q}>{(d: any) => <SettingsForm d={d} />}</Query>;
}

function SettingsForm({ d }: { d: any }) { const t = useT();
  const [s, setS] = useState<any>(structuredClone(d.settings));
  useEffect(() => setS(structuredClone(d.settings)), [d]);
  const [tab, setTab] = useState<"centre" | "marking" | "rewards" | "shop">("centre");
  const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const dirty = JSON.stringify(s) !== JSON.stringify(d.settings);
  const save = async () => { setBusy(true); try { await api.put("/admin/settings", s); toast.ok("Settings saved."); qc.invalidateQueries({ queryKey: ["admin-settings"] }); qc.invalidateQueries({ queryKey: ["public"] }); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  const upd = (k: string, patch: any) => setS({ ...s, [k]: { ...s[k], ...patch } });
  const num = (v: string) => (v === "" ? 0 : Number(v));
  return (
    <div className="space-y-4">
      <PageHeader icon="gear" tone="muted" title="Settings" actions={<><button className="btn btn-ghost" disabled={!dirty} onClick={() => setS(structuredClone(d.settings))}>{t("Discard")}</button><button className="btn btn-primary" disabled={!dirty || busy} onClick={save}>{busy ? t("Saving…") : t("Save")}</button></>} />
      <Tabs tabs={[["centre", "Centre"], ["marking", "Marking"], ["rewards", "Rewards & missions"], ["shop", "Pets & shop"]]} value={tab} onChange={setTab} />
      {tab === "centre" && <Section title="Centre" icon="school" tone="primary">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="input" value={s.centre.name} onChange={(e) => upd("centre", { name: e.target.value })} /></Field>
          <Field label="Tagline"><input className="input" value={s.centre.tagline} onChange={(e) => upd("centre", { tagline: e.target.value })} /></Field>
          <Field label="Currency"><input className="input" maxLength={5} value={s.centre.currency} onChange={(e) => upd("centre", { currency: e.target.value.toUpperCase() })} /></Field>
          <Field label="Teacher sign-up code" hint="Teachers enter this to create an account. Leave empty to close teacher sign-up."><input className="input" value={s.centre.centreCode} onChange={(e) => upd("centre", { centreCode: e.target.value })} /></Field>
        </div>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.centre.allowStudentSignup} onChange={(e) => upd("centre", { allowStudentSignup: e.target.checked })} /> {t("Students can create their own accounts")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.centre.allowTeacherSignup} onChange={(e) => upd("centre", { allowTeacherSignup: e.target.checked })} /> {t("Teachers can sign up with the centre code")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.centre.tutorsManage} onChange={(e) => upd("centre", { tutorsManage: e.target.checked })} /> {t("Tutors can add their own students and classes, and record payments")}</label>
        </div>
      </Section>}
      {tab === "marking" && <Section title="Marking safety" icon="shield" tone="sage">
        <Field label={t("Confidence needed to auto-accept a mark: {n}%", { n: Math.round(s.marking.defaultConfidenceThreshold * 100) })} hint="Below this, the answer goes to the teacher. Uncertain answers are never marked wrong automatically.">
          <input type="range" min={0.6} max={1} step={0.01} value={s.marking.defaultConfidenceThreshold} onChange={(e) => upd("marking", { defaultConfidenceThreshold: Number(e.target.value) })} className="w-full" /></Field>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.marking.fuzzySpelling} onChange={(e) => upd("marking", { fuzzySpelling: e.target.checked })} /> {t("Accept small spelling slips in word answers (flagged as “close” for the teacher)")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.marking.autoReleaseWhenNoReview} onChange={(e) => upd("marking", { autoReleaseWhenNoReview: e.target.checked })} /> {t("Release results automatically when every answer was marked confidently")}</label>
          <p className="text-xs text-muted">{t("Off by default: teachers release results. Work with anything uncertain is always held for a teacher.")}</p>
        </div>
      </Section>}
      {tab === "rewards" && <>
        <Section title="Rewards" icon="coin" tone="butter" action={<span className="text-xs text-muted">{t("Rewards are given once per piece of work.")}</span>}>
          <table className="tbl tbl-wide"><thead><tr><th>{t("For")}</th><th className="w-28">{t("XP")}</th><th className="w-28">{t("Coins")}</th><th className="w-28">{t("Threshold %")}</th></tr></thead><tbody>
            {Object.keys(REWARD_LABEL).map((k) => <tr key={k}><td>{t(REWARD_LABEL[k])}</td>
              <td><input className="input h-8" type="number" min={0} value={s.rewards[k].xp} onChange={(e) => upd("rewards", { [k]: { ...s.rewards[k], xp: num(e.target.value) } })} aria-label={`${REWARD_LABEL[k]} XP`} /></td>
              <td><input className="input h-8" type="number" min={0} value={s.rewards[k].coins} onChange={(e) => upd("rewards", { [k]: { ...s.rewards[k], coins: num(e.target.value) } })} aria-label={`${REWARD_LABEL[k]} coins`} /></td>
              <td>{"threshold" in s.rewards[k] && <input className="input h-8" type="number" min={0} max={100} value={s.rewards[k].threshold} onChange={(e) => upd("rewards", { [k]: { ...s.rewards[k], threshold: num(e.target.value) } })} aria-label={t("Threshold")} />}</td></tr>)}
          </tbody></table>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Activity rewards per day" hint="Stops farming coins by replaying."><input className="input" type="number" min={0} max={50} value={s.rewards.dailyActivityCap} onChange={(e) => upd("rewards", { dailyActivityCap: num(e.target.value) })} /></Field>
            <Field label="Minimum seconds per activity" hint="Faster attempts earn nothing — no rewards for rushing."><input className="input" type="number" min={0} max={600} value={s.rewards.minActivitySeconds} onChange={(e) => upd("rewards", { minActivitySeconds: num(e.target.value) })} /></Field>
          </div>
        </Section>
        <Section title="Daily missions" icon="flag" tone="pink">
          <table className="tbl tbl-wide"><thead><tr><th>{t("Mission")}</th><th>{t("Type")}</th><th className="w-20">{t("Target")}</th><th className="w-20">{t("XP")}</th><th className="w-20">{t("Coins")}</th><th /></tr></thead><tbody>
            {s.missions.map((m: any, i: number) => {
              const set = (p: any) => setS({ ...s, missions: s.missions.map((x: any, j: number) => (j === i ? { ...x, ...p } : x)) });
              return <tr key={i}><td><input className="input h-8" value={m.label} onChange={(e) => set({ label: e.target.value })} aria-label={t("Label")} /></td>
                <td><select className="input h-8" value={m.code} onChange={(e) => set({ code: e.target.value })}>{["activity", "homework", "review", "care", "planner"].map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></td>
                {(["target", "xp", "coins"] as const).map((k) => <td key={k}><input className="input h-8" type="number" min={k === "target" ? 1 : 0} value={m[k]} onChange={(e) => set({ [k]: num(e.target.value) })} aria-label={k} /></td>)}
                <td><button className="btn btn-ghost btn-sm text-danger" onClick={() => setS({ ...s, missions: s.missions.filter((_: any, j: number) => j !== i) })} aria-label={t("Remove mission")}><Icon name="close" size={12} /></button></td></tr>;
            })}
          </tbody></table>
          {s.missions.length < 6 && <button className="btn btn-soft btn-sm mt-2" onClick={() => setS({ ...s, missions: [...s.missions, { code: "planner", label: "Tick off a planner task", target: 1, xp: 5, coins: 5 }] })}>{t("+ Mission")}</button>}
        </Section>
      </>}
      {tab === "shop" && <>
        <Section title="Pets" icon="paw" tone="peach">
          <fieldset className="mb-4 grid gap-3 sm:grid-cols-2"><legend className="label">{t("What happens when a pet isn't fed")}</legend>
            {([["full", "Real stakes", "Pets get hungry, then poorly, then need the clinic. Three good days bring them home."], ["gentle", "Gentle", "Pets get hungry but never fall ill."]] as const).map(([k, l, b]) => <label key={k} className={`flex cursor-pointer gap-3 rounded-2xl border p-4 ${s.pets.care === k ? "border-primary bg-primary-soft" : "border-line"}`}><input type="radio" name="care" checked={s.pets.care === k} onChange={() => upd("pets", { care: k })} /><span><b className="block">{t(l)}</b><span className="text-sm text-muted">{t(b)}</span></span></label>)}
          </fieldset>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.pets.allowBreedSwitch} onChange={(e) => upd("pets", { allowBreedSwitch: e.target.checked })} /> {t("Students can change their pet's look (a cat stays a cat, a dog stays a dog)")}</label>
        </Section>
        <Section title="Shop items" icon="bag" tone="butter">
          <table className="tbl tbl-wide"><thead><tr><th>{t("Item")}</th><th>{t("Category")}</th><th>{t("Level")}</th><th className="w-28">{t("Price")}</th><th>{t("On sale")}</th></tr></thead><tbody>
            {d.catalog.filter((i: any) => i.price !== null).map((i: any) => {
              const off = s.shop.disabled.includes(i.code); const price = s.shop.priceOverrides[i.code] ?? i.price;
              return <tr key={i.code}><td>{t(i.name)}</td><td className="text-sm capitalize">{t(i.category)}</td><td>{i.level}</td>
                <td><input className="input h-8" type="number" min={0} value={price} onChange={(e) => upd("shop", { priceOverrides: { ...s.shop.priceOverrides, [i.code]: num(e.target.value) } })} aria-label={`${i.name} price`} /></td>
                <td><input type="checkbox" checked={!off} onChange={(e) => upd("shop", { disabled: e.target.checked ? s.shop.disabled.filter((c: string) => c !== i.code) : [...s.shop.disabled, i.code] })} aria-label={`${i.name} on sale`} /></td></tr>;
            })}
          </tbody></table>
          <p className="mt-2 text-xs text-muted">{t("Items students already own stay theirs if you take them off sale.")}</p>
        </Section>
      </>}
    </div>
  );
}
