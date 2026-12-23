// Interface language. Strings are keyed by their English text, so a missing translation falls back to English
// instead of showing a key. The choice is saved in the user's prefs on the server once signed in; before sign-in
// it is remembered on this device only (a preference, not data).
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ZH } from "./zh";

export type Lang = "en" | "zh";
export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "zh", label: "简体中文", short: "中" },
];
const DICTS: Record<Lang, Record<string, string>> = { en: {}, zh: ZH };
const KEY = "upwise.lang";

function initial(): Lang {
  try { const s = localStorage.getItem(KEY); if (s === "en" || s === "zh") return s; } catch { /* storage blocked */ }
  return typeof navigator !== "undefined" && /^zh/i.test(navigator.language) ? "zh" : "en";
}

let current: Lang = initial();
export const currentLang = () => current;
/** Translate into a named language, e.g. a report written for a parent in another language than the tutor's screen. */
export function trIn(lang: Lang, s: string, vars?: Record<string, string | number>): string {
  let out = DICTS[lang][s] ?? s;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}
/** Translate outside React (e.g. constants built at render time). Prefer useT() inside components. */
export function tr(s: string, vars?: Record<string, string | number>): string {
  let out = DICTS[current][s] ?? s;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: typeof tr }>({ lang: current, setLang: () => {}, t: tr });

export function LangProvider({ children, serverLang, onPersist }: { children: React.ReactNode; serverLang?: string; onPersist?: (l: Lang) => void }) {
  const [lang, setState] = useState<Lang>(current);
  const apply = useCallback((l: Lang) => {
    current = l; setState(l);
    document.documentElement.lang = l === "zh" ? "zh-Hans" : "en";
    try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en"; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A signed-in user's saved choice wins over the device default.
  useEffect(() => { if ((serverLang === "en" || serverLang === "zh") && serverLang !== current) apply(serverLang); }, [serverLang, apply]);
  const setLang = useCallback((l: Lang) => { apply(l); onPersist?.(l); }, [apply, onPersist]);
  // `t` changes identity with the language so memoised children re-render.
  const t = useCallback((s: string, vars?: Record<string, string | number>) => tr(s, vars), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
export const useT = () => useContext(Ctx).t;
