"use client";

import { useT } from "@/lib/i18n";
import type { Status } from "@/lib/nearby";

/** One colour per status, shared by chips and map pins (spec 04). High contrast for use outdoors at night. */
export const STATUS_COLORS: Record<Status, string> = {
  beds_free: "bg-emerald-500 text-black",
  few_left: "bg-amber-400 text-black",
  full: "bg-red-500 text-white",
  closed: "bg-zinc-600 text-white",
  stale: "bg-zinc-700 text-zinc-300",
};

const CHIP_STYLES: Record<Status, string> = {
  beds_free: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  few_left: "border-amber-400/40 bg-amber-400/15 text-amber-300",
  full: "border-rose-500/35 bg-rose-500/15 text-rose-300",
  closed: "border-zinc-500/35 bg-zinc-700/40 text-zinc-200",
  stale: "border-zinc-600/35 bg-zinc-800/70 text-zinc-400",
};

const DOT_STYLES: Record<Status, string> = {
  beds_free: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]",
  few_left: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]",
  full: "bg-rose-400",
  closed: "bg-zinc-400",
  stale: "bg-zinc-500",
};

export function StatusChip({ status }: { status: Status }) {
  const t = useT();
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-semibold tracking-tight ${CHIP_STYLES[status]}`}>
      <span aria-hidden className={`size-2 rounded-full ${DOT_STYLES[status]}`} />
      {t.status[status]}
    </span>
  );
}
