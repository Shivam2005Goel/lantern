// Spec 07: a walking patrol route past nearby outreach points to shelters with beds. Worked out in the browser:
// the volunteer's position goes only to Amazon Location (restricted key), never to our servers.
import { distanceKm, effectiveStatus, type Position, type ShelterView } from "./nearby";
import { parseRoute } from "./route";

export interface Hotspot {
  hotspotId: string;
  name: string;
  lat: number;
  lng: number;
}
export interface Stop {
  id: string;
  kind: "hotspot" | "shelter";
  name: string;
  lat: number;
  lng: number;
  shelter?: ShelterView;
}
export interface Patrol {
  stops: (Stop & { legKm: number | null })[]; // in walking order
  km: number;
  minutes: number;
  line: [number, number][];
  approximate: boolean;
}

const RADIUS_KM = 3;
const MAX_HOTSPOTS = 5;
const MAX_SHELTERS = 3;
const KEY = process.env.NEXT_PUBLIC_LOCATION_API_KEY ?? "";
const BASE = "https://routes.geo.ap-south-1.amazonaws.com/v2";
const WALK_KMH = 4.5;

/** Up to 5 nearest outreach points and 3 nearest fresh shelters with beds, all within 3 km. */
export function selectStops(at: Position, hotspots: Hotspot[], shelters: ShelterView[], elapsedMin = 0): Stop[] {
  const near = <T extends Position>(list: T[]) => list.map((x) => ({ x, km: distanceKm(at, x) })).filter((d) => d.km <= RADIUS_KM).sort((a, b) => a.km - b.km);
  const spots = near(hotspots).slice(0, MAX_HOTSPOTS).map(({ x }) => ({ id: x.hotspotId, kind: "hotspot" as const, name: x.name, lat: x.lat, lng: x.lng }));
  const beds = near(shelters.filter((s) => ["beds_free", "few_left"].includes(effectiveStatus(s, elapsedMin))))
    .slice(0, MAX_SHELTERS)
    .map(({ x }) => ({ id: x.shelterId, kind: "shelter" as const, name: x.name, lat: x.lat, lng: x.lng, shelter: x }));
  return [...spots, ...beds];
}

/** Nearest-next order by straight line: the fallback when routing is unavailable. */
export function nearestNext(at: Position, stops: Stop[]): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  let here = at;
  while (left.length) {
    left.sort((a, b) => distanceKm(here, a) - distanceKm(here, b));
    here = left.shift()!;
    out.push(here as Stop);
  }
  return out;
}

type Optimised = { OptimizedWaypoints?: { Id: string }[]; Distance?: number; Duration?: number; Connections?: { From: string; To: string; Distance: number }[] };

/** Order and per-leg distances from OptimizeWaypoints. */
export function parseOptimised(body: Optimised, stops: Stop[]) {
  const ids = (body.OptimizedWaypoints ?? []).map((w) => w.Id).filter((id) => id !== "Origin");
  const byId = new Map(stops.map((s) => [s.id, s]));
  if (ids.length !== stops.length || ids.some((id) => !byId.has(id))) throw new Error("optimise: unexpected order");
  const leg = new Map((body.Connections ?? []).map((c) => [c.To, c.Distance / 1000]));
  return {
    stops: ids.map((id) => ({ ...byId.get(id)!, legKm: leg.get(id) ?? null })),
    km: (body.Distance ?? 0) / 1000,
    minutes: Math.round((body.Duration ?? 0) / 60),
  };
}

async function post(path: string, body: object) {
  const res = await fetch(`${BASE}/${path}?key=${encodeURIComponent(KEY)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

/** OptimizeWaypoints for the order, then CalculateRoutes through the stops to draw it. Falls back to a straight-line order. */
export async function planPatrol(at: Position, stops: Stop[]): Promise<Patrol> {
  if (stops.length === 0) return { stops: [], km: 0, minutes: 0, line: [], approximate: false };
  try {
    const opt = parseOptimised(
      await post("optimize-waypoints", { Origin: [at.lng, at.lat], TravelMode: "Pedestrian", Waypoints: stops.map((s) => ({ Id: s.id, Position: [s.lng, s.lat] })) }),
      stops,
    );
    const ordered = opt.stops;
    const route = parseRoute(
      await post("routes", {
        Origin: [at.lng, at.lat],
        Destination: [ordered.at(-1)!.lng, ordered.at(-1)!.lat],
        Waypoints: ordered.slice(0, -1).map((s) => ({ Position: [s.lng, s.lat] })),
        TravelMode: "Pedestrian",
        LegGeometryFormat: "Simple",
      }),
    );
    return { stops: ordered, km: opt.km, minutes: opt.minutes, line: route.line, approximate: false };
  } catch {
    const ordered = nearestNext(at, stops);
    let here = at;
    let km = 0;
    const withLegs = ordered.map((s) => {
      const legKm = distanceKm(here, s);
      km += legKm;
      here = s;
      return { ...s, legKm };
    });
    return { stops: withLegs, km, minutes: Math.round((km / WALK_KMH) * 60), line: [[at.lng, at.lat], ...ordered.map((s) => [s.lng, s.lat] as [number, number])], approximate: true };
  }
}
