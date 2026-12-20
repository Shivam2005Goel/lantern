"use client";

import { Donut } from "@/components/donut";
import { STATUS_HEX } from "@/components/network-radar";
import { useT } from "@/lib/i18n";
import type { Status } from "@/lib/nearby";
import type { summarise } from "@/lib/network";

const ORDER: Status[] = ["beds_free", "few_left", "full", "closed", "stale"];

/** Two donuts from the spec 08 totals: shelters by status, and tonight's beds. "Not available" covers occupied, full, closed and stale beds alike. */
export function NetworkCharts({ net }: { net: ReturnType<typeof summarise> }) {
  const t = useT();
  const byStatus = ORDER.map((st) => ({ label: t.status[st], value: net.rows.filter((r) => r.shown === st).length, color: STATUS_HEX[st] }));
  const beds = [
    { label: t.free, value: net.free, color: "#10b981" },
    { label: t.held, value: net.held, color: "#38bdf8" },
    { label: t.notAvailable, value: Math.max(0, net.total - net.free - net.held), color: "#3f3f46" },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Donut title={t.statusMix} slices={byStatus} centre={net.rows.length} centreLabel={t.sheltersWord} />
      <Donut title={t.bedMix} slices={beds} centre={net.total} centreLabel={t.bedsWord} />
    </div>
  );
}
