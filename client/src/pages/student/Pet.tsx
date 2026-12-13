// Pet home (care, wardrobe, room), shop, and first-time adoption.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Chip, Coin, Cols, Empty, Field, Icon, IconTile, Logo, Modal, ProgressBar, Query, Scene, Svg, Tabs, useToast, Window } from "../../components/ui";
import { EVENT_ANIM, ItemThumb, MOOD_ANIM, PetSprite, RoomStage, type PetAnim } from "../../components/Pet";
import { shopBanner } from "../../pixel/kit.js";
import { useT } from "../../lib/i18n";

const SPECIES_LABEL: Record<string, string> = { cat: "Cat", dog: "Dog", rabbit: "Rabbit" };
const BREED_LABEL = (b: string) => b.split("_")[1].replace(/^\w/, (c) => c.toUpperCase());
const PERSONALITY: Record<string, string> = { cheerful: "Always happy to see you", curious: "Loves new things to learn", calm: "Patient and gentle", playful: "Full of energy", brave: "Never gives up" };
const ROOM_SLOT_LABEL: Record<string, string> = { furniture: "Furniture", desk: "Desk", seat: "Seat", tabletop: "On the desk", window: "Window", wall: "Wall", shelf: "Shelf", lamp: "Lamp", plant: "Plant", rug: "Rug", floor: "Floor item", wallpaper: "Wallpaper", flooring: "Floor" };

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

export function PetHome() { const t = useT();
  const q = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user } = useAuth();
  const [tab, setTab] = useState<"care" | "wardrobe" | "room">("care");
  return (
    <Query q={q}>{(d: any) => d.pet ? <PetInner d={d} tab={tab} setTab={setTab} night={!!user?.prefs.night} /> : <Empty title="No pet yet" action={<Link className="btn btn-primary" to="/adopt">{t("Adopt a pet")}</Link>} />}</Query>
  );
}

const TILE_BTN = (on: boolean) => `group relative flex flex-col items-center gap-1 rounded-2xl p-2 text-center transition ${on ? "bg-primary-soft is-sel" : "bg-sunken hover:-translate-y-0.5 hover:bg-primary-soft/50"}`;
const ROOM_SLOT_ICON: Record<string, string> = { wallpaper: "image", flooring: "archive", window: "sun", wall: "pin", shelf: "book", lamp: "bolt", plant: "leaf", furniture: "sofa", desk: "edit", seat: "sofa", tabletop: "star", rug: "flag", floor: "paw" };

