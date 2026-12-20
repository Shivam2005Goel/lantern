"use client";

import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { BedHeatmap } from "@/components/bed-heatmap";
import { CountUp } from "@/components/count-up";
import { NetworkCharts } from "@/components/network-charts";
import { NetworkRadar } from "@/components/network-radar";
import { NightChart } from "@/components/night-chart";
import { SkeletonCards } from "@/components/skeleton";
import { PeoplePlaces } from "@/components/people-places";
import { ShelterForm } from "@/components/shelter-form";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError } from "@/lib/api";
import { formatAgo, useT } from "@/lib/i18n";
import type { Group, ShelterView } from "@/lib/nearby";
import { summarise } from "@/lib/network";

const REFRESH_MS = 15_000;
const TABS = ["tonight", "shelters", "peoplePlaces"] as const;
const STATES = ["open", "full", "closed"] as const;

const TAB_ICON = {
  tonight: Activity,
  shelters: Building2,
  peoplePlaces: Users,
};

/** Spec 08: network totals and every shelter, problems first, refreshed every 15 s. `children` is the alerts feed. */
export function NetworkBoard({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [snap, setSnap] = useState<{ shelters: ShelterView[]; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [offline, setOffline] = useState(false);
  const [only, setOnly] = useState<"full" | "stale" | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]>("tonight");
  const [editing, setEditing] = useState<{ id: string; what: "count" | "details" } | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setNow(Date.now());
    try {
      const res = await apiFetch("/shelters");
      if (!res.ok) return; // the busy notice covers it
      setSnap({ shelters: (await res.json()).shelters, at: Date.now() });
      setNow(Date.now());
      setOffline(false);
    } catch (e) {
      if (e instanceof SignedOutError) router.replace("/sign-in");
      else setOffline(true);
    }
  }, [router]);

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

  if (!snap)
    return (
      <>
        {offline ? (
          <div className="lantern-card rounded-2xl p-6">
            <p role="status" className="text-base text-muted-foreground">
              {t.offline}
            </p>
          </div>
        ) : (
          <SkeletonCards count={5} label={t.loading} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" />
        )}
        {children}
      </>
    );

  const net = summarise(snap.shelters, Math.floor((now - snap.at) / 60000));
  const Edit = editing?.what === "details" ? ShelterForm : EditCount;
  const q = query.trim().toLowerCase();
  const rows = net.rows.filter((s) => {
    if (only && s.shown !== only) return false;
    if (q && !s.name.toLowerCase().includes(q) && !s.area.toLowerCase().includes(q)) return false;
    return true;
  });

  const kpiCard = "lantern-card lantern-rise relative flex flex-col justify-between gap-3 overflow-hidden rounded-2xl p-4 text-left sm:p-5";
  const filterTile = (key: "full" | "stale", label: string, n: number, accent: "rose" | "amber") => {
    const Icon = key === "full" ? AlertOctagon : AlertTriangle;
    const iconTone = accent === "rose" ? "border-rose-500/30 bg-rose-500/15 text-rose-300" : "border-amber-400/30 bg-amber-500/15 text-amber-300";
    const barTone = accent === "rose" ? "via-rose-500/60" : "via-amber-400/60";
    return (
      <button
        type="button"
        data-total={key}
        style={{ "--i": key === "full" ? 3 : 4 } as CSSProperties}
        className={`${kpiCard} lantern-card-hover group cursor-pointer`}
        onClick={() => {
          setOnly(key);
          setTab("shelters");
        }}
      >
        <div aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${barTone} to-transparent`} />
        <div className="flex w-full items-center justify-between gap-2">
          <span className={`flex size-9 items-center justify-center rounded-xl border ${iconTone}`}>
            <Icon className="size-4.5" aria-hidden />
          </span>
          <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" aria-hidden />
        </div>
        <div>
          <span className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl"><CountUp value={n} /></span>
          <p className="mt-0.5 text-sm font-medium text-muted-foreground">{label}</p>
        </div>
      </button>
    );
  };

  const freePct = net.total > 0 ? Math.min(100, Math.round((net.free / net.total) * 100)) : 0;

  return (
    <>
      {offline && (
        <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-sm font-medium text-amber-200">
          {t.offline}
        </p>
      )}

      {/* Navigation segmented pill bar */}
      <nav className="inline-flex flex-wrap gap-2 self-start rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1.5 backdrop-blur-md">
        {TABS.map((k) => {
          const Icon = TAB_ICON[k];
          const active = tab === k;
          return (
            <Button
              key={k}
              data-tab={k}
              variant={active ? "default" : "ghost"}
              aria-pressed={active}
              className={`h-11 gap-2 rounded-xl px-4 text-sm sm:text-base ${active ? "" : "text-muted-foreground hover:text-foreground"}`}
              onClick={() => setTab(k)}
            >
              <Icon className="size-4" aria-hidden />
              <span>{t[k]}</span>
              {k === "shelters" && (
                <span className={`ml-0.5 rounded-full px-2 py-0.5 font-mono text-xs ${active ? "bg-black/20 text-black" : "bg-white/10 text-zinc-300"}`}>
                  {net.rows.length}
                </span>
              )}
            </Button>
          );
        })}
      </nav>

      {tab === "tonight" && (
        <div className="flex flex-col gap-6">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="totals">
            <div className={kpiCard} data-total="total" style={{ "--i": 0 } as CSSProperties}>
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-400/40 to-transparent" />
              <div className="flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-slate-300">
                  <BedDouble className="size-4.5" aria-hidden />
                </span>
                <span className="font-mono text-xs text-muted-foreground">{net.rows.length}</span>
              </div>
              <div>
                <span className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl"><CountUp value={net.total} /></span>
                <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t.totalBeds}</p>
              </div>
            </div>

            <div className={kpiCard} data-total="free" style={{ "--i": 1 } as CSSProperties}>
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
              <div className="flex items-center justify-between gap-2">
                <span className="flex size-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="size-4.5" aria-hidden />
                </span>
                <span className="font-mono text-xs font-semibold text-emerald-300">{freePct}%</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-3xl font-bold tracking-tight text-emerald-300 tabular-nums sm:text-4xl"><CountUp value={net.free} /></span>
                <p className="text-sm font-medium text-muted-foreground">{t.free}</p>
                {net.stale > 0 && <span className="text-xs font-medium text-amber-300">{t.notCounted(net.stale)}</span>}
              </div>
            </div>

            <div className={kpiCard} data-total="held" style={{ "--i": 2 } as CSSProperties}>
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent" />
              <div className="flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
                  <Clock className="size-4.5" aria-hidden />
                </span>
              </div>
              <div>
                <span className="text-3xl font-bold tracking-tight text-sky-300 tabular-nums sm:text-4xl"><CountUp value={net.held} /></span>
                <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t.held}</p>
              </div>
            </div>

            {filterTile("full", t.full, net.full, "rose")}
            {filterTile("stale", t.staleShort, net.stale, "amber")}
          </section>

          <NetworkCharts net={net} />
          <BedHeatmap shelters={net.rows} />

          <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
            <NightChart />
            <div className="min-w-0">{children}</div>
          </div>

          <NetworkRadar shelters={net.rows} />
        </div>
      )}

      {tab === "peoplePlaces" && <PeoplePlaces shelters={snap.shelters} />}

      {tab === "shelters" && (
        <section className="flex min-w-0 flex-col gap-4">
          <div className="lantern-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold tracking-tight">{t.shelters}</h2>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
                {rows.length} / {net.rows.length}
              </span>
              {only && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
                  {only === "full" ? t.full : t.staleShort}
                  <button type="button" aria-label={t.showAll} className="cursor-pointer hover:text-white" onClick={() => setOnly(null)}>
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="h-11 w-full rounded-xl border border-white/12 bg-white/[0.04] pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-amber-400/50"
                />
              </div>
              {only ? (
                <Button variant="outline" className="h-11 px-4 text-sm sm:text-base" onClick={() => setOnly(null)}>
                  {t.showAll}
                </Button>
              ) : (
                <Button variant={adding ? "outline" : "default"} className="h-11 gap-2 px-4 text-sm sm:text-base" onClick={() => setAdding(!adding)}>
                  {adding ? <X className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                  <span>{adding ? t.cancel : t.addShelter}</span>
                </Button>
              )}
            </div>
          </div>

          {adding && (
            <ShelterForm
              onDone={(saved) => {
                setAdding(false);
                if (saved) void load();
              }}
            />
          )}

          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((s) => {
              const avail = s.shown === "closed" || s.shown === "stale" ? 0 : (s.availableBeds ?? 0);
              const pct = s.capacity > 0 ? Math.min(100, Math.round((avail / s.capacity) * 100)) : 0;
              const barColor =
                s.shown === "beds_free"
                  ? "bg-emerald-400"
                  : s.shown === "few_left"
                    ? "bg-amber-400"
                    : s.shown === "full"
                      ? "bg-rose-500"
                      : "bg-zinc-600";

              return (
                <li
                  key={s.shelterId}
                  data-shelter={s.shelterId}
                  className="lantern-card lantern-card-hover flex flex-col justify-between gap-3 rounded-2xl p-4"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-base font-bold tracking-tight">{s.name}</span>
                          {s.demo && (
                            <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-black">
                              {t.demo}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{s.area}</span>
                        </p>
                      </div>
                      <StatusChip status={s.shown} />
                    </div>

                    {/* Capacity bar */}
                    <div className="flex flex-col gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium text-zinc-200">
                          {s.shown === "stale"
                            ? s.age === null
                              ? t.noRecent
                              : t.lastSaid(s.lastFreeBeds, formatAgo(t, s.age))
                            : `${s.shown === "closed" ? "" : `${s.availableBeds ?? 0} / ${s.capacity} ${t.free} · `}${formatAgo(t, s.age)}`}
                        </span>
                        {s.heldBeds > 0 && (
                          <span className="shrink-0 font-mono text-xs font-semibold text-sky-300">
                            {s.heldBeds} {t.held}
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                        <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {s.serves.map((g) => (
                          <span key={g} className="rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {t[g as Group] ?? g}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {editing?.id === s.shelterId ? (
                    <Edit
                      shelter={s}
                      onDone={(saved) => {
                        setEditing(null);
                        if (saved) void load();
                      }}
                    />
                  ) : (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <a
                        href={`tel:${s.caretakerPhone}`}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.03] px-2.5 text-sm font-medium transition-colors hover:border-white/25 hover:bg-white/[0.08]"
                      >
                        <Phone className="size-3.5 text-emerald-400" aria-hidden />
                        <span>{t.call}</span>
                      </a>
                      <Button variant="outline" className="h-10 gap-1.5 px-2.5 text-sm" onClick={() => setEditing({ id: s.shelterId, what: "count" })}>
                        <SlidersHorizontal className="size-3.5 text-amber-400" aria-hidden />
                        <span className="truncate">{t.editCount}</span>
                      </Button>
                      <Button variant="outline" className="h-10 gap-1.5 px-2.5 text-sm" onClick={() => setEditing({ id: s.shelterId, what: "details" })}>
                        <Pencil className="size-3.5 text-sky-400" aria-hidden />
                        <span className="truncate">{t.editDetails}</span>
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

function EditCount({ shelter, onDone }: { shelter: ShelterView; onDone: (saved: boolean) => void }) {
  const t = useT();
  const [beds, setBeds] = useState(String(shelter.lastFreeBeds));
  const [state, setState] = useState(shelter.openState);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await apiFetch(`/shelters/${shelter.shelterId}/beds`, { method: "PUT", body: JSON.stringify({ freeBeds: Number(beds), openState: state }) });
      // applied: false means a caretaker's newer update won; reloading shows it.
      if (res.ok) return onDone(true);
    } catch {
      // shown below
    }
    setFailed(true);
    setBusy(false);
  }

  return (
    <form
      className="flex flex-col gap-2.5 rounded-xl border border-amber-400/25 bg-white/[0.03] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        <input
          type="number"
          required
          min={0}
          max={shelter.capacity}
          step={1}
          value={beds}
          onChange={(e) => setBeds(e.target.value)}
          aria-label={t.countLabel}
          className="h-10 w-20 rounded-xl border border-white/15 bg-background px-2.5 text-base font-bold tabular-nums outline-none focus:border-amber-400"
        />
        {STATES.map((o) => (
          <Button key={o} variant={state === o ? "default" : "outline"} aria-pressed={state === o} className="h-10 px-3 text-sm" onClick={() => setState(o)}>
            {t[o]}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="h-10 flex-1 text-sm" disabled={busy}>
          {t.save}
        </Button>
        <Button variant="outline" className="h-10 px-3 text-sm" disabled={busy} onClick={() => onDone(false)}>
          {t.cancel}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-rose-300">
          {t.saveFailed}
        </p>
      )}
    </form>
  );
}
