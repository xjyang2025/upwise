// App shell: role-aware navigation (sidebar on desktop, bottom bar on mobile), notifications, quick stats.
import React, { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { relTime } from "../lib/format";
import { Coin, Icon, Logo, ProgressBar, Scene, Vignette } from "./ui";
import { useT } from "../lib/i18n";

type Item = { to: string; label: string; icon: string; end?: boolean };
const NAV: Record<string, { group?: string; items: Item[] }[]> = {
  student: [
    { items: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "note" }, { to: "/activities", label: "Practice", icon: "puzzle" }, { to: "/courses", label: "Courses", icon: "book" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
    { group: "My learning", items: [{ to: "/planner", label: "Planner", icon: "flag" }, { to: "/mistakes", label: "Mistake notebook", icon: "target" }, { to: "/grades", label: "Grades", icon: "chart" }, { to: "/journey", label: "Journey", icon: "map" }, { to: "/materials", label: "Materials", icon: "file" }] },
    { group: "Fun", items: [{ to: "/pet", label: "My pet", icon: "paw" }, { to: "/pet/shop", label: "Shop", icon: "bag" }] },
    { group: "Talk", items: [{ to: "/announcements", label: "Announcements", icon: "pin" }, { to: "/messages", label: "Messages", icon: "bell" }] },
  ],
  teacher: [
    { items: [{ to: "/teach", label: "Today", icon: "home", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/calendar", label: "Calendar", icon: "calendar" }] },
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
const MOBILE: Record<string, Item[]> = {
  student: [{ to: "/", label: "Home", icon: "home", end: true }, { to: "/homework", label: "Homework", icon: "note" }, { to: "/activities", label: "Practice", icon: "puzzle" }, { to: "/pet", label: "Pet", icon: "paw" }],
  teacher: [{ to: "/teach", label: "Today", icon: "home", end: true }, { to: "/teach/classes", label: "Classes", icon: "users" }, { to: "/teach/assignments", label: "Marking", icon: "check" }, { to: "/calendar", label: "Calendar", icon: "calendar" }],
  admin: [{ to: "/admin", label: "Centre", icon: "home", end: true }, { to: "/admin/users", label: "People", icon: "users" }, { to: "/admin/timetable", label: "Timetable", icon: "calendar" }, { to: "/admin/reports", label: "Reports", icon: "chart" }],
};

function NavItem({ it, onClick }: { it: Item; onClick?: () => void }) {
  const t = useT();
  return (
    <NavLink to={it.to} end={it.end} onClick={onClick} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
      <span className="nav-ico"><Icon name={it.icon} size={16} /></span><span className="truncate">{t(it.label)}</span>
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
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost btn-sm btn-icon relative" onClick={() => setOpen(!open)} aria-label={`${t("Notifications")}${unread ? ` (${unread})` : ""}`} aria-expanded={open}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="absolute right-0 top-0 grid h-4 min-w-4 place-items-center bg-danger px-1 font-pixel text-[10px] text-white pxc">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-11 z-40 w-[min(92vw,380px)] overflow-hidden">
          <div className="flex items-center justify-between bg-sunken px-3 py-2.5" style={{ borderBottom: "2px solid rgb(var(--edge))" }}><span className="font-pixel text-base">{t("Notifications")}</span>{unread > 0 && <button className="link text-xs" onClick={readAll}>{t("Mark all read")}</button>}</div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {(q.data?.items ?? []).length === 0 && <li className="p-6 text-center text-sm text-muted"><Vignette seed="caught-up" size={64} /><p className="font-pixel text-ink mt-1">{t("All caught up")}</p></li>}
            {(q.data?.items ?? []).map((n: any) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`w-full text-left px-3 py-2.5 border-b border-line hover:bg-primary-soft/50 flex gap-2.5 ${n.read_at ? "opacity-70" : ""}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
                  <span className="min-w-0"><span className="block text-sm font-semibold">{n.title}</span>{n.body && <span className="block text-xs text-muted line-clamp-2">{n.body}</span>}<span className="block text-[11px] text-faint mt-0.5">{relTime(n.created_at)}</span></span>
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
  const q = useQuery({ queryKey: ["rewards"], queryFn: () => api.get("/me/rewards"), staleTime: 30_000 });
  const s = q.data?.stats;
  if (!s) return null;
  return (
    <div className="flex items-center gap-1.5">
      <Link to="/journey" className="hud bg-peach-soft max-[380px]:!hidden" title={`${s.streak}-day streak`} aria-label={`${s.streak}-day streak`}><span className="text-streak"><Icon name="flame" size={16} /></span>{s.streak}</Link>
      <Link to="/pet/shop" className="hud bg-butter-soft" title={`${s.coins} coins`} aria-label={`${s.coins} coins`}><Coin size={15} />{s.coins}</Link>
      <Link to="/journey" className="hud bg-lilac-soft max-sm:!hidden" title={`Level ${s.level}`} aria-label={`Level ${s.level}`}><span className="text-lilac-ink"><Icon name="star" size={15} /></span>Lv {s.level}</Link>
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
    <Link to="/journey" className="block card-flat p-3 hover:bg-primary-soft/40 transition">
      <div className="flex items-center justify-between text-xs"><span className="font-pixel text-sm text-ink">{t("Level")} {s.level}</span><span className="text-muted">{into} / {span} XP</span></div>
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
  useOutside(ref, () => setOpen(false));
  if (!user) return null;
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost btn-sm gap-2 px-1.5" onClick={() => setOpen(!open)} aria-label={t("Account")} aria-expanded={open}>
        <span className="grid h-8 w-8 place-items-center bg-pink-soft font-pixel text-sm text-pink-ink pxc" style={{ border: "2px solid rgb(var(--plum))" }}>{initials}</span>
        <span className="hidden md:block text-left leading-tight"><span className="block text-[13px] font-semibold">{user.name.split(" ")[0]}</span><span className="block text-[11px] capitalize text-muted">{user.role}</span></span>
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-11 z-40 w-56 p-1.5">
          <div className="px-2.5 py-2 text-xs text-muted">{t("Signed in as")}<br /><b className="text-ink text-sm">{user.name}</b></div>
          <div className="px-divider my-1" />
          <button className="menu-item" onClick={() => { setOpen(false); nav("/settings"); }}><span className="grid h-7 w-7 place-items-center bg-sunken pxc"><Icon name="gear" size={16} /></span>{t("Settings")}</button>
          <button className="menu-item" onClick={async () => { await signOut(); nav("/login"); }}><span className="grid h-7 w-7 place-items-center bg-sunken pxc"><Icon name="logout" size={16} /></span>{t("Sign out")}</button>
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

export function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);
  if (!user) return null;
  const groups = NAV[user.role];
  const night = !!user.prefs?.night;
  const toggleNight = async () => { await api.patch("/auth/prefs", { night: !night }); await (window as any).__refreshMe?.(); };
  const sidebar = (
    <nav aria-label="Main" className="flex flex-col gap-4">
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {g.group && <div className="nav-group">{t(g.group)}</div>}
          {g.items.map((it) => <NavItem key={it.to} it={it} onClick={() => setMenu(false)} />)}
        </div>
      ))}
    </nav>
  );
  const home = user.role === "student" ? "/" : user.role === "teacher" ? "/teach" : "/admin";
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 btn btn-primary">{t("Skip to content")}</a>
      {user.role === "student" && <StairWipe />}
      <aside className="starfield fixed inset-y-0 left-0 z-30 hidden w-64 flex-col lg:flex" style={{ borderRight: "3px solid rgb(14 10 34)" }}>
        <Link to={home} className="flex items-center gap-2 px-5 pt-5 pb-4"><Logo size={36} dark light /></Link>
        <div className="flex-1 overflow-y-auto px-3 pb-4 no-scrollbar">{sidebar}</div>
        <Scene kind="dusk" night={night} className="h-20 shrink-0 [@media(max-height:820px)]:hidden" />
      </aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-plum/45" />
          <aside className="starfield absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col anim-rise" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4"><Logo size={30} dark light /><button className="btn btn-soft btn-sm btn-icon" onClick={() => setMenu(false)} aria-label={t("Close")}><Icon name="close" size={14} /></button></div>
            <div className="flex-1 overflow-y-auto px-3 pb-4">{sidebar}{user.role === "student" && <div className="mt-4"><LevelCard /></div>}</div>
            <Scene kind="dusk" night={night} className="h-16 shrink-0" />
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-1.5 bg-canvas/85 px-3 backdrop-blur sm:px-6" style={{ borderBottom: "2px solid rgb(var(--line))" }}>
          <Link to={home} className="lg:hidden"><Logo size={30} withText={false} dark={night} /></Link>
          <div className="flex-1" />
          {user.role === "student" && <StudentHud />}
          <button className="btn btn-ghost btn-sm btn-icon" onClick={toggleNight} aria-label={night ? t("Day mode") : t("Night mode")} title={night ? t("Day mode") : t("Night mode")}><Icon name={night ? "sun" : "moon"} size={18} /></button>
          <Notifications />
          <AccountMenu />
        </header>
        <main id="main" className="mx-auto max-w-6xl px-3 pb-28 pt-6 sm:px-6 lg:pb-12">{children}</main>
      </div>
      <nav aria-label="Quick" className="fixed inset-x-2 bottom-2 z-30 grid grid-cols-5 bg-surface pxc2 lg:hidden" style={{ border: "2px solid rgb(var(--plum))", borderBottomWidth: 5, marginBottom: "env(safe-area-inset-bottom)" }}>
        {MOBILE[user.role].map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium ${isActive ? "text-pink-ink font-semibold" : "text-muted"}`}>
            {({ isActive }) => <><span className={`grid h-7 w-11 place-items-center pxc transition-transform ${isActive ? "bg-pink text-white -translate-y-0.5" : ""}`} style={isActive ? { boxShadow: "inset 0 -3px 0 rgb(0 0 0 / .18)" } : undefined}><Icon name={it.icon} size={17} /></span>{t(it.label)}</>}
          </NavLink>
        ))}
        <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium text-muted" aria-label={t("More")} aria-expanded={menu}>
          <span className="grid h-7 w-10 place-items-center"><Icon name="menu" size={17} /></span>{t("More")}
        </button>
      </nav>
    </div>
  );
}
