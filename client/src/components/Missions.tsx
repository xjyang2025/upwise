// Today's missions: small daily goals that earn XP and coins once claimed. Shown on the Learning journey page.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { tr, useT } from "../lib/i18n";
import { Chip, Icon, ProgressBar, Query, useToast } from "./ui";

export function Missions() { const t = useT();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  const qc = useQueryClient(); const toast = useToast();
  const claim = async (m: any) => {
    try { await api.post(`/missions/${m.code}/claim`); toast.ok(tr("Mission complete! +{xp} XP, +{coins} coins", { xp: m.xp, coins: m.coins })); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["me"] }); qc.invalidateQueries({ queryKey: ["journey"] }); }
    catch (e) { toast.err(e); }
  };
  return <Query q={q}>{(d: any) => (
    <ul className="space-y-2">{d.missions.map((m: any) => (
      <li key={m.code} className={`rounded-2xl p-2.5 ${m.done && !m.claimed ? "bg-sage-soft" : "bg-sunken"}`}>
        <div className="flex items-start justify-between gap-2 text-sm">
          <span className={`flex items-start gap-2 font-medium ${m.claimed ? "line-through text-muted" : ""}`}>
            <span className={`mt-0.5 grid h-[1.125rem] w-[1.125rem] shrink-0 place-items-center rounded-md ${m.done ? "bg-success text-primary-on" : "bg-surface"}`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}>{m.done && <Icon name="check" size={10} />}</span>
            {t(m.label)}
          </span>
          <Chip tone="butter">+{m.xp} {t("XP")}</Chip>
        </div>
        <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><ProgressBar value={Math.min(m.progress, m.target)} max={m.target} tone="success" /></div>
          {m.done && !m.claimed ? <button className="btn btn-success btn-sm" onClick={() => claim(m)}>{t("Claim")}</button> : <span className="text-xs font-semibold text-muted">{m.claimed ? t("Claimed") : `${Math.min(m.progress, m.target)}/${m.target}`}</span>}</div>
      </li>))}</ul>
  )}</Query>;
}
