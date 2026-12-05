import React, { createContext, useContext, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export interface User { id: string; email: string; name: string; role: "student" | "teacher" | "admin"; must_change_password: number; prefs: { night?: boolean; reduceMotion?: boolean; largeText?: boolean; lang?: "en" | "zh" }; profile?: { year_level: string | null; onboarded: number }; has_pet?: boolean; onboarded?: boolean; teacher_profile?: { subjects: string | null } }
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
