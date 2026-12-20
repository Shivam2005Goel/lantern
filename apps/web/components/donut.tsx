import type { CSSProperties } from "react";

export type Slice = { label: string; value: number; color: string };

/** A small SVG donut chart with a legend; every figure shown is the exact value passed in. */
export function Donut({ title, slices, centre, centreLabel }: { title: string; slices: Slice[]; centre: string | number; centreLabel: string }) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <section className="lantern-card flex flex-col gap-4 rounded-2xl p-4 sm:p-5">
      <h2 className="text-base font-bold tracking-tight">{title}</h2>
      <div className="flex items-center gap-5">
        <div className="relative size-32 shrink-0">
          <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={`${title}: ${slices.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
            <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
            {total > 0 &&
              slices.map((s, i) => {
                const len = (s.value / total) * C;
                const el = (
                  <circle
                    key={s.label}
                    cx="50"
                    cy="50"
                    r={R}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="12"
                    strokeDasharray={`${len} ${C - len}`}
                    strokeDashoffset={-offset}
                    className="lantern-donut-slice"
                    style={{ "--i": i } as CSSProperties}
                  />
                );
                offset += len;
                return el;
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold tabular-nums">{centre}</span>
            <span className="text-[11px] text-muted-foreground">{centreLabel}</span>
          </div>
        </div>
        <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
          {slices.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
                <span className="truncate text-muted-foreground">{s.label}</span>
              </span>
              <span className="font-mono tabular-nums">
                {s.value}
                <span className="ml-1 text-xs text-muted-foreground">{total ? Math.round((s.value / total) * 100) : 0}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
