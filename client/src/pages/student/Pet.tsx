// Pet home (care, wardrobe, room), shop, and first-time adoption.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Chip, Coin, Cols, Empty, Field, Icon, IconTile, Logo, Modal, ProgressBar, Query, Tabs, useToast } from "../../components/ui";
import { Art, EVENT_ANIM, ItemThumb, MOOD_ANIM, PetSprite, RoomStage, roomOf, type PetAnim } from "../../components/Pet";
import { fmtDate } from "../../lib/format";
import { useT } from "../../lib/i18n";

const LOOKS: Record<string, string> = { cat_tabby: "Orange tabby", cat_tuxedo: "Tuxedo", cat_calico: "Calico", cat_siamese: "Siamese", cat_grey: "Grey tabby", dog_golden: "Golden retriever", dog_corgi: "Corgi", dog_dalmatian: "Dalmatian", dog_collie: "Border collie", dog_frenchie: "French bulldog" };
const speciesOf = (b: string) => b.split("_")[0];
const PERSONALITY: Record<string, string> = { cheerful: "Always happy to see you", curious: "Loves new things to learn", calm: "Patient and gentle", playful: "Full of energy", brave: "Never gives up" };
const ROOM_SLOT_LABEL: Record<string, string> = { bed: "Bed", bedside: "Bedside", storage: "Storage", seat: "Seat", rug: "Rug", wall: "Wall", shelf: "Shelf", plant: "Plant", floor: "Pet corner", kitchen: "Kitchen style", fridge: "Fridge", cooker: "Cooker", sink: "Sink", cabinet: "Cabinet", table: "Table", tabletop: "On the table", mat: "Mat", rack: "Rack", kwall: "Kitchen wall", hanging: "Hanging plant" };

function useShop(enabled = true) { return useQuery({ queryKey: ["shop"], queryFn: () => api.get("/shop"), enabled }); }

