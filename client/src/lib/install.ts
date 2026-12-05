// Installable website (PWA): service worker registration and the "Add to desktop" prompt.
import { useEffect, useState } from "react";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

if (typeof window !== "undefined") {
  // Chrome and Edge fire this when the site can be installed; keep it so a button can show the prompt later.
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as PromptEvent; notify(); });
  window.addEventListener("appinstalled", () => { deferred = null; notify(); });
}

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* site still works without it */ }); });
}

const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);

/** How this browser can install the site: a real prompt, manual steps, or already installed. */
export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && typeof document !== "undefined" && "ontouchend" in document);
  const macSafari = !ios && /macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|chromium|edg|firefox/i.test(ua);
  const installed = isStandalone();
  const mode: "installed" | "prompt" | "ios" | "mac-safari" | "manual" = installed ? "installed" : deferred ? "prompt" : ios ? "ios" : macSafari ? "mac-safari" : "manual";
  const install = async () => {
    if (!deferred) return false;
    const e = deferred; deferred = null; notify();
    await e.prompt();
    const r = await e.userChoice;
    return r.outcome === "accepted";
  };
  return { mode, install };
}
