"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { StatusChip } from "@/components/status-chip";
import { formatAgo, useT } from "@/lib/i18n";
import type { Position, ShelterView, Status } from "@/lib/nearby";

type Row = ShelterView & { shown: Status; age?: number | null };

export const STATUS_HEX: Record<Status, string> = {
  beds_free: "#10b981",
  few_left: "#fbbf24",
  full: "#f43f5e",
  closed: "#71717a",
  stale: "#52525b",
};

const W = 640;
const H = 420;
const PAD = 36;
// Rough course of the Yamuna through central Delhi, only as a landmark on the schematic.
const YAMUNA: [number, number][] = [
  [28.74, 77.222], [28.71, 77.232], [28.685, 77.243], [28.66, 77.25], [28.635, 77.256], [28.61, 77.26], [28.585, 77.268], [28.555, 77.29],
];

/** Key-free schematic map of the network: positions to scale, coloured by status, sized by capacity. Never a map of people. */
export function NetworkRadar({ shelters, position, onHold }: { shelters: Row[]; position?: Position | null; onHold?: (s: Row) => void }) {
  const t = useT();
  const [selected, setSelected] = useState<string | null>(null);

  const project = useMemo(() => {
    const pts = [...shelters.map((s) => [s.lat, s.lng]), ...(position ? [[position.lat, position.lng]] : [])];
    const lats = pts.map((p) => p[0]);
    const lngs = pts.map((p) => p[1]);
    const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const kx = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180)); // longitude degrees shrink with latitude
    const spanX = Math.max(0.01, (maxLng - minLng) * kx);
    const spanY = Math.max(0.01, maxLat - minLat);
    const scale = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
    const ox = (W - spanX * scale) / 2;
    const oy = (H - spanY * scale) / 2;
    return {
      at: (lat: number, lng: number) => ({ x: ox + (lng - minLng) * kx * scale, y: oy + (maxLat - lat) * scale }),
      pxPerKm: scale / 110.57,
    };
  }, [shelters, position]);

  const chosen = shelters.find((s) => s.shelterId === selected) ?? null;
  const me = position ? project.at(position.lat, position.lng) : null;
  const river = YAMUNA.map(([la, ln]) => project.at(la, ln));
  const live = (s: Row) => s.shown === "beds_free" || s.shown === "few_left";

  return (
    <section className="lantern-card flex flex-col gap-3 overflow-hidden rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">{t.networkMap}</h2>
        <p className="text-xs text-muted-foreground">{t.networkMapNote}</p>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/[0.06] bg-[#070b14]">
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto max-h-[460px] w-full" role="group" aria-label={t.networkMap}>
          <defs>
            <pattern id="radar-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="rgba(255,255,255,0.04)" />
            </pattern>
            <radialGradient id="radar-glow">
              <stop offset="0%" stopColor="rgba(245,158,11,0.18)" />
              <stop offset="100%" stopColor="rgba(245,158,11,0)" />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill="url(#radar-grid)" />

          <polyline points={river.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          {river[3] && (
            <text x={river[3].x + 10} y={river[3].y} className="fill-sky-300/50 text-[11px] italic">
              {t.yamunaApprox}
            </text>
          )}

          {me && (
            <g aria-hidden>
              <circle cx={me.x} cy={me.y} r={project.pxPerKm * 5} fill="url(#radar-glow)" />
              {[1, 2, 5].map((km) => (
                <g key={km}>
                  <circle cx={me.x} cy={me.y} r={project.pxPerKm * km} fill="none" stroke="rgba(245,158,11,0.22)" strokeDasharray="4 6" />
                  <text x={me.x + project.pxPerKm * km * 0.71 + 3} y={me.y - project.pxPerKm * km * 0.71} className="fill-amber-300/60 font-mono text-[10px]">
                    {km} km
                  </text>
                </g>
              ))}
              <circle cx={me.x} cy={me.y} r="6" fill="#f59e0b" stroke="#fff" strokeWidth="2" />
              <text x={me.x - 10} y={me.y + 18} textAnchor="end" className="fill-amber-200 text-[11px] font-semibold">
                {t.youAreHere}
              </text>
            </g>
          )}

          {shelters.map((s, i) => {
            const p = project.at(s.lat, s.lng);
            const r = 5 + Math.sqrt(s.capacity) * 0.7;
            const on = s.shelterId === selected;
            return (
              <g
                key={s.shelterId}
                role="button"
                tabIndex={0}
                aria-label={`${s.name}: ${t.status[s.shown]}`}
                aria-pressed={on}
                className="lantern-rise cursor-pointer outline-none [&:focus-visible>circle:last-of-type]:stroke-amber-300"
                style={{ "--i": i } as CSSProperties}
                onClick={() => setSelected(on ? null : s.shelterId)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSelected(on ? null : s.shelterId))}
              >
                {live(s) && <circle cx={p.x} cy={p.y} r={r} fill={STATUS_HEX[s.shown]} className="lantern-radar-ping" style={{ transformOrigin: `${p.x}px ${p.y}px` }} />}
                <circle cx={p.x} cy={p.y} r={r} fill={STATUS_HEX[s.shown]} fillOpacity={live(s) ? 0.9 : 0.45} stroke={on ? "#fde68a" : "rgba(0,0,0,0.6)"} strokeWidth={on ? 3 : 1.5} />
                {(on || live(s)) && (
                  <text x={p.x} y={p.y - r - 6} textAnchor="middle" className={`text-[11px] font-semibold ${on ? "fill-amber-100" : "fill-zinc-300/80"}`}>
                    {live(s) ? `${s.availableBeds}` : ""} {on ? s.area : ""}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {(Object.keys(STATUS_HEX) as Status[]).map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: STATUS_HEX[st] }} aria-hidden />
            {t.status[st]}
          </span>
        ))}
      </div>

      {chosen && (
        <div className="lantern-rise flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="min-w-0">
            <p className="font-semibold">{chosen.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {live(chosen) ? t.beds(chosen.availableBeds ?? 0) : t.status[chosen.shown]} · {chosen.capacity}
              {chosen.shown !== "stale" && chosen.age != null ? ` · ${formatAgo(t, chosen.age)}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusChip status={chosen.shown} />
            {onHold && live(chosen) && (
              <button type="button" onClick={() => onHold(chosen)} className="min-h-10 cursor-pointer rounded-xl bg-amber-500 px-4 text-sm font-bold text-black hover:bg-amber-400">
                {t.quickHold}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