/** Plays a one-off event animation, then settles back into the mood animation; idles between walk/sit occasionally. */
function useAnim(pet: any) {
  const ill = pet?.stage === "critical" || pet?.stage === "poorly";
  const base: PetAnim = pet?.asleep || pet?.paused || pet?.stage === "critical" ? "sleeping" : MOOD_ANIM[pet?.mood] ?? "idle";
  const [anim, setAnim] = useState<PetAnim>(base);
  const [flip, setFlip] = useState(false);
  const timer = useRef<number>();
  useEffect(() => { setAnim(base); }, [base]);
  useEffect(() => {
    if (pet?.asleep || ill || pet?.paused) return;
    const id = window.setInterval(() => {
      setAnim((a) => (a !== base && !["walking", "sitting", "idle", "happy"].includes(a) ? a : (["walking", "sitting", base, base] as PetAnim[])[Math.floor(Math.random() * 4)]));
      setFlip((f) => (Math.random() < 0.4 ? !f : f));
    }, 6000);
    return () => window.clearInterval(id);
  }, [base, pet?.asleep, ill, pet?.paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const play = (a: PetAnim, ms = 2600) => { window.clearTimeout(timer.current); setAnim(a); timer.current = window.setTimeout(() => setAnim(base), ms); };
  return { anim, play, flip };
}

export function PetHome() { const t = useT();
  const q = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user } = useAuth();
  const [tab, setTab] = useState<"care" | "wardrobe" | "room">("care");
  return (
    <Query q={q}>{(d: any) => d.pet ? <PetInner d={d} tab={tab} setTab={setTab} night={!!user?.prefs.night} /> : <Empty title="No pet yet" action={<Link className="btn btn-primary" to="/adopt">{t("Adopt a pet")}</Link>} />}</Query>
  );
}

const TILE_BTN = (on: boolean) => `group relative flex flex-col items-center gap-1 rounded-2xl p-2 text-center transition ${on ? "bg-primary-soft is-sel" : "bg-sunken hover:-translate-y-0.5 hover:bg-primary-soft/50"}`;

function PetInner({ d, tab, setTab, night }: { d: any; tab: "care" | "wardrobe" | "room"; setTab: (toast: any) => void; night: boolean }) { const t = useT();
  const p = d.pet; const qc = useQueryClient(); const toast = useToast();
  const { anim, play, flip } = useAnim(p);
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [slot, setSlot] = useState<string>("floor"); const [room, setRoomView] = useState<"bedroom" | "kitchen">("bedroom");
  const shop = useShop();
  const items = useMemo(() => new Map<string, any>((shop.data?.items ?? []).map((i: any) => [i.code, i])), [shop.data]);
  const inv = d.inventory as { item_code: string; qty: number }[];
  const owned = (cat: string) => inv.map((i) => ({ ...i, item: items.get(i.item_code) })).filter((i) => i.item?.category === cat);
  const [help, setHelp] = useState(false); const [ask, setAsk] = useState(false);
  const [renaming, setRenaming] = useState(false); const [name, setName] = useState(p.name);
  const [petRoom, setPetRoom] = useState<"bedroom" | "kitchen">("bedroom"); const walk = useRef<number>();
  /** Meals and water are in the kitchen; everything else happens in the bedroom. */
  const goTo = (r: "bedroom" | "kitchen", ms = 0) => { window.clearTimeout(walk.current); setPetRoom(r); setRoomView(r); if (ms) walk.current = window.setTimeout(() => { setPetRoom("bedroom"); setRoomView("bedroom"); }, ms); };
  const pickSlot = (x: string) => { setSlot(x); setRoomView(roomOf(x)); };
  const refresh = () => { qc.invalidateQueries({ queryKey: ["pet"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["shop"] }); };
  const care = async (action: string, item_code?: string) => {
    setBusy(true);
    try {
      const r = await api.post("/pet/care", { action, item_code });
      goTo(["feed", "bowl", "water"].includes(action) ? "kitchen" : "bedroom", ["feed", "bowl", "water"].includes(action) ? 4200 : 0);
      play(EVENT_ANIM[r.event] ?? "happy", action === "sleep" ? 1500 : 2600);
      if (r.home) toast.ok(t("{name} is home from the clinic. Well done!", { name: p.name }));
      if (r.reward) toast.ok(t("{n} days in a row! +{coins} coins and {food} meals", { n: r.streak, coins: r.reward.coins, food: r.reward.food }));
      setBubble(r.bond_gained ? `+${r.bond_gained} bond` : action === "sleep" ? "Zzz…" : "heart");
      window.setTimeout(() => setBubble(null), 1800);
      qc.setQueryData(["pet"], { ...d, pet: r.pet });
      refresh();
    } catch (e) { toast.err(e); play("sad", 1500); } finally { setBusy(false); }
  };
  const equip = async (s: string, code: string | null) => { try { await api.post("/pet/equip", { slot: s, item_code: code }); play("happy"); refresh(); } catch (e) { toast.err(e); } };
  const setRoom = async (s: string, code: string | null) => {
    const prev = d.room;
    qc.setQueryData(["pet"], { ...d, room: { ...d.room, [s]: code } }); // move it straight away; the server confirms
    try { const r = await api.put("/room", { layout: { ...prev, [s]: code } }); qc.setQueryData(["pet"], (x: any) => ({ ...x, room: r.room })); refresh(); }
    catch (e) { qc.setQueryData(["pet"], (x: any) => ({ ...x, room: prev })); toast.err(e); }
  };
  const rename = async () => { try { await api.patch("/pet", { name }); setRenaming(false); refresh(); toast.ok("Name updated."); } catch (e) { toast.err(e); } };
  const changeBreed = async (breed: string) => { try { await api.patch("/pet", { breed }); play("happy"); refresh(); } catch (e) { toast.err(e); } };
  const optionsFor = (s: string) => {
    const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && (it.room_slot === s));
    return Array.from(new Map(opts.map((o: any) => [o.code, o])).values()) as any[];
  };
  const isNight = night || !!p.asleep, ill = p.stage === "critical" || p.stage === "poorly";
  const foods = owned("food"), S = STAGE[p.stage as keyof typeof STAGE] ?? STAGE.well;
  const eat = () => (foods[0] ? care("feed", foods[0].item_code) : care("bowl"));
  const pause = async (days: number) => { try { await api.post(days ? "/pet/pause" : "/pet/resume", days ? { days } : {}); toast.ok(days ? t("{name} is on a break. Nothing changes until you're back.", { name: p.name }) : t("{name} is happy to see you!", { name: p.name })); setAsk(false); refresh(); } catch (e) { toast.err(e); } };
  const vars = { name: p.name };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3" data-tour="page-header">
        <div className="min-w-0">
          {renaming ? (
            <div className="flex max-w-sm gap-2"><input className="input" aria-label={t("Pet name")} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} autoFocus /><button className="btn btn-primary btn-sm" onClick={rename} disabled={!name.trim()}>{t("Save")}</button><button className="btn btn-ghost btn-sm" onClick={() => setRenaming(false)}>{t("Cancel")}</button></div>
          ) : <h1 className="h1 flex items-center gap-1.5">{p.name}<button className="btn btn-ghost btn-sm btn-icon" onClick={() => setRenaming(true)} aria-label={t("Rename")} title={t("Rename")}><Icon name="pencil" size={13} /></button></h1>}
          <p className="text-muted">{LOOKS[p.breed] ? `${t(LOOKS[p.breed])} · ` : ""}{t(p.personality)} · {t("Bond level {n}", { n: p.bond_level })}</p>
        </div>
        <div className="flex gap-2"><button className="btn btn-ghost" onClick={() => setHelp(true)}><Icon name="help" size={15} />{t("How care works")}</button><Link to="/pet/shop" className="btn btn-soft" data-tour="pet-shop-link"><Icon name="bag" size={15} />{t("Shop")}<span className="num inline-flex items-center gap-1"><Coin size={14} />{d.stats.coins}</span></Link></div>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4" data-tour="pet-stage">
          <div className={`relative mx-auto w-full overflow-hidden rounded-[1.25rem] border border-line shadow-soft lg:max-w-[calc((100dvh-15rem)*760/462)] care-room care-${p.paused ? "paused" : p.stage}`}>
            <RoomStage layout={d.room} items={items} night={isNight} petRoom={petRoom} view={room} edit={tab === "room"} selected={tab === "room" ? slot : null} onPick={pickSlot} label={t("{name}'s home", vars)}
              pet={
                <button type="button" className="care-pet relative block w-full" disabled={p.paused} onClick={() => !busy && care(p.asleep ? "wake" : "pet")} aria-label={p.asleep ? t("Wake {name}", vars) : t("Pat {name}", vars)} title={p.asleep ? t("Wake up") : t("Pat")}>
                  <PetSprite look={p} anim={anim} size="100%" label={`${p.name}: ${t(S.word)}`} flip={flip} />
                  {p.stage === "critical" && !p.paused && <ClinicCare />}
                  {bubble && <span className="anim-pop absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border border-edge bg-surface px-2.5 py-1 font-display text-base font-extrabold">{bubble === "heart" ? <span className="text-pink-ink"><Icon name="heart" size={16} label="love" /></span> : bubble}</span>}
                </button>
              } />
            <span className={`absolute left-3 top-3 z-10 chip !text-sm shadow-soft ${S.chip}`}><Icon name={p.paused ? "pause" : S.icon} size={14} />{t(p.paused ? "On a break" : p.asleep && !ill ? "Asleep" : S.word)}</span>
            <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 gap-1 rounded-xl bg-surface/90 p-1 shadow-soft sm:hidden">{(["bedroom", "kitchen"] as const).map((x) => <button key={x} type="button" aria-pressed={room === x} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${room === x ? "bg-primary text-primary-on" : "text-muted"}`} onClick={() => setRoomView(x)}>{t(x === "bedroom" ? "Bedroom" : "Kitchen")}</button>)}</div>
          </div>
          <section aria-live="polite" className={`flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl px-5 py-4 ${p.paused ? "bg-info-soft" : S.box}`}>
            <div className="min-w-[15rem] flex-1"><h2 className="font-display text-lg font-extrabold">{t(p.paused ? "{name} is on a break" : p.stage === "hungry" ? "{name} is hungry" : p.stage === "poorly" ? "{name} feels poorly" : p.stage === "critical" ? "{name} is in the clinic" : p.fed_today ? "{name} has eaten today" : "{name} is ready for today's meal", vars)}</h2>
              <p>{p.paused ? t("Everything waits until {when}. Come back any time.", { when: fmtDate(p.paused_until) }) : p.stage === "critical" ? t("Three good days bring {name} home: a meal and a little learning each day. Nothing you've earned is lost.", vars) : p.stage === "poorly" ? t("A few days without enough food have caught up. Keep {name} full and health comes back by itself.", vars) : p.stage === "hungry" ? t("A meal now stops {name} from getting unwell.", vars) : p.fed_today ? t("Full for about {n} more hours.", { n: p.hours_left }) : t("Dinner is due within about {n} hours.", { n: Math.max(1, p.hours_left) })}</p></div>
            {p.paused ? <button className="btn btn-primary" onClick={() => pause(0)}>{t("End the break")}</button> : p.asleep ? <button className="btn btn-primary" disabled={busy} onClick={() => care("wake")}><Icon name="sun" size={15} />{t("Wake up")}</button> : (foods.length > 0 || p.free_bowl) && p.hunger < 95 ? <button className="btn btn-primary btn-lg" disabled={busy} onClick={eat}>{foods[0] ? <ItemThumb item={foods[0].item} size={24} /> : <Icon name="gift" size={16} />}{t(foods[0] ? "Feed {name}" : "Give the free bowl", vars)}</button> : p.hunger < 95 && <Link to="/homework" className="btn btn-primary">{t("Earn food by learning")}</Link>}
          </section>
          {p.recovery && !p.paused && <section className="card p-5"><h2 className="h2">{t("Getting better")}</h2><ol className="mt-3 grid grid-cols-3 gap-2">{Array.from({ length: p.recovery.of }, (_, k) => { const on = k < p.recovery.done; return <li key={k} className={`rounded-xl p-3 text-center ${on ? "bg-success-soft text-success-ink" : "bg-sunken text-muted"}`}><Icon name={on ? "check" : "heart"} size={18} /><span className="block text-sm font-semibold">{t("Day {n}", { n: k + 1 })}</span></li>; })}</ol>
            <ul className="mt-3 space-y-1.5"><Todo on={p.fed_today}>{t("A meal today")}</Todo><Todo on={p.learned_today}>{t("A little learning today")} {!p.learned_today && <Link className="link" to="/activities">{t("Practise for five minutes")}</Link>}</Todo></ul></section>}
        </div>
        <div className="space-y-4">
          <section className="card space-y-3.5 p-5" aria-label={t("How {name} is doing", vars)}>
            {([["Health", p.health, p.health < 60 ? "danger" : "success", "pulse"], ["Food", p.hunger, p.hunger <= 25 ? "warn" : "peach", "bone"], ["Happiness", p.happiness, "pink", "heart"], ["Energy", p.energy, "sky", "bolt"]] as [string, number, string, string][]).filter(([l]) => !(l === "Health" && p.gentle)).map(([l, v, tone, ic]) => (
              <div key={l} className="grid grid-cols-[1.5rem_5.5rem_1fr_2.25rem] items-center gap-2"><span className="text-muted"><Icon name={ic} size={16} /></span><span className="text-sm font-semibold">{t(l)}</span><ProgressBar value={v} tone={tone} label={`${t(l)} ${v}%`} /><span className="num text-right text-sm">{v}</span></div>))}
          </section>
          <section className="card p-5"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-peach-soft text-streak"><Icon name="flame" size={22} /></span><div className="min-w-0 flex-1"><p className="font-display text-lg font-extrabold leading-tight">{t(p.streak === 1 ? "Fed 1 day in a row" : "Fed {n} days in a row", { n: p.streak })}</p>
            {p.next_reward && <p className="text-sm text-muted">{t(p.next_reward.at - p.streak === 1 ? "1 more day for {coins} coins and {food} meals" : "{n} more days for {coins} coins and {food} meals", { n: p.next_reward.at - p.streak, coins: p.next_reward.coins, food: p.next_reward.food })}</p>}</div></div>
            <div className="mt-3 flex gap-1" aria-hidden="true">{Array.from({ length: Math.min(14, p.next_reward?.at ?? 14) }, (_, k, of = Math.min(14, p.next_reward?.at ?? 14)) => <i key={k} className={`h-2 flex-1 rounded-full ${k < Math.round((p.streak / (p.next_reward?.at ?? 14)) * of) ? "bg-streak" : "bg-plum/10"}`} />)}</div>
            <p className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>{p.rest_days > 0 ? t(Number(p.rest_days) === 1 ? "1 rest day saved for a day you miss" : "{n} rest days saved for days you miss", { n: p.rest_days }) : t("7 days in a row earn a rest day")}</span>{!p.paused && <button className="link" onClick={() => setAsk(true)}>{t("Going away?")}</button>}</p></section>
          <section className="card p-5">
          <div data-tour="pet-tabs" className="mb-4"><Tabs tabs={[["care", "Care"], ["wardrobe", "Wardrobe"], ["room", "Room"]]} value={tab} onChange={setTab} /></div>
          <div data-tour="pet-panel">
          {tab === "care" && (
            <div className="space-y-4">
              {!p.asleep && <div><div className="mb-1.5 flex items-baseline justify-between"><h3 className="h3">{t("Food bowl")}</h3><span className="text-sm text-muted">{t("Homework, lessons and practice earn more")}</span></div>
                {foods.length ? <div className="flex flex-wrap gap-2">{foods.map((f) => <button key={f.item_code} className="btn btn-soft" disabled={busy || p.paused || p.hunger >= 95} onClick={() => care("feed", f.item_code)} title={t(f.item?.name ?? "")}><ItemThumb item={f.item} size={26} /><span className="num">×{f.qty}</span></button>)}</div>
                  : <p className="text-muted">{t(p.free_bowl ? "No food left, so today's bowl is free." : "No food left. Hand in homework, come to a lesson or practise to earn some.")}</p>}</div>}
              <div className="grid grid-cols-3 gap-2">
                {(p.asleep ? [["wake", "Wake up", "sun"], ["pet", "Gentle pat", "heart"]] : p.stage === "critical" ? [["pet", "Gentle pat", "heart"], ["water", "Water", "water"], ["sleep", "Bedtime", "moon"]] : [["pet", "Pat", "heart"], ["play", "Play", "ball"], ["water", "Water", "water"], ["dance", "Dance", "music"], ["sleep", "Bedtime", "moon"]]).map(([a, l, ic]) => (
                  <button key={a} className="flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-xl bg-sunken transition hover:bg-primary-soft disabled:opacity-50" disabled={busy || p.paused} onClick={() => care(a)}><Icon name={ic} size={20} /><span className="text-sm font-semibold">{t(l)}</span></button>))}
              </div>
              {!p.asleep && !ill && owned("toy").length > 0 && <div><h3 className="h3 mb-1.5">{t("Toys")}</h3><div className="flex flex-wrap gap-2">{owned("toy").map((f) => <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy || p.paused} onClick={() => care("toy", f.item_code)}><ItemThumb item={f.item} size={24} />{t(f.item?.name ?? "")}</button>)}</div></div>}
            </div>
          )}
          {tab === "wardrobe" && (
            <div className="space-y-4">
              {(["hat", "accessory"] as const).map((ws) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.wear_slot === ws);
                return (
                  <div key={ws}><h3 className="eyebrow mb-1.5">{ws === "hat" ? t("Hats") : t("Collars and badges")}</h3>
                    <div className="grid grid-cols-4 gap-2">
                      <button className={TILE_BTN(!p[ws])} onClick={() => equip(ws, null)} aria-pressed={!p[ws]}><span className="grid h-11 w-11 place-items-center text-faint"><Icon name="close" size={18} /></span><span className="text-xs font-semibold">{t("None")}</span></button>
                      {opts.map((it: any) => <button key={it.code} title={t(it.name)} aria-pressed={p[ws] === it.code} className={TILE_BTN(p[ws] === it.code)} onClick={() => equip(ws, it.code)}><ItemThumb item={it} size={44} /><span className="line-clamp-2 text-xs font-semibold">{t(it.name)}</span></button>)}
                    </div>
                    {!opts.length && <p className="mt-1.5 text-xs text-muted">{t("None yet.")} <Link to="/pet/shop" className="link">{t("Find some in the shop.")}</Link></p>}
                  </div>);
              })}
              {d.settings.allowBreedSwitch && <div><h3 className="eyebrow mb-1.5">{t("Look")}</h3><div className="grid grid-cols-4 gap-2">
                {(d.breeds[p.species] ?? []).filter((b: string) => inv.some((i) => i.item_code === b)).map((b: string) => <button key={b} title={t(LOOKS[b])} aria-pressed={p.breed === b} className={TILE_BTN(p.breed === b)} onClick={() => changeBreed(b)}><ItemThumb item={{ code: b, category: "breed" }} size={44} /><span className="line-clamp-2 text-xs font-semibold">{t(LOOKS[b])}</span></button>)}
              </div></div>}
            </div>
          )}
          {tab === "room" && (
            <div className="space-y-3">
              <div>
                {(["bedroom", "kitchen"] as const).map((x) => <div key={x} className="mb-3"><h3 className="eyebrow mb-1.5">{t(x === "bedroom" ? "Bedroom" : "Kitchen")}</h3>
                  <div className="flex flex-wrap gap-1.5">{Object.keys(ROOM_SLOT_LABEL).filter((s) => roomOf(s) === x).map((s) => (
                    <button key={s} onClick={() => pickSlot(s)} aria-pressed={slot === s} className={`chip !py-1.5 !text-xs transition ${slot === s ? "bg-primary text-primary-on" : "bg-sunken text-ink hover:bg-primary-soft"}`}>{t(ROOM_SLOT_LABEL[s])}</button>))}</div></div>)}
              </div>
              <div>
                <h3 className="eyebrow mb-1.5">{t("{slot}: your items", { slot: t(ROOM_SLOT_LABEL[slot]) })}</h3>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
                  {slot !== "kitchen" && <button className={TILE_BTN(!d.room[slot])} aria-pressed={!d.room[slot]} onClick={() => setRoom(slot, null)}><span className="grid h-12 w-12 place-items-center text-faint"><Icon name="close" size={18} /></span><span className="text-xs font-semibold">{t("Empty")}</span></button>}
                  {optionsFor(slot).map((it: any) => <button key={it.code} title={t(it.name)} aria-pressed={d.room[slot] === it.code} className={TILE_BTN(d.room[slot] === it.code)} onClick={() => setRoom(slot, it.code)}><ItemThumb item={it} size={48} /><span className="line-clamp-2 text-xs font-semibold">{t(it.name)}</span></button>)}
                </div>
                <Link to="/pet/shop" className="btn-quiet mt-2 text-xs"><Icon name="bag" size={12} />{t("Get more in the shop")}</Link>
              </div>
            </div>
          )}
          </div></section>
        </div>
      </div>
      <Modal open={!!p.choose_look} onClose={() => {}} title={t("Choose {name}'s new look", vars)}>
        <p>{t("The pets have new pictures. Pick the one you like best, free. {name} keeps their name, health, bond and everything you've earned.", vars)}</p>
        <LookGrid breeds={d.breeds} onPick={changeBreed} />
      </Modal>
      <Modal open={help} onClose={() => setHelp(false)} title="How care works" footer={<button className="btn btn-primary" onClick={() => setHelp(false)}>{t("Got it")}</button>}><CareGuide gentle={p.gentle} /></Modal>
      <Modal open={ask} onClose={() => setAsk(false)} title={t("Give {name} a break", vars)} footer={<button className="btn btn-ghost" onClick={() => setAsk(false)}>{t("Cancel")}</button>}>
        <p>{t("Holiday, exams or feeling ill? While {name} is on a break, nothing falls and your streak is safe.", vars)}</p>
        {p.pause_left > 0 ? <><div className="mt-3 flex flex-wrap gap-2">{[2, 5, 7, 10].filter((n) => n <= p.pause_left).map((n) => <button key={n} className="btn btn-soft" onClick={() => pause(n)}>{t("{n} days", { n })}</button>)}{p.pause_left < 2 && <button className="btn btn-soft" onClick={() => pause(1)}>{t("1 day")}</button>}</div><p className="mt-3 text-sm text-muted">{t("You have {n} break days left this month. Your tutor can add more.", { n: p.pause_left })}</p></> : <p className="mt-3 text-muted">{t("You've used this month's break days. Ask your tutor if you need longer.")}</p>}
      </Modal>
    </div>
  );
}

