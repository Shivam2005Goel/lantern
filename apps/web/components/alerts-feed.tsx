"use client";

import { Bell } from "lucide-react";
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
  stale: "border-zinc-500/35 bg-zinc-700/40 text-zinc-200",
  full_cluster: "border-rose-500/40 bg-rose-500/20 text-rose-200",
  cold_night: "border-sky-400/40 bg-sky-500/20 text-sky-200",
  forecast_unavailable: "border-amber-400/40 bg-amber-400/20 text-amber-200",
  brief: "border-emerald-500/40 bg-emerald-500/20 text-emerald-200",
};

const TYPE_DOT: Record<string, string> = {
  stale: "bg-zinc-400",
  full_cluster: "bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.8)]",
  cold_night: "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]",
  forecast_unavailable: "bg-amber-400",
  brief: "bg-emerald-400",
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
    <section className="lantern-card flex flex-col gap-4 rounded-3xl p-5 sm:p-6" data-testid="alerts-feed">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
            <Bell className="size-4.5" aria-hidden />
          </span>
          <h2 className="text-lg font-bold tracking-tight sm:text-xl">{t.alerts}</h2>
        </div>
        {alerts && (
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
            {alerts.length}
          </span>
        )}
      </div>

      {offline && <p className="text-sm text-amber-300">{t.offline}</p>}
      {alerts === null && !offline && (
        <p role="status" className="text-sm text-muted-foreground">
          {t.loading}
        </p>
      )}
      {alerts?.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center">
          <p className="text-sm text-muted-foreground">{t.noAlerts}</p>
        </div>
      )}

      <ul className="flex max-h-[420px] flex-col gap-2.5 overflow-y-auto pr-1">
        {alerts?.map((a) => (
          <li key={a.alertId} data-alert={a.type} className="flex flex-col gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 transition-colors hover:border-white/15">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${TYPE_STYLE[a.type] ?? "border-white/15 bg-white/10 text-white"}`}>
                <span aria-hidden className={`size-1.5 rounded-full ${TYPE_DOT[a.type] ?? "bg-white"}`} />
                {t.alertType[a.type] ?? a.type}
              </span>
              <span className="font-mono text-muted-foreground">{time(a.createdAt)}</span>
            </div>
            {/* Alert text is written by the job in English, the same text as the email. */}
            <span lang="en" className="text-sm leading-relaxed text-zinc-200 sm:text-[15px]">
              {a.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
