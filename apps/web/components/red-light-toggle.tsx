"use client";

import { Eye } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";

const KEY = "lantern.redlight";
const CLASS = "night-red";

// The class on <html> is the source of truth; layout.tsx applies the saved choice before first paint.
const subscribe = (notify: () => void) => {
  const obs = new MutationObserver(notify);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
};

/** Red-light mode for patrols outdoors at night: the screen turns red so eyes stay dark-adapted. Kept on this phone. */
export function RedLightToggle() {
  const t = useT();
  const on = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains(CLASS), () => false);
  const toggle = () => {
    const next = !on;
    document.documentElement.classList.toggle(CLASS, next);
    localStorage.setItem(KEY, next ? "1" : "0");
  };
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={t.nightVision}
      title={t.nightVisionHint}
      onClick={toggle}
      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-medium backdrop-blur-sm transition-colors ${
        on ? "border-rose-500/50 bg-rose-500/20 text-rose-200" : "border-white/12 bg-white/[0.04] text-foreground hover:border-rose-400/40 hover:bg-white/[0.08]"
      }`}
    >
      <Eye className={`size-4 ${on ? "text-rose-300" : "text-rose-400"}`} aria-hidden />
      <span className="hidden sm:inline">{t.nightVision}</span>
    </button>
  );
}
