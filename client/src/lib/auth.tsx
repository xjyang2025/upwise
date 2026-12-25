import React, { createContext, useContext, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setKnownUser, takeOwnAuthChange } from "./api";

export interface User { id: string; email: string; name: string; role: "student" | "teacher" | "admin"; must_change_password: number; /** An administrator trying a sample account. */ sample?: boolean; prefs: { night?: boolean; reduceMotion?: boolean; largeText?: boolean; lang?: "en" | "zh"; tours?: Record<string, boolean>; hints?: Record<string, boolean>; list_activities?: Record<string, string>; list_keys?: Record<string, string> }; profile?: { year_level: string | null; onboarded: number }; has_pet?: boolean; onboarded?: boolean; teacher_profile?: { subjects: string | null } }
const Ctx = createContext<{ user: User | null; loading: boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }>({ user: null, loading: true, refresh: async () => {}, signOut: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["me"], queryFn: () => api.get<{ user: User }>("/auth/me").then((r) => r.user).catch((e) => (e.status === 401 ? null : Promise.reject(e))), staleTime: 60_000, retry: false });
  useEffect(() => {
    const h = () => qc.setQueryData(["me"], null);
    window.addEventListener("upwise:signed-out", h);
    return () => window.removeEventListener("upwise:signed-out", h);
  }, [qc]);
  const user = q.data ?? null;
  // Set during render (before child pages fetch), so requests always carry the user this window is showing.
  setKnownUser(q.isSuccess ? (user?.id ?? null) : undefined);

  // One sign-in is shared by every tab and window of the app. When it changes to a different person
  // (signed in or out elsewhere), reload this window into that person's own pages instead of showing
  // the previous person's screens.
  const shown = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!q.isSuccess) return;
    const id = user?.id ?? null, before = shown.current;
    shown.current = id;
    if (before === undefined || before === id) return;
    channel?.postMessage({ user: id });
    if (!takeOwnAuthChange() && before !== null) switchTo();
  }, [q.isSuccess, user?.id]);
  useEffect(() => {
    const onChanged = () => switchTo();
    const onMessage = (e: MessageEvent) => { if (e.data?.user !== shown.current) switchTo(); };
    window.addEventListener("upwise:session-changed", onChanged);
    channel?.addEventListener("message", onMessage);
    return () => { window.removeEventListener("upwise:session-changed", onChanged); channel?.removeEventListener("message", onMessage); };
  }, []);
  useEffect(() => {
    const p = user?.prefs ?? {};
    const night = p.night ?? false;
    document.documentElement.classList.toggle("night", !!night);
    document.documentElement.classList.toggle("reduce-motion", !!p.reduceMotion);
    document.documentElement.classList.toggle("large-text", !!p.largeText);
    // Role class: students get the chunkier, more playful frame weight; staff get the calmer one.
    for (const r of ["student", "teacher", "admin"]) document.documentElement.classList.toggle(`role-${r}`, user?.role === r);
  }, [user?.prefs, user?.role]);
  const signOut = async () => { await api.post("/auth/logout").catch(() => {}); qc.clear(); qc.setQueryData(["me"], null); };
  return <Ctx.Provider value={{ user, loading: q.isLoading, refresh: () => q.refetch(), signOut }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);

const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("upwise-auth") : null;
let switching = false;
function switchTo() {
  if (switching) return;
  switching = true;
  window.location.replace("/"); // the home page sends each role to its own area
}
