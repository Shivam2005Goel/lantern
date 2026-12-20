"use client";

import type { CSSProperties } from "react";
import { useT } from "@/lib/i18n";
import type { Group, ShelterView, Status } from "@/lib/nearby";

type Row = ShelterView & { shown: Status };
const GROUPS: Group[] = ["men", "women", "family"];

/** Tile colour from today's figures only: free-bed share for live shelters; stale is greyed and never coloured as available. */
function tile(s: Row): { bg: string; text: string } {
  if (s.shown === "stale") return { bg: "repeating-linear-gradient(135deg,#27272a 0 6px,#1f1f23 6px 12px)", text: "#a1a1aa" };
  if (s.shown === "closed") return { bg: "#3f3f46", text: "#d4d4d8" };
  if (s.shown === "full") return { bg: "#9f1239", text: "#ffe4e6" };
  const share = s.capacity > 0 ? (s.availableBeds ?? 0) / s.capacity : 0;
  if (s.shown === "few_left") return { bg: "#b45309", text: "#fffbeb" };
  // 0–30%+ free maps onto light to strong green.
  const a = 0.35 + Math.min(1, share / 0.3) * 0.65;
  return { bg: `rgba(16,185,129,${a.toFixed(2)})`, text: "#022c22" };
}

/** Shelters as colour-coded tiles, one row per group served. */
export function BedHeatmap({ shelters }: { shelters: Row[] }) {
  const t = useT();
  return (
    <section className="lantern-card flex flex-col gap-4 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">{t.heatmapTitle}</h2>
        <p className="text-xs text-muted-foreground">{t.heatmapNote}</p>
      </div>
      {GROUPS.map((g) => {
        const row = shelters.filter((s) => s.serves.includes(g));
        if (!row.length) return null;
        return (
          <div key={g} className="grid grid-cols-[4.5rem_1fr] items-start gap-3">
            <span className="pt-2 text-sm font-semibold text-muted-foreground">{t[g]}</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
              {row.map((s, i) => {
                const c = tile(s);
                const live = s.shown === "beds_free" || s.shown === "few_left";
                return (
                  <div
                    key={s.shelterId}
                    title={`${s.name}: ${live ? t.beds(s.availableBeds ?? 0) : t.status[s.shown]}`}
                    className="lantern-rise flex min-h-16 flex-col justify-between rounded-lg p-2 ring-1 ring-black/30 transition-transform hover:scale-[1.03]"
                    style={{ background: c.bg, color: c.text, "--i": i } as CSSProperties}
                  >
                    <span className="truncate text-xs font-semibold">{s.area}</span>
                    <span className="font-mono text-sm font-bold tabular-nums">
                      {live ? `${s.availableBeds}/${s.capacity}` : t.status[s.shown]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          {t.heatLow}
          <span className="h-2.5 w-24 rounded-full" style={{ background: "linear-gradient(90deg,rgba(16,185,129,0.35),rgba(16,185,129,1))" }} aria-hidden />
          {t.heatHigh}
        </span>
        {(
          [
            ["few_left", "#b45309"],
            ["full", "#9f1239"],
            ["closed", "#3f3f46"],
            ["stale", "#27272a"],
          ] as const
        ).map(([st, col]) => (
          <span key={st} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: col }} aria-hidden />
            {t.status[st]}
          </span>
        ))}
      </div>
    </section>
  );
}
