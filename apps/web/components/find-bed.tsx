"use client";

import { Car, Check, CheckCircle2, ChevronDown, Clock, ExternalLink, Footprints, HeartPulse, Minus, Navigation, Phone, PhoneCall, Plus, Search, Share2, ShieldAlert, Users, XCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { matches, walkMinutes, type Group, type Placed, type Position, type ShelterView } from "@/lib/nearby";
import type { TravelMode } from "@/lib/route";

export interface HoldView {
  holdId: string;
  shelterId: string;
  beds: number;
  groupType: Group;
  status: "active" | "arrived" | "cancelled" | "expired";
  createdAt: string;
  expiresAt: string;
  endedAt?: string;
}

const GROUPS: Group[] = ["men", "women", "family"];
const MAX_PEOPLE = 10;

/** Spec 05: always the first thing on the Find a bed screen. */
export function EmergencyCall() {
  const t = useT();
  return (
    <a
      href="tel:112"
      className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl border border-rose-400/40 bg-gradient-to-r from-rose-600 to-red-600 px-5 text-center text-base font-bold text-white shadow-[0_8px_24px_-6px_rgba(225,29,72,0.65)] transition-transform hover:brightness-110 active:scale-[0.99] sm:text-lg"
    >
      <PhoneCall className="size-5 shrink-0" aria-hidden />
      <span>{t.emergency}</span>
    </a>
  );
}

/** A short field guide for cold nights. 112 always comes first (CLAUDE.md: emergencies). */
export function HypothermiaGuide() {
  const t = useT();
  return (
    <details className="group rounded-2xl border border-sky-400/25 bg-sky-950/30 px-4 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-sky-200">
        <span className="flex items-center gap-2">
          <HeartPulse className="size-4 shrink-0 text-sky-300" aria-hidden />
          <span>{t.triageTitle}</span>
        </span>
        <ChevronDown className="size-4 text-sky-300 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-3 flex flex-col gap-2 border-t border-sky-400/20 pt-2.5">
        <p className="rounded-xl bg-rose-500/15 p-2.5 font-medium text-rose-200">{t.triageCall112}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sky-100/85">
          {t.triageTips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}

export function FindBed({
  shelters,
  position,
  elapsedMin,
  hasHold,
  busy,
  error,
  onFind,
  onHold,
}: {
  shelters: ShelterView[];
  position: Position | null;
  elapsedMin: number;
  hasHold: boolean;
  busy: boolean;
  error: string | null;
  onFind: () => void;
  onHold: (s: Placed, people: number, group: Group) => void;
}) {
  const t = useT();
  const [people, setPeople] = useState(1);
  const [group, setGroup] = useState<Group | null>(null);
  const [search, setSearch] = useState<{ people: number; group: Group } | null>(null);
  // Recomputed on every refresh, so a match never rests on an old count.
  const found = search && position ? matches(shelters, position, search.people, search.group, elapsedMin) : null;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[400px_1fr]" data-testid="find-bed">
      {/* Left: Search controls */}
      <div className="lantern-card flex flex-col gap-4 rounded-3xl p-5">
        <EmergencyCall />
        <HypothermiaGuide />

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
          <div className="flex items-center gap-2 text-base font-medium">
            <Users className="size-4.5 text-amber-400" aria-hidden />
            <span>{t.howMany}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="outline" aria-label="−" className="size-12 rounded-xl text-2xl" disabled={people <= 1} onClick={() => setPeople(people - 1)}>
              <Minus className="size-5" aria-hidden />
            </Button>
            <span className="w-9 text-center font-mono text-3xl font-bold tabular-nums" data-testid="people">
              {people}
            </span>
            <Button variant="outline" aria-label="+" className="size-12 rounded-xl text-2xl" disabled={people >= MAX_PEOPLE} onClick={() => setPeople(people + 1)}>
              <Plus className="size-5" aria-hidden />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-muted-foreground">{t.pickGroup}</span>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.pickGroup}>
            {GROUPS.map((g) => (
              <Button
                key={g}
                variant={group === g ? "default" : "outline"}
                aria-pressed={group === g}
                className="h-12 text-base font-semibold"
                onClick={() => setGroup(g)}
              >
                {t[g]}
              </Button>
            ))}
          </div>
        </div>

        <Button
          className="lantern-glow-btn h-14 gap-2 text-lg font-bold"
          disabled={!group || !position}
          onClick={() => {
            setSearch({ people, group: group! });
            onFind();
          }}
        >
          <Search className="size-5" aria-hidden />
          <span>{t.find}</span>
        </Button>

        {error && (
          <p role="alert" className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2.5 text-base font-medium text-amber-200">
            {error}
          </p>
        )}
      </div>

      {/* Right: Results */}
      <div className="min-w-0">
        {!found ? (
          <div className="lantern-card hidden flex-col items-center justify-center gap-3 rounded-3xl border-dashed p-10 text-center lg:flex">
            <span className="flex size-14 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/10 text-amber-300">
              <Search className="size-6" aria-hidden />
            </span>
            <p className="max-w-sm text-base text-muted-foreground">{t.readyToFind}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3" data-testid="matches">
            {found.top.length === 0 && (
              <div className="lantern-card rounded-2xl p-6 text-center">
                <p className="text-lg font-medium text-zinc-300">{t.noMatch}</p>
              </div>
            )}
            {found.top.map((s, i) => (
              <article
                key={s.shelterId}
                data-match={s.shelterId}
                className="lantern-card lantern-card-hover flex flex-col gap-3 rounded-2xl p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-400/15 font-mono text-base font-bold text-amber-300">
                      #{i + 1}
                    </span>
                    <div>
                      <h3 className="text-lg font-bold tracking-tight">
                        {i + 1}. {s.name} · <span className="text-emerald-300">{t.beds(s.availableBeds ?? 0)}</span>
                      </h3>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground sm:text-base">
                        <span className="font-mono font-semibold text-zinc-200">{s.km.toFixed(1)} km</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Footprints className="size-3.5 text-sky-400" aria-hidden />
                          {t.walk(walkMinutes(s.km))}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2.5 pt-1">
                  <Button className="h-12 text-base font-semibold sm:text-lg" disabled={hasHold || busy} onClick={() => onHold(s, search!.people, search!.group)}>
                    {t.holdBeds(search!.people)}
                  </Button>
                  <a
                    href={`tel:${s.caretakerPhone}`}
                    aria-label={t.call}
                    className="flex h-12 w-14 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-emerald-400 transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10"
                  >
                    <Phone className="size-5" aria-hidden />
                  </a>
                </div>
              </article>
            ))}

            {found.top.length < 3 && found.stale.length > 0 && (
              <div className="lantern-card flex flex-col gap-2.5 rounded-2xl p-4 opacity-75">
                <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-amber-300">
                  <ShieldAlert className="size-4" aria-hidden />
                  <span>{t.callFirst}</span>
                </h3>
                {found.stale.map((s) => (
                  <a
                    key={s.shelterId}
                    href={`tel:${s.caretakerPhone}`}
                    className="flex min-h-12 items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm font-medium transition-colors hover:border-white/25 hover:bg-white/[0.07] sm:text-base"
                  >
                    <span>{s.name}</span>
                    <span className="inline-flex items-center gap-2 font-mono text-muted-foreground">
                      {s.km.toFixed(1)} km
                      <Phone className="size-4 text-emerald-400" aria-hidden />
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function MyHold({
  hold,
  shelter,
  minutesLeft,
  route,
  routeError,
  mode,
  busy,
  onRoute,
  onCancel,
  onDismiss,
}: {
  hold: HoldView;
  shelter: ShelterView | undefined;
  minutesLeft: number;
  route: { km: number; minutes: number } | null;
  routeError: boolean;
  mode: TravelMode;
  busy: boolean;
  onRoute: (mode: TravelMode) => void;
  onCancel: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const [shared, setShared] = useState(false);
  const active = hold.status === "active" && minutesLeft > 0;
  const pct = Math.min(100, Math.max(0, (minutesLeft / 30) * 100));

  async function shareHold() {
    if (!shelter) return;
    const text = `Lantern: ${shelter.name} (${shelter.area}) · ${hold.beds} · ${minutesLeft} min · ${shelter.caretakerPhone} · https://www.google.com/maps/dir/?api=1&destination=${shelter.lat},${shelter.lng}`;
    if (navigator.share) await navigator.share({ title: shelter.name, text }).catch(() => {});
    else {
      await navigator.clipboard?.writeText(text);
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    }
  }
  const ended = hold.status === "arrived" ? t.holdArrived : hold.status === "cancelled" ? t.holdCancelled : t.holdExpired;

  return (
    <section
      data-testid="my-hold"
      data-hold-status={active ? "active" : hold.status}
      className={`lantern-card relative flex flex-col gap-3 overflow-hidden rounded-2xl p-4 sm:p-5 ${
        active
          ? "border-emerald-500/50 bg-gradient-to-br from-emerald-950/60 via-card/90 to-card shadow-[0_0_32px_-10px_rgba(16,185,129,0.45)]"
          : "border-white/12"
      }`}
    >
      {active && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent" />}

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            {active ? <CheckCircle2 className="size-3.5" aria-hidden /> : <XCircle className="size-3.5 text-zinc-400" aria-hidden />}
            {t.myHold}
          </span>
          <p className="text-xl font-bold tracking-tight">{shelter?.name ?? hold.shelterId}</p>
        </div>

        {active && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-sm font-bold text-emerald-300" data-testid="hold-left">
            <Clock className="size-3.5" aria-hidden />
            {t.heldFor(hold.beds, minutesLeft)}
          </span>
        )}
      </div>

      {active ? (
        <div className="flex flex-col gap-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]" aria-hidden>
            <div
              className={`h-full rounded-full transition-all ${minutesLeft <= 5 ? "bg-rose-500" : minutesLeft <= 10 ? "bg-amber-400" : "bg-emerald-400"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          {shelter && (
            <button
              type="button"
              onClick={() => void shareHold()}
              className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {shared ? <Check className="size-3.5 text-emerald-400" aria-hidden /> : <Share2 className="size-3.5" aria-hidden />}
              <span>{shared ? t.copied : t.shareInfo}</span>
            </button>
          )}
          {shelter && (
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
              <a
                href={`tel:${shelter.caretakerPhone}`}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-base font-medium transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10"
              >
                <Phone className="size-4 text-emerald-400" aria-hidden />
                <span>{t.call}</span>
              </a>
              <Button variant="outline" className="h-11 gap-2 px-4 text-base" disabled={busy} onClick={() => onRoute(mode)}>
                <Navigation className="size-4 text-sky-400" aria-hidden />
                <span>{t.route}</span>
              </Button>
              <Button variant="destructive" className="col-span-2 h-11 px-4 text-base sm:col-span-1 sm:ml-auto" disabled={busy} onClick={onCancel}>
                {t.cancelHold}
              </Button>
            </div>
          )}

          {(route || routeError) && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="grid grid-cols-2 gap-2 sm:w-fit" role="group">
                {(["Pedestrian", "Car"] as const).map((m) => (
                  <Button key={m} variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} className="h-10 gap-1.5 px-4 text-sm" disabled={busy} onClick={() => onRoute(m)}>
                    {m === "Pedestrian" ? <Footprints className="size-4" aria-hidden /> : <Car className="size-4" aria-hidden />}
                    <span>{m === "Pedestrian" ? t.walkMode : t.carMode}</span>
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {route && (
                  <p className="font-mono text-base font-semibold text-sky-300" data-testid="route-summary">
                    {t.routeSummary(route.km.toFixed(1), route.minutes)}
                  </p>
                )}
                {routeError && <p className="text-sm text-amber-300">{t.routeFailed}</p>}
                {shelter && (
                  <a
                    href={`geo:${shelter.lat},${shelter.lng}?q=${shelter.lat},${shelter.lng}(${encodeURIComponent(shelter.name)})`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-300 underline-offset-4 hover:underline"
                  >
                    <span>{t.openMaps}</span>
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base font-medium text-zinc-200">{ended}</p>
          <Button variant="outline" className="h-11 px-5 text-base" onClick={onDismiss}>
            {t.ok}
          </Button>
        </div>
      )}
    </section>
  );
}
