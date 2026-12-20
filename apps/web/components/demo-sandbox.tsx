"use client";

import { ArrowLeft, Check, Copy, Download, Minus, PhoneCall, Plus, Sparkles } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { BedHeatmap } from "@/components/bed-heatmap";
import { CountUp } from "@/components/count-up";
import { LangToggle } from "@/components/lang-toggle";
import { LanternLogo } from "@/components/lantern-logo";
import { NetworkCharts } from "@/components/network-charts";
import { NetworkRadar } from "@/components/network-radar";
import { RedLightToggle } from "@/components/red-light-toggle";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/api";
import { buildDemoShelters, sheltersToCsv } from "@/lib/demo-data";
import { formatAgo, useT } from "@/lib/i18n";
import { arrange, matches, walkMinutes, type Group, type ShelterView, type Status } from "@/lib/nearby";
import { summarise } from "@/lib/network";

const DEMO_POS = { lat: 28.6675, lng: 77.2283 }; // Kashmere Gate

function recompute(s: ShelterView): ShelterView {
  const fresh = s.ageMinutes !== null && s.ageMinutes < 180;
  const avail = s.openState === "closed" || !fresh ? null : Math.max(0, s.lastFreeBeds - s.heldBeds);
  const status: Status =
    s.openState === "closed"
      ? "closed"
      : !fresh
        ? "stale"
        : s.openState === "full" || (avail ?? 0) <= 0
          ? "full"
          : (avail ?? 0) <= 3
            ? "few_left"
            : "beds_free";
  return { ...s, status, availableBeds: avail };
}

