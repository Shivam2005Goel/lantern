import { nightOf, STALE_AFTER_MS, type OpenState } from "./status";

export interface CountUpdate {
  at: string;
  freeBeds: number;
  openState: OpenState;
  superseded?: boolean;
}

const HALF_HOUR = 30 * 60 * 1000;

/** The night charted: tonight from 6 PM; before that, the night just gone. `end` never passes `now`. */
export function chartWindow(now: Date) {
  const night = nightOf(new Date(now.getTime() - 10 * 60 * 60 * 1000));
  const start = Date.parse(`${night}T18:00:00+05:30`);
  return { night, start, end: Math.min(now.getTime(), start + 14 * 60 * 60 * 1000) };
}

/** Spec 08: free beds at each half hour, from each shelter's last count at that moment. Counts over 3 h old are left out, never carried on. */
export function nightPoints(byShelter: CountUpdate[][], start: number, end: number) {
  const points: { at: string; freeBeds: number; reporting: number }[] = [];
  const applied = byShelter.map((list) => list.filter((u) => !u.superseded).map((u) => ({ ...u, t: Date.parse(u.at) })).sort((a, b) => a.t - b.t));
  for (let t = start; t <= end; t += HALF_HOUR) {
    let freeBeds = 0;
    let reporting = 0;
    for (const list of applied) {
      const last = list.filter((u) => u.t <= t).at(-1);
      if (!last || t - last.t >= STALE_AFTER_MS) continue;
      reporting++;
      if (last.openState === "open") freeBeds += last.freeBeds;
    }
    points.push({ at: new Date(t).toISOString(), freeBeds, reporting });
  }
  return points;
}