/** What each stage of health looks like and is called. */
export const STAGE = {
  thriving: { word: "Thriving", icon: "sparkle", chip: "bg-success-soft text-success-ink", box: "bg-sage-soft" },
  well: { word: "Doing well", icon: "heart", chip: "bg-success-soft text-success-ink", box: "bg-sage-soft" },
  hungry: { word: "Hungry", icon: "bone", chip: "bg-butter-soft text-butter-ink", box: "bg-butter-soft" },
  poorly: { word: "Poorly", icon: "clinic", chip: "bg-warn-soft text-warn-ink", box: "bg-warn-soft" },
  critical: { word: "In the clinic", icon: "clinic", chip: "bg-danger-soft text-danger-ink", box: "bg-danger-soft" },
} as const;
const Todo = ({ on, children }: { on: boolean; children: React.ReactNode }) => <li className="flex items-center gap-2.5"><span className={`grid h-6 w-6 place-items-center rounded-full ${on ? "bg-success text-primary-on" : "border-2 border-edge-strong"}`}>{on && <Icon name="check" size={13} />}</span><span>{children}</span></li>;
/** Medicine beside the pet while it is in the clinic. */
const ClinicCare = () => <Art k="care/medicine" className="pointer-events-none absolute -right-[4%] bottom-0 w-[30%]" />;
/** Every pet, to choose from. */
const LookGrid = ({ breeds, value, onPick }: { breeds: Record<string, string[]>; value?: string; onPick: (b: string) => void }) => { const t = useT(); return (
  <div className="mt-4 space-y-4">{Object.entries(breeds).map(([sp, list]) => <div key={sp}><h2 className="h3 mb-2">{t(sp === "cat" ? "Cats" : "Dogs")}</h2>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{list.map((b) => (
      <button key={b} type="button" aria-pressed={value === b} onClick={() => onPick(b)} className={`flex flex-col items-center rounded-2xl px-1 pb-2.5 pt-2 text-center transition ${value === b ? "bg-primary-soft is-sel" : "bg-sunken hover:bg-primary-soft/60"}`}>
        <PetSprite look={{ breed: b }} anim={value === b ? "happy" : "idle"} size={92} /><span className="mt-1 text-sm font-semibold leading-tight">{t(LOOKS[b] ?? b)}</span></button>))}</div></div>)}</div>); };
