// The pet shop: picture tiles for each section, and a try-out of every item before buying it.
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Coin, Empty, Icon, Modal, Query, useToast } from "../../components/ui";
import { Art, ItemThumb, PetSprite, RoomStage, artUrl, isSurface, type RoomItem } from "../../components/Pet";
import { useT } from "../../lib/i18n";
import { useShop } from "./Pet";

type Tone = "peach" | "sky" | "butter" | "sage" | "lilac";
const TONE: Record<Tone, { bg: string; ink: string; ring: string }> = {
  peach: { bg: "bg-peach-soft", ink: "text-peach-ink", ring: "border-peach" },
  sky: { bg: "bg-sky-soft", ink: "text-sky-ink", ring: "border-sky" },
  butter: { bg: "bg-butter-soft", ink: "text-butter-ink", ring: "border-butter" },
  sage: { bg: "bg-sage-soft", ink: "text-sage-ink", ring: "border-sage" },
  lilac: { bg: "bg-lilac-soft", ink: "text-lilac-ink", ring: "border-lilac" },
};
const SECTIONS: { key: string; name: string; tone: Tone; art: string; dogArt?: string; slots?: string[]; kinds?: string[] }[] = [
  { key: "food", name: "Food and toys", tone: "peach", art: "food/steak", kinds: ["food", "toy", "powerup"] },
  { key: "wear", name: "Clothes and looks", tone: "sky", art: "home/rosette", kinds: ["hat", "accessory", "outfit", "breed"] },
  { key: "walls", name: "Walls and floors", tone: "butter", art: "room/wall_rose", slots: ["walls", "boards"] },
  { key: "window", name: "Windows and pictures", tone: "sky", art: "room/window_curtains", slots: ["window", "wall", "hang"] },
  { key: "furniture", name: "Furniture", tone: "peach", art: "room/armchair_blue", slots: ["storage", "side", "table", "rug"] },
  { key: "plant", name: "Plants and lanterns", tone: "sage", art: "room/plant_fig", slots: ["plant", "trail"] },
  { key: "corner", name: "Pet corner", tone: "lilac", art: "room/post_rose", dogArt: "room/kennel", slots: ["bed", "tower", "bowls", "corner", "toys"] },
];
const inSection = (i: any, s: (typeof SECTIONS)[number]) => (i.room_slot ? !!s.slots?.includes(i.room_slot) : !!s.kinds?.includes(i.category));
const SPOT_NOTE: Record<string, string> = { walls: "Walls", boards: "Floor", window: "Window", wall: "On the wall", hang: "Hangs up high", storage: "By the wall", side: "Beside the window", plant: "Plant", table: "Table", rug: "Rug", bed: "Bed", tower: "Play corner", bowls: "By the bowls", corner: "Corner", trail: "Hangs from the ceiling", toys: "On the floor" };
const HERO: Record<string, string[]> = { cat: ["cat_tabby", "cat_calico", "cat_tuxedo"], dog: ["dog_golden", "dog_corgi", "dog_dalmatian"] };

const ItemPic = ({ item }: { item: any }) => { const art = item.effect?.art;
  return art ? <img src={artUrl(art)} alt="" draggable={false} className={isSurface(art) ? "h-20 w-[84%] rounded-lg object-cover object-left" : "h-[4.75rem] max-w-[84%] object-contain"} /> : <ItemThumb item={item} size={76} />; };

