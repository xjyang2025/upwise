import React from "react";
import { LANGS, useLang } from "../lib/i18n";
import { Icon } from "./ui";
import { useT } from "../lib/i18n";

/** Compact language switch: a globe and one pill per language. `onDark` styles it for the night-sky panels. */
export function LangPicker({ onDark = false, className = "" }: { onDark?: boolean; className?: string }) {
  const { lang, setLang, t } = useLang();
  return (
    <div role="radiogroup" aria-label={t("Language")} className={`inline-flex items-center gap-1 ${className}`}>
      <span className={onDark ? "text-white/80" : "text-muted"} aria-hidden="true"><Icon name="globe" size={15} /></span>
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} title={l.label} onClick={() => setLang(l.code)}
          className={`pxc min-h-[30px] px-2.5 text-xs font-semibold transition-transform active:translate-y-px ${lang === l.code ? "bg-pink text-white" : onDark ? "bg-white/10 text-white hover:bg-white/20" : "bg-surface text-ink hover:bg-sunken"}`}
          style={{ border: `2px solid ${onDark ? (lang === l.code ? "rgb(14 10 34)" : "rgb(255 255 255 / .25)") : "rgb(var(--plum) / .6)"}` }}>
          <span lang={l.code === "zh" ? "zh-Hans" : "en"}>{l.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Large language cards for onboarding. */
export function LangCards() { const t = useT();
  const { lang, setLang } = useLang();
  const sample: Record<string, string> = { en: "Hello! Ready to learn?", zh: "你好！准备好学习了吗？" };
  return (
    <div role="radiogroup" aria-label={t("Language")} className="grid gap-3 sm:grid-cols-2">
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} onClick={() => setLang(l.code)} lang={l.code === "zh" ? "zh-Hans" : "en"}
          className={`card lift p-4 text-left ${lang === l.code ? "!bg-pink-soft is-sel" : ""}`}>
          <span className="flex items-center justify-between"><span className="font-pixel text-2xl">{l.label}</span>{lang === l.code && <span className="grid h-6 w-6 place-items-center bg-pink text-white pxc"><Icon name="check" size={12} /></span>}</span>
          <span className="mt-1 block text-sm text-muted">{sample[l.code]}</span>
        </button>
      ))}
    </div>
  );
}
