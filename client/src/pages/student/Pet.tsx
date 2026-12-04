// Pet home (care, wardrobe, room), shop, and first-time adoption.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Chip, Coin, Empty, Field, Icon, Logo, Modal, Owl, PageHeader, ProgressBar, Query, Section, Tabs, useToast } from "../../components/ui";
import { EVENT_ANIM, ItemThumb, MOOD_ANIM, PetSprite, Room, type PetAnim } from "../../components/Pet";

const SPECIES_LABEL: Record<string, string> = { cat: "Cat", dog: "Dog", rabbit: "Rabbit" };
const BREED_LABEL = (b: string) => b.split("_")[1].replace(/^\w/, (c) => c.toUpperCase());
const PERSONALITY: Record<string, string> = { cheerful: "Always happy to see you", curious: "Loves new things to learn", calm: "Patient and gentle", playful: "Full of energy", brave: "Never gives up" };
const ROOM_SLOT_LABEL: Record<string, string> = { wallpaper: "Wallpaper", flooring: "Floor", window: "Window", wall: "Wall", lamp: "Lamp", plant: "Plant", furniture: "Furniture", rug: "Rug", floor: "Floor item" };

function useShop(enabled = true) { return useQuery({ queryKey: ["shop"], queryFn: () => api.get("/shop"), enabled }); }

/** Plays a one-off event animation, then settles back into the mood animation; idles between walk/sit occasionally. */
function useAnim(pet: any) {
  const base: PetAnim = pet?.asleep ? "sleeping" : MOOD_ANIM[pet?.mood] ?? "idle";
  const [anim, setAnim] = useState<PetAnim>(base);
  const [flip, setFlip] = useState(false);
  const timer = useRef<number>();
  useEffect(() => { setAnim(base); }, [base]);
  useEffect(() => {
    if (pet?.asleep) return;
    const id = window.setInterval(() => {
      setAnim((a) => (a !== base && !["walking", "sitting", "idle", "happy"].includes(a) ? a : (["walking", "sitting", base, base] as PetAnim[])[Math.floor(Math.random() * 4)]));
      setFlip((f) => (Math.random() < 0.4 ? !f : f));
    }, 6000);
    return () => window.clearInterval(id);
  }, [base, pet?.asleep]);
  const play = (a: PetAnim, ms = 2600) => { window.clearTimeout(timer.current); setAnim(a); timer.current = window.setTimeout(() => setAnim(base), ms); };
  return { anim, play, flip };
}

export function PetHome() {
  const q = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user } = useAuth();
  const [tab, setTab] = useState<"care" | "wardrobe" | "room">("care");
  return (
    <Query q={q}>{(d: any) => d.pet ? <PetInner d={d} tab={tab} setTab={setTab} night={!!user?.prefs.night} /> : <Empty title="No pet yet" action={<Link className="btn btn-primary" to="/adopt">Adopt a pet</Link>} />}</Query>
  );
}

