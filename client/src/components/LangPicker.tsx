import { LANGS, useLang } from "../lib/i18n";
import { Icon } from "./ui";
import { useT } from "../lib/i18n";

/** Compact language switch: one segment per language. `onDark` styles it for dark panels. */
export function LangPicker({ onDark = false, className = "" }: { onDark?: boolean; className?: string }) {
  const { lang, setLang, t } = useLang();
  return (
    <div role="radiogroup" aria-label={t("Language")} className={`inline-flex items-center gap-0.5 rounded-xl p-0.5 ${onDark ? "bg-white/10" : "bg-plum/[.07]"} ${className}`}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} onClick={() => setLang(l.code)} lang={l.code === "zh" ? "zh-Hans" : "en"}
          className={`min-h-[2rem] rounded-[.6rem] px-3 text-[0.8125rem] font-semibold transition-colors ${lang === l.code ? "bg-surface text-primary-ink shadow-soft" : onDark ? "text-white/85 hover:text-white" : "text-muted hover:text-ink"}`}>{l.label}</button>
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
          className={`card lift p-4 text-left ${lang === l.code ? "!bg-primary-soft is-sel" : ""}`}>
          <span className="flex items-center justify-between"><span className="font-display font-extrabold text-2xl">{l.label}</span>{lang === l.code && <span className="grid h-6 w-6 place-items-center bg-primary text-primary-on pxc"><Icon name="check" size={12} /></span>}</span>
          <span className="mt-1 block text-sm text-muted">{sample[l.code]}</span>
        </button>
      ))}
    </div>
  );
}
