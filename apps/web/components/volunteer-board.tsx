"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useMemo, useState } from "react";
import { ColdBanner } from "@/components/cold-banner";
import { FindBed, MyHold, type HoldView } from "@/components/find-bed";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError } from "@/lib/api";
import { formatAgo, useT } from "@/lib/i18n";
import { arrange, type Filters, type Group, type Placed, type Position, type ShelterView } from "@/lib/nearby";
import { planPatrol, selectStops, type Hotspot, type Patrol } from "@/lib/patrol";
import { fetchRoute, type Route, type TravelMode } from "@/lib/route";

// Spec 04: the map (and MapLibre) loads only when its tab is opened, so the list is never kept waiting.
const ShelterMap = dynamic(() => import("@/components/shelter-map"), { ssr: false });

const DATA_KEY = "lantern.vol.shelters";
const FILTERS_KEY = "lantern.vol.filters";
const PLACE_KEY = "lantern.vol.place";
const REFRESH_MS = 15_000;
const GROUPS: Group[] = ["men", "women", "family"];
const RADII: (number | null)[] = [2, 5, null];
const DEMO_PLACE = { area: "Kashmere Gate", lat: 28.6675, lng: 77.2283, demo: true };

// Started by the page alongside the role check, so the first list doesn't wait for /me then /shelters in turn (3 s on 4G).
let preloaded: Promise<Response | null> | null = null;
export function preloadShelters() {
  preloaded ??= apiFetch("/shelters").catch(() => null);
}

interface Snapshot {
  shelters: ShelterView[];
  loadedAt: number;
}
interface Mine {
  active: HoldView | null;
  last: HoldView | null;
  serverNow: number;
  loadedAt: number;
}
const SHOW_ENDED_MS = 30 * 60 * 1000;
type Place = { kind: "gps" } | { kind: "area"; area: string; lat: number; lng: number; demo?: boolean };

