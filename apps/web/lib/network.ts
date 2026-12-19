import { effectiveStatus, type ShelterView, type Status } from "./nearby";

// Problems first (spec 08).
const ORDER: Status[] = ["stale", "full", "few_left", "beds_free", "closed"];

/** Spec 08 network totals. Stale and closed shelters add nothing to free beds. */
export function summarise(shelters: ShelterView[], elapsedMin = 0) {
  const rows = shelters
    .map((s) => ({ ...s, shown: effectiveStatus(s, elapsedMin), age: s.ageMinutes === null ? null : s.ageMinutes + elapsedMin }))
    .sort((a, b) => ORDER.indexOf(a.shown) - ORDER.indexOf(b.shown) || a.name.localeCompare(b.name));
  const count = (st: Status) => rows.filter((s) => s.shown === st).length;
  return {
    rows,
    total: rows.reduce((n, s) => n + s.capacity, 0),
    free: rows.reduce((n, s) => n + (s.shown === "beds_free" || s.shown === "few_left" ? (s.availableBeds ?? 0) : 0), 0),
    held: rows.reduce((n, s) => n + s.heldBeds, 0),
    full: count("full"),
    stale: count("stale"),
  };
}