export function CareGuide({ gentle }: { gentle?: boolean }) { const t = useT();
  const rows: [string, string, string][] = [["bone", "One meal a day", "A full pet needs its next meal within about a day and a half."], ["book", "Learning fills the bowl", "Homework, lessons and practice all earn food. If you run out, there's one free bowl a day."], ["flame", "Streaks pay", "Feed your pet 3, 7, 14, 30, 60 and 100 days in a row for coins and extra meals."],
    ...(gentle ? [] : [["clinic", "Missed meals add up slowly", "Hungry after two days, poorly after about four, in the clinic after about six."], ["heart", "It always gets better", "Your pet never dies or leaves, and you keep your coins, items and level. Three good days bring it home from the clinic."]] as [string, string, string][]), ["pause", "Life happens", "Rest days cover a day you miss, and you can give your pet a break of up to 10 days a month."]];
  return <ul className="space-y-4">{rows.map(([ic, h, b]) => <li key={h} className="flex gap-3.5"><IconTile name={ic} tone="sage" size={40} /><div><p className="font-display font-extrabold">{t(h)}</p><p className="text-muted">{t(b)}</p></div></li>)}</ul>;
}

const RARITY_TONE: Record<string, string> = { common: "muted", rare: "info", epic: "lilac", legendary: "warn" };
const CATS: [string, string][] = [["all", "All"], ["food", "Food"], ["toy", "Toys"], ["hat", "Hats"], ["accessory", "Collars and badges"], ["breed", "Looks"], ["decor", "Room"], ["powerup", "Power-ups"]];

