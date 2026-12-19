"use client";

import { useEffect, useState, type PointerEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/lib/i18n";

interface Point {
  at: string;
  freeBeds: number;
  reporting: number;
}
const REFRESH_MS = 5 * 60_000;
const SLOTS = 28; // half hours from 6 PM to 8 AM

/** Line segments, broken wherever no shelter was reporting: unknown is not zero. */
function path(values: (number | null)[], max: number) {
  return values.map((v, i) => (v === null ? "" : `${i === 0 || values[i - 1] === null ? "M" : "L"}${i} ${100 - (v / max) * 100}${values[i + 1] == null && (i === 0 || values[i - 1] === null) ? "h0.01" : ""}`)).join("");
}

/** Spec 08: caretakers' free-bed counts through the night, with how many shelters were reporting (two plots, one time axis). */
export function NightChart() {
  const t = useT();
  const [data, setData] = useState<{ night: string; points: Point[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await apiFetch("/night");
        if (!res.ok) return; // the busy notice covers it
        setData(await res.json());
        setFailed(false);
      } catch {
        setFailed(true);
      }
    };
    const first = setTimeout(load, 0);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const time = (iso: string) => new Date(iso).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const points = data?.points ?? [];
  const i = Math.min(picked ?? points.length - 1, points.length - 1);
  const shown = points[i];
  const beds = points.map((p) => (p.reporting ? p.freeBeds : null));

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPicked(Math.max(0, Math.round(((e.clientX - r.left) / r.width) * SLOTS)));
  };

  const plot = (label: string, values: (number | null)[], height: string) => {
    const max = Math.max(1, ...values.map((v) => v ?? 0));
    const v = values[i];
    return (
      <div className="flex flex-col gap-1">
        <p className="flex justify-between gap-2">
          <span>{label}</span>
          <span className="font-semibold">{v ?? "–"}</span>
        </p>
        <div className={`relative ${height} border-b border-border`}>
          <span className="absolute top-0 left-0 text-xs text-muted-foreground">{max}</span>
          <svg viewBox={`0 0 ${SLOTS} 100`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            <line x1={i} x2={i} y1={0} y2={100} className="stroke-zinc-500" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <path d={path(values, max)} fill="none" className="stroke-sky-400" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {v !== null && <span aria-hidden className="absolute size-2.5 -translate-1/2 rounded-full bg-sky-400 ring-2 ring-background" style={{ left: `${(i / SLOTS) * 100}%`, top: `${100 - (v / max) * 100}%` }} />}
        </div>
      </div>
    );
  };

  return (
    <section className="flex min-w-0 flex-col gap-3" data-testid="night-chart">
      <h2 className="text-xl font-semibold">{t.freeOverNight}</h2>
      {!data && <p role="status">{failed ? t.offline : t.loading}</p>}
      {data && points.length === 0 && <p className="text-muted-foreground">{t.noNight}</p>}
      {shown && (
        <>
          <p className="text-muted-foreground">
            {new Date(shown.at).toLocaleDateString(t.locale, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}, {time(shown.at)}
          </p>
          <div
            className="flex touch-pan-y flex-col gap-3"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
          >
            {plot(t.free, beds, "h-40")}
            {plot(t.reporting, points.map((p) => p.reporting), "h-14")}
            <p className="flex justify-between text-sm text-muted-foreground">
              {[0, 14, SLOTS].map((n) => (
                <span key={n}>{time(new Date(Date.parse(points[0].at) + n * 30 * 60_000).toISOString())}</span>
              ))}
            </p>
          </div>
          <details>
            <summary className="cursor-pointer py-3">{t.table}</summary>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>{t.time}</th>
                  <th>{t.free}</th>
                  <th>{t.reporting}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, n) => (
                  <tr key={p.at} className="border-t border-border">
                    <td>{time(p.at)}</td>
                    <td>{beds[n] ?? "–"}</td>
                    <td>{p.reporting}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
