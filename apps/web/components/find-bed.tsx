"use client";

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
    <a href="tel:112" className="flex min-h-14 items-center justify-center rounded-lg bg-red-600 px-4 text-center text-lg font-bold text-white">
      📞 {t.emergency}
    </a>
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
    <div className="flex flex-col gap-3" data-testid="find-bed">
      <EmergencyCall />
      <div className="flex items-center justify-between gap-2">
        <span className="text-lg">{t.howMany}</span>
        <div className="flex items-center gap-3">
          <Button variant="outline" aria-label="−" className="size-12 text-2xl" disabled={people <= 1} onClick={() => setPeople(people - 1)}>
            −
          </Button>
          <span className="w-8 text-center text-3xl font-bold tabular-nums" data-testid="people">
            {people}
          </span>
          <Button variant="outline" aria-label="+" className="size-12 text-2xl" disabled={people >= MAX_PEOPLE} onClick={() => setPeople(people + 1)}>
            +
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.pickGroup}>
        {GROUPS.map((g) => (
          <Button key={g} variant={group === g ? "default" : "outline"} aria-pressed={group === g} className="h-12 text-lg" onClick={() => setGroup(g)}>
            {t[g]}
          </Button>
        ))}
      </div>
      <Button
        className="h-14 text-xl"
        disabled={!group || !position}
        onClick={() => {
          setSearch({ people, group: group! });
          onFind();
        }}
      >
        {t.find}
      </Button>
      {error && (
        <p role="alert" className="text-lg text-amber-300">
          {error}
        </p>
      )}

      {found && (
        <div className="flex flex-col gap-3" data-testid="matches">
          {found.top.length === 0 && <p className="text-lg">{t.noMatch}</p>}
          {found.top.map((s, i) => (
            <article key={s.shelterId} data-match={s.shelterId} className="flex flex-col gap-2 rounded-lg border border-border p-4">
              <h3 className="text-lg font-semibold">
                {i + 1}. {s.name} · {t.beds(s.availableBeds ?? 0)}
              </h3>
              <p className="text-base text-muted-foreground">
                {s.km.toFixed(1)} km · {t.walk(walkMinutes(s.km))}
              </p>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <Button className="h-12 text-lg" disabled={hasHold || busy} onClick={() => onHold(s, search!.people, search!.group)}>
                  {t.holdBeds(search!.people)}
                </Button>
                <a href={`tel:${s.caretakerPhone}`} aria-label={t.call} className="flex h-12 w-14 items-center justify-center rounded-lg border border-border text-xl">
                  📞
                </a>
              </div>
            </article>
          ))}
          {found.top.length < 3 && found.stale.length > 0 && (
            <div className="flex flex-col gap-2 opacity-60">
              <h3 className="text-base font-semibold">{t.callFirst}</h3>
              {found.stale.map((s) => (
                <a key={s.shelterId} href={`tel:${s.caretakerPhone}`} className="flex min-h-12 items-center justify-between rounded-lg border border-border px-4 text-base">
                  <span>{s.name}</span>
                  <span>{s.km.toFixed(1)} km 📞</span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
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
  const active = hold.status === "active" && minutesLeft > 0;
  const ended = hold.status === "arrived" ? t.holdArrived : hold.status === "cancelled" ? t.holdCancelled : t.holdExpired;
  return (
    <section data-testid="my-hold" data-hold-status={active ? "active" : hold.status} className={`flex flex-col gap-2 rounded-lg border-2 p-4 ${active ? "border-emerald-500" : "border-border"}`}>
      <h2 className="text-base text-muted-foreground">{t.myHold}</h2>
      <p className="text-xl font-semibold">{shelter?.name ?? hold.shelterId}</p>
      {active ? (
        <>
          <p className="text-lg" data-testid="hold-left">
            {t.heldFor(hold.beds, minutesLeft)}
          </p>
          {shelter && (
            <div className="grid grid-cols-2 gap-2">
              <a href={`tel:${shelter.caretakerPhone}`} className="flex h-12 items-center justify-center rounded-lg border border-border text-lg">
                📞 {t.call}
              </a>
              <Button variant="outline" className="h-12 text-lg" disabled={busy} onClick={() => onRoute(mode)}>
                🧭 {t.route}
              </Button>
            </div>
          )}
          {(route || routeError) && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2" role="group">
                {(["Pedestrian", "Car"] as const).map((m) => (
                  <Button key={m} variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} className="h-11 text-base" disabled={busy} onClick={() => onRoute(m)}>
                    {m === "Pedestrian" ? t.walkMode : t.carMode}
                  </Button>
                ))}
              </div>
              {route && <p className="text-lg font-medium" data-testid="route-summary">{t.routeSummary(route.km.toFixed(1), route.minutes)}</p>}
              {routeError && <p className="text-base text-amber-300">{t.routeFailed}</p>}
              {shelter && (
                <a href={`geo:${shelter.lat},${shelter.lng}?q=${shelter.lat},${shelter.lng}(${encodeURIComponent(shelter.name)})`} className="text-base underline">
                  {t.openMaps}
                </a>
              )}
            </div>
          )}
          <Button variant="outline" className="h-12 text-lg text-red-400" disabled={busy} onClick={onCancel}>
            {t.cancelHold}
          </Button>
        </>
      ) : (
        <>
          <p className="text-lg">{ended}</p>
          <Button variant="outline" className="h-12 text-lg" onClick={onDismiss}>
            {t.ok}
          </Button>
        </>
      )}
    </section>
  );
}