export function Shop() { const t = useT();
  const shop = useShop(); const pet = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const [cat, setCat] = useState("all"); const [confirm, setConfirm] = useState<any>(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const reqId = useRef<string>("");
  const buy = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await api.post("/shop/buy", { item_code: confirm.code, request_id: reqId.current });
      toast.ok(r.duplicate ? "Already bought — no extra coins taken." : t("Bought {name}!", { name: t(confirm.name) }));
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["shop"] }); qc.invalidateQueries({ queryKey: ["pet"] }); qc.invalidateQueries({ queryKey: ["me"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const open = (it: any) => { reqId.current = (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; setConfirm(it); };
  return (
    <Query q={shop}>{(s: any) => {
      const list = s.items.filter((i: any) => i.available && i.price !== null && (cat === "all" || i.category === cat) && !i.species_mismatch);
      const counts = new Map<string, number>();
      for (const i of s.items) if (i.available && i.price !== null && !i.species_mismatch) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
      const cats = CATS.filter(([k]) => k === "all" || counts.get(k));
      return (
        <div className="flex flex-col gap-3">
          <div className="relative flex shrink-0 items-center justify-between gap-3 overflow-hidden rounded-[1.375rem] bg-sky-soft px-6 py-6">
            <div className="pointer-events-none absolute bottom-0 right-44 hidden items-end gap-5 lg:flex" aria-hidden="true">{["home/house", "food/kibble", "wave/ginger", "food/treats", "toy/yarn"].map((k) => <Art key={k} k={k} className={k.startsWith("wave") ? "w-36 xl:w-44" : "mb-2 hidden h-[4.5rem] w-auto min-[1400px]:block"} />)}</div>
            <div className="relative" data-tour="page-header">
              <Link to="/pet" className="link inline-flex items-center gap-1 text-xs"><Icon name="back" size={11} />{pet.data?.pet?.name ? t("Back to {name}", { name: pet.data.pet.name }) : t("Back to your pet")}</Link>
              <h1 className="h1">{t("Pet shop")}</h1>
              <p className="text-sm text-muted">{t("Spend coins you've earned from learning. Coins can't be bought.")}</p>
            </div>
            <span className="hud relative bg-butter-soft !h-12 !px-4 !text-2xl" data-tour="shop-wallet" aria-label={t("{n} coins", { n: s.coins })}><Coin size={22} /> {s.coins}</span>
          </div>
          <div className="row row-stretch g-3">
            <div className="col-lg-auto lg:w-[13.5rem]"><nav aria-label={t("Shop sections")} data-tour="shop-cats" className="card flex gap-1 overflow-x-auto p-2 no-scrollbar lg:flex-col lg:overflow-y-auto">
              {cats.map(([k, l]) => (
                <button key={k} onClick={() => setCat(k)} aria-pressed={cat === k} className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${cat === k ? "bg-primary text-primary-on shadow-[0_2px_0_rgb(var(--primary-ink))]" : "text-muted hover:bg-sunken hover:text-ink"}`}>
                  {t(l)}<span className={`num text-xs ${cat === k ? "text-white/80" : "text-faint"}`}>{k === "all" ? [...counts.values()].reduce((a, b) => a + b, 0) : counts.get(k)}</span>
                </button>))}
            </nav></div>
            <div className="col-lg"><div className="scroll-y lg:pr-1" data-tour="shop-grid">
              {list.length === 0 ? <Empty title="Nothing here right now" /> : (
                <Cols cols={{ xs: 2, sm: 3, xl: 4, xxl: 5 }}>
                  {list.map((it: any) => {
                    const have = !it.consumable && it.owned > 0;
                    const short = it.price > s.coins;
                    return (
                      <div key={it.code} className={`card lift flex flex-col items-center p-3 text-center ${it.locked ? "opacity-60" : ""}`}>
                        <div className="flex w-full items-center justify-between"><Chip tone={RARITY_TONE[it.rarity] ?? "muted"} className="text-xs capitalize">{t(it.rarity)}</Chip>{it.season && <Chip tone="peach" className="text-xs capitalize">{t(it.season)}</Chip>}</div>
                        <div className="my-2 grid h-20 w-full place-items-center rounded-xl bg-sunken"><ItemThumb item={it} size={60} /></div>
                        <div className="text-sm font-semibold leading-tight">{t(it.name)}</div>
                        <div className="mb-2 text-xs text-muted">{it.consumable && it.owned ? t("You have {n}", { n: it.owned }) : it.category === "food" ? t("+{n} food", { n: it.effect.hunger }) : it.category === "toy" ? t("+{n} fun", { n: it.effect.happiness }) : it.room_slot ? `${t("Room")} · ${t(ROOM_SLOT_LABEL[it.room_slot] ?? it.room_slot)}` : " "}</div>
                        {have ? <span className="chip bg-success-soft text-success-ink mt-auto"><Icon name="check" size={11} />{t("Owned")}</span>
                          : it.locked ? <span className="chip mt-auto bg-sunken text-muted"><Icon name="lock" size={12} /> {t("Level {n}", { n: it.level })}</span>
                          : <button className={`btn btn-sm btn-soft mt-auto w-full ${short ? "" : "!border-primary/40"}`} disabled={short} onClick={() => open(it)} title={short ? t("You need {n} more coins", { n: it.price - s.coins }) : undefined}><Coin size={13} /> <span className="num text-sm">{it.price}</span></button>}
                      </div>
                    );
                  })}
                </Cols>
              )}
            </div></div>
          </div>
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={t("Buy {name}?", { name: t(confirm?.name ?? "") })} footer={<><button className="btn btn-ghost" onClick={() => setConfirm(null)}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy} onClick={buy}>{busy ? t("Buying…") : <>{t("Buy for")} <Coin /> {confirm?.price}</>}</button></>}>
            {confirm && <div className="flex items-center gap-4"><span className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-sunken"><ItemThumb item={confirm} size={80} /></span><p>{t("You'll have {n} coins left.", { n: s.coins - confirm.price })}{confirm.category === "breed" ? ` ${t("You can switch your pet to this look in the wardrobe.")}` : confirm.room_slot ? ` ${t("Place it from the Room tab in your pet's home.")}` : ""}</p></div>}
          </Modal>
        </div>
      );
    }}</Query>
  );
}

export function Adopt() { const t = useT();
  const meta = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user, refresh } = useAuth(); const nav = useNavigate(); const toast = useToast();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ species: "", breed: "", name: "", personality: "cheerful" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user?.has_pet) nav("/", { replace: true }); }, [user?.has_pet]);
  const adopt = async () => {
    setBusy(true);
    try { await api.post("/pet/adopt", f); await refresh(); toast.ok(t("Welcome home, {name}!", { name: f.name })); nav("/", { replace: true }); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const breeds: Record<string, string[]> = meta.data?.breeds ?? {};
  return (
    <div className="safe-top backdrop relative min-h-screen p-4 pb-24 sm:p-8">
      <div className="relative mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between"><Logo size={34} /><span className="flex items-center gap-1.5" aria-label={t("Step {n} of 3", { n: step + 1 })}>{[0, 1, 2].map((i) => <i key={i} className={`h-2.5 w-8 rounded-full ${i <= step ? "bg-primary" : "bg-surface/80"}`} />)}</span></div>
        <div className="px-card p-5 sm:p-8">
          <div className="mb-6 flex items-start gap-3"><IconTile name={step === 2 ? "heart" : "paw"} tone="pink" size={52} className="shrink-0" /><div className="speech pxc border border-edge bg-surface p-3 text-sm font-medium">
            {step === 0 && t("Hi {name}! Every learner here has a pet who grows with them. Which friend would you like?", { name: user?.name.split(" ")[0] ?? "" })}
            {step === 1 && <>{t("Lovely choice! What will you call them, and what are they like?")}</>}
            {step === 2 && <>{t("Ready? Learning earns coins for food, toys and furniture. Your pet gets hungry every day, so drop by to feed it.")}</>}
          </div></div>
          {step === 0 && <LookGrid breeds={breeds} value={f.breed} onPick={(b) => setF({ ...f, species: speciesOf(b), breed: b })} />}
          {step === 1 && (
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="sitting" size={170} /></div>
              <div className="space-y-4">
                <Field label="Name"><input className="input" maxLength={20} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("e.g. Mochi")} /></Field>
                <Field label="Personality"><div className="grid grid-cols-2 gap-2">{(meta.data?.personalities ?? ["cheerful", "curious", "calm", "playful", "brave"]).map((pp: string) => (
                  <button key={pp} type="button" onClick={() => setF({ ...f, personality: pp })} className={`pxc border-2 p-2.5 text-left text-sm transition ${f.personality === pp ? "border-primary bg-primary-soft" : "border-edge hover:border-primary/50"}`}><b className="capitalize">{t(pp)}</b><span className="block text-xs text-muted">{t(PERSONALITY[pp] ?? "")}</span></button>))}</div></Field>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="text-center">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="celebrating" size={190} /></div>
              <p className="font-display font-extrabold mt-2 text-3xl">{f.name}</p><p className="text-muted capitalize">{t(f.personality)} · {t(LOOKS[f.breed] ?? "")}</p>
            </div>
          )}
          <div className="mt-6 flex justify-between">
            <button className="btn btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("Back")}</button>
            {step < 2 ? <button className="btn btn-primary" disabled={(step === 0 && !f.species) || (step === 1 && !f.name.trim())} onClick={() => setStep(step + 1)}>{t("Next")}</button>
              : <button className="btn btn-primary" disabled={busy} onClick={adopt}>{busy ? t("Adopting…") : t("Adopt {name}", { name: f.name })}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
