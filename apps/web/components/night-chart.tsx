"use client";

import { ChevronDown, TrendingUp } from "lucide-react";
import { useEffect, useId, useState, type PointerEvent } from "react";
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

/** Closed area polygons for continuous segments under the line. */
function areaPaths(values: (number | null)[], max: number): string[] {
  const segments: string[] = [];
  let start: number | null = null;
  let pts: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null) {
      if (start === null) start = i;
      pts.push(`${i} ${100 - (v / max) * 100}`);
    } else if (start !== null) {
      const end = i - 1;
      segments.push(`M${start} 100 L${pts.join(" L")} L${end} 100 Z`);
      start = null;
      pts = [];
    }
  }
  if (start !== null) {
    const end = values.length - 1;
    segments.push(`M${start} 100 L${pts.join(" L")} L${end} 100 Z`);
  }
  return segments;
}

/** Spec 08: caretakers' free-bed counts through the night, with how many shelters were reporting (two plots, one time axis). */
export function NightChart() {
  const t = useT();
  const gradId = useId();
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
  const peakFree = Math.max(0, ...beds.map((v) => v ?? 0));

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPicked(Math.max(0, Math.round(((e.clientX - r.left) / r.width) * SLOTS)));
  };

  const plot = (label: string, values: (number | null)[], height: string, tone: "sky" | "emerald") => {
    const max = Math.max(1, ...values.map((v) => v ?? 0));
    const v = values[i];
    const stroke = tone === "sky" ? "stroke-sky-400" : "stroke-emerald-400";
    const dot = tone === "sky" ? "bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" : "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]";
    const fill = tone === "sky" ? `url(#${gradId}-sky)` : `url(#${gradId}-emerald)`;

    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium text-zinc-300">{label}</span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">max {max}</span>
            <span className={`rounded-md px-2 py-0.5 font-mono text-sm font-bold tabular-nums ${tone === "sky" ? "bg-sky-500/15 text-sky-300" : "bg-emerald-500/15 text-emerald-300"}`}>
              {v ?? "–"}
            </span>
          </div>
        </div>
        <div className={`relative ${height} rounded-xl border border-white/[0.06] bg-white/[0.02] px-1 pt-2`}>
          <svg viewBox={`0 0 ${SLOTS} 100`} preserveAspectRatio="none" aria-hidden className="size-full overflow-visible">
            <defs>
              <linearGradient id={`${gradId}-sky`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id={`${gradId}-emerald`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[25, 50, 75].map((y) => (
              <line key={y} x1={0} x2={SLOTS} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {areaPaths(values, max).map((d, idx) => (
              <path key={idx} d={d} fill={fill} />
            ))}
            <line x1={i} x2={i} y1={0} y2={100} className="stroke-amber-400/60" strokeDasharray="2 2" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
            <path d={path(values, max)} fill="none" className={stroke} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {v !== null && (
            <span
              aria-hidden
              className={`absolute size-3 -translate-1/2 rounded-full ring-2 ring-[#0b101c] ${dot}`}
              style={{ left: `${(i / SLOTS) * 100}%`, top: `${100 - (v / max) * 100}%` }}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="lantern-card flex min-w-0 flex-col gap-4 rounded-3xl p-5 sm:p-6" data-testid="night-chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
            <TrendingUp className="size-4.5" aria-hidden />
          </span>
          <h2 className="text-lg font-bold tracking-tight sm:text-xl">{t.freeOverNight}</h2>
        </div>

        {shown && (
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-xs text-zinc-300">
              {new Date(shown.at).toLocaleDateString(t.locale, { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · {time(shown.at)}
            </span>
            <span className="hidden rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 font-mono text-xs text-sky-300 sm:inline-flex">
              {t.peakFree}: {peakFree}
            </span>
          </div>
        )}
      </div>

      {!data && (
        <p role="status" className="text-sm text-muted-foreground">
          {failed ? t.offline : t.loading}
        </p>
      )}
      {data && points.length === 0 && <p className="text-sm text-muted-foreground">{t.noNight}</p>}

      {shown && (
        <>
          <div
            className="flex cursor-crosshair touch-pan-y flex-col gap-4 select-none"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
          >
            {plot(t.free, beds, "h-44", "sky")}
            {plot(t.reporting, points.map((p) => p.reporting), "h-16", "emerald")}
            <p className="flex justify-between font-mono text-xs text-muted-foreground">
              {[0, 14, SLOTS].map((n) => (
                <span key={n}>{time(new Date(Date.parse(points[0].at) + n * 30 * 60_000).toISOString())}</span>
              ))}
            </p>
          </div>

          <details className="group rounded-xl border border-white/[0.07] bg-white/[0.02]">
            <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-medium text-zinc-300 transition-colors hover:text-white">
              <span>{t.table}</span>
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="max-h-64 overflow-auto border-t border-white/[0.07] px-4 pb-3">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-[#0d1321] text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2">{t.time}</th>
                    <th className="py-2">{t.free}</th>
                    <th className="py-2">{t.reporting}</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {points.map((p, n) => (
                    <tr key={p.at} className="border-t border-white/[0.05]">
                      <td className="py-1.5 text-zinc-300">{time(p.at)}</td>
                      <td className="py-1.5 font-semibold text-sky-300">{beds[n] ?? "–"}</td>
                      <td className="py-1.5 text-emerald-300">{p.reporting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