export function DemoSandbox({ onBack }: { onBack: () => void }) {
  const t = useT();
  const [role, setRole] = useState<Role>("volunteer");
  const [shelters, setShelters] = useState<ShelterView[]>(() => buildDemoShelters());
  const [activeHold, setActiveHold] = useState<{ shelterId: string; beds: number; group: Group } | null>({
    shelterId: "demo-01",
    beds: 1,
    group: "men",
  });
  const [group, setGroup] = useState<Group>("men");
  const [people, setPeople] = useState(1);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  const caretakerShelter = shelters[0];
  const arranged = useMemo(() => arrange(shelters, DEMO_POS, { groups: [], freeOnly: false, radiusKm: null }, 0), [shelters]);
  const found = useMemo(() => matches(shelters, DEMO_POS, people, group, 0), [shelters, people, group]);
  const net = useMemo(() => summarise(shelters, 0), [shelters]);

  function updateCaretakerBeds(freeBeds: number, openState: "open" | "full" | "closed") {
    const clamped = Math.min(caretakerShelter.capacity, Math.max(0, freeBeds));
    setShelters((prev) =>
      prev.map((s, idx) => (idx === 0 ? recompute({ ...s, lastFreeBeds: clamped, openState, ageMinutes: 0 }) : s)),
    );
  }

  function placeDemoHold(shelterId: string, beds: number, g: Group) {
    setShelters((prev) =>
      prev.map((s) => {
        const prevHeld = activeHold?.shelterId === s.shelterId ? Math.max(0, s.heldBeds - activeHold.beds) : s.heldBeds;
        const nextHeld = s.shelterId === shelterId ? prevHeld + beds : prevHeld;
        return recompute({ ...s, heldBeds: nextHeld });
      }),
    );
    setActiveHold({ shelterId, beds, group: g });
  }

  function confirmDemoArrival() {
    if (!activeHold) return;
    setShelters((prev) =>
      prev.map((s) =>
        s.shelterId === activeHold.shelterId
          ? recompute({
              ...s,
              lastFreeBeds: Math.max(0, s.lastFreeBeds - activeHold.beds),
              heldBeds: Math.max(0, s.heldBeds - activeHold.beds),
              ageMinutes: 0,
            })
          : s,
      ),
    );
    setActiveHold(null);
  }

  function copyBrief() {
    const reporting = shelters.length - net.stale;
    const text = t.nightSummaryBody(net.free, net.total, reporting, shelters.length, net.full, net.stale);
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function downloadCsv() {
    const blob = new Blob([sheltersToCsv(shelters)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lantern-demo-shelters.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredList = [...arranged.available, ...arranged.stale, ...arranged.other].filter(
    (s) => !query.trim() || `${s.name} ${s.area}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060911]/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <LanternLogo size={34} />
            <span className="text-lg font-bold tracking-tight">Lantern</span>
            <span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase text-black">{t.demo}</span>
          </div>
          <div className="flex items-center gap-2">
            <RedLightToggle />
            <LangToggle />
            <Button variant="outline" aria-label={t.backToSignIn} className="min-h-11 gap-1.5 px-3.5 text-sm" onClick={onBack}>
              <ArrowLeft className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t.backToSignIn}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-3 py-4 sm:px-6 sm:py-6">
        <div className="lantern-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-400/35 bg-amber-500/10 p-3.5 text-sm text-amber-200">
          <span className="flex items-center gap-2 font-medium">
            <Sparkles className="size-4 shrink-0 text-amber-300" aria-hidden />
            {t.demoBanner}
          </span>
          <div className="grid w-full grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-black/30 p-1 sm:w-auto">
            {(["caretaker", "volunteer", "coordinator"] as const).map((r) => (
              <Button
                key={r}
                variant={role === r ? "default" : "ghost"}
                className="h-9 rounded-lg px-3 text-xs font-semibold sm:text-sm"
                onClick={() => setRole(r)}
              >
                {t[r]}
              </Button>
            ))}
          </div>
        </div>

        {role === "caretaker" && (
          <div className="lantern-card mx-auto flex w-full max-w-md flex-col gap-4 rounded-3xl p-5 sm:p-6">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-xl font-bold tracking-tight">{caretakerShelter.name}</h1>
                <span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase text-black">{t.demo}</span>
              </div>
              <div className="flex items-center gap-2">
                <StatusChip status={caretakerShelter.status} />
                <span className="text-sm text-muted-foreground">{formatAgo(t, caretakerShelter.ageMinutes)}</span>
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                {t.capacityOf(caretakerShelter.availableBeds ?? 0, caretakerShelter.capacity)}
              </span>
            </div>

            {activeHold?.shelterId === caretakerShelter.shelterId && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/40 p-3.5">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">{t.incoming}</span>
                  <span className="text-base font-medium">{t.incomingRow(activeHold.beds, t[activeHold.group], 28)}</span>
                </div>
                <Button className="h-11 bg-emerald-500 px-4 font-bold text-black hover:bg-emerald-400" onClick={confirmDemoArrival}>
                  {t.arrived}
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-2">
              <Button
                variant="outline"
                className="size-20 rounded-2xl border-white/15 bg-white/[0.04]"
                disabled={caretakerShelter.lastFreeBeds <= 0}
                onClick={() => updateCaretakerBeds(caretakerShelter.lastFreeBeds - 1, "open")}
              >
                <Minus className="size-7" aria-hidden />
              </Button>
              <div className="flex flex-col items-center">
                <span className="font-mono text-7xl font-bold tabular-nums text-white">{caretakerShelter.lastFreeBeds}</span>
                <span className="text-base text-muted-foreground">{t.freeBeds}</span>
              </div>
              <Button
                variant="outline"
                className="size-20 rounded-2xl border-white/15 bg-white/[0.04]"
                disabled={caretakerShelter.lastFreeBeds >= caretakerShelter.capacity}
                onClick={() => updateCaretakerBeds(caretakerShelter.lastFreeBeds + 1, "open")}
              >
                <Plus className="size-7" aria-hidden />
              </Button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[-5, 0, 5, 10].map((step) => (
                <Button
                  key={step}
                  variant="outline"
                  className="h-10 rounded-xl font-mono text-sm"
                  onClick={() => updateCaretakerBeds(step === 0 ? 0 : caretakerShelter.lastFreeBeds + step, "open")}
                >
                  {step > 0 ? `+${step}` : step}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1.5">
              {(["open", "full", "closed"] as const).map((st) => (
                <Button
                  key={st}
                  variant={caretakerShelter.openState === st ? "default" : "ghost"}
                  className="h-12 rounded-xl text-base font-semibold"
                  onClick={() => updateCaretakerBeds(caretakerShelter.lastFreeBeds, st)}
                >
                  {t[st]}
                </Button>
              ))}
            </div>
          </div>
        )}

        {role === "volunteer" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="lantern-card flex flex-col gap-3.5 rounded-3xl p-5">
              <a
                href="tel:112"
                className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 px-4 text-base font-bold text-white"
              >
                <PhoneCall className="size-5" aria-hidden />
                {t.emergency}
              </a>
              <h2 className="text-lg font-bold tracking-tight">{t.find}</h2>
              <div className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                <span>{t.howMany}</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" className="size-10 rounded-xl" disabled={people <= 1} onClick={() => setPeople(people - 1)}>
                    <Minus className="size-4" aria-hidden />
                  </Button>
                  <span className="w-8 text-center font-mono text-2xl font-bold tabular-nums">{people}</span>
                  <Button variant="outline" className="size-10 rounded-xl" disabled={people >= 10} onClick={() => setPeople(people + 1)}>
                    <Plus className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["men", "women", "family"] as const).map((g) => (
                  <Button key={g} variant={group === g ? "default" : "outline"} className="h-11 rounded-xl" onClick={() => setGroup(g)}>
                    {t[g]}
                  </Button>
                ))}
              </div>
              <div className="flex flex-col gap-2.5 pt-1">
                {found.top.map((s, i) => (
                  <article key={s.shelterId} className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {i + 1}. {s.name}
                      </span>
                      <StatusChip status={s.shown} />
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {t.beds(s.availableBeds ?? 0)} · {s.km.toFixed(1)} km · {t.walk(walkMinutes(s.km))}
                    </p>
                    <Button
                      className="h-11 rounded-xl font-semibold"
                      disabled={activeHold?.shelterId === s.shelterId}
                      onClick={() => placeDemoHold(s.shelterId, people, group)}
                    >
                      {activeHold?.shelterId === s.shelterId ? `${t.myHold} ✓` : t.holdBeds(people)}
                    </Button>
                  </article>
                ))}
              </div>
            </section>

            <section className="lantern-card flex flex-col gap-3.5 rounded-3xl p-5">
              <h2 className="text-lg font-bold tracking-tight">{t.list} · Kashmere Gate</h2>
              <input
                type="search"
                placeholder={t.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                className="h-11 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-sm outline-none focus:border-amber-400/50"
              />
              <div className="flex max-h-[440px] flex-col gap-2.5 overflow-y-auto pr-1">
                {filteredList.map((s) => (
                  <div
                    key={s.shelterId}
                    className={`flex flex-col gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 ${
                      s.shown === "beds_free" || s.shown === "few_left" ? "" : "opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{s.name}</span>
                      <StatusChip status={s.shown} />
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">
                      {s.availableBeds !== null ? `${s.availableBeds}/${s.capacity} ${t.free} · ` : ""}
                      {s.km.toFixed(1)} km · {formatAgo(t, s.age)} · {s.serves.map((g) => t[g as Group] ?? g).join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {role === "volunteer" && (
          <NetworkRadar
            shelters={[...arranged.available, ...arranged.stale, ...arranged.other]}
            position={DEMO_POS}
            onHold={(s) => placeDemoHold(s.shelterId, 1, (s.serves.includes(group) ? group : s.serves[0]) as Group)}
          />
        )}

        {role === "coordinator" && (
          <div className="flex flex-col gap-5">
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: t.totalBeds, value: net.total, tone: "text-foreground" },
                { label: t.free, value: net.free, tone: "text-emerald-300" },
                { label: t.held, value: net.held, tone: "text-sky-300" },
                { label: t.full, value: net.full, tone: "text-rose-300" },
                { label: t.staleShort, value: net.stale, tone: "text-amber-300" },
              ].map((k, i) => (
                <div key={k.label} style={{ "--i": i } as CSSProperties} className="lantern-card lantern-rise flex flex-col gap-1 rounded-2xl p-4">
                  <span className={`text-3xl font-bold tabular-nums ${k.tone}`}>
                    <CountUp value={k.value} />
                  </span>
                  <span className="text-sm text-muted-foreground">{k.label}</span>
                </div>
              ))}
            </section>

            <NetworkCharts net={net} />
            <BedHeatmap shelters={net.rows} />
            <NetworkRadar shelters={net.rows} />

            <section className="lantern-card flex flex-col gap-3 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold tracking-tight">{t.nightSummaryTitle}</h2>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="h-10 gap-1.5 rounded-xl text-sm" onClick={copyBrief}>
                    {copied ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4 text-amber-300" />}
                    {copied ? t.copied : t.copySummary}
                  </Button>
                  <Button variant="outline" className="h-10 gap-1.5 rounded-xl text-sm" onClick={downloadCsv}>
                    <Download className="size-4 text-sky-300" />
                    {t.exportCsv}
                  </Button>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-zinc-300">
                {t.nightSummaryBody(net.free, net.total, shelters.length - net.stale, shelters.length, net.full, net.stale)}
              </p>
            </section>

            {/* Free beds per shelter as bars; stale shelters show no bar because their count is never offered. */}
            <section className="lantern-card flex flex-col gap-3 rounded-2xl p-5">
              <h2 className="text-lg font-bold tracking-tight">{t.shelters}</h2>
              <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
                {net.rows.map((s, i) => {
                  const live = s.shown === "beds_free" || s.shown === "few_left";
                  const pct = live && s.capacity > 0 ? Math.min(100, Math.round(((s.availableBeds ?? 0) / s.capacity) * 100)) : 0;
                  const bar = s.shown === "few_left" ? "from-amber-500 to-amber-300" : "from-emerald-500 to-emerald-300";
                  return (
                    <li key={s.shelterId} style={{ "--i": i } as CSSProperties} className="lantern-rise flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{s.name}</span>
                        {live ? (
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {s.availableBeds}/{s.capacity}
                          </span>
                        ) : (
                          <StatusChip status={s.shown} />
                        )}
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className={`h-full rounded-full bg-gradient-to-r transition-[width] duration-700 ${bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
