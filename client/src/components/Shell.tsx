// App shell: role-aware navigation (sidebar on desktop, bottom bar on phones and tablets), search, notifications and
// quick stats. Everyone gets the same light sidebar; a student's also shows the way to the next level.
import React, { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { LangPicker } from "./LangPicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { relTime } from "../lib/format";
import { Avatar, Coin, Icon, Logo, useToast } from "./ui";
import { Spot } from "./Scenery";
import { CommandPalette, SearchButton } from "./Search";
import { useT } from "../lib/i18n";
import { srv } from "../lib/server-text";
import { GuideButton, useTour } from "./Tour";

import { openSample } from "../pages/admin/TryIt";

type Item = { to: string; label: string; icon: string; end?: boolean };
const NAV: Record<string, { group?: string; items: Item[] }[]> = {
  student: [
    { items: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "pencil" }, { to: "/activities", label: "Practice", icon: "gamepad" }, { to: "/courses", label: "Courses", icon: "book" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
    { group: "My learning", items: [{ to: "/planner", label: "Planner", icon: "note" }, { to: "/mistakes", label: "Mistake notebook", icon: "notebook" }, { to: "/grades", label: "Grades", icon: "chart" }, { to: "/journey", label: "Journey", icon: "map" }, { to: "/materials", label: "Materials", icon: "folder" }] },
    { group: "Fun", items: [{ to: "/pet", label: "My pet", icon: "paw", end: true }, { to: "/pet/shop", label: "Shop", icon: "bag" }] },
    { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "megaphone" }, { to: "/messages", label: "Messages", icon: "chat" }, { to: "/feedback", label: "Send feedback", icon: "idea" }] },
  ],
  teacher: [
    { items: [{ to: "/teach", label: "Teacher desk", icon: "home", end: true }, { to: "/teach/students", label: "Students", icon: "users" }, { to: "/teach/classes", label: "Classes", icon: "school" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
    { group: "Teaching", items: [{ to: "/teach/assignments", label: "Homework & marking", icon: "clipboard" }, { to: "/teach/answer-keys", label: "Answer keys", icon: "answer" }, { to: "/teach/materials", label: "Materials", icon: "folder" }, { to: "/teach/activities", label: "Activities", icon: "puzzle" }, { to: "/teach/gradebook", label: "Gradebook", icon: "chart" }, { to: "/teach/insights", label: "Insights", icon: "trend" }, { to: "/teach/reports", label: "Progress reports", icon: "file" }, { to: "/teach/payments", label: "Payments", icon: "coin" }, { to: "/teach/assistant", label: "AI assistant", icon: "sparkle" }] },
    { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "megaphone" }, { to: "/messages", label: "Messages", icon: "chat" }, { to: "/feedback", label: "Send feedback", icon: "idea" }] },
  ],
};
NAV.admin = [
  { items: [{ to: "/admin", label: "Centre overview", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/courses", label: "Courses & classes", icon: "school" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }] },
  { group: "Operations", items: [{ to: "/admin/reports", label: "Reports", icon: "chart" }, { to: "/admin/fees", label: "Fees", icon: "coin" }, { to: "/admin/feedback", label: "Feedback", icon: "idea" }, { to: "/admin/try", label: "Try as tutor or student", icon: "eye" }, { to: "/admin/settings", label: "Settings", icon: "gear" }, { to: "/admin/audit", label: "Audit & system", icon: "shield" }] },
  { group: "Teaching", items: [{ to: "/teach", label: "Teaching view", icon: "book" }, { to: "/teach/assignments", label: "Homework & marking", icon: "clipboard" }, { to: "/teach/answer-keys", label: "Answer keys", icon: "answer" }, { to: "/teach/activities", label: "Activities", icon: "puzzle" }] },
  { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "megaphone" }, { to: "/messages", label: "Messages", icon: "chat" }] },
];
// An administrator who also teaches (often the only teacher): teaching first, the centre's admin pages grouped below.
NAV.admin_teacher = [
  { items: [{ to: "/teach", label: "Teacher desk", icon: "home", end: true }, { to: "/teach/students", label: "Students", icon: "users" }, { to: "/teach/classes", label: "Classes", icon: "school" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
  { group: "Teaching", items: NAV.teacher[1].items },
  { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "megaphone" }, { to: "/messages", label: "Messages", icon: "chat" }] },
  { group: "Centre admin", items: [{ to: "/admin", label: "Centre overview", icon: "school", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/courses", label: "Courses & classes", icon: "book" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/admin/reports", label: "Reports", icon: "chart" }, { to: "/admin/fees", label: "Fees", icon: "coin" }, { to: "/admin/feedback", label: "Feedback", icon: "idea" }, { to: "/admin/try", label: "Try as tutor or student", icon: "eye" }, { to: "/admin/settings", label: "Settings", icon: "gear" }, { to: "/admin/audit", label: "Audit & system", icon: "shield" }] },
];
const MOBILE: Record<string, Item[]> = {
  student: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "pencil" }, { to: "/activities", label: "Practice", icon: "gamepad" }, { to: "/pet", label: "Pet", icon: "paw", end: true }],
  teacher: [{ to: "/teach", label: "Today", icon: "home", end: true }, { to: "/teach/students", label: "Students", icon: "users" }, { to: "/teach/assignments", label: "Marking", icon: "clipboard" }, { to: "/calendar", label: "Calendar", icon: "calendar" }],
  admin: [{ to: "/admin", label: "Centre", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/teach/assignments", label: "Marking", icon: "clipboard" }],
};
// Administrators on teaching pages get the teaching tabs, with "Centre" first to switch back.
const ADMIN_TEACHING: Item[] = [{ to: "/admin", label: "Centre", icon: "school", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/teach/assignments", label: "Assignments", icon: "clipboard" }, { to: "/teach/answer-keys", label: "Keys", icon: "key" }, { to: "/teach/gradebook", label: "Gradebook", icon: "chart" }];
const ADMIN_MOBILE: Item[] = [{ to: "/admin", label: "Centre", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/teach", label: "Teaching", icon: "book" }];

/** Every destination a role can open, for the command palette. */
export const destinations = (key: string): Item[] => [...(NAV[key] ?? []).flatMap((g) => g.items), { to: "/settings", label: "Settings", icon: "gear" }].filter((x, i, l) => l.findIndex((y) => y.to === x.to) === i);

function NavItem({ it, badge, onClick }: { it: Item; badge?: number | string; onClick?: () => void }) {
  const t = useT();
  return (
    <NavLink to={it.to} end={it.end} onClick={onClick} aria-label={t(it.label)} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
      <span className="nav-ico" aria-hidden="true"><Icon name={it.icon} size={17} /></span><span className="flex-1 truncate">{t(it.label)}</span>
      {!!badge && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-xs text-primary-on" aria-hidden="true">{badge}</span>}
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
        {unread > 0 && <span className="num absolute -right-0.5 -top-0.5 grid h-[1.1rem] min-w-[1.1rem] place-items-center rounded-full bg-danger px-1 text-[0.6875rem] leading-none text-primary-on ring-2 ring-canvas">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-12 z-40 w-[min(92vw,24rem)] overflow-hidden !rounded-2xl max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(4.25rem+env(safe-area-inset-top))] max-sm:w-auto">
          <div className="flex items-center gap-2 px-4 pb-2 pt-3.5"><h2 className="h2 flex-1">{t("Notifications")}</h2>{unread > 0 && <button className="btn-quiet !py-1 text-xs" onClick={readAll}>{t("Mark all read")}</button>}</div>
          <ul className="max-h-[60vh] overflow-y-auto pb-2">
            {(q.data?.items ?? []).length === 0 && <li className="flex flex-col items-center p-6 text-center"><Spot name="sleepy" size={84} /><p className="mt-1 font-display font-extrabold">{t("All caught up")}</p></li>}
            {(q.data?.items ?? []).map((n: any) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`w-full text-left flex gap-2.5 px-4 py-2.5 transition-colors hover:bg-sunken`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
                  <span className="min-w-0"><span className={`block text-sm ${n.read_at ? "text-muted" : "font-bold"}`}>{srv(n.title)}</span>{n.body && <span className="block text-xs text-muted line-clamp-2">{n.body}</span>}<span className="block text-xs text-faint mt-0.5">{relTime(n.created_at)}</span></span>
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
      <Link to="/pet/shop" className="hud bg-butter-soft" title={t("{n} coins", { n: s.coins })} aria-label={t("{n} coins", { n: s.coins })}><Coin size={16} />{s.coins}</Link>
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
    <Link to="/journey" className="block rounded-2xl bg-butter-soft px-3.5 py-3 text-ink transition-shadow hover:shadow-soft">
      <div className="flex items-baseline justify-between gap-2"><span className="font-display font-extrabold">{t("Level")} {s.level}</span><span className="num text-xs text-muted">{into} / {span} {t("XP")}</span></div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-plum/10" role="progressbar" aria-label={t("Progress to next level")} aria-valuenow={into} aria-valuemin={0} aria-valuemax={span}><span className="block h-full rounded-full bg-butter transition-[width] duration-700" style={{ width: `${Math.min(100, (into / span) * 100)}%` }} /></div>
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
  return (
    <div className="relative" ref={ref} data-tour="account">
      <button className="btn btn-ghost btn-sm gap-2 px-1.5" onClick={() => setOpen(!open)} aria-label={t("Account")} aria-expanded={open}>
        <Avatar name={user.name} size={34} />
        <span className="hidden text-left leading-tight xl:block"><span className="block text-sm font-bold">{user.name.split(" ")[0]}</span><span className="block text-xs font-normal capitalize text-muted">{t(user.role)}</span></span>
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-12 z-40 w-60 !rounded-2xl p-1.5">
          <div className="px-2.5 py-2 text-xs text-muted">{t("Signed in as")}<br /><b className="text-ink text-sm">{user.name}</b></div>
          <div className="px-divider my-1" />
          <div className="px-2.5 py-1.5"><div className="mb-1 text-xs text-muted">{t("Language")}</div><LangPicker /></div>
          <div className="px-divider my-1" />
          <button className="menu-item" onClick={() => { setOpen(false); openHelp(); }}><span className="icon-tile !h-7 !w-7 bg-butter-soft text-butter-ink"><Icon name="help" size={16} /></span>{t("Guides & help")}</button>
          <button className="menu-item" onClick={() => { setOpen(false); nav("/settings"); }}><span className="icon-tile !h-7 !w-7 bg-sunken"><Icon name="gear" size={16} /></span>{t("Settings")}</button>
          <button className="menu-item" onClick={async () => { if (user.sample) return openSample(null); await signOut(); nav("/login"); }}><span className="icon-tile !h-7 !w-7 bg-sunken"><Icon name="logout" size={16} /></span>{t(user.sample ? "Back to administrator" : "Sign out")}</button>
        </div>
      )}
    </div>
  );
}

const CREATE: Item[] = [
  { to: "/teach/assignments/new", label: "New assignment", icon: "clipboard" }, { to: "/teach/reports?new=1", label: "Progress report", icon: "file" }, { to: "/teach/students?new=1", label: "Add student", icon: "adduser" }, { to: "/teach/payments?new=1", label: "Record payment", icon: "coin" }, { to: "/teach/activities?new=write", label: "New activity", icon: "gamepad" },
  { to: "/teach/materials?new=1", label: "Upload material", icon: "upload" }, { to: "/announcements?new=1", label: "Post announcement", icon: "megaphone" }, { to: "/calendar?new=1", label: "Add event", icon: "calendar" },
];
/** Staff can start any common job from any page. */
function CreateMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div className="relative" ref={ref} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button className="btn btn-primary btn-sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t("Create")}><Icon name="plus" size={16} /><span className="hidden sm:inline">{t("Create")}</span></button>
      {open && <div className="px-card pop-in absolute right-0 top-12 z-40 w-60 !rounded-2xl p-1.5">
        {CREATE.map((c) => <Link key={c.to} to={c.to} className="menu-item" onClick={() => setOpen(false)}><span className="icon-tile !h-8 !w-8 bg-primary-soft text-primary-ink"><Icon name={c.icon} size={15} /></span>{t(c.label)}</Link>)}
      </div>}
    </div>
  );
}

/** A thin bar at the top while anything is still loading (after a short delay, so fast pages don't flicker). */
function LoadingBar() { const t = useT();
  // First loads and saves only: background refreshes (polling) stay silent.
  const busy = useIsFetching({ predicate: (q) => q.state.data === undefined }) + useIsMutating() > 0;
  const [show, setShow] = useState(false);
  useEffect(() => { if (!busy) { setShow(false); return; } const h = window.setTimeout(() => setShow(true), 350); return () => window.clearTimeout(h); }, [busy]);
  if (!show) return null;
  return <div className="loading-bar fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden" role="progressbar" aria-label={t("Loading")}><span /></div>;
}

/** Always in view while an administrator is trying a sample account, so nobody mistakes it for the real thing. */
function SampleBar({ name, role }: { name: string; role: string }) { const t = useT(); const toast = useToast(); const [busy, setBusy] = useState(false);
  const go = async (r: "teacher" | "student" | null) => { setBusy(true); try { await openSample(r); } catch (e) { toast.err(e); setBusy(false); } };
  return <div role="status" className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 flex flex-wrap items-center gap-x-4 gap-y-2 bg-plum px-3 py-1.5 text-surface sm:px-6 xl:px-8"><span className="flex min-w-0 flex-1 basis-60 items-center gap-2"><Icon name="eye" size={17} /><span><b>{t(role === "student" ? "Sample student: {name}" : "Sample tutor: {name}", { name })}</b> <span className="max-sm:hidden">{t("Nothing here reaches a real person.")}</span></span></span>
    <span className="flex gap-2"><button className="btn btn-sm border-transparent bg-surface/15 text-surface hover:bg-surface/25" disabled={busy} onClick={() => go(role === "student" ? "teacher" : "student")}>{t(role === "student" ? "See the tutor" : "See the student")}</button><button className="btn btn-soft btn-sm" disabled={busy} onClick={() => go(null)}>{t("Back to administrator")}</button></span></div>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const loc = useLocation();
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => api.get<any[]>("/threads"), refetchInterval: 60_000, enabled: !!user });
  const petQ = useQuery({ queryKey: ["pet"], queryFn: () => api.get<any>("/pet"), enabled: user?.role === "student" && !!user?.has_pet, staleTime: 300_000 });
  const petNeeds = !!petQ.data?.pet?.needs_care && !petQ.data.pet.paused;
  const unread = (threads.data ?? []).filter((x: any) => x.unread > 0).length;
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  useEffect(() => { setMenu(false); if (loc.pathname !== "/feedback") sessionStorage.setItem("upwise.lastpage", loc.pathname); }, [loc.pathname]);
  if (!user) return null;
  const teachingAdmin = user.role === "admin" && !!(user as any).teaches;
  const groups = NAV[teachingAdmin ? "admin_teacher" : user.role];
  const teachingPage = loc.pathname.startsWith("/teach");
  const mobile = teachingAdmin ? [...MOBILE.teacher.slice(0, 3), { to: "/admin", label: "Centre", icon: "school", end: true }] : user.role === "admin" ? (teachingPage ? ADMIN_TEACHING : ADMIN_MOBILE) : MOBILE[user.role];
  const student = user.role === "student";
  const night = !!user.prefs?.night;
  const toggleNight = async () => { await api.patch("/auth/prefs", { night: !night }); await (window as any).__refreshMe?.(); };
  const navKey = teachingAdmin ? "admin_teacher" : user.role;
  const nav = (
    <nav aria-label={t("Main")} className="flex flex-col gap-2">
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {g.group && <div className="nav-group">{t(g.group)}</div>}
          {g.items.map((it) => <NavItem key={it.to} it={it} badge={it.to === "/messages" ? unread : it.to === "/pet" && petNeeds ? "!" : undefined} onClick={() => setMenu(false)} />)}
        </div>
      ))}
    </nav>
  );
  const home = student ? "/" : user.role === "teacher" ? "/teach" : "/admin";
  return (
    <div className="min-h-screen">
      <a href="#main" className="btn btn-primary sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50">{t("Skip to content")}</a>
      <aside className={`side fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-hidden lg:flex`}>
        <Link to={home} className="flex items-center px-5 pb-4 pt-5"><Logo size={34} /></Link>
        <div className={`no-scrollbar relative z-[1] flex-1 overflow-y-auto px-3 ${student ? "pb-4" : "pb-6"}`} data-tour="nav">{nav}</div>
        {student && (
          <div className="shrink-0 px-3 pb-3 pt-2"><LevelCard /></div>
        )}
      </aside>
      {menu && (
        <div className="fade-in fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-plum/45" />
          <aside role="dialog" aria-modal="true" aria-label={t("Menu")} className={`side safe-top safe-bottom anim-rise absolute inset-y-0 left-0 flex w-[min(19rem,86vw)] flex-col`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4"><Logo size={32} /><button className={`btn btn-sm btn-icon btn-ghost `} onClick={() => setMenu(false)} aria-label={t("Close")}><Icon name="close" size={18} /></button></div>
            <div className="flex-1 overflow-y-auto px-3 pb-4">{nav}{student && <div className="mt-4"><LevelCard /></div>}</div>
          </aside>
        </div>
      )}
      <div className="lg:pl-60" style={user.sample ? ({ "--bar": "3rem" } as React.CSSProperties) : undefined}>
        <header className="safe-top sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-1.5 bg-canvas/90 px-3 backdrop-blur-md sm:gap-2 sm:px-6 xl:px-8">
          <Link to={home} className="lg:hidden"><Logo size={32} withText={false} /></Link>
          <SearchButton onOpen={() => setPalette(true)} />
          <div className="flex-1" />
          {student ? <StudentHud /> : <CreateMenu />}
          <GuideButton />
          <button className="btn btn-ghost btn-sm btn-icon max-sm:!hidden" onClick={toggleNight} aria-label={night ? t("Day mode") : t("Night mode")} title={night ? t("Day mode") : t("Night mode")}><Icon name={night ? "sun" : "moon"} size={18} /></button>
          <Notifications />
          <AccountMenu />
        </header>
        <LoadingBar />
        {user.sample && <SampleBar name={user.name} role={user.role} />}
        <main id="main" key={loc.pathname} className="page-in mx-auto max-w-[90rem] px-3 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:pb-6 xl:px-8">{children}</main>
      </div>
      <nav aria-label={t("Quick")} data-tour="nav" className={`fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden ${mobile.length > 4 ? "grid-cols-6" : "grid-cols-5"}`}>
        {mobile.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} aria-label={t(it.label)} className={({ isActive }) => `flex min-h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? "font-bold text-primary-ink" : "font-medium text-muted"}`}>
            {({ isActive }) => <><span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${isActive ? "bg-primary-soft" : ""}`}><Icon name={it.icon} size={18} /></span><span className="max-w-full truncate px-0.5">{t(it.label)}</span></>}
          </NavLink>
        ))}
        <button onClick={() => setMenu(true)} className="flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted" aria-label={t("More")} aria-expanded={menu}>
          <span className="relative grid h-7 w-12 place-items-center"><Icon name="menu" size={18} />{!!unread && <i className="absolute right-2 top-0.5 h-2 w-2 rounded-full bg-danger" />}</span>{t("More")}
        </button>
      </nav>
      <CommandPalette open={palette} onClose={() => setPalette(false)} pages={destinations(navKey)} role={user.role} />
    </div>
  );
}