/** The item where it will be: in the student's own room, on their pet, or in front of it. */
function TryOn({ item, tone, items, d, night }: { item: any; tone: Tone; items: Map<string, RoomItem>; d: any; night: boolean }) { const t = useT();
  const pet = d?.pet, look = pet ?? { breed: "cat_tabby" };
  if (item.room_slot) return (
    <RoomStage fit className="rounded-2xl border border-line" layout={{ ...d?.room, [item.room_slot]: item.code }} items={items} night={night} highlight={item.room_slot} place={item.room_slot === "bed" ? "bed" : "floor"}
      pet={<PetSprite look={look} anim="happy" size="100%" />} label={t("{item} in the room", { item: t(item.name) })} />);
  const worn = item.category === "breed" ? { ...look, breed: item.code } : item.wear_slot ? { ...look, [item.wear_slot]: item.code } : look;
  return (
    <div className={`flex h-52 items-end justify-center gap-5 overflow-hidden rounded-2xl pb-3 ${TONE[tone].bg}`}>
      <PetSprite look={worn} anim="happy" size={180} label={worn !== look ? t(item.name) : undefined} />
      {worn === look && <span className="mb-3 grid h-24 w-28 place-items-center">{item.effect?.art ? <Art k={item.effect.art} className="max-h-full max-w-full object-contain" /> : <ItemThumb item={item} size={84} />}</span>}
    </div>);
}