function PetInner({ d, tab, setTab, night }: { d: any; tab: "care" | "wardrobe" | "room"; setTab: (toast: any) => void; night: boolean }) { const t = useT();
  const p = d.pet; const qc = useQueryClient(); const toast = useToast();
  const { anim, play, flip } = useAnim(p);
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [slot, setSlot] = useState<string>("furniture");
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
  const changeBreed = async (breed: string) => { try { await api.patch("/pet", { breed }); play("surprised"); refresh(); } catch (e) { toast.err(e); } };
  const bondPct = Math.round(((p.bond_xp % 100) / 100) * 100);
  const optionsFor = (s: string) => {
    const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && (it.room_slot === s || (s === "wallpaper" && it.category === "wallpaper") || (s === "flooring" && it.category === "flooring")));
    return Array.from(new Map(opts.map((o: any) => [o.code, o])).values()) as any[];
  };
  const isNight = night || !!p.asleep;
  const meters: [string, number, string, string][] = [["Food", p.hunger, "peach", "fish"], ["Happiness", p.happiness, "pink", "heart"], ["Energy", p.energy, "sky", "bolt"]];
  return (
    <div className="fit flex flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3" data-tour="page-header">
        <div className="flex min-w-0 items-center gap-3">
          <IconTile name="paw" tone="pink" size={46} className="hidden -rotate-3 sm:inline-grid" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum))", borderRadius: 14 }} />
          <div className="min-w-0">
            {renaming ? (
              <div className="flex max-w-sm gap-2"><input className="input" aria-label={t("Pet name")} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} autoFocus /><button className="btn btn-primary btn-sm" onClick={rename} disabled={!name.trim()}>{t("Save")}</button><button className="btn btn-ghost btn-sm" onClick={() => setRenaming(false)}>{t("Cancel")}</button></div>
            ) : <h1 className="h1 flex items-center gap-2">{p.name}<button className="btn btn-ghost btn-sm btn-icon" onClick={() => setRenaming(true)} aria-label={t("Rename")} title={t("Rename")}><Icon name="pencil" size={13} /></button></h1>}
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-muted"><Chip tone="pink">{t(SPECIES_LABEL[p.species])}</Chip><Chip tone="peach">{t(BREED_LABEL(p.breed))}</Chip><Chip tone="lilac"><span className="capitalize">{t(p.personality)}</span></Chip><span className="hidden md:inline">{PERSONALITY[p.personality] ? t(PERSONALITY[p.personality]) : ""}</span></p>
          </div>
        </div>
        <Link to="/pet/shop" className="btn btn-primary" data-tour="pet-shop-link"><Icon name="bag" size={14} /> {t("Shop")}<span className="ml-1 inline-flex items-center gap-1 rounded-lg bg-white/25 px-1.5 py-0.5 font-pixel"><Coin size={13} />{d.stats.coins}</span></Link>
      </div>

      <div className="row row-fill row-stretch g-4">
        <div className="col-lg"><Window tour="pet-stage" title={`${p.name}'s room`} icon="home" bar="lilac-soft" className="lg:min-h-0" bodyClass="flex flex-col gap-3 p-3 lg:flex-1 lg:min-h-0 lg:justify-center"
          actions={<span className="text-xs font-sans text-muted">{tab === "room" ? t("Tap furniture to change it") : p.asleep ? t("Sleeping") : `Feeling ${p.mood}`}</span>}>
          <div className="mx-auto w-full lg:max-w-[calc((100dvh-19rem)*16/9)]">
            <div className="overflow-hidden rounded-2xl" style={{ border: "2px solid rgb(var(--plum))" }}>
              <RoomStage layout={d.room} items={items} night={isNight} edit={tab === "room"} selected={tab === "room" ? slot : null} onPick={(s) => setSlot(s)} label={`${p.name}'s room`}
                pet={
                  <button type="button" className="relative" onClick={() => !busy && care(p.asleep ? "wake" : "pet")} aria-label={p.asleep ? t("Wake {name}", { name: p.name }) : t("Pat {name}", { name: p.name })} title={p.asleep ? "Wake up" : "Pat"}>
                    <PetSprite look={p} anim={anim} size={110} label={`${p.name} is ${anim}`} flip={flip} />
                    {bubble && <span className="anim-pop absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 border-plum bg-surface px-2.5 py-1 font-pixel text-base">{bubble === "heart" ? <span className="text-pink-ink"><Icon name="heart" size={16} label="love" /></span> : bubble}</span>}
                  </button>
                } />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {meters.map(([l, v, tone, ic]) => (
              <div key={l} className="flex items-center gap-2 rounded-2xl bg-sunken px-2.5 py-2"><IconTile name={ic} tone={tone} size={28} /><div className="min-w-0 flex-1"><div className="flex justify-between text-[0.6875rem] font-semibold"><span>{t(l)}</span><span className="font-pixel text-[0.8125rem]">{v}%</span></div><ProgressBar value={v} tone={tone} label={`${t(l)} ${v}%`} /></div></div>))}
            <div className="flex items-center gap-2 rounded-2xl bg-sunken px-2.5 py-2"><IconTile name="star" tone="lilac" size={28} /><div className="min-w-0 flex-1"><div className="flex justify-between text-[0.6875rem] font-semibold"><span>{t("Bond {n}", { n: p.bond_level })}</span><span>{p.bond_today}/60</span></div><ProgressBar value={bondPct} tone="lilac" label="Bond progress" /></div></div>
          </div>
          <p className="text-center text-xs text-muted" aria-live="polite">{p.asleep ? t("{name} is sleeping.", { name: p.name }) : t("{name} feels {mood}.", { name: p.name, mood: t(p.mood) })} {t("Pets never get sick or run away. They're just happier when you visit.")}</p>
        </Window></div>

        <div className="col-lg-auto lg:w-[23.75rem]"><Window title="Pet care" icon="heart" bar="pink-soft" fill className="lg:min-h-0" bodyClass="p-3">
          <div data-tour="pet-tabs" className="mb-3"><Tabs tabs={[["care", "Care"], ["wardrobe", "Wardrobe"], ["room", "Room"]]} value={tab} onChange={setTab} /></div>
          <div data-tour="pet-panel">
          {tab === "care" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(p.asleep ? [["wake", "Wake up", "sun"], ["pet", "Gentle pat", "heart"]] : [["pet", "Pat", "heart"], ["play", "Play", "ball"], ["water", "Water", "fish"], ["dance", "Dance", "sparkle"], ["sleep", "Bedtime", "moon"]]).map(([a, l, i]) => (
                  <button key={a} className="flex flex-col items-center gap-1.5 rounded-2xl bg-sunken py-3 transition hover:-translate-y-0.5 hover:bg-primary-soft/60 disabled:opacity-50" disabled={busy} onClick={() => care(a)}><IconTile name={i} tone={({ pet: "pink", play: "peach", water: "sky", dance: "lilac", sleep: "primary", wake: "butter" } as Record<string, string>)[a] ?? "primary"} size={36} /><span className="text-xs font-semibold">{t(l)}</span></button>))}
              </div>
              {!p.asleep && <>
                <h3 className="eyebrow">{t("Feed")}</h3>
                <div className="flex flex-wrap gap-2">{owned("food").length ? owned("food").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("feed", f.item_code)} title={t(f.item?.name ?? "")}><ItemThumb item={f.item} size={26} /> ×{f.qty}</button>))
                  : <p className="text-sm text-muted">{t("No food left.")} <Link to="/pet/shop" className="link">{t("Buy some")}</Link> {t("with coins earned from learning.")}</p>}</div>
                {owned("toy").length > 0 && <><h3 className="eyebrow">{t("Toys")}</h3><div className="flex flex-wrap gap-2">{owned("toy").map((f) => (
                  <button key={f.item_code} className="btn btn-soft btn-sm" disabled={busy} onClick={() => care("toy", f.item_code)} title={t(f.item?.name ?? "")}><ItemThumb item={f.item} size={26} /> {t(f.item?.name ?? "")}</button>))}</div></>}
              </>}
            </div>
          )}
          {tab === "wardrobe" && (
            <div className="space-y-4">
              {(["outfit", "hat", "accessory"] as const).map((ws) => {
                const opts = inv.map((i) => items.get(i.item_code)).filter((it: any) => it && it.wear_slot === ws);
                return (
                  <div key={ws}><h3 className="eyebrow mb-1.5">{ws === "outfit" ? t("Outfits") : ws === "hat" ? t("Hats") : t("Accessories")}</h3>
                    <div className="grid grid-cols-4 gap-2">
                      <button className={TILE_BTN(!p[ws])} onClick={() => equip(ws, null)} aria-pressed={!p[ws]}><span className="grid h-11 w-11 place-items-center text-faint"><Icon name="close" size={18} /></span><span className="text-[0.6562rem] font-semibold">{t("None")}</span></button>
                      {opts.map((it: any) => <button key={it.code} title={t(it.name)} aria-pressed={p[ws] === it.code} className={TILE_BTN(p[ws] === it.code)} onClick={() => equip(ws, it.code)}><ItemThumb item={it} size={44} species={p.species} /><span className="line-clamp-1 text-[0.6562rem] font-semibold">{it.name}</span></button>)}
                    </div>
                    {!opts.length && <p className="mt-1.5 text-xs text-muted">{t("None yet.")} <Link to="/pet/shop" className="link">{t("Find some in the shop.")}</Link></p>}
                  </div>);
              })}
              {d.settings.allowBreedSwitch && <div><h3 className="eyebrow mb-1.5">{t("Look")}</h3><div className="grid grid-cols-4 gap-2">
                {d.breeds[p.species].filter((b: string) => inv.some((i) => i.item_code === b)).map((b: string) => <button key={b} title={BREED_LABEL(b)} aria-pressed={p.breed === b} className={TILE_BTN(p.breed === b)} onClick={() => changeBreed(b)}><ItemThumb item={{ code: b, category: "breed" }} size={44} /><span className="text-[0.6562rem] font-semibold">{BREED_LABEL(b)}</span></button>)}
              </div></div>}
            </div>
          )}
          {tab === "room" && (
            <div className="space-y-3">
              <div>
                <h3 className="eyebrow mb-1.5">{t("Choose a spot")}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(ROOM_SLOT_LABEL).map((s) => (
                    <button key={s} onClick={() => setSlot(s)} aria-pressed={slot === s} className={`chip !py-1.5 !text-xs transition ${slot === s ? "bg-primary text-white" : "bg-sunken text-ink hover:bg-primary-soft"}`}><Icon name={ROOM_SLOT_ICON[s] ?? "star"} size={12} />{t(ROOM_SLOT_LABEL[s])}</button>))}
                </div>
              </div>
              <div>
                <h3 className="eyebrow mb-1.5">{t("{slot}: your items", { slot: t(ROOM_SLOT_LABEL[slot]) })}</h3>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
                  {!["wallpaper", "flooring"].includes(slot) && <button className={TILE_BTN(!d.room[slot])} aria-pressed={!d.room[slot]} onClick={() => setRoom(slot, null)}><span className="grid h-12 w-12 place-items-center text-faint"><Icon name="close" size={18} /></span><span className="text-[0.6562rem] font-semibold">{t("Empty")}</span></button>}
                  {optionsFor(slot).map((it: any) => <button key={it.code} title={t(it.name)} aria-pressed={d.room[slot] === it.code} className={TILE_BTN(d.room[slot] === it.code)} onClick={() => setRoom(slot, it.code)}><ItemThumb item={it} size={48} /><span className="line-clamp-1 text-[0.6562rem] font-semibold">{it.name}</span></button>)}
                </div>
                <Link to="/pet/shop" className="btn-quiet mt-2 text-xs"><Icon name="bag" size={12} />{t("Get more in the shop")}</Link>
              </div>
            </div>
          )}
          </div>
        </Window></div>
      </div>
    </div>
  );
}

