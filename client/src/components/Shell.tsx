// App shell: role-aware navigation (sidebar on desktop, bottom bar on mobile), notifications, quick stats.
import React, { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { relTime } from "../lib/format";
import { Coin, Icon, Logo } from "./ui";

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
  return (
    <NavLink to={it.to} end={it.end} onClick={onClick}
      className={({ isActive }) => `flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm font-bold ${isActive ? "bg-primary-soft text-primary-ink border-2 border-plum shadow-pxsm" : "text-muted hover:bg-sunken hover:text-ink border-2 border-transparent"}`}>
      <Icon name={it.icon} size={16} />{it.label}
    </NavLink>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api.get("/notifications"), refetchInterval: 45_000 });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  const readAll = async () => { await api.post("/notifications/read", {}); qc.invalidateQueries({ queryKey: ["notifications"] }); };
  const go = async (n: any) => { setOpen(false); if (!n.read_at) { await api.post("/notifications/read", { ids: [n.id] }); qc.invalidateQueries({ queryKey: ["notifications"] }); } if (n.link) nav(n.link); };
  const unread = q.data?.unread ?? 0;
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost btn-sm relative" onClick={() => setOpen(!open)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-black text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="px-card anim-pop absolute right-0 top-11 z-40 w-[min(92vw,380px)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-edge px-3 py-2"><span className="font-black">Notifications</span>{unread > 0 && <button className="link text-xs" onClick={readAll}>Mark all read</button>}</div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {(q.data?.items ?? []).length === 0 && <li className="p-6 text-center text-sm text-muted">You're all caught up.</li>}
            {(q.data?.items ?? []).map((n: any) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`w-full text-left px-3 py-2.5 border-b border-edge/60 hover:bg-sunken flex gap-2 ${n.read_at ? "opacity-70" : ""}`}>
                  {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                  <span className="min-w-0"><span className="block text-sm font-extrabold">{n.title}</span>{n.body && <span className="block text-xs text-muted line-clamp-2">{n.body}</span>}<span className="block text-[11px] text-faint mt-0.5">{relTime(n.created_at)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StudentStats() {
  const q = useQuery({ queryKey: ["rewards"], queryFn: () => api.get("/me/rewards"), staleTime: 30_000 });
  const s = q.data?.stats;
  if (!s) return null;
  return (
    <div className="hidden sm:flex items-center gap-2 text-sm font-extrabold">
      <span className="chip bg-warn-soft text-ink border border-edge" title="Day streak"><Icon name="flame" size={12} /> {s.streak}</span>
      <span className="chip bg-butter/50 text-ink border border-edge" title="Coins"><Coin size={12} /> {s.coins}</span>
      <span className="chip bg-lilac-soft text-ink border border-edge" title="Level">Lv {s.level}</span>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setMenu(false), [loc.pathname]);
  if (!user) return null;
  const groups = NAV[user.role];
  const night = !!user.prefs?.night;
  const toggleNight = async () => { await api.patch("/auth/prefs", { night: !night }); await (window as any).__refreshMe?.(); };
  const sidebar = (
    <nav aria-label="Main" className="flex flex-col gap-4">
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col gap-1">
          {g.group && <div className="px-2.5 text-[11px] font-black uppercase tracking-wider text-faint">{g.group}</div>}
          {g.items.map((it) => <NavItem key={it.to} it={it} onClick={() => setMenu(false)} />)}
        </div>
      ))}
    </nav>
  );
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 btn btn-primary">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-2 border-plum/80 bg-surface px-3 py-4 lg:flex">
        <Link to="/" className="mb-5 px-2"><Logo size={34} dark={night} /></Link>
        <div className="flex-1 overflow-y-auto pb-4">{sidebar}</div>
        <div className="border-t border-edge pt-3 text-xs text-muted px-2">Signed in as <b className="text-ink">{user.name}</b><br /><span className="capitalize">{user.role}</span></div>
      </aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-ink/40" />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-surface p-4 anim-rise" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><Logo size={30} dark={night} /><button className="btn btn-ghost btn-sm" onClick={() => setMenu(false)} aria-label="Close menu"><Icon name="close" size={14} /></button></div>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b-2 border-plum/80 bg-surface/95 px-3 backdrop-blur sm:px-5">
          <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu"><Icon name="menu" size={18} /></button>
          <Link to="/" className="lg:hidden"><Logo size={26} withText={false} dark={night} /></Link>
          <div className="flex-1" />
          {user.role === "student" && <StudentStats />}
          <button className="btn btn-ghost btn-sm" onClick={toggleNight} aria-label={night ? "Switch to day mode" : "Switch to night mode"} title="Night mode"><Icon name={night ? "sun" : "moon"} size={18} /></button>
          <Notifications />
          <div className="relative group">
            <button className="btn btn-ghost btn-sm" onClick={() => nav("/settings")} aria-label="Account settings"><span className="grid h-7 w-7 place-items-center rounded-full bg-lilac-soft text-xs font-black border-2 border-plum">{user.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span></button>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={async () => { await signOut(); nav("/login"); }} aria-label="Sign out" title="Sign out"><Icon name="logout" size={18} /></button>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-3 pb-24 pt-5 sm:px-6 lg:pb-10">{children}</main>
      </div>
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t-2 border-plum/80 bg-surface lg:hidden">
        {MOBILE[user.role].map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-extrabold ${isActive ? "text-primary-ink" : "text-muted"}`}>
            <Icon name={it.icon} size={18} />{it.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