export function Shop() { const t = useT();
  const shop = useShop(); const pet = useQuery({ queryKey: ["pet"], queryFn: () => api.get("/pet") });
  const { user } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const [section, setSection] = useState("food"); const [chosen, setChosen] = useState<any>(null); const [busy, setBusy] = useState(false);
  const reqId = useRef("");
  const items = useMemo(() => new Map<string, any>((shop.data?.items ?? []).map((i: any) => [i.code, i])), [shop.data]);
  const see = (it: any) => { reqId.current = (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; setChosen(it); };
  const buy = async () => {
    setBusy(true);
    try {
      const r = await api.post("/shop/buy", { item_code: chosen.code, request_id: reqId.current });
      toast.ok(r.duplicate ? "Already bought — no extra coins taken." : t("Bought {name}!", { name: t(chosen.name) }));
      setChosen(null);
      for (const k of ["shop", "pet", "me", "dashboard"]) qc.invalidateQueries({ queryKey: [k] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Query q={shop}>{(s: any) => {
      const sold = s.items.filter((i: any) => i.for_sale), species: string = pet.data?.pet?.species === "dog" ? "dog" : "cat";
      const sections = SECTIONS.map((x) => ({ ...x, list: sold.filter((i: any) => inSection(i, x)) })).filter((x) => x.list.length), now = sections.find((x) => x.key === section) ?? sections[0];
      const has = (i: any) => !i.consumable && i.owned > 0, short = (i: any) => i.price - s.coins;
      const note = (i: any) => i.consumable && i.owned ? t("You have {n}", { n: i.owned }) : i.category === "food" ? t("+{n} food", { n: i.effect.hunger }) : i.category === "toy" ? t("+{n} fun", { n: i.effect.happiness }) : i.category === "powerup" ? t("Saves your streak") : i.category === "breed" ? t("New look") : i.room_slot ? t(SPOT_NOTE[i.room_slot]) : t("To wear");
      const about = (i: any) => has(i) ? t("You already have this.") : i.locked ? t("Opens at level {n}. You're at level {mine}.", { n: i.level, mine: s.level }) : short(i) > 0 ? t("You need {n} more coins.", { n: short(i) }) : t("You'll have {n} coins left.", { n: -short(i) });
      const where = (i: any) => i.room_slot ? t("Place it from the Room tab in your pet's home.") : i.category === "breed" ? t("You can switch your pet to this look in the wardrobe.") : i.wear_slot ? t("Put it on from the Wardrobe tab in your pet's home.") : i.category === "powerup" ? t("It covers one day you miss.") : t("Use it from the Care tab in your pet's home.");
      return (
        <div className="flex flex-col gap-3">
          <div className="relative flex min-h-24 shrink-0 items-center gap-4 overflow-hidden rounded-[1.375rem] bg-sky-soft px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1" data-tour="page-header">
              <Link to="/pet" className="link inline-flex items-center gap-1 text-xs"><Icon name="back" size={11} />{pet.data?.pet?.name ? t("Back to {name}", { name: pet.data.pet.name }) : t("Back to your pet")}</Link>
              <h1 className="h1">{t("Pet shop")}</h1>
              <p className="text-sm text-muted">{t("Spend coins you've earned from learning. Coins can't be bought.")}</p>
            </div>
            <div className="pointer-events-none -mb-3 hidden items-end gap-3 self-end md:flex" aria-hidden="true">{HERO[species].map((b) => <Art key={b} k={`pet/${b}`} className="h-20 w-auto" />)}</div>
            <span className="hud shrink-0 bg-butter-soft !h-12 !px-4 !text-2xl" data-tour="shop-wallet" aria-label={t("{n} coins", { n: s.coins })}><Coin size={22} /> {s.coins}</span>
          </div>
          {!now ? <Empty title="Nothing here right now" /> : <>
            <nav aria-label={t("Shop sections")} data-tour="shop-cats" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1 lg:grid lg:grid-cols-7">
              {sections.map((x) => { const art = species === "dog" && x.dogArt ? x.dogArt : x.art, on = x === now; return (
                <button key={x.key} onClick={(e) => { setSection(x.key); e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); }} aria-pressed={on}
                  className={`flex w-[6.75rem] shrink-0 flex-col items-center gap-1 rounded-2xl border-2 px-1.5 pb-2 pt-2.5 text-center transition hover:-translate-y-0.5 lg:w-auto ${TONE[x.tone].bg} ${TONE[x.tone].ink} ${on ? `${TONE[x.tone].ring} shadow-soft` : "border-transparent"}`}>
                  <span className="grid h-[3.25rem] w-full place-items-center"><img src={artUrl(art)} alt="" draggable={false} className={isSurface(art) ? "h-10 w-14 rounded-md object-cover object-left" : "h-[3.25rem] w-[3.25rem] object-contain"} /></span>
                  <span className="font-display text-sm font-bold leading-tight">{t(x.name)}</span><span className="num mt-auto text-xs">{x.list.length}</span>
                </button>); })}
            </nav>
            <h2 className="h2 mt-1">{t(now.name)}</h2>
            <div data-tour="shop-grid" className="grid grid-cols-2 gap-3 sm:grid-cols-4 min-[1200px]:grid-cols-6">
              {now.list.map((it: any) => (
                <div key={it.code} className="card flex flex-col items-center gap-2 p-2.5 text-center">
                  <button className={`grid h-28 w-full place-items-center rounded-xl transition hover:ring-2 hover:ring-primary/50 ${TONE[now.tone].bg}`} onClick={() => see(it)} aria-label={t("Try {name}", { name: t(it.name) })}><ItemPic item={it} /></button>
                  <div className="leading-tight"><div className="font-display text-sm font-bold">{t(it.name)}</div><div className="mt-0.5 text-xs text-muted">{note(it)}</div></div>
                  {has(it) ? <span className="chip mt-auto min-h-9 bg-success-soft text-success-ink"><Icon name="check" size={12} />{t("Yours")}</span>
                    : it.locked ? <span className="chip mt-auto min-h-9 bg-sunken text-muted"><Icon name="lock" size={12} />{t("Level {n}", { n: it.level })}</span>
                    : <button className="btn btn-soft mt-auto w-full" disabled={short(it) > 0} onClick={() => see(it)} title={short(it) > 0 ? t("You need {n} more coins", { n: short(it) }) : undefined} aria-label={t("Look at {name}, {n} coins", { name: t(it.name), n: it.price })}><Coin size={14} /><span className="num">{it.price}</span></button>}
                </div>))}
            </div></>}
          <Modal open={!!chosen} onClose={() => setChosen(null)} title={t(chosen?.name ?? "")} footer={chosen && <><button className="btn btn-ghost" onClick={() => setChosen(null)}>{t("Close")}</button>
            {!has(chosen) && !chosen.locked && <button className="btn btn-primary" disabled={busy || short(chosen) > 0} onClick={buy}>{busy ? t("Buying…") : <>{t("Buy for")} <Coin /> {chosen.price}</>}</button>}</>}>
            {chosen && <><TryOn item={chosen} tone={now?.tone ?? "sky"} items={items} d={pet.data} night={!!user?.prefs.night} />
              <p className="mt-3 font-semibold">{about(chosen)}</p><p className="text-sm text-muted">{where(chosen)}</p></>}
          </Modal>
        </div>
      );
    }}</Query>
  );
}
