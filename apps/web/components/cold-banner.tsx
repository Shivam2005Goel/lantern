"use client";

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
    <section data-testid="cold-banner" className="flex flex-col gap-2 rounded-lg border-2 border-sky-400 bg-sky-950 p-3">
      <p className="text-lg font-semibold">{t.coldTitle(f.minTempC, f.test)}</p>
      <p className="text-base">{role === "volunteer" ? t.coldVolunteer : role === "caretaker" ? t.coldCaretaker : t.coldCoordinator}</p>
      {role === "volunteer" && (
        <>
          <EmergencyCall />
          {onPatrol && (
            <Button className="h-12 text-lg" onClick={onPatrol}>
              🚶 {t.patrol}
            </Button>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">{t.weatherCredit}</p>
    </section>
  );
}
