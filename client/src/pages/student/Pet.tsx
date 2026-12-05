// Pet home (care, wardrobe, room), shop, and first-time adoption.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Chip, Coin, Empty, Field, Icon, IconTile, Logo, Modal, PageHeader, ProgressBar, Query, Scene, Section, Svg, Tabs, useToast } from "../../components/ui";
import { EVENT_ANIM, ItemThumb, MOOD_ANIM, PetSprite, Room, type PetAnim } from "../../components/Pet";
import { shopBanner } from "../../pixel/kit.js";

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
      setBubble(r.bond_gained ? `+${r.bond_gained} bond` : action === "sleep" ? "Zzz…" : "heart");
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
      <PageHeader icon="paw" tone="pink" eyebrow="My pet" title={<span className="flex items-center gap-3">{p.name} {!renaming && <button className="btn btn-ghost btn-sm" onClick={() => setRenaming(true)}><Icon name="pencil" size={12} />Rename</button>}</span>}
        sub={<span className="flex flex-wrap items-center gap-1.5"><Chip tone="pink">{SPECIES_LABEL[p.species]}</Chip><Chip tone="peach">{BREED_LABEL(p.breed)}</Chip><Chip tone="lilac"><span className="capitalize">{p.personality}</span></Chip><span className="text-sm">{PERSONALITY[p.personality] ?? ""}</span></span>}
        actions={<Link to="/pet/shop" className="btn btn-primary"><Icon name="bag" size={14} /> Shop<span className="ml-1 inline-flex items-center gap-1 bg-white/20 px-1.5 py-0.5 font-pixel pxc"><Coin size={13} />{d.stats.coins}</span></Link>} />
      {renaming && <div className="flex gap-2 max-w-sm"><input className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" onClick={rename} disabled={!name.trim()}>Save</button><button className="btn btn-ghost" onClick={() => setRenaming(false)}>Cancel</button></div>}
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <Room layout={d.room} night={night || !!p.asleep}>
            <span className="relative">
              <PetSprite look={p} anim={anim} size={170} label={`${p.name} is ${anim}`} flip={flip} />
              {bubble && <span className="anim-pop absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap pxc border-2 border-plum bg-surface px-2.5 py-1 font-pixel text-base">{bubble === "heart" ? <span className="text-pink-ink"><Icon name="heart" size={16} label="love" /></span> : bubble}</span>}
            </span>
          </Room>
          <p className="mt-2 text-center text-sm text-muted" aria-live="polite">{p.asleep ? `${p.name} is sleeping.` : `${p.name} feels ${p.mood}.`} Pets never get sick or run away. They're just happier when you visit.</p>
        </div>
        <div className="space-y-4">
          <Section title="How they're doing" icon="heart" tone="pink">
            {[["Food", p.hunger, "peach", "fish"], ["Happiness", p.happiness, "pink", "heart"], ["Energy", p.energy, "sky", "bolt"]].map(([l, v, tone, ic]) => (
              <div key={l as string} className="mb-2.5 flex items-center gap-2.5"><IconTile name={ic as string} tone={tone as string} size={28} /><div className="flex-1"><div className="flex justify-between text-xs font-semibold"><span>{l}</span><span className="font-pixel text-sm">{v}%</span></div><ProgressBar value={v as number} tone={tone as string} label={`${l} ${v}%`} /></div></div>))}
            <div className="mt-3 flex items-center gap-2.5"><IconTile name="star" tone="lilac" size={28} /><div className="flex-1"><div className="flex justify-between text-xs font-semibold"><span>Bond level {p.bond_level}</span><span>{p.bond_today}/60 today</span></div>
            <ProgressBar value={bondPct} tone="lilac" label="Bond progress" /></div></div>
          </Section>
          <Tabs tabs={[["care", "Care"], ["wardrobe", "Wardrobe"], ["room", "Room"]]} value={tab} onChange={setTab} />
          {tab === "care" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(p.asleep ? [["wake", "Wake up", "sun"], ["pet", "Gentle pat", "heart"]] : [["pet", "Pat", "heart"], ["play", "Play", "ball"], ["water", "Water", "fish"], ["dance", "Dance", "sparkle"], ["sleep", "Bedtime", "moon"]]).map(([a, l, i]) => (
                  <button key={a} className="card lift flex flex-col items-center gap-1.5 py-3 disabled:opacity-50" disabled={busy} onClick={() => care(a)}><IconTile name={i} tone={({ pet: "pink", play: "peach", water: "sky", dance: "lilac", sleep: "primary", wake: "butter" } as Record<string, string>)[a] ?? "primary"} size={36} /><span className="text-xs font-semibold">{l}</span></button>))}
              </div>
              {!p.asleep && <>
                <h3 className="eyebrow">Feed</h3>
                <div className="flex flex-wrap gap-2">{owned("food").length ? owned("food").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("feed", f.item_code)} title={f.item?.name}><ItemThumb item={f.item} size={26} /> ×{f.qty}</button>))
                  : <p className="text-sm text-muted">No food left. <Link to="/pet/shop" className="link">Buy some</Link> with coins earned from learning.</p>}</div>
                {owned("toy").length > 0 && <><h3 className="eyebrow">Toys</h3><div className="flex flex-wrap gap-2">{owned("toy").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("toy", f.item_code)} title={f.item?.name}><ItemThumb item={f.item} size={26} /> {f.item?.name}</button>))}</div></>}
              </>}
            </div>
          )}
          {tab === "wardrobe" && (
            <div className="space-y-3">
              {(["outfit", "hat", "accessory"] as const).map((slot) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.wear_slot === slot);
                return (
                  <div key={slot}><h3 className="eyebrow mb-1.5">{slot}</h3>
                    <div className="flex flex-wrap gap-2">
                      <button className={`pxc border-2 px-3 py-2 text-xs font-semibold ${!p[slot] ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => equip(slot, null)}>None</button>
                      {opts.map((it: any) => <button key={it.code} title={it.name} className={`pxc border-2 p-1 ${p[slot] === it.code ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => equip(slot, it.code)}><ItemThumb item={it} size={48} species={p.species} /></button>)}
                      {!opts.length && <span className="text-sm text-muted self-center">None yet — find some in the shop.</span>}
                    </div></div>);
              })}
              {d.settings.allowBreedSwitch && <div><h3 className="eyebrow mb-1.5">Look</h3><div className="flex flex-wrap gap-2">
                {d.breeds[p.species].filter((b: string) => inv.some((i) => i.item_code === b)).map((b: string) => <button key={b} title={BREED_LABEL(b)} className={`pxc border-2 p-1 ${p.breed === b ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => changeBreed(b)}><ItemThumb item={{ code: b, category: "breed" }} size={48} /></button>)}
              </div></div>}
            </div>
          )}
          {tab === "room" && (
            <div className="space-y-3">
              {Object.keys(ROOM_SLOT_LABEL).map((slot) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.room_slot === slot || (it && slot === "wallpaper" && it.category === "wallpaper") || (it && slot === "flooring" && it.category === "flooring"));
                const uniq = Array.from(new Map(opts.map((o: any) => [o.code, o])).values());
                return (
                  <div key={slot}><h3 className="eyebrow mb-1.5">{ROOM_SLOT_LABEL[slot]}</h3><div className="flex flex-wrap gap-2">
                    {!["wallpaper", "flooring"].includes(slot) && <button className={`pxc border-2 px-3 py-2 text-xs font-semibold ${!d.room[slot] ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => setRoom(slot, null)}>Empty</button>}
                    {uniq.map((it: any) => <button key={it.code} title={it.name} className={`pxc border-2 p-1 ${d.room[slot] === it.code ? "border-primary bg-primary-soft" : "border-edge"}`} onClick={() => setRoom(slot, it.code)}><ItemThumb item={it} size={40} /></button>)}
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
          <PageHeader back="/pet" title="Shop" sub="Spend coins you've earned from learning. Coins can't be bought." actions={<span className="hud bg-butter-soft !h-11 !text-xl"><Coin size={20} /> {s.coins}</span>} />
          <div className="frame hero-sky relative mb-5 h-28 overflow-hidden" style={{ ["--bc" as any]: "rgb(var(--plum))" }} aria-hidden="true"><Svg html={shopBanner(document.documentElement.classList.contains("night"))} className="absolute inset-0 block [&>svg]:h-full [&>svg]:w-full" /></div>
          <div className="mb-5 overflow-x-auto pb-1"><Tabs tabs={CATS} value={cat} onChange={setCat} /></div>
          {list.length === 0 ? <Empty title="Nothing here right now" /> : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {list.map((it: any) => {
                const have = !it.consumable && it.owned > 0;
                const short = it.price > s.coins;
                return (
                  <div key={it.code} className={`card lift flex flex-col items-center p-3 text-center ${it.locked ? "opacity-60" : ""}`}>
                    <Chip tone={RARITY_TONE[it.rarity] ?? "muted"} className="self-start text-[10px] capitalize">{it.rarity}</Chip>
                    <div className="my-2 grid h-20 w-full place-items-center pxc bg-sunken"><ItemThumb item={it} size={60} species={species} /></div>
                    <div className="text-sm font-semibold leading-tight">{it.name}</div>
                    <div className="mb-2 text-[11px] text-muted">{it.consumable && it.owned ? `You have ${it.owned}` : it.category === "food" ? `+${it.effect.hunger} food` : it.category === "toy" ? `+${it.effect.happiness} fun` : " "}</div>
                    {have ? <span className="chip bg-success-soft text-success-ink mt-auto"><Icon name="check" size={11} />Owned</span>
                      : it.locked ? <span className="chip mt-auto"><Icon name="lock" size={12} /> Level {it.level}</span>
                      : <button className={`btn btn-sm mt-auto w-full ${short ? "btn-soft" : "btn-primary"}`} disabled={short} onClick={() => open(it)} title={short ? `You need ${it.price - s.coins} more coins` : undefined}><Coin size={13} /> <span className="font-pixel text-sm">{it.price}</span></button>}
                  </div>
                );
              })}
            </div>
          )}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={`Buy ${confirm?.name}?`} footer={<><button className="btn btn-ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={buy}>{busy ? "Buying…" : <>Buy for <Coin /> {confirm?.price}</>}</button></>}>
            {confirm && <div className="flex items-center gap-4"><span className="grid h-24 w-24 shrink-0 place-items-center pxc bg-sunken"><ItemThumb item={confirm} size={80} species={species} /></span><p>You'll have <b>{s.coins - confirm.price}</b> coins left.{confirm.category === "breed" ? " You can switch your pet to this look in the wardrobe." : ""}</p></div>}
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
    <div className="relative min-h-screen hero-sky p-4 pb-40 sm:p-8 sm:pb-40">
      <Scene kind="garden" className="fixed inset-x-0 bottom-0 h-40" />
      <div className="relative mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between"><Logo size={34} /><span className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={`h-3 w-8 pxc ${i <= step ? "bg-primary" : "bg-surface"}`} style={{ border: "2px solid rgb(var(--plum))" }} />)}</span></div>
        <div className="px-card p-5 sm:p-8">
          <div className="mb-6 flex items-start gap-3"><IconTile name={step === 2 ? "heart" : "paw"} tone="pink" size={52} className="shrink-0" /><div className="speech pxc border-2 border-plum bg-surface p-3 text-sm font-medium">
            {step === 0 && <>Hi {user?.name.split(" ")[0]}! Every learner here has a pixel pet who grows with them. Which friend would you like?</>}
            {step === 1 && <>Lovely choice! What will you call them, and what are they like?</>}
            {step === 2 && <>Ready? Learning earns coins for food, toys and outfits. Your pet never gets sick — it's just happy to see you.</>}
          </div></div>
          {step === 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {(["cat", "dog", "rabbit"] as const).map((sp) => (
                <button key={sp} onClick={() => setF({ ...f, species: sp, breed: starter(sp) })} aria-pressed={f.species === sp}
                  className={`card lift p-4 text-center ${f.species === sp ? "!bg-primary-soft is-sel" : ""}`}>
                  <div className="flex justify-center"><PetSprite look={{ breed: starter(sp) }} anim={f.species === sp ? "happy" : "idle"} size={120} label={SPECIES_LABEL[sp]} /></div>
                  <div className="font-pixel mt-1 text-2xl">{SPECIES_LABEL[sp]}</div><div className="text-xs text-muted">{breeds[sp]?.length ?? 1} breeds to collect</div>
                </button>))}
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="sitting" size={170} /></div>
              <div className="space-y-4">
                <Field label="Name"><input className="input" maxLength={20} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Mochi" /></Field>
                <Field label="Personality"><div className="grid grid-cols-2 gap-2">{(meta.data?.personalities ?? ["cheerful", "curious", "calm", "playful", "brave"]).map((pp: string) => (
                  <button key={pp} type="button" onClick={() => setF({ ...f, personality: pp })} className={`pxc border-2 p-2.5 text-left text-sm transition ${f.personality === pp ? "border-primary bg-primary-soft" : "border-edge hover:border-primary/50"}`}><b className="capitalize">{pp}</b><span className="block text-xs text-muted">{PERSONALITY[pp]}</span></button>))}</div></Field>
                <p className="text-xs text-muted">More looks ({breeds[f.species]?.slice(1).map(BREED_LABEL).join(", ")}) can be unlocked in the shop later.</p>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="text-center">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="celebrating" size={190} /></div>
              <p className="font-pixel mt-2 text-3xl">{f.name}</p><p className="text-muted capitalize">{f.personality} {SPECIES_LABEL[f.species]?.toLowerCase()}</p>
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
