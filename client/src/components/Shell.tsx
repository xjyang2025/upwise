// App shell: role-aware navigation (sidebar on desktop, bottom bar on mobile), notifications, quick stats.
import React, { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { LangPicker } from "./LangPicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { dateLocale, relTime } from "../lib/format";
import { Coin, Icon, Logo, ProgressBar, Scene, Vignette } from "./ui";
import { useT } from "../lib/i18n";
import { GuideButton, useTour } from "./Tour";

type Item = { to: string; label: string; icon: string; end?: boolean };
const NAV: Record<string, { group?: string; items: Item[] }[]> = {
  student: [
    { items: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "note" }, { to: "/activities", label: "Practice", icon: "puzzle" }, { to: "/courses", label: "Courses", icon: "book" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
    { group: "My learning", items: [{ to: "/planner", label: "Planner", icon: "flag" }, { to: "/mistakes", label: "Mistake notebook", icon: "target" }, { to: "/grades", label: "Grades", icon: "chart" }, { to: "/journey", label: "Journey", icon: "map" }, { to: "/materials", label: "Materials", icon: "file" }] },
    { group: "Fun", items: [{ to: "/pet", label: "My pet", icon: "paw", end: true }, { to: "/pet/shop", label: "Shop", icon: "bag" }] },
    { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "pin" }, { to: "/messages", label: "Messages", icon: "bell" }] },
  ],
  teacher: [
    { items: [{ to: "/teach", label: "Teacher desk", icon: "home", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
    { group: "Teaching", items: [{ to: "/teach/assignments", label: "Homework & marking", icon: "check" }, { to: "/teach/answer-keys", label: "Answer keys", icon: "lock" }, { to: "/teach/materials", label: "Materials", icon: "file" }, { to: "/teach/activities", label: "Activities", icon: "puzzle" }, { to: "/teach/gradebook", label: "Gradebook", icon: "chart" }, { to: "/teach/assistant", label: "AI assistant", icon: "sparkle" }] },
    { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "pin" }, { to: "/messages", label: "Messages", icon: "bell" }] },
  ],
};
NAV.admin = [
  { items: [{ to: "/admin", label: "Centre overview", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/courses", label: "Courses & classes", icon: "school" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }] },
  { group: "Operations", items: [{ to: "/admin/reports", label: "Reports", icon: "chart" }, { to: "/admin/fees", label: "Fees", icon: "coin" }, { to: "/admin/settings", label: "Settings", icon: "gear" }, { to: "/admin/audit", label: "Audit & system", icon: "shield" }] },
  { group: "Teaching", items: [{ to: "/teach", label: "Teaching view", icon: "book" }, { to: "/teach/assignments", label: "Homework & marking", icon: "check" }, { to: "/teach/answer-keys", label: "Answer keys", icon: "lock" }, { to: "/teach/activities", label: "Activities", icon: "puzzle" }] },
  { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "pin" }, { to: "/messages", label: "Messages", icon: "bell" }] },
];
// An administrator who also teaches (often the only teacher): teaching first, the centre's admin pages grouped below.
NAV.admin_teacher = [
  { items: [{ to: "/teach", label: "Teacher desk", icon: "home", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
  { group: "Teaching", items: NAV.teacher[1].items },
  { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "pin" }, { to: "/messages", label: "Messages", icon: "bell" }] },
  { group: "Centre admin", items: [{ to: "/admin", label: "Centre overview", icon: "school", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/courses", label: "Courses & classes", icon: "book" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/admin/reports", label: "Reports", icon: "chart" }, { to: "/admin/fees", label: "Fees", icon: "coin" }, { to: "/admin/settings", label: "Settings", icon: "gear" }, { to: "/admin/audit", label: "Audit & system", icon: "shield" }] },
];
const MOBILE: Record<string, Item[]> = {
  student: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "note" }, { to: "/activities", label: "Practice", icon: "puzzle" }, { to: "/pet", label: "Pet", icon: "paw", end: true }],
  teacher: [{ to: "/teach", label: "Today", icon: "home", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/teach/assignments", label: "Marking", icon: "check" }, { to: "/calendar", label: "Calendar", icon: "calendar" }],
  admin: [{ to: "/admin", label: "Centre", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/teach/assignments", label: "Marking", icon: "check" }],
};
// Administrators on teaching pages get the teaching tabs, with "Centre" first to switch back.
const ADMIN_TEACHING: Item[] = [{ to: "/admin", label: "Centre", icon: "school", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/teach/assignments", label: "Assignments", icon: "check" }, { to: "/teach/answer-keys", label: "Keys", icon: "key" }, { to: "/teach/gradebook", label: "Gradebook", icon: "chart" }];
const ADMIN_MOBILE: Item[] = [{ to: "/admin", label: "Centre", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/teach", label: "Teaching", icon: "book" }];

function NavItem({ it, onClick }: { it: Item; onClick?: () => void }) {
  const t = useT();
  return (
    <NavLink to={it.to} end={it.end} onClick={onClick} aria-label={t(it.label)} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
      <span className="nav-ico" aria-hidden="true"><Icon name={it.icon} size={16} /></span><span className="truncate">{t(it.label)}</span>
    </NavLink>
  );
}

function useOutside(ref: React.RefObject<HTMLElement>, close: () => void) {
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, [ref, close]);
}

function Notifications() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api.get("/notifications"), refetchInterval: 45_000 });
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  const readAll = async () => { await api.post("/notifications/read", {}); qc.invalidateQueries({ queryKey: ["notifications"] }); };
  const go = async (n: any) => { setOpen(false); if (!n.read_at) { await api.post("/notifications/read", { ids: [n.id] }); qc.invalidateQueries({ queryKey: ["notifications"] }); } if (n.link) nav(n.link); };
  const unread = q.data?.unread ?? 0;
  return (
    <div className="relative" ref={ref} data-tour="notifications">
      <button className="btn btn-ghost btn-sm btn-icon relative" onClick={() => setOpen(!open)} aria-label={`${t("Notifications")}${unread ? ` (${unread})` : ""}`} aria-expanded={open}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 num text-[0.625rem] text-white ring-2 ring-canvas">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="window pop-in absolute right-0 top-11 z-40 w-[min(92vw,380px)] max-sm:fixed max-sm:inset-x-2 max-sm:top-16 max-sm:w-auto">
          <div className="window-bar justify-between"><span className="window-dots" aria-hidden="true"><i /><i /><i /></span><span className="flex-1">{t("Notifications")}</span>{unread > 0 && <button className="link text-xs" onClick={readAll}>{t("Mark all read")}</button>}</div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {(q.data?.items ?? []).length === 0 && <li className="p-6 text-center text-sm text-muted"><Vignette seed="caught-up" size={64} /><p className="font-display font-semibold text-ink mt-1">{t("All caught up")}</p></li>}
            {(q.data?.items ?? []).map((n: any) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`w-full text-left px-3 py-2.5 border-b border-line hover:bg-primary-soft/50 flex gap-2.5 ${n.read_at ? "opacity-70" : ""}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
                  <span className="min-w-0"><span className="block text-sm font-semibold">{n.title}</span>{n.body && <span className="block text-xs text-muted line-clamp-2">{n.body}</span>}<span className="block text-[0.6875rem] text-faint mt-0.5">{relTime(n.created_at)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StudentHud() {
  const t = useT();
  const q = useQuery({ queryKey: ["rewards"], queryFn: () => api.get("/me/rewards"), staleTime: 30_000 });
  const s = q.data?.stats;
  if (!s) return null;
  return (
    <div className="flex items-center gap-1.5" data-tour="hud">
      <Link to="/journey" className="hud bg-peach-soft max-[380px]:!hidden" title={t("{n}-day streak", { n: s.streak })} aria-label={t("{n}-day streak", { n: s.streak })}><span className="text-streak"><Icon name="flame" size={16} /></span>{s.streak}</Link>
      <Link to="/pet/shop" className="hud bg-butter-soft" title={t("{n} coins", { n: s.coins })} aria-label={t("{n} coins", { n: s.coins })}><Coin size={15} />{s.coins}</Link>
      <Link to="/journey" className="hud bg-lilac-soft max-sm:!hidden" title={t("Level {n}", { n: s.level })} aria-label={t("Level {n}", { n: s.level })}><span className="text-lilac-ink"><Icon name="star" size={15} /></span>Lv {s.level}</Link>
    </div>
  );
}

function LevelCard() {
  const t = useT();
  const q = useQuery({ queryKey: ["rewards"], queryFn: () => api.get("/me/rewards"), staleTime: 30_000 });
  const s = q.data?.stats;
  if (!s) return null;
  const span = Math.max(1, s.next_level_xp - s.level_xp), into = s.xp - s.level_xp;
  return (
    <Link to="/journey" className="block rounded-2xl bg-butter-soft p-3 transition hover:-translate-y-0.5" style={{ border: "1.5px solid rgb(var(--butter) / .6)" }}>
      <div className="flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 num text-sm text-ink"><span className="text-butter-ink"><Icon name="star" size={14} /></span>{t("Level")} {s.level}</span><span className="text-muted">{into} / {span} {t("XP")}</span></div>
      <div className="mt-1.5"><ProgressBar value={into} max={span} tone="butter" label={t("Progress to next level")} /></div>
    </Link>
  );
}

function AccountMenu() {
  const t = useT();
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const { openHelp } = useTour();
  useOutside(ref, () => setOpen(false));
  if (!user) return null;
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <div className="relative" ref={ref} data-tour="account">
      <button className="btn btn-ghost btn-sm gap-2 px-1.5" onClick={() => setOpen(!open)} aria-label={t("Account")} aria-expanded={open}>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-pink-soft font-pixel text-sm text-pink-ink" style={{ border: "2px solid rgb(var(--plum))" }}>{initials}</span>
        <span className="hidden md:block text-left leading-tight"><span className="block text-[0.8125rem] font-semibold">{user.name.split(" ")[0]}</span><span className="block text-[0.6875rem] capitalize text-muted">{t(user.role)}</span></span>
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-11 z-40 w-56 p-1.5">
          <div className="px-2.5 py-2 text-xs text-muted">{t("Signed in as")}<br /><b className="text-ink text-sm">{user.name}</b></div>
          <div className="px-divider my-1" />
          <div className="px-2.5 py-1.5"><div className="mb-1 text-xs text-muted">{t("Language")}</div><LangPicker /></div>
          <div className="px-divider my-1" />
          <button className="menu-item" onClick={() => { setOpen(false); openHelp(); }}><span className="icon-tile !h-7 !w-7 bg-butter-soft text-butter-ink"><Icon name="help" size={16} /></span>{t("Guides & help")}</button>
          <button className="menu-item" onClick={() => { setOpen(false); nav("/settings"); }}><span className="icon-tile !h-7 !w-7 bg-sunken"><Icon name="gear" size={16} /></span>{t("Settings")}</button>
          <button className="menu-item" onClick={async () => { await signOut(); nav("/login"); }}><span className="icon-tile !h-7 !w-7 bg-sunken"><Icon name="logout" size={16} /></span>{t("Sign out")}</button>
        </div>
      )}
    </div>
  );
}

/** Students get a short staircase wipe between pages (off with reduced motion). */
function StairWipe() {
  const loc = useLocation();
  const [key, setKey] = useState(0);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setKey((k) => k + 1); }, [loc.pathname]);
  useEffect(() => { if (!key) return; const t = setTimeout(() => setKey(0), 700); return () => clearTimeout(t); }, [key]);
  if (!key || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) || document.documentElement.classList.contains("reduce-motion")) return null;
  return <div key={key} className="stair-wipe" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 35}ms` }} />)}</div>;
}

const GREET = (h: number) => (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

/** A thin bar at the top while anything is still loading (after a short delay, so fast pages don't flicker). */
function LoadingBar() { const t = useT();
  // First loads and saves only: background refreshes (polling) stay silent.
  const busy = useIsFetching({ predicate: (q) => q.state.data === undefined }) + useIsMutating() > 0;
  const [show, setShow] = useState(false);
  useEffect(() => { if (!busy) { setShow(false); return; } const h = window.setTimeout(() => setShow(true), 350); return () => window.clearTimeout(h); }, [busy]);
  if (!show) return null;
  return <div className="loading-bar fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden" role="progressbar" aria-label={t("Loading")}><span /></div>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);
  if (!user) return null;
  const teachingAdmin = user.role === "admin" && !!(user as any).teaches;
  const groups = NAV[teachingAdmin ? "admin_teacher" : user.role];
  const teachingPage = loc.pathname.startsWith("/teach");
  const mobile = teachingAdmin ? [...MOBILE.teacher.slice(0, 3), { to: "/admin", label: "Centre", icon: "school", end: true }] : user.role === "admin" ? (teachingPage ? ADMIN_TEACHING : ADMIN_MOBILE) : MOBILE[user.role];
  const night = !!user.prefs?.night;
  const toggleNight = async () => { await api.patch("/auth/prefs", { night: !night }); await (window as any).__refreshMe?.(); };
  const sidebar = (
    <nav aria-label={t("Main")} className="flex flex-col gap-3">
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {g.group && <div className="nav-group">{t(g.group)}</div>}
          {g.items.map((it) => <NavItem key={it.to} it={it} onClick={() => setMenu(false)} />)}
        </div>
      ))}
    </nav>
  );
  const home = user.role === "student" ? "/" : user.role === "teacher" ? "/teach" : "/admin";
  const today = new Date().toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 btn btn-primary">{t("Skip to content")}</a>
      {user.role === "student" && <StairWipe />}
      <aside className="fixed inset-y-3 left-3 z-30 hidden w-60 flex-col overflow-hidden rounded-[1.625rem] bg-surface lg:flex" style={{ border: "1.5px solid rgb(var(--line))", boxShadow: "var(--shadow-card)" }}>
        <Link to={home} className="flex items-center gap-2 px-5 pt-5 pb-4"><Logo size={34} /></Link>
        <div className="flex-1 overflow-y-auto px-3 pb-3" data-tour="nav">{sidebar}</div>
        <div className="shrink-0 px-3 pb-3">
          {user.role === "student" ? <LevelCard /> : (
            <div className="overflow-hidden rounded-2xl" style={{ border: "1.5px solid rgb(var(--line))" }}><Scene kind="dusk" night={night} className="h-16 [@media(max-height:760px)]:hidden" /></div>
          )}
        </div>
      </aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-plum/40 backdrop-blur-[2px]" />
          <aside role="dialog" aria-modal="true" aria-label={t("Menu")} className="absolute bottom-[calc(0.5rem+env(safe-area-inset-bottom))] top-[calc(0.5rem+env(safe-area-inset-top))] left-2 flex w-[min(20rem,85vw)] flex-col rounded-[1.5rem] bg-surface anim-rise" style={{ border: "1.5px solid rgb(var(--line))", boxShadow: "var(--shadow-pop)" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4"><Logo size={30} /><button className="btn btn-soft btn-sm btn-icon" onClick={() => setMenu(false)} aria-label={t("Close")}><Icon name="close" size={14} /></button></div>
            <div className="flex-1 overflow-y-auto px-3 pb-4">{sidebar}{user.role === "student" && <div className="mt-4"><LevelCard /></div>}</div>
          </aside>
        </div>
      )}
      <div className="lg:pl-[16.5rem]">
        <header className="safe-top sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-1.5 bg-canvas/80 px-3 backdrop-blur-md sm:px-6">
          <Link to={home} className="lg:hidden"><Logo size={30} withText={false} /></Link>
          <div className="hidden min-w-0 flex-1 sm:block lg:pl-1">
            <p className="truncate font-display text-[0.9375rem] font-semibold leading-tight text-ink">{t(GREET(new Date().getHours()))}, {user.name.split(" ")[0]}</p>
            <p className="truncate text-xs text-muted">{today}</p>
          </div>
          <div className="flex-1 sm:hidden" />
          {user.role === "student" && <StudentHud />}
          <GuideButton />
          <button className="btn btn-ghost btn-sm btn-icon" onClick={toggleNight} aria-label={night ? t("Day mode") : t("Night mode")} title={night ? t("Day mode") : t("Night mode")}><Icon name={night ? "sun" : "moon"} size={18} /></button>
          <Notifications />
          <AccountMenu />
        </header>
        <LoadingBar />
        <main id="main" key={loc.pathname} className="page-in mx-auto max-w-[85rem] px-3 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:pb-8">{children}</main>
      </div>
      <nav aria-label={t("Quick")} data-tour="nav" className={`fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 grid ${mobile.length > 4 ? "grid-cols-6" : "grid-cols-5"} rounded-[1.375rem] bg-surface lg:hidden`} style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum)), var(--shadow-pop)", marginBottom: "env(safe-area-inset-bottom)" }}>
        {mobile.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} aria-label={t(it.label)} className={({ isActive }) => `flex min-w-0 flex-col items-center gap-0.5 pt-2 pb-1.5 ${mobile.length > 4 ? "text-[0.625rem]" : "text-[0.6875rem]"} font-medium ${isActive ? "text-primary-ink font-semibold" : "text-muted"}`}>
            {({ isActive }) => <><span className={`grid h-7 w-11 place-items-center rounded-xl transition-transform ${isActive ? "bg-primary text-white -translate-y-0.5" : ""}`} style={isActive ? { boxShadow: "0 2px 0 rgb(var(--primary-ink))" } : undefined}><Icon name={it.icon} size={17} /></span><span className="max-w-full truncate">{t(it.label)}</span></>}
          </NavLink>
        ))}
        <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[0.6875rem] font-medium text-muted" aria-label={t("More")} aria-expanded={menu}>
          <span className="grid h-7 w-10 place-items-center"><Icon name="menu" size={17} /></span>{t("More")}
        </button>
      </nav>
    </div>
  );
}
