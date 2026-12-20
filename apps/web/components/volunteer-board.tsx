"use client";

import { ArrowUpDown, Bookmark, Check, ChevronDown, ExternalLink, List, Map as MapIcon, MapPin, Navigation, Phone, Route as RouteIcon, Search, Share2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useMemo, useState, type CSSProperties } from "react";
import { ColdBanner } from "@/components/cold-banner";
import { FindBed, MyHold, type HoldView } from "@/components/find-bed";
import { SkeletonCards } from "@/components/skeleton";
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
const PINS_KEY = "lantern.vol.pins";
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
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"nearest" | "beds">("nearest");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pins, setPins] = useState<string[]>(() => stored<string[]>(PINS_KEY, []));

  // Pins stay on this phone only, like the volunteer's filters and position.
  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id];
    localStorage.setItem(PINS_KEY, JSON.stringify(next));
    setPins(next);
  };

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

  // Search, pins and sort only narrow or reorder the spec 04 sections; stale shelters are never moved into "available".
  const shownSections = useMemo(() => {
    if (!sections) return null;
    const q = query.trim().toLowerCase();
    const keep = (s: Placed) => (!q || `${s.name} ${s.area} ${s.address ?? ""}`.toLowerCase().includes(q)) && (!pinnedOnly || pins.includes(s.shelterId));
    const available = sections.available.filter(keep);
    if (sortBy === "beds") available.sort((a, b) => (b.availableBeds ?? 0) - (a.availableBeds ?? 0) || a.km - b.km);
    return { available, stale: sections.stale.filter(keep), other: sections.other.filter(keep) };
  }, [sections, query, pinnedOnly, pins, sortBy]);
  const narrowed = query.trim() !== "" || pinnedOnly;
  const canQuickHold = !mine?.active && !holdBusy;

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
        setSelected(null);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else setHoldError(t.holdError[body.error] ?? t.holdError.other);
    } catch {
      setHoldError(t.needOnline);
    } finally {
      setHoldBusy(false);
      void load();
    }
  }

  const quickHold = (s: Placed) => {
    void hold(s, 1, (filters.groups.find((g) => s.serves.includes(g)) ?? s.serves[0]) as Group);
  };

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
  const chip = (on: boolean) =>
    `min-h-10 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-all sm:min-h-11 sm:text-base ${
      on
        ? "border-amber-400/60 bg-amber-400 text-black font-semibold shadow-[0_0_16px_-4px_rgba(245,158,11,0.6)]"
        : "border-white/12 bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.07]"
    }`;
  const needPlace = place.kind === "gps" && !gps.pos;

  const TAB_META = {
    list: { icon: List, label: t.list },
    map: { icon: MapIcon, label: t.map },
    find: { icon: Search, label: t.find },
  };

  const filterControls = (
    <div className="lantern-card flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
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
      <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base">
        <span className="font-medium text-muted-foreground">{t.radius}:</span>
        {RADII.map((r) => (
          <button key={String(r)} type="button" aria-pressed={filters.radiusKm === r} className={chip(filters.radiusKm === r)} onClick={() => setFilters({ ...filters, radiusKm: r })}>
            {r === null ? t.allDelhi : `${r} km`}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      {/* Top Location & Tab Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="lantern-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 lg:flex-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
              <MapPin className="size-4.5" aria-hidden />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm sm:text-base">
              <span className="text-muted-foreground">{t.yourLocation}:</span>
              <span className="font-semibold text-white">
                {place.kind === "area" ? place.area : gps.pos ? "GPS" : gps.failed ? "—" : t.locating}
              </span>
              {place.kind === "area" && place.demo && (
                <span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase text-black">{t.demo}</span>
              )}
            </div>
          </div>
          <Button variant="outline" className="min-h-10 gap-1.5 px-3.5 text-sm sm:text-base" onClick={() => setPicking(!picking)}>
            <span>{t.pickArea}</span>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform ${picking ? "rotate-180" : ""}`} aria-hidden />
          </Button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1.5 backdrop-blur-md lg:w-auto" role="tablist">
          {(["list", "map", "find"] as const).map((x) => {
            const { icon: Icon, label } = TAB_META[x];
            const active = tab === x;
            return (
              <Button
                key={x}
                role="tab"
                aria-selected={active}
                variant={active ? "default" : "ghost"}
                className={`h-11 gap-2 rounded-xl px-4 text-sm sm:text-base ${active ? "" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => setTab(x)}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Location Picker Drawer */}
      {(picking || (needPlace && gps.failed)) && (
        <div className="lantern-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:flex-wrap sm:items-center">
          {gps.failed && place.kind === "gps" && <p className="w-full text-sm font-medium text-amber-300">{t.locationFailed}</p>}
          <Button className="min-h-11 gap-2 text-sm sm:text-base" onClick={() => setPlace({ kind: "area", ...DEMO_PLACE })}>
            <MapPin className="size-4" aria-hidden />
            <span>{t.demoLocation}</span>
          </Button>
          <Button variant="outline" className="min-h-11 gap-2 text-sm sm:text-base" onClick={() => setPlace({ kind: "gps" })}>
            <Navigation className="size-4 text-sky-400" aria-hidden />
            <span>{t.gps}</span>
          </Button>
          <select
            aria-label={t.pickArea}
            className="min-h-11 flex-1 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-sm outline-none focus:border-amber-400 sm:max-w-xs sm:text-base [&>option]:bg-slate-900 [&>option]:text-white"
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

      {snap && fromCache && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-sm font-medium text-amber-200">
          {t.offlineView(new Date(snap.loadedAt).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }))}
        </p>
      )}
      {!snap &&
        (unreachable ? (
          <div className="lantern-card rounded-2xl p-6">
            <p role="status" className="text-base text-muted-foreground">
              {t.offline}
            </p>
          </div>
        ) : (
          <SkeletonCards label={t.loading} />
        ))}

      {/* TAB: FIND A BED */}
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

      {/* TAB: LIST */}
      {tab === "list" && (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="h-11 w-full rounded-xl border border-white/12 bg-white/[0.04] pl-10 pr-10 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-amber-400/50 sm:text-base"
              />
              {query && (
                <button type="button" aria-label={t.clearSearch} onClick={() => setQuery("")} className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSortBy(sortBy === "nearest" ? "beds" : "nearest")}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.03] px-3.5 text-sm font-medium text-zinc-200 hover:border-white/25"
              >
                <ArrowUpDown className="size-4 text-amber-400" aria-hidden />
                <span>{sortBy === "nearest" ? t.sortNearest : t.sortMostBeds}</span>
              </button>
              {pins.length > 0 && (
                <button type="button" aria-pressed={pinnedOnly} className={chip(pinnedOnly)} onClick={() => setPinnedOnly(!pinnedOnly)}>
                  <span className="inline-flex items-center gap-1.5">
                    <Bookmark className="size-3.5" aria-hidden />
                    {t.savedOnly} ({pins.length})
                  </span>
                </button>
              )}
            </div>
          </div>
          {filterControls}
          {holdError && (
            <p role="alert" className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-2.5 text-sm font-medium text-amber-200">
              {holdError}
            </p>
          )}
          {shownSections && (
            <div className="flex flex-col gap-5" data-testid="shelter-list">
              {shownSections.available.length === 0 && (
                <div className="lantern-card flex flex-col items-start gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-base font-medium sm:text-lg">{narrowed ? t.noSearchMatch : t.noneNear(filters.radiusKm ?? 0)}</p>
                  {!narrowed && filters.radiusKm === 2 && (
                    <Button className="min-h-11 px-5 text-base" onClick={() => setFilters({ ...filters, radiusKm: 5 })}>
                      {t.showWider}
                    </Button>
                  )}
                </div>
              )}

              {shownSections.available.length > 0 && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {shownSections.available.map((s, i) => (
                    <ShelterCard key={s.shelterId} i={i} s={s} pinned={pins.includes(s.shelterId)} onPin={() => togglePin(s.shelterId)} onQuickHold={canQuickHold ? quickHold : undefined} />
                  ))}
                </div>
              )}

              {shownSections.stale.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t.noRecent}</h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {shownSections.stale.map((s, i) => (
                      <ShelterCard key={s.shelterId} i={i} s={s} pinned={pins.includes(s.shelterId)} onPin={() => togglePin(s.shelterId)} />
                    ))}
                  </div>
                </section>
              )}

              {shownSections.other.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t.fullOrClosed}</h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {shownSections.other.map((s, i) => (
                      <ShelterCard key={s.shelterId} i={i} s={s} pinned={pins.includes(s.shelterId)} onPin={() => togglePin(s.shelterId)} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB: MAP */}
      {tab === "map" && mapShelters && (
        <div className="flex flex-col gap-4">
          {filterControls}
          <div className="grid items-start gap-4 lg:grid-cols-[360px_1fr]">
            {/* Left Command Rail (Patrol + Selected pin on laptop) */}
            <div className="flex flex-col gap-3">
              <Button variant="outline" className="h-12 w-full justify-center gap-2 text-base font-semibold" disabled={patrol.busy || !position} onClick={() => void showPatrol()}>
                <RouteIcon className="size-4.5 text-amber-400" aria-hidden />
                <span>{patrol.busy ? t.loading : t.patrol}</span>
              </Button>

              {patrol.plan && (
                <section data-testid="patrol" data-ms={patrol.ms} className="lantern-card flex flex-col gap-3 rounded-2xl p-4">
                  {patrol.plan.stops.length === 0 ? (
                    <p className="text-base">{t.noStops}</p>
                  ) : (
                    <>
                      <p className="text-base font-bold text-white" data-testid="patrol-summary">
                        {t.patrolSummary(patrol.plan.stops.length, patrol.plan.km.toFixed(1), t.duration(patrol.plan.minutes))}
                      </p>
                      {patrol.plan.approximate && <p className="text-sm text-amber-300">{t.approximate}</p>}
                      <ol className="flex flex-col divide-y divide-white/[0.07]">
                        {patrol.plan.stops.map((s, i) => (
                          <li key={s.id} data-stop={s.kind} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                            <span className="flex items-center gap-2.5">
                              <span
                                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                                  s.kind === "hotspot" ? "bg-violet-500 text-white" : "bg-emerald-500 text-black"
                                }`}
                              >
                                {i + 1}
                              </span>
                              <span className="font-medium text-zinc-200">
                                {s.kind === "shelter" ? `${s.name} · ${t.beds(s.shelter?.availableBeds ?? 0)}` : s.name}
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{s.legKm === null ? "" : `${s.legKm.toFixed(1)} km`}</span>
                          </li>
                        ))}
                      </ol>
                      <Button variant="outline" className="h-10 text-sm" onClick={() => setPatrol({ plan: null, busy: false })}>
                        {t.clearPatrol}
                      </Button>
                    </>
                  )}
                </section>
              )}

              {chosen && (
                <div
                  className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md flex-col gap-2.5 rounded-t-3xl border border-white/15 bg-[#0b101c]/95 p-4 shadow-2xl backdrop-blur-xl lg:static lg:z-auto lg:max-w-none lg:rounded-2xl"
                  role="dialog"
                  aria-label={chosen.name}
                >
                  <ShelterCard s={chosen} pinned={pins.includes(chosen.shelterId)} onPin={() => togglePin(chosen.shelterId)} onQuickHold={canQuickHold ? quickHold : undefined} />
                  <Button variant="outline" className="min-h-11 gap-1.5 text-base" onClick={() => setSelected(null)}>
                    <X className="size-4" aria-hidden />
                    <span>{t.close}</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Right Interactive Map */}
            <div className="relative">
              <ShelterMap
                shelters={all}
                position={position}
                radiusKm={filters.radiusKm}
                onSelect={setSelected}
                route={patrol.plan?.line ?? shownRoute?.route?.line ?? null}
                stops={patrol.plan?.stops.map((s, i) => ({ n: i + 1, lat: s.lat, lng: s.lng, kind: s.kind })) ?? null}
              />
              {/* Floating Legend */}
              <div className="pointer-events-none mt-2 flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#0b101c]/85 px-3.5 py-2 text-xs text-zinc-300 backdrop-blur-md lg:absolute lg:bottom-4 lg:left-4 lg:mt-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-emerald-500" />
                  {t.status.beds_free}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-amber-400" />
                  {t.status.few_left}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-red-500" />
                  {t.status.full}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-zinc-600" />
                  {t.status.stale}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShelterCard({ s, i = 0, pinned = false, onPin, onQuickHold }: { s: Placed; i?: number; pinned?: boolean; onPin?: () => void; onQuickHold?: (s: Placed) => void }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const hasBeds = s.shown === "beds_free" || s.shown === "few_left";

  async function share() {
    const beds = hasBeds ? t.beds(s.availableBeds ?? 0) : t.status[s.shown];
    const text = `${s.name} (${s.area}) · ${beds} · ${s.caretakerPhone} · https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
    if (navigator.share) await navigator.share({ title: s.name, text }).catch(() => {});
    else {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }
  const iconBtn = "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors";
  const dim = !hasBeds;
  const pct = hasBeds && s.capacity > 0 ? Math.min(100, Math.round(((s.availableBeds ?? 0) / s.capacity) * 100)) : 0;

  return (
    <article
      data-shelter-card={s.shelterId}
      data-status={s.shown}
      style={{ "--i": i } as CSSProperties}
      className={`lantern-card lantern-card-hover lantern-rise flex flex-col justify-between gap-3 rounded-2xl p-4 ${dim ? "opacity-65" : ""}`}
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold tracking-tight sm:text-lg">
              {s.name}
              {s.demo && <span className="ml-2 rounded-md bg-amber-400 px-1.5 py-0.5 align-middle text-[11px] font-bold uppercase text-black">{t.demo}</span>}
            </h3>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
              {s.km.toFixed(1)} km{s.shown !== "stale" && s.age !== null ? ` · ${formatAgo(t, s.age)}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <StatusChip status={s.shown} />
            <div className="flex gap-1.5">
              {onPin && (
                <button
                  type="button"
                  aria-label={pinned ? t.unpinShelter : t.pinShelter}
                  aria-pressed={pinned}
                  onClick={onPin}
                  className={`${iconBtn} ${pinned ? "border-amber-400/50 bg-amber-400/15 text-amber-300" : "border-white/10 bg-white/[0.03] text-muted-foreground hover:text-foreground"}`}
                >
                  <Bookmark className={`size-4 ${pinned ? "fill-amber-300" : ""}`} aria-hidden />
                </button>
              )}
              <button type="button" aria-label={t.shareInfo} onClick={() => void share()} className={`${iconBtn} border-white/10 bg-white/[0.03] text-muted-foreground hover:text-foreground`}>
                {copied ? <Check className="size-4 text-emerald-400" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
              </button>
            </div>
          </div>
        </div>

        {hasBeds && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold text-emerald-300 tabular-nums">{t.beds(s.availableBeds ?? 0)}</span>
              <span className="font-mono text-xs text-muted-foreground">/ {s.capacity}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div className={`h-full rounded-full ${s.shown === "few_left" ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {s.shown === "stale" && (
          <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-sm text-zinc-300">
            {s.age === null ? t.noRecent : t.lastSaid(s.lastFreeBeds, formatAgo(t, s.age))}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {s.serves.map((g) => (
            <span key={g} className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-xs text-muted-foreground">
              {t[g as Group] ?? g}
            </span>
          ))}
        </div>
      </div>

      <div className={`grid gap-2 ${hasBeds && onQuickHold ? "grid-cols-[1fr_1fr_auto]" : "grid-cols-[1fr_auto]"}`}>
        <a
          href={`tel:${s.caretakerPhone}`}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] text-base font-medium transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10"
        >
          <Phone className="size-4 text-emerald-400" aria-hidden />
          <span>{t.call}</span>
        </a>
        {hasBeds && onQuickHold && (
          <Button className="min-h-11 text-sm font-semibold sm:text-base" onClick={() => onQuickHold(s)}>
            {t.quickHold}
          </Button>
        )}
        <a
          href={`geo:${s.lat},${s.lng}?q=${s.lat},${s.lng}(${encodeURIComponent(s.name)})`}
          aria-label={t.directions}
          className="flex min-h-11 w-12 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-sky-300 transition-colors hover:border-sky-400/40 hover:bg-sky-500/10"
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
      </div>
    </article>
  );
}