const RARITY_TONE: Record<string, string> = { common: "muted", rare: "info", epic: "lilac", legendary: "warn" };
const CATS: [string, string][] = [["all", "All"], ["food", "Food"], ["toy", "Toys"], ["outfit", "Outfits"], ["hat", "Hats"], ["accessory", "Accessories"], ["breed", "Looks"], ["decor", "Room"], ["wallpaper", "Walls"], ["flooring", "Floors"], ["seasonal", "Seasonal"], ["collectible", "Collectibles"], ["powerup", "Power-ups"]];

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
      toast.ok(r.duplicate ? "Already bought — no extra coins taken." : `Bought ${confirm.name}!`);
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["shop"] }); qc.invalidateQueries({ queryKey: ["pet"] }); qc.invalidateQueries({ queryKey: ["me"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const open = (it: any) => { reqId.current = (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; setConfirm(it); };
  const species = pet.data?.pet?.species;
  return (
    <Query q={shop}>{(s: any) => {
      const list = s.items.filter((i: any) => i.available && i.price !== null && (cat === "all" || i.category === cat) && !i.species_mismatch);
      const counts = new Map<string, number>();
      for (const i of s.items) if (i.available && i.price !== null && !i.species_mismatch) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
      const cats = CATS.filter(([k]) => k === "all" || counts.get(k));
      return (
        <div className="fit flex flex-col gap-3">
          <div className="hero-sky relative flex shrink-0 items-center justify-between gap-3 overflow-hidden rounded-[1.375rem] px-5 py-4" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum))" }}>
            <Svg html={shopBanner(document.documentElement.classList.contains("night"))} className="pointer-events-none absolute inset-y-0 right-24 hidden w-[46%] md:block [&>svg]:h-full [&>svg]:w-full" style={{ maskImage: "linear-gradient(to right, transparent, #000 30%)", WebkitMaskImage: "linear-gradient(to right, transparent, #000 30%)" }} />
            <div className="relative" data-tour="page-header">
              <Link to="/pet" className="link inline-flex items-center gap-1 text-xs"><Icon name="back" size={11} />{pet.data?.pet?.name ? t("Back to {name}", { name: pet.data.pet.name }) : t("Back to your pet")}</Link>
              <h1 className="h1">{t("Pet shop")}</h1>
              <p className="text-sm text-muted">{t("Spend coins you've earned from learning. Coins can't be bought.")}</p>
            </div>
            <span className="hud relative bg-butter-soft !h-12 !px-4 !text-2xl" data-tour="shop-wallet" aria-label={t("{n} coins", { n: s.coins })}><Coin size={22} /> {s.coins}</span>
          </div>
          <div className="row row-fill row-stretch g-3">
            <div className="col-lg-auto lg:w-[13.5rem]"><nav aria-label={t("Shop sections")} data-tour="shop-cats" className="card flex gap-1 overflow-x-auto p-2 no-scrollbar lg:flex-col lg:overflow-y-auto">
              {cats.map(([k, l]) => (
                <button key={k} onClick={() => setCat(k)} aria-pressed={cat === k} className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${cat === k ? "bg-primary text-white shadow-[0_2px_0_rgb(var(--primary-ink))]" : "text-muted hover:bg-sunken hover:text-ink"}`}>
                  {t(l)}<span className={`font-pixel text-xs ${cat === k ? "text-white/80" : "text-faint"}`}>{k === "all" ? [...counts.values()].reduce((a, b) => a + b, 0) : counts.get(k)}</span>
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
                        <div className="flex w-full items-center justify-between"><Chip tone={RARITY_TONE[it.rarity] ?? "muted"} className="text-[0.625rem] capitalize">{t(it.rarity)}</Chip>{it.season && <Chip tone="peach" className="text-[0.625rem] capitalize">{t(it.season)}</Chip>}</div>
                        <div className="my-2 grid h-20 w-full place-items-center rounded-xl bg-sunken"><ItemThumb item={it} size={60} species={species} /></div>
                        <div className="text-sm font-semibold leading-tight">{t(it.name)}</div>
                        <div className="mb-2 text-[0.6875rem] text-muted">{it.consumable && it.owned ? t("You have {n}", { n: it.owned }) : it.category === "food" ? t("+{n} food", { n: it.effect.hunger }) : it.category === "toy" ? t("+{n} fun", { n: it.effect.happiness }) : it.room_slot ? `${t("Room")} · ${t(ROOM_SLOT_LABEL[it.room_slot] ?? it.room_slot)}` : " "}</div>
                        {have ? <span className="chip bg-success-soft text-success-ink mt-auto"><Icon name="check" size={11} />{t("Owned")}</span>
                          : it.locked ? <span className="chip mt-auto bg-sunken text-muted"><Icon name="lock" size={12} /> {t("Level {n}", { n: it.level })}</span>
                          : <button className={`btn btn-sm mt-auto w-full ${short ? "btn-soft" : "btn-primary"}`} disabled={short} onClick={() => open(it)} title={short ? t("You need {n} more coins", { n: it.price - s.coins }) : undefined}><Coin size={13} /> <span className="font-pixel text-sm">{it.price}</span></button>}
                      </div>
                    );
                  })}
                </Cols>
              )}
            </div></div>
          </div>
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={`Buy ${confirm?.name}?`} footer={<><button className="btn btn-ghost" onClick={() => setConfirm(null)}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy} onClick={buy}>{busy ? t("Buying…") : <>{t("Buy for")} <Coin /> {confirm?.price}</>}</button></>}>
            {confirm && <div className="flex items-center gap-4"><span className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-sunken"><ItemThumb item={confirm} size={80} species={species} /></span><p>{t("You'll have {n} coins left.", { n: s.coins - confirm.price })}{confirm.category === "breed" ? ` ${t("You can switch your pet to this look in the wardrobe.")}` : confirm.room_slot ? ` ${t("Place it from the Room tab in your pet's home.")}` : ""}</p></div>}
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
    try { await api.post("/pet/adopt", f); await refresh(); toast.ok(`Welcome home, ${f.name}!`); nav("/", { replace: true }); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const breeds: Record<string, string[]> = meta.data?.breeds ?? { cat: ["cat_tabby"], dog: ["dog_beagle"], rabbit: ["rabbit_snow"] };
  const starter = (sp: string) => breeds[sp]?.[0];
  return (
    <div className="safe-top relative min-h-screen hero-sky p-4 pb-40 sm:p-8 sm:pb-40">
      <Scene kind="garden" className="fixed inset-x-0 bottom-0 h-40" />
      <div className="relative mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between"><Logo size={34} /><span className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={`h-3 w-8 pxc ${i <= step ? "bg-primary" : "bg-surface"}`} style={{ border: "2px solid rgb(var(--plum))" }} />)}</span></div>
        <div className="px-card p-5 sm:p-8">
          <div className="mb-6 flex items-start gap-3"><IconTile name={step === 2 ? "heart" : "paw"} tone="pink" size={52} className="shrink-0" /><div className="speech pxc border-2 border-plum bg-surface p-3 text-sm font-medium">
            {step === 0 && t("Hi {name}! Every learner here has a pixel pet who grows with them. Which friend would you like?", { name: user?.name.split(" ")[0] ?? "" })}
            {step === 1 && <>{t("Lovely choice! What will you call them, and what are they like?")}</>}
            {step === 2 && <>{t("Ready? Learning earns coins for food, toys and outfits. Your pet never gets sick — it's just happy to see you.")}</>}
          </div></div>
          {step === 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {(["cat", "dog", "rabbit"] as const).map((sp) => (
                <button key={sp} onClick={() => setF({ ...f, species: sp, breed: starter(sp) })} aria-pressed={f.species === sp}
                  className={`card lift p-4 text-center ${f.species === sp ? "!bg-primary-soft is-sel" : ""}`}>
                  <div className="flex justify-center"><PetSprite look={{ breed: starter(sp) }} anim={f.species === sp ? "happy" : "idle"} size={120} label={t(SPECIES_LABEL[sp])} /></div>
                  <div className="font-pixel mt-1 text-2xl">{t(SPECIES_LABEL[sp])}</div><div className="text-xs text-muted">{t("{n} breeds to collect", { n: breeds[sp]?.length ?? 1 })}</div>
                </button>))}
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="sitting" size={170} /></div>
              <div className="space-y-4">
                <Field label="Name"><input className="input" maxLength={20} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("e.g. Mochi")} /></Field>
                <Field label="Personality"><div className="grid grid-cols-2 gap-2">{(meta.data?.personalities ?? ["cheerful", "curious", "calm", "playful", "brave"]).map((pp: string) => (
                  <button key={pp} type="button" onClick={() => setF({ ...f, personality: pp })} className={`pxc border-2 p-2.5 text-left text-sm transition ${f.personality === pp ? "border-primary bg-primary-soft" : "border-edge hover:border-primary/50"}`}><b className="capitalize">{t(pp)}</b><span className="block text-xs text-muted">{t(PERSONALITY[pp] ?? "")}</span></button>))}</div></Field>
                <p className="text-xs text-muted">{t("More looks ({list}) can be unlocked in the shop later.", { list: (breeds[f.species]?.slice(1) ?? []).map((b: string) => t(BREED_LABEL(b))).join(", ") })}</p>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="text-center">
              <div className="flex justify-center"><PetSprite look={{ breed: f.breed }} anim="celebrating" size={190} /></div>
              <p className="font-pixel mt-2 text-3xl">{f.name}</p><p className="text-muted capitalize">{t(f.personality)} {t(SPECIES_LABEL[f.species] ?? "").toLowerCase()}</p>
            </div>
          )}
          <div className="mt-6 flex justify-between">
            <button className="btn btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("Back")}</button>
            {step < 2 ? <button className="btn btn-primary" disabled={(step === 0 && !f.species) || (step === 1 && !f.name.trim())} onClick={() => setStep(step + 1)}>{t("Next")}</button>
              : <button className="btn btn-primary" disabled={busy} onClick={adopt}>{busy ? t("Adopting…") : `Adopt ${f.name}`}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
