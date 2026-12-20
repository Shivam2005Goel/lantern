"use client";

import { Route, ThermometerSnowflake } from "lucide-react";
import { useEffect, useState } from "react";
import { EmergencyCall } from "@/components/find-bed";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { useT } from "@/lib/i18n";

interface Forecast {
  minTempC: number;
  cold: boolean;
  test: boolean;
}
const REFRESH_MS = 15_000;

/** Spec 07: tonight's cold-night banner, for all three roles. Shows nothing on a normal night. */
export function ColdBanner({ role, onPatrol }: { role: "volunteer" | "caretaker" | "coordinator"; onPatrol?: () => void }) {
  const t = useT();
  const [f, setF] = useState<Forecast | null>(null);
  useEffect(() => {
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await apiFetch("/tonight");
        if (res.ok) setF((await res.json()).forecast);
      } catch {
        // offline: keep what we had
      }
    };
    const first = setTimeout(load, 0);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  if (!f?.cold) return null;
  return (
    <section
      data-testid="cold-banner"
      className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-sky-400/45 bg-gradient-to-br from-sky-950/90 via-cyan-950/75 to-slate-900/95 p-4 shadow-[0_0_32px_-10px_rgba(56,189,248,0.45)] sm:p-5"
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/70 to-transparent" />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-400/15 text-sky-300">
            <ThermometerSnowflake className="size-6" aria-hidden />
          </span>
          <div className="flex flex-col gap-0.5">
            <p className="text-lg font-bold tracking-tight text-white">{t.coldTitle(f.minTempC, f.test)}</p>
            <p className="text-sm text-sky-100/85 sm:text-base">
              {role === "volunteer" ? t.coldVolunteer : role === "caretaker" ? t.coldCaretaker : t.coldCoordinator}
            </p>
            <p className="text-xs text-sky-200/60">{t.weatherCredit}</p>
          </div>
        </div>
        {role === "volunteer" && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <EmergencyCall />
            {onPatrol && (
              <Button className="h-12 gap-2 bg-sky-400 px-5 text-base font-semibold text-slate-950 hover:bg-sky-300" onClick={onPatrol}>
                <Route className="size-5" aria-hidden />
                <span>{t.patrol}</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