function stored<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function VolunteerBoard() {
  const t = useT();
  const router = useRouter();
  const [snap, setSnap] = useState<Snapshot | null>(() => stored<Snapshot | null>(DATA_KEY, null));
  const [fromCache, setFromCache] = useState(true);
  const [unreachable, setUnreachable] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<"list" | "map" | "find">("list");
  const [mine, setMine] = useState<Mine | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [holdBusy, setHoldBusy] = useState(false);
  const [holdError, setHoldError] = useState<string | null>(null);
  const [patrol, setPatrol] = useState<{ plan: Patrol | null; busy: boolean; ms?: number }>({ plan: null, busy: false });
  const hotspotsReq = useRef<Promise<Hotspot[]> | null>(null);
  const [route, setRoute] = useState<{ holdId: string; mode: TravelMode; route: Route | null; error: boolean } | null>(null);
  const [filters, setFiltersState] = useState<Filters>(() => stored(FILTERS_KEY, { groups: [], freeOnly: true, radiusKm: 2 }));
  const [place, setPlaceState] = useState<Place>(() => stored<Place>(PLACE_KEY, { kind: "gps" }));
  const [gps, setGps] = useState<{ pos: Position | null; failed: boolean }>({ pos: null, failed: false });
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const setFilters = (f: Filters) => {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(f));
    setFiltersState(f);
  };
  const setPlace = (p: Place) => {
    localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    setPlaceState(p);
    setPicking(false);
  };

  const load = useCallback(async () => {
    try {
      const early = preloaded;
      preloaded = null;
      const res = (early && (await early)) || (await apiFetch("/shelters"));
      if (!res.ok) return;
      const body = await res.json();
      const s: Snapshot = { shelters: body.shelters, loadedAt: Date.now() };
      localStorage.setItem(DATA_KEY, JSON.stringify(s));
      setSnap(s);
      setFromCache(false);
    } catch (e) {
      if (e instanceof SignedOutError) router.replace("/sign-in");
      else {
        setFromCache(true);
        setUnreachable(true);
      }
    }
  }, [router]);

  const loadMine = useCallback(async () => {
    try {
      const res = await apiFetch("/holds/mine");
      if (!res.ok) return;
      const body = await res.json();
      setMine({ active: body.active, last: body.last, serverNow: Date.parse(body.now), loadedAt: Date.now() });
    } catch {
      // Offline: keep showing the last known hold.
    }
  }, []);

  // Refresh every 15 s while visible; at once when the page comes back or the network returns.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      void load();
      void loadMine();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
    };
  }, [load, loadMine]);

  // GPS, only when chosen. The position stays on the phone (spec 04).
  useEffect(() => {
    if (place.kind !== "gps") return;
    if (!("geolocation" in navigator)) {
      const fail = setTimeout(() => setGps({ pos: null, failed: true }), 0);
      return () => clearTimeout(fail);
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setGps({ pos: { lat: p.coords.latitude, lng: p.coords.longitude }, failed: false }),
      () => setGps((g) => ({ ...g, failed: true })),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [place.kind]);

  const position = useMemo<Position | null>(() => (place.kind === "area" ? { lat: place.lat, lng: place.lng } : gps.pos), [place, gps.pos]);
  const elapsedMin = snap ? Math.max(0, Math.floor((now - snap.loadedAt) / 60000)) : 0;
  const sections = useMemo(() => (snap && position ? arrange(snap.shelters, position, filters, elapsedMin) : null), [snap, position, filters, elapsedMin]);
  const mapShelters = useMemo(
    () => (snap && position ? arrange(snap.shelters, position, { ...filters, freeOnly: false, radiusKm: null }, elapsedMin) : null),
    [snap, position, filters, elapsedMin],
  );
  const areas = useMemo(() => [...new Map((snap?.shelters ?? []).map((s) => [s.area, s])).values()].sort((a, b) => a.area.localeCompare(b.area)), [snap]);
  const all = mapShelters ? [...mapShelters.available, ...mapShelters.stale, ...mapShelters.other] : [];
  const chosen = all.find((s) => s.shelterId === selected);

  // The hold card: the active hold, or the last one for 30 min after it ended (unless dismissed).
  const serverNow = mine ? mine.serverNow + (now - mine.loadedAt) : now;
  const ended = mine?.last && serverNow - Date.parse(mine.last.endedAt ?? mine.last.expiresAt) < SHOW_ENDED_MS ? mine.last : null;
  const shownHold = mine?.active ?? (ended && ended.holdId !== dismissed ? ended : null);
  const holdShelter = snap?.shelters.find((s) => s.shelterId === shownHold?.shelterId);
  const minutesLeft = shownHold ? Math.ceil((Date.parse(shownHold.expiresAt) - serverNow) / 60000) : 0;
  const shownRoute = route && route.holdId === shownHold?.holdId ? route : null;

  async function hold(s: Placed, people: number, group: Group) {
    setHoldBusy(true);
    setHoldError(null);
    try {
      const res = await apiFetch("/holds", { method: "POST", body: JSON.stringify({ shelterId: s.shelterId, beds: people, groupType: group }) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setMine({ active: body.hold, last: mine?.last ?? null, serverNow: Date.parse(body.hold.createdAt), loadedAt: Date.now() });
        setNow(Date.now());
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else setHoldError(t.holdError[body.error] ?? t.holdError.other);
    } catch {
      setHoldError(t.needOnline);
    } finally {
      setHoldBusy(false);
      void load();
    }
  }

  async function cancel(h: HoldView) {
    setHoldBusy(true);
    try {
      await apiFetch(`/holds/${h.holdId}/cancel`, { method: "POST" });
    } catch {
      setHoldError(t.needOnline);
    } finally {
      setHoldBusy(false);
      setRoute(null);
      await Promise.all([loadMine(), load()]);
    }
  }

  // Outreach points are fetched once, on opening the screen, so a cold Lambda isn't in the tap-to-route time. A failure retries on the tap.
  function loadHotspots() {
    hotspotsReq.current ??= apiFetch("/hotspots")
      .then(async (res) => (res.ok ? ((await res.json()).hotspots as Hotspot[]) : Promise.reject(new Error(String(res.status)))))
      .catch(() => {
        hotspotsReq.current = null;
        return [];
      });
    return hotspotsReq.current;
  }
  useEffect(() => {
    void loadHotspots();
  }, []);

  // Spec 07: only when tapped; the route is planned in the browser.
  async function showPatrol() {
    if (!position || !snap) return;
    setTab("map");
    setPatrol({ plan: null, busy: true });
    const t0 = performance.now();
    const spots = await loadHotspots();
    const plan = await planPatrol(position, selectStops(position, spots, snap.shelters, elapsedMin));
    setRoute(null);
    setPatrol({ plan, busy: false, ms: Math.round(performance.now() - t0) });
  }

  async function showRoute(h: HoldView, mode: TravelMode) {
    if (!position || !holdShelter) return;
    setHoldBusy(true);
    try {
      setRoute({ holdId: h.holdId, mode, route: await fetchRoute(position, holdShelter, mode), error: false });
      setPatrol({ plan: null, busy: false });
      setTab("map");
    } catch {
      setRoute({ holdId: h.holdId, mode, route: null, error: true });
    } finally {
      setHoldBusy(false);
    }
  }

  const toggleGroup = (g: Group) => setFilters({ ...filters, groups: filters.groups.includes(g) ? filters.groups.filter((x) => x !== g) : [...filters.groups, g] });
  const chip = (on: boolean) => `min-h-11 rounded-full border px-4 text-base ${on ? "border-foreground bg-foreground text-background" : "border-border"}`;
  const needPlace = place.kind === "gps" && !gps.pos;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      {/* Location */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-base">
        <span>
          📍 {t.yourLocation}: {place.kind === "area" ? place.area : gps.pos ? "GPS" : gps.failed ? "—" : t.locating}
          {place.kind === "area" && place.demo && <span className="ml-2 rounded bg-amber-400 px-2 text-sm font-semibold text-black">{t.demo}</span>}
        </span>
        <Button variant="outline" className="min-h-11 text-base" onClick={() => setPicking(!picking)}>
          {t.pickArea}
        </Button>
      </div>
      {(picking || (needPlace && gps.failed)) && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          {gps.failed && place.kind === "gps" && <p className="text-amber-300">{t.locationFailed}</p>}
          <Button className="min-h-12 text-base" onClick={() => setPlace({ kind: "area", ...DEMO_PLACE })}>
            {t.demoLocation}
          </Button>
          <Button variant="outline" className="min-h-12 text-base" onClick={() => setPlace({ kind: "gps" })}>
            {t.gps}
          </Button>
          <select
            aria-label={t.pickArea}
            className="min-h-12 rounded-lg border border-input bg-background px-3 text-base"
            value=""
            onChange={(e) => {
              const a = areas.find((s) => s.area === e.currentTarget.value);
              if (a) setPlace({ kind: "area", area: a.area, lat: a.lat, lng: a.lng });
            }}
          >
            <option value="">{t.pickArea}…</option>
            {areas.map((a) => (
              <option key={a.area} value={a.area}>
                {a.area}
              </option>
            ))}
          </select>
        </div>
      )}

      <ColdBanner role="volunteer" onPatrol={() => void showPatrol()} />

      {shownHold && (
        <MyHold
          hold={shownHold}
          shelter={holdShelter}
          minutesLeft={minutesLeft}
          route={shownRoute?.route ?? null}
          routeError={shownRoute?.error ?? false}
          mode={shownRoute?.mode ?? "Pedestrian"}
          busy={holdBusy}
          onRoute={(m) => void showRoute(shownHold, m)}
          onCancel={() => void cancel(shownHold)}
          onDismiss={() => setDismissed(shownHold.holdId)}
        />
      )}

      {/* Tabs and filters */}
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {(["list", "map", "find"] as const).map((x) => (
          <Button key={x} role="tab" aria-selected={tab === x} variant={tab === x ? "default" : "outline"} className="h-12 text-lg" onClick={() => setTab(x)}>
            {t[x]}
          </Button>
        ))}
      </div>
      {tab === "find" && snap && (
        <FindBed
          shelters={snap.shelters}
          position={position}
          elapsedMin={elapsedMin}
          hasHold={!!mine?.active}
          busy={holdBusy}
          error={holdError}
          onFind={() => {
            setHoldError(null);
            if (Date.now() - snap.loadedAt > REFRESH_MS) void load();
          }}
          onHold={(s, n, g) => void hold(s, n, g)}
        />
      )}
      {tab !== "find" && (
      <>
      <div className="flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <button key={g} type="button" aria-pressed={filters.groups.includes(g)} className={chip(filters.groups.includes(g))} onClick={() => toggleGroup(g)}>
            {t[g]}
          </button>
        ))}
        <button type="button" aria-pressed={filters.freeOnly} className={chip(filters.freeOnly)} onClick={() => setFilters({ ...filters, freeOnly: !filters.freeOnly })}>
          {t.freeOnly}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-base">
        <span>{t.radius}:</span>
        {RADII.map((r) => (
          <button key={String(r)} type="button" aria-pressed={filters.radiusKm === r} className={chip(filters.radiusKm === r)} onClick={() => setFilters({ ...filters, radiusKm: r })}>
            {r === null ? t.allDelhi : `${r} km`}
          </button>
        ))}
      </div>
      </>
      )}

      {snap && fromCache && (
        <p className="text-base text-amber-300">
          {t.offlineView(new Date(snap.loadedAt).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }))}
        </p>
      )}
      {!snap && <p role="status">{unreachable ? t.offline : t.loading}</p>}

      {tab === "map" && mapShelters && (
        <>
          <Button variant="outline" className="h-12 text-lg" disabled={patrol.busy || !position} onClick={() => void showPatrol()}>
            🚶 {patrol.busy ? t.loading : t.patrol}
          </Button>
          <ShelterMap
            shelters={all}
            position={position}
            radiusKm={filters.radiusKm}
            onSelect={setSelected}
            route={patrol.plan?.line ?? shownRoute?.route?.line ?? null}
            stops={patrol.plan?.stops.map((s, i) => ({ n: i + 1, lat: s.lat, lng: s.lng, kind: s.kind })) ?? null}
          />
          {patrol.plan && (
            <section data-testid="patrol" data-ms={patrol.ms} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              {patrol.plan.stops.length === 0 ? (
                <p className="text-lg">{t.noStops}</p>
              ) : (
                <>
                  <p className="text-lg font-semibold" data-testid="patrol-summary">
                    {t.patrolSummary(patrol.plan.stops.length, patrol.plan.km.toFixed(1), t.duration(patrol.plan.minutes))}
                  </p>
                  {patrol.plan.approximate && <p className="text-base text-amber-300">{t.approximate}</p>}
                  <ol className="flex flex-col divide-y divide-border">
                    {patrol.plan.stops.map((s, i) => (
                      <li key={s.id} data-stop={s.kind} className="flex items-center justify-between gap-2 py-2 text-base">
                        <span>
                          <span className={`mr-2 inline-flex size-7 items-center justify-center rounded-full font-bold ${s.kind === "hotspot" ? "bg-violet-500 text-white" : "bg-emerald-500 text-black"}`}>{i + 1}</span>
                          {s.kind === "shelter" ? `${s.name} · ${t.beds(s.shelter?.availableBeds ?? 0)}` : s.name}
                        </span>
                        <span className="shrink-0 text-muted-foreground">{s.legKm === null ? "" : `${s.legKm.toFixed(1)} km`}</span>
                      </li>
                    ))}
                  </ol>
                  <Button variant="outline" className="h-11 text-base" onClick={() => setPatrol({ plan: null, busy: false })}>
                    {t.clearPatrol}
                  </Button>
                </>
              )}
            </section>
          )}
        </>
      )}

      {tab === "list" && sections && (
        <div className="flex flex-col gap-3" data-testid="shelter-list">
          {sections.available.length === 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
              <p className="text-lg">{t.noneNear(filters.radiusKm ?? 0)}</p>
              {filters.radiusKm === 2 && (
                <Button className="min-h-12 text-base" onClick={() => setFilters({ ...filters, radiusKm: 5 })}>
                  {t.showWider}
                </Button>
              )}
            </div>
          )}
          {sections.available.map((s) => (
            <ShelterCard key={s.shelterId} s={s} />
          ))}
          {sections.stale.length > 0 && <h2 className="mt-2 text-base font-semibold text-muted-foreground">{t.noRecent}</h2>}
          {sections.stale.map((s) => (
            <ShelterCard key={s.shelterId} s={s} />
          ))}
          {sections.other.length > 0 && <h2 className="mt-2 text-base font-semibold text-muted-foreground">{t.fullOrClosed}</h2>}
          {sections.other.map((s) => (
            <ShelterCard key={s.shelterId} s={s} />
          ))}
        </div>
      )}

      {chosen && (
        <div className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md flex-col gap-2 rounded-t-2xl border border-border bg-background p-4 shadow-2xl" role="dialog" aria-label={chosen.name}>
          <ShelterCard s={chosen} />
          <Button variant="outline" className="min-h-12 text-base" onClick={() => setSelected(null)}>
            {t.close}
          </Button>
        </div>
      )}
    </div>
  );
}

