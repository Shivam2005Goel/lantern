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

export function StatusChip({ status }: { status: Status }) {
  const t = useT();
  return <span className={`rounded-full px-3 py-1 font-semibold ${STATUS_COLORS[status]}`}>{t.status[status]}</span>;
}
