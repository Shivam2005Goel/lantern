export type OpenState = "open" | "full" | "closed";
export type Status = "beds_free" | "few_left" | "full" | "closed" | "stale";

export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
const FEW_LEFT_MAX = 3;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const NIGHT_SHIFT_MS = 8 * 60 * 60 * 1000;

export interface Hold {
  beds: number;
  status: string;
  expiresAt: string;
}

export interface ShelterCount {
  freeBeds: number;
  openState: OpenState;
  updatedAt: string;
}

/** Beds held right now: active holds that have not yet expired. */
export function heldBeds(holds: Hold[], now: Date): number {
  return holds
    .filter((h) => h.status === "active" && Date.parse(h.expiresAt) > now.getTime())
    .reduce((sum, h) => sum + h.beds, 0);
}

/** Spec 01 status table: first match wins. Never guesses a count. */
export function shelterStatus(s: ShelterCount, held: number, now: Date) {
  const ageMs = now.getTime() - Date.parse(s.updatedAt);
  // A missing or unreadable time counts as stale, so it is never shown as available.
  const stale = !(ageMs < STALE_AFTER_MS);
  const ageMinutes = Number.isNaN(ageMs) ? null : Math.max(0, Math.floor(ageMs / 60000));
  const available = Math.max(0, s.freeBeds - held);

  let status: Status;
  if (s.openState === "closed") status = "closed";
  else if (stale) status = "stale";
  else if (s.openState === "full" || available === 0) status = "full";
  else if (available <= FEW_LEFT_MAX) status = "few_left";
  else status = "beds_free";

  const availableBeds = status === "closed" || status === "stale" ? null : status === "full" ? 0 : available;
  return { status, availableBeds, ageMinutes };
}

/** The night a moment belongs to: IST date of (t − 8 h). 18 Dec 7 PM – 19 Dec 7:59 AM → "2026-12-18". */
export function nightOf(t: Date): string {
  return new Date(t.getTime() + IST_OFFSET_MS - NIGHT_SHIFT_MS).toISOString().slice(0, 10);
}
