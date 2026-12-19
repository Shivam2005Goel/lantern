"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/lib/i18n";

interface Alert {
  alertId: string;
  type: string;
  createdAt: string;
  message: string;
  shelterIds: string[];
}

const REFRESH_MS = 15_000;
const TYPE_STYLE: Record<string, string> = {
  stale: "bg-zinc-600 text-white",
  full_cluster: "bg-red-500 text-white",
  cold_night: "bg-sky-500 text-black",
  forecast_unavailable: "bg-amber-400 text-black",
  brief: "bg-emerald-500 text-black",
};

/** Spec 06: tonight's alerts for coordinators, newest first, refreshed every 15 s without a reload. */
export function AlertsFeed() {
  const t = useT();
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/alerts");
      if (!res.ok) return;
      setAlerts((await res.json()).alerts);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void load();
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  const time = (iso: string) => new Date(iso).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  return (
    <section className="flex flex-col gap-3" data-testid="alerts-feed">
      <h2 className="text-xl font-semibold">{t.alerts}</h2>
      {offline && <p className="text-amber-300">{t.offline}</p>}
      {alerts === null && !offline && <p role="status">{t.loading}</p>}
      {alerts?.length === 0 && <p className="text-muted-foreground">{t.noAlerts}</p>}
      <ul className="flex flex-col gap-2">
        {alerts?.map((a) => (
          <li key={a.alertId} data-alert={a.type} className="flex flex-col gap-1 rounded-lg border border-border p-3">
            <span className="flex items-center gap-2 text-sm">
              <span className={`rounded-full px-2 py-0.5 font-semibold ${TYPE_STYLE[a.type] ?? ""}`}>{t.alertType[a.type] ?? a.type}</span>
              <span className="text-muted-foreground">{time(a.createdAt)}</span>
            </span>
            {/* Alert text is written by the job in English, the same text as the email. */}
            <span lang="en" className="text-base">
              {a.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
