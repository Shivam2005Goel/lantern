// Spec 04: everything about "what's near me" is worked out on the phone; the volunteer's position never leaves it.
export type Status = "beds_free" | "few_left" | "full" | "closed" | "stale";
export type Group = "men" | "women" | "family";

export interface ShelterView {
  shelterId: string;
  name: string;
  area: string;
  address?: string;
  lat: number;
  lng: number;
  serves: string[];
  capacity: number;
  status: Status;
  openState: "open" | "full" | "closed";
  availableBeds: number | null;
  lastFreeBeds: number;
  heldBeds: number;
  updatedAt: string;
  ageMinutes: number | null;
  caretakerPhone: string;
  demo: boolean;
}

export interface Position {
  lat: number;
  lng: number;
}

export interface Filters {
  groups: Group[];
  freeOnly: boolean;
  radiusKm: number | null; // null = all of Delhi
}

export interface Placed extends ShelterView {
  km: number;
  age: number | null;
  shown: Status;
}

const STALE_AFTER_MIN = 180;
const EARTH_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Straight-line distance (haversine). Walking routes come in Phase 6. */
export function distanceKm(a: Position, b: Position): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** The server's status, aged on the phone: a count that passes 3 h turns Stale even offline. Closed stays Closed. */
export function effectiveStatus(s: ShelterView, elapsedMin: number): Status {
  if (s.status === "closed") return "closed";
  if (s.ageMinutes === null || s.ageMinutes + elapsedMin >= STALE_AFTER_MIN) return "stale";
  return s.status;
}

/** Spec 04 order: shelters with beds nearest first; then Stale (greyed); then Full/Closed only when "has free beds" is off. */
export function arrange(shelters: ShelterView[], at: Position, f: Filters, elapsedMin = 0) {
  const placed: Placed[] = shelters
    .map((s) => ({ ...s, km: distanceKm(at, s), age: s.ageMinutes === null ? null : s.ageMinutes + elapsedMin, shown: effectiveStatus(s, elapsedMin) }))
    .filter((s) => f.radiusKm === null || s.km <= f.radiusKm)
    .filter((s) => f.groups.length === 0 || s.serves.some((g) => (f.groups as string[]).includes(g)))
    .sort((a, b) => a.km - b.km);
  return {
    available: placed.filter((s) => s.shown === "beds_free" || s.shown === "few_left"),
    stale: placed.filter((s) => s.shown === "stale"),
    other: f.freeOnly ? [] : placed.filter((s) => s.shown === "full" || s.shown === "closed"),
  };
}

/** Spec 05 "Find a bed": the 3 nearest open, fresh shelters serving the group with enough beds; anywhere in Delhi. */
export function matches(shelters: ShelterView[], at: Position, people: number, group: Group, elapsedMin = 0) {
  const all = arrange(shelters, at, { groups: [group], freeOnly: true, radiusKm: null }, elapsedMin);
  return {
    top: all.available.filter((s) => (s.availableBeds ?? 0) >= people).slice(0, 3),
    // Nothing fresh fits? These may have room, but nobody has said so in 3 h: call first.
    stale: all.stale.slice(0, 3),
  };
}

/** "~25 min" walk at 4.5 km/h, for the list; real minutes come from the route. */
export const walkMinutes = (km: number) => Math.max(1, Math.round((km / 4.5) * 60));
