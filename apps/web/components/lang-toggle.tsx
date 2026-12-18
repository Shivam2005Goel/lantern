"use client";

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
      className="min-h-12 rounded-lg border border-border px-4 text-base"
    >
      {t.otherLang}
    </button>
  );
}
