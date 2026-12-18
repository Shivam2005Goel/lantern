import type { Position } from "@/lib/nearby";

export type TravelMode = "Pedestrian" | "Car";
export interface Route {
  km: number;
  minutes: number;
  line: [number, number][]; // [lng, lat]
}

const KEY = process.env.NEXT_PUBLIC_LOCATION_API_KEY ?? "";
const URL_ = "https://routes.geo.ap-south-1.amazonaws.com/v2/routes";

/**
 * Spec 05: called from the browser with the restricted key, so our own servers never see the volunteer's position.
 * Only when the volunteer taps Route.
 */
export async function fetchRoute(from: Position, to: Position, mode: TravelMode): Promise<Route> {
  const res = await fetch(`${URL_}?key=${encodeURIComponent(KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ Origin: [from.lng, from.lat], Destination: [to.lng, to.lat], TravelMode: mode, LegGeometryFormat: "Simple" }),
  });
  if (!res.ok) throw new Error(`route ${res.status}`);
  return parseRoute(await res.json());
}

type Leg = { Geometry?: { LineString?: [number, number][] } } & Record<string, { Summary?: { Overview?: { Distance?: number; Duration?: number } } } | unknown>;

/** Walking routes carry their totals only per leg (in PedestrianLegDetails), so add up the legs for every mode. */
export function parseRoute(body: { Routes?: { Legs?: Leg[] }[] }): Route {
  const legs = body.Routes?.[0]?.Legs;
  if (!legs?.length) throw new Error("no route");
  let m = 0;
  let s = 0;
  const line: [number, number][] = [];
  for (const leg of legs) {
    const details = (leg.PedestrianLegDetails ?? leg.VehicleLegDetails ?? leg.FerryLegDetails) as { Summary?: { Overview?: { Distance?: number; Duration?: number } } } | undefined;
    m += details?.Summary?.Overview?.Distance ?? 0;
    s += details?.Summary?.Overview?.Duration ?? 0;
    line.push(...(leg.Geometry?.LineString ?? []));
  }
  return { km: m / 1000, minutes: Math.max(1, Math.round(s / 60)), line };
}