function ShelterCard({ s }: { s: Placed }) {
  const t = useT();
  const hasBeds = s.shown === "beds_free" || s.shown === "few_left";
  const dim = !hasBeds;
  return (
    <article data-shelter-card={s.shelterId} data-status={s.shown} className={`flex flex-col gap-2 rounded-lg border border-border p-4 ${dim ? "opacity-60" : ""}`}>
      <h3 className="text-lg font-semibold">
        {s.name}
        {s.demo && <span className="ml-2 rounded bg-amber-400 px-2 align-middle text-xs font-semibold text-black">{t.demo}</span>}
      </h3>
      <p className="flex flex-wrap items-center gap-2 text-base">
        <StatusChip status={s.shown} />
        {hasBeds && <span className="text-lg font-semibold">{t.beds(s.availableBeds ?? 0)}</span>}
      </p>
      {s.shown === "stale" && <p className="text-base">{(s.age === null ? t.noRecent : t.lastSaid(s.lastFreeBeds, formatAgo(t, s.age)))}</p>}
      <p className="text-base text-muted-foreground">
        {s.km.toFixed(1)} km{s.shown !== "stale" && s.age !== null ? ` · ${formatAgo(t, s.age)}` : ""} · {s.serves.map((g) => t[g as Group] ?? g).join(", ")}
      </p>
      <a href={`tel:${s.caretakerPhone}`} className="flex min-h-12 items-center justify-center rounded-lg border border-border text-base font-medium">
        📞 {t.call}
      </a>
    </article>
  );
}
