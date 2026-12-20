"use client";

import { Languages } from "lucide-react";
import { useEffect } from "react";
import { setLang, useLang, useT } from "@/lib/i18n";

export function LangToggle() {
  const lang = useLang();
  const t = useT();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "hi" ? "en" : "hi")}
      className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-sm font-medium text-foreground backdrop-blur-sm transition-colors hover:border-amber-400/35 hover:bg-white/[0.08]"
    >
      <Languages className="size-4 text-amber-400" aria-hidden />
      <span>{t.otherLang}</span>
    </button>
  );
}
