// A boss level: mixed questions from one stage of the quest map. The server deals each question and keeps the score.
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Icon, Notice, PageHeader, Spinner, useToast } from "../../components/ui";
import { PetSprite } from "../../components/Pet";
import { bossOf, Stars } from "../../components/QuestMap";
import { useT } from "../../lib/i18n";
import { Fill, Mcq, Short, TrueFalse } from "./Play";

export default function Boss() { const t = useT();
  const { classId, stage } = useParams(), qc = useQueryClient(), toast = useToast();
  const maps = useQuery<any>({ queryKey: ["quest-maps"], queryFn: () => api.get("/quest-maps") });
  const [s, setS] = useState<any>(null), [q, setQ] = useState<any>(null), [v, setV] = useState<any>(undefined), [r, setR] = useState<any>(null), [err, setErr] = useState<any>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const begin = () => { setErr(null); setR(null); setV(undefined); setOver(false); setQ(null); api.post("/quest-boss/start", { class_id: classId, stage }).then((x) => { setS(x); setQ(x.question); }, setErr); };
  useEffect(begin, [classId, stage]);
  useEffect(() => { if (r) next.current?.focus({ preventScroll: true }); }, [r]);
  const pet = maps.data?.pet, foe = bossOf(pet?.breed), title = t("Boss level: {title}", { title: s?.title ?? t("Other games") });
  if (err) return <div className="mx-auto max-w-2xl space-y-4"><PageHeader back="/activities" title="Boss level" /><Notice tone="info" icon="lock" title="You can't face this boss yet" action={<Link className="btn btn-primary btn-sm" to="/activities"><Icon name="map" size={14} /> {t("Open the map")}</Link>}>{t(err.message)}</Notice></div>;
  if (!s || !q || maps.isLoading) return <Spinner label="Getting the boss ready…" />;
  const answer = async (a: any) => {
    if (busy || r) return;
    setBusy(true); setV(a);
    try {
      const x = await api.post(`/quest-boss/${s.attempt_id}/answer`, { number: s.number, answer: a }); setR(x);
      if (x.status !== "active") ["quest-maps", "activities", "dashboard", "me", "mistakes", "pet"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const go = () => { if (r.status !== "active") return setOver(true); setS({ ...s, ...r }); setQ(r.question); setV(undefined); setR(null); };
  const now = r ?? s, right = r?.feedback.correct, miss = r && !right && !r.feedback.uncounted;
  if (over) return <Won r={r} pet={pet} foe={foe} title={title} again={begin} stage={stage!} />;
  const p = { n: s.number, it: q, v, set: setV, fb: r?.feedback, check: v === undefined ? undefined : () => answer(v) };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back="/activities" title={title} />
      <section className="px-card p-4 sm:p-6">
        <div className="quest-arena">
          <div>{pet ? <PetSprite look={pet} anim={right ? "happy" : "idle"} size="6rem" /> : <span className="grid h-24 w-24 place-items-center text-butter-ink"><Icon name="shield" size={48} /></span>}
            <b className="block truncate font-display">{pet ? t("You and {name}", { name: pet.name }) : t("You")}</b>
            <span className="quest-hearts" role="img" aria-label={t("{n} hearts left", { n: now.hearts })}>{[1, 2, 3].map((k) => <span key={k} className={k <= now.hearts ? "is-on" : ""}><Icon name="heart" size={19} /></span>)}</span></div>
          <span className="self-center text-butter-ink"><Icon name="swords" size={30} /></span>
          <div className="flex flex-col items-end text-right"><PetSprite look={{ breed: foe.breed }} anim={right ? "sad" : miss ? "happy" : "idle"} size="6rem" flip />
            <b className="block max-w-full truncate font-display">{t(foe.name)}</b>
            <span className="quest-pips" role="img" aria-label={t("{n} right answers to go", { n: now.to_win - now.correct })}>{Array.from({ length: now.to_win }, (_, k) => <i key={k} className={k >= now.to_win - now.correct ? "is-off" : ""} />)}</span></div>
        </div>
        <div className="mt-5" data-tour="boss-question" key={s.number}>
          {q.kind === "mcq" ? <Mcq {...p} /> : q.kind === "truefalse" ? <TrueFalse {...p} set={answer} /> : q.kind === "fill" ? <Fill {...p} /> : <Short {...p} prompt={q.prompt} />}
        </div>
        {r && <div className="flex flex-wrap items-center justify-between gap-3">{miss ? <p className="text-sm text-muted">{t("It goes in your mistake notebook.")}</p> : <span />}<button ref={next} className="btn btn-primary" onClick={go}>{r.status === "active" ? t("Next question") : t("See result")}<Icon name="arrow" size={14} /></button></div>}
      </section>
    </div>
  );
}

function Won({ stage, r, pet, foe, title, again }: { stage: string; r: any; pet: any; foe: { name: string }; title: string; again: () => void }) { const t = useT();
  const won = r.status === "won";
  return (
    <div className="mx-auto max-w-2xl"><PageHeader back="/activities" title={title} />
      <section className="px-card p-6 text-center sm:p-8">
        {pet && <div className="flex justify-center"><PetSprite look={pet} anim={won ? "celebrating" : "idle"} size="8rem" /></div>}
        {won && <Stars n={r.hearts} size={44} className="mt-3 justify-center" />}
        <h2 className="mt-3 font-display text-2xl font-extrabold">{won ? t("You beat the boss!") : t("So close. {name} holds on.", { name: t(foe.name) })}</h2>
        <p className="mt-1">{won ? t(r.hearts === 1 ? "{n} right answers with {hearts} heart left." : "{n} right answers with {hearts} hearts left.", { n: r.correct, hearts: r.hearts }) : t("{n} of {total} right answers. Nothing is lost. Try again, or practise a stop with fewer than 3 stars first.", { n: r.correct, total: r.to_win })}</p>
        {r.reward && <div className="mt-3 flex flex-wrap justify-center gap-2"><span className="chip bg-butter-soft text-butter-ink pop-in"><Icon name="star" size={11} />{t("+{coins} coins, +{xp} XP", { coins: r.reward.coins, xp: r.reward.xp })}</span>{pet && <span className="chip bg-butter-soft text-butter-ink pop-in"><Icon name="paw" size={11} />{t("A treat for {name}", { name: pet.name })}</span>}</div>}
        <div className="mt-5 flex flex-wrap justify-center gap-2"><button className="btn btn-soft" onClick={again}><Icon name="replay" size={14} />{won ? t("Play again") : t("Try again")}</button><Link className="btn btn-primary" to="/activities" state={{ won: `boss:${stage}` }}><Icon name="map" size={14} />{t("Back to the map")}</Link></div>
      </section>
    </div>
  );
}
