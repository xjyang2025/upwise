import React, { useState } from "react";
import { useInstall } from "../lib/install";
import { useT } from "../lib/i18n";
import { Icon } from "./ui";

/** Explains how to add Upwise to the desktop / home screen for this browser, with a real install button where supported. */
export function InstallCard({ className = "" }: { className?: string }) {
  const { mode, install } = useInstall();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const steps = mode === "ios" ? t("On iPhone or iPad: tap Share, then “Add to Home Screen”.")
    : mode === "mac-safari" ? t("In Safari on a Mac: File › Add to Dock.")
    : t("Use your browser's menu and look for “Install Upwise” or “Add to desktop”.");
  return (
    <div className={`flex flex-wrap items-center gap-4 ${className}`}>
      <img src="/icons/icon-192.png" alt="" width={56} height={56} className="pxc" style={{ imageRendering: "pixelated", border: "2px solid rgb(var(--plum))" }} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{mode === "installed" ? t("Installed") : t("Install Upwise")}</p>
        <p className="text-sm text-muted">{mode === "installed" ? t("Upwise is installed on this device.") : mode === "prompt" ? t("Open Upwise from your desktop or home screen, like an app.") : steps}</p>
      </div>
      {mode === "prompt" && (
        <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); try { await install(); } finally { setBusy(false); } }}>
          <Icon name="download" size={14} />{busy ? t("Installing…") : t("Add to desktop")}
        </button>
      )}
    </div>
  );
}

/** Compact button that only appears when the browser offers a real install prompt. */
export function InstallButton({ className = "btn btn-soft btn-sm" }: { className?: string }) {
  const { mode, install } = useInstall();
  const t = useT();
  if (mode !== "prompt") return null;
  return <button className={className} onClick={() => install()}><Icon name="download" size={13} />{t("Add to desktop")}</button>;
}