function PetInner({ d, tab, setTab, night }: { d: any; tab: "care" | "wardrobe" | "room"; setTab: (t: any) => void; night: boolean }) {
  const p = d.pet; const qc = useQueryClient(); const t = useToast();
  const { anim, play, flip } = useAnim(p);
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const shop = useShop();
  const items = useMemo(() => new Map<string, any>((shop.data?.items ?? []).map((i: any) => [i.code, i])), [shop.data]);
  const inv = d.inventory as { item_code: string; qty: number }[];
  const owned = (cat: string) => inv.map((i) => ({ ...i, item: items.get(i.item_code) })).filter((i) => i.item?.category === cat);
  const [renaming, setRenaming] = useState(false); const [name, setName] = useState(p.name);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["pet"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["shop"] }); };
  const care = async (action: string, item_code?: string) => {
    setBusy(true);
    try {
      const r = await api.post("/pet/care", { action, item_code });
      play(EVENT_ANIM[r.event] ?? "happy", action === "sleep" ? 1500 : 2600);
      setBubble(r.bond_gained ? `+${r.bond_gained} bond` : action === "sleep" ? "Zzz…" : "♥");
      window.setTimeout(() => setBubble(null), 1800);
      qc.setQueryData(["pet"], { ...d, pet: r.pet });
      refresh();
    } catch (e) { t.err(e); play("sad", 1500); } finally { setBusy(false); }
  };
  const equip = async (slot: string, code: string | null) => { try { await api.post("/pet/equip", { slot, item_code: code }); play("happy"); refresh(); } catch (e) { t.err(e); } };
  const setRoom = async (slot: string, code: string | null) => { try { await api.put("/room", { layout: { ...d.room, [slot]: code } }); refresh(); } catch (e) { t.err(e); } };
  const rename = async () => { try { await api.patch("/pet", { name }); setRenaming(false); refresh(); t.ok("Name updated."); } catch (e) { t.err(e); } };
  const changeBreed = async (breed: string) => { try { await api.patch("/pet", { breed }); play("surprised"); refresh(); } catch (e) { t.err(e); } };
  const bondPct = Math.round(((p.bond_xp % 100) / 100) * 100);
  return (
    <div className="space-y-4">
      <PageHeader title={<span className="flex items-center gap-2">{p.name} {!renaming && <button className="link text-sm font-bold" onClick={() => setRenaming(true)}>Rename</button>}</span>}
        sub={`${SPECIES_LABEL[p.species]} · ${BREED_LABEL(p.breed)} · ${p.personality} — ${PERSONALITY[p.personality] ?? ""}`}
        actions={<Link to="/pet/shop" className="btn btn-primary"><Icon name="bag" size={14} /> Shop · <Coin /> {d.stats.coins}</Link>} />
      {renaming && <div className="flex gap-2 max-w-sm"><input className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" onClick={rename} disabled={!name.trim()}>Save</button><button className="btn btn-ghost" onClick={() => setRenaming(false)}>Cancel</button></div>}
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <Room layout={d.room} night={night || !!p.asleep}>
            <span className="relative">
              <PetSprite look={p} anim={anim} size={170} label={`${p.name} is ${anim}`} flip={flip} />
              {bubble && <span className="anim-pop absolute -top-3 left-1/2 -translate-x-1/2 rounded-[8px] border-2 border-plum bg-surface px-2 py-0.5 text-sm font-extrabold">{bubble}</span>}
            </span>
          </Room>
          <p className="mt-2 text-center text-sm text-muted" aria-live="polite">{p.asleep ? `${p.name} is sleeping.` : `${p.name} feels ${p.mood}.`} Pets never get sick or run away — they're just happier when you visit.</p>
        </div>
        <div className="space-y-4">
          <Section title="How they're doing">
            {[["Food", p.hunger, "warn"], ["Happiness", p.happiness, "danger"], ["Energy", p.energy, "info"]].map(([l, v, tone]) => (
              <div key={l as string} className="mb-2"><div className="flex justify-between text-xs font-extrabold"><span>{l}</span><span>{v}%</span></div><ProgressBar value={v as number} tone={tone as string} label={`${l} ${v}%`} /></div>))}
            <div className="mt-3 flex justify-between text-xs font-extrabold"><span>Bond level {p.bond_level}</span><span>{p.bond_today}/60 today</span></div>
            <ProgressBar value={bondPct} tone="lilac" />
          </Section>
          <Tabs tabs={[["care", "Care"], ["wardrobe", "Wardrobe"], ["room", "Room"]]} value={tab} onChange={setTab} />
          {tab === "care" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(p.asleep ? [["wake", "Wake up", "sun"], ["pet", "Gentle pat", "heart"]] : [["pet", "Pat", "heart"], ["play", "Play", "ball"], ["water", "Water", "fish"], ["dance", "Dance", "sparkle"], ["sleep", "Bedtime", "moon"]]).map(([a, l, i]) => (
                  <button key={a} className="btn btn-soft flex-col py-3" disabled={busy} onClick={() => care(a)}><Icon name={i} size={20} /><span className="text-xs">{l}</span></button>))}
              </div>
              {!p.asleep && <>
                <h3 className="font-extrabold text-sm">Feed</h3>
                <div className="flex flex-wrap gap-2">{owned("food").length ? owned("food").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("feed", f.item_code)} title={f.item?.name}><ItemThumb item={f.item} size={26} /> ×{f.qty}</button>))
                  : <p className="text-sm text-muted">No food left. <Link to="/pet/shop" className="link">Buy some</Link> with coins earned from learning.</p>}</div>
                {owned("toy").length > 0 && <><h3 className="font-extrabold text-sm">Toys</h3><div className="flex flex-wrap gap-2">{owned("toy").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("toy", f.item_code)} title={f.item?.name}><ItemThumb item={f.item} size={26} /> {f.item?.name}</button>))}</div></>}
              </>}
            </div>
          )}
          {tab === "wardrobe" && (
            <div className="space-y-3">
              {(["outfit", "hat", "accessory"] as const).map((slot) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.wear_slot === slot);
                return (
                  <div key={slot}><h3 className="mb-1 text-sm font-extrabold capitalize">{slot}</h3>
                    <div className="flex flex-wrap gap-2">
                      <button className={`rounded-[8px] border-2 px-3 py-2 text-xs font-bold ${!p[slot] ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => equip(slot, null)}>None</button>
                      {opts.map((it: any) => <button key={it.code} title={it.name} className={`rounded-[8px] border-2 p-1 ${p[slot] === it.code ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => equip(slot, it.code)}><ItemThumb item={it} size={48} species={p.species} /></button>)}
                      {!opts.length && <span className="text-sm text-muted self-center">None yet — find some in the shop.</span>}
                    </div></div>);
              })}
              {d.settings.allowBreedSwitch && <div><h3 className="mb-1 text-sm font-extrabold">Look</h3><div className="flex flex-wrap gap-2">
                {d.breeds[p.species].filter((b: string) => inv.some((i) => i.item_code === b)).map((b: string) => <button key={b} title={BREED_LABEL(b)} className={`rounded-[8px] border-2 p-1 ${p.breed === b ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => changeBreed(b)}><ItemThumb item={{ code: b, category: "breed" }} size={48} /></button>)}
              </div></div>}
            </div>
          )}
          {tab === "room" && (
            <div className="space-y-3">
              {Object.keys(ROOM_SLOT_LABEL).map((slot) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.room_slot === slot || (it && slot === "wallpaper" && it.category === "wallpaper") || (it && slot === "flooring" && it.category === "flooring"));
                const uniq = Array.from(new Map(opts.map((o: any) => [o.code, o])).values());
                return (
                  <div key={slot}><h3 className="mb-1 text-sm font-extrabold">{ROOM_SLOT_LABEL[slot]}</h3><div className="flex flex-wrap gap-2">
                    {!["wallpaper", "flooring"].includes(slot) && <button className={`rounded-[8px] border-2 px-3 py-2 text-xs font-bold ${!d.room[slot] ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => setRoom(slot, null)}>Empty</button>}
                    {uniq.map((it: any) => <button key={it.code} title={it.name} className={`rounded-[8px] border-2 p-1 ${d.room[slot] === it.code ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => setRoom(slot, it.code)}><ItemThumb item={it} size={40} /></button>)}
                  </div></div>);
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const RARITY_TONE: Record<string, string> = { common: "muted", rare: "info", epic: "lilac", legendary: "warn" };
const CATS: [string, string][] = [["all", "All"], ["food", "Food"], ["toy", "Toys"], ["outfit", "Outfits"], ["hat", "Hats"], ["accessory", "Accessories"], ["breed", "Looks"], ["decor", "Room"], ["wallpaper", "Walls"], ["flooring", "Floors"], ["seasonal", "Seasonal"], ["collectible", "Collectibles"], ["powerup", "Power-ups"]];

export function Shop() {
  const shop = useShop(); const pet = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const [cat, setCat] = useState("all"); const [confirm, setConfirm] = useState<any>(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const t = useToast();
  const reqId = useRef<string>("");
  const buy = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await api.post("/shop/buy", { item_code: confirm.code, request_id: reqId.current });
      t.ok(r.duplicate ? "Already bought — no extra coins taken." : `Bought ${confirm.name}!`);
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["shop"] }); qc.invalidateQueries({ queryKey: ["pet"] }); qc.invalidateQueries({ queryKey: ["me"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const open = (it: any) => { reqId.current = (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; setConfirm(it); };
  return (
    <Query q={shop}>{(s: any) => {
      const list = s.items.filter((i: any) => i.available && i.price !== null && (cat === "all" || i.category === cat) && !i.species_mismatch);
      const species = pet.data?.pet?.species;
      return (
        <div>
          <PageHeader back="/pet" title="Shop" sub="Spend coins you've earned from learning. Coins can't be bought." actions={<span className="chip bg-coin-soft text-lg"><Coin size={20} /> {s.coins}</span>} />
          <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">{CATS.map(([k, l]) => <button key={k} onClick={() => setCat(k)} className={`btn btn-sm whitespace-nowrap ${cat === k ? "btn-primary" : "btn-soft"}`}>{l}</button>)}</div>
          {list.length === 0 ? <Empty title="Nothing here right now" /> : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {list.map((it: any) => {
                const have = !it.consumable && it.owned > 0;
                const short = it.price > s.coins;
                return (
                  <div key={it.code} className={`px-card flex flex-col items-center p-3 text-center ${it.locked ? "opacity-60" : ""}`}>
                    <Chip tone={RARITY_TONE[it.rarity] ?? "muted"} className="self-start text-[10px]">{it.rarity}</Chip>
                    <div className="my-2 grid h-16 place-items-center"><ItemThumb item={it} size={60} species={species} /></div>
                    <div className="text-sm font-extrabold leading-tight">{it.name}</div>
                    <div className="mb-2 text-[11px] text-muted">{it.consumable && it.owned ? `You have ${it.owned}` : it.category === "food" ? `+${it.effect.hunger} food` : it.category === "toy" ? `+${it.effect.happiness} fun` : " "}</div>
                    {have ? <span className="chip bg-success-soft text-success mt-auto">Owned</span>
                      : it.locked ? <span className="chip mt-auto"><Icon name="lock" size={12} /> Level {it.level}</span>
                      : <button className={`btn btn-sm mt-auto w-full ${short ? "btn-soft" : "btn-primary"}`} disabled={short} onClick={() => open(it)} title={short ? `You need ${it.price - s.coins} more coins` : undefined}><Coin /> {it.price}</button>}
                  </div>
                );
              })}
            </div>
          )}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={`Buy ${confirm?.name}?`} footer={<><button className="btn btn-ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={buy}>{busy ? "Buying…" : <>Buy for <Coin /> {confirm?.price}</>}</button></>}>
            {confirm && <div className="flex items-center gap-4"><ItemThumb item={confirm} size={80} species={species} /><p>You'll have <b>{s.coins - confirm.price}</b> coins left.{confirm.category === "breed" ? " You can switch your pet to this look in the wardrobe." : ""}</p></div>}
          </Modal>
        </div>
      );
    }}</Query>
  );
}

export function Adopt() {
  const meta = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user, refresh } = useAuth(); const nav = useNavigate(); const t = useToast();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ species: "", breed: "", name: "", personality: "cheerful" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user?.has_pet) nav("/", { replace: true }); }, [user?.has_pet]);
  const adopt = async () => {
    setBusy(true);
    try { await api.post("/pet/adopt", f); await refresh(); t.ok(`Welcome home, ${f.name}!`); nav("/", { replace: true }); }
    catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const breeds: Record<string, string[]> = meta.data?.breeds ?? { cat: ["cat_tabby"], dog: ["dog_beagle"], rabbit: ["rabbit_snow"] };
  const starter = (sp: string) => breeds[sp]?.[0];
  return (
    <div className="min-h-screen bg-sunken p-4 sm:p-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between"><Logo size={34} /><span className="text-sm font-bold text-muted">Step {step + 1} of 3</span></div>
        <div className="px-card p-5 sm:p-8">
          <div className="mb-5 flex items-start gap-3"><Owl pose={step === 2 ? "happy" : "idle"} size={64} /><div className="rounded-[10px] border-2 border-plum bg-surface p-3 text-sm font-bold">
            {step === 0 && <>Hi {user?.name.split(" ")[0]}! I'm Sage. Every learner here has a pixel pet who grows with them. Which friend would you like?</>}
            {step === 1 && <>Lovely choice! What will you call them, and what are they like?</>}
            {step === 2 && <>Ready? Learning earns coins for food, toys and outfits. Your pet never gets sick — it's just happy to see you.</>}
          </div></div>
          {step === 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {(["cat", "dog", "rabbit"] as const).map((sp) => (
                <button key={sp} onClick={() => setF({ ...f, species: sp, breed: starter(sp) })} aria-pressed={f.species === sp}
                  className={`rounded-[12px] border-2 p-4 text-center transition ${f.species === sp ? "border-primary bg-primary-soft shadow-pxsm" : "border-edge hover:bg-sunken"}`}>
                  <div className="flex justify-center"><PetSprite look={{ breed: starter(sp) }} anim={f.species === sp ? "happy" : "idle"} size={120} label={SPECIES_LABEL[sp]} /></div>
                  <div className="pixel mt-1 text-lg">{SPECIES_LABEL[sp]}</div>
                </button>))}
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="sitting" size={170} /></div>
              <div className="space-y-4">
                <Field label="Name"><input className="input" maxLength={20} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Mochi" /></Field>
                <Field label="Personality"><div className="grid grid-cols-2 gap-2">{(meta.data?.personalities ?? ["cheerful", "curious", "calm", "playful", "brave"]).map((pp: string) => (
                  <button key={pp} type="button" onClick={() => setF({ ...f, personality: pp })} className={`rounded-[8px] border-2 p-2 text-left text-sm ${f.personality === pp ? "border-primary bg-primary-soft" : "border-edge"}`}><b className="capitalize">{pp}</b><span className="block text-xs text-muted">{PERSONALITY[pp]}</span></button>))}</div></Field>
                <p className="text-xs text-muted">More looks ({breeds[f.species]?.slice(1).map(BREED_LABEL).join(", ")}) can be unlocked in the shop later.</p>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="text-center">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="celebrating" size={190} /></div>
              <p className="pixel mt-2 text-2xl">{f.name}</p><p className="text-muted capitalize">{f.personality} {SPECIES_LABEL[f.species]?.toLowerCase()}</p>
            </div>
          )}
          <div className="mt-6 flex justify-between">
            <button className="btn btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
            {step < 2 ? <button className="btn btn-primary" disabled={(step === 0 && !f.species) || (step === 1 && !f.name.trim())} onClick={() => setStep(step + 1)}>Next</button>
              : <button className="btn btn-primary" disabled={busy} onClick={adopt}>{busy ? "Adopting…" : `Adopt ${f.name}`}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
