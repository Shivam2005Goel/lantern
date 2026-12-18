// Spec 06: what raises an alert. Pure functions over the same shelter views the API returns.
import type { Status } from "./status";

export interface NetView {
  shelterId: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  status: Status;
  availableBeds: number | null;
  lastFreeBeds: number;
  heldBeds: number;
  updatedAt: string;
  ageMinutes: number | null;
  caretakerPhone: string;
}

export interface Candidate {
  type: "stale" | "full_cluster";
  key: string; // dedupe key: the same key is never alerted twice
  shelterIds: string[];
  subject: string;
  message: string;
  figures: Record<string, unknown>;
}

const rad = (d: number) => (d * Math.PI) / 180;
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const formatAge = (min: number | null) => (min === null ? "never" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

/** SNS: ASCII, no line breaks, under 100 characters. */
export const safeSubject = (s: string) => s.replace(/[^\x20-\x7E]/g, "").slice(0, 99);

/** All Stale shelters as one candidate; the dedupe key is per episode (shelter + the updatedAt it went stale on). */
export function staleEpisodes(views: NetView[]): { shelterId: string; key: string; view: NetView }[] {
  return views.filter((v) => v.status === "stale").map((v) => ({ shelterId: v.shelterId, key: `stale#${v.shelterId}#${v.updatedAt}`, view: v }));
}

export function staleCandidate(views: NetView[]): Candidate | null {
  if (views.length === 0) return null;
  const sorted = [...views].sort((a, b) => (b.ageMinutes ?? Infinity) - (a.ageMinutes ?? Infinity));
  const n = sorted.length;
  const list = sorted.map((v) => `${v.name} (${formatAge(v.ageMinutes)})`).join(", ");
  return {
    type: "stale",
    key: sorted.map((v) => `${v.shelterId}@${v.updatedAt}`).join(","),
    shelterIds: sorted.map((v) => v.shelterId),
    subject: safeSubject(`Lantern: ${n} shelter${n === 1 ? "" : "s"} not updated in 3 h`),
    message: `${n} shelter${n === 1 ? " has" : "s have"} not updated in 3 hours: ${list}. Call the caretaker${n === 1 ? "" : "s"}.`,
    figures: { shelters: sorted.map((v) => ({ shelterId: v.shelterId, ageMinutes: v.ageMinutes, lastFreeBeds: v.lastFreeBeds, caretakerPhone: v.caretakerPhone })) },
  };
}

/**
 * Full clusters: around each shelter, the non-Closed shelters within `radiusKm`; a cluster if at least `min` are fresh
 * and every fresh one has 0 available beds. Stale ones don't count as free. Overlapping clusters merge.
 */
export function fullClusters(views: NetView[], radiusKm: number, min: number): Candidate[] {
  const live = views.filter((v) => v.status !== "closed");
  const fresh = (v: NetView) => v.status !== "stale";
  const groups: Set<string>[] = [];
  for (const centre of live) {
    const near = live.filter((v) => distanceKm(centre, v) <= radiusKm);
    const reporting = near.filter(fresh);
    if (reporting.length >= min && reporting.every((v) => (v.availableBeds ?? 0) === 0)) {
      const ids = new Set(reporting.map((v) => v.shelterId));
      // Merge with any group it overlaps.
      for (let i = groups.length - 1; i >= 0; i--) {
        if ([...groups[i]].some((id) => ids.has(id))) {
          for (const id of groups[i]) ids.add(id);
          groups.splice(i, 1);
        }
      }
      groups.push(ids);
    }
  }
  const byId = new Map(views.map((v) => [v.shelterId, v]));
  return groups.map((g) => {
    const members = [...g].map((id) => byId.get(id)!).sort((a, b) => a.shelterId.localeCompare(b.shelterId));
    const centre = { lat: members.reduce((s, v) => s + v.lat, 0) / members.length, lng: members.reduce((s, v) => s + v.lng, 0) / members.length };
    // Name the area after the member nearest the middle.
    const area = [...members].sort((a, b) => distanceKm(centre, a) - distanceKm(centre, b))[0].area;
    const free = views
      .filter((v) => (v.status === "beds_free" || v.status === "few_left") && !g.has(v.shelterId))
      .map((v) => ({ v, km: distanceKm(centre, v) }))
      .sort((a, b) => a.km - b.km)[0];
    const nearest = free ? `Nearest free bed: ${free.v.name}, ${free.v.availableBeds} beds, ${free.km.toFixed(1)} km.` : "No free bed anywhere in the network.";
    return {
      type: "full_cluster" as const,
      key: members.map((v) => v.shelterId).join(","),
      shelterIds: members.map((v) => v.shelterId),
      subject: safeSubject(`Lantern: ${area} area full (${members.length} shelters)`),
      message: `${area} area: ${members.length} shelters full within ${radiusKm} km (${members.map((v) => v.name).join(", ")}). ${nearest}`,
      figures: {
        radiusKm,
        shelters: members.map((v) => ({ shelterId: v.shelterId, lastFreeBeds: v.lastFreeBeds, heldBeds: v.heldBeds, availableBeds: v.availableBeds })),
        nearestFree: free ? { shelterId: free.v.shelterId, availableBeds: free.v.availableBeds, km: Number(free.km.toFixed(2)) } : null,
      },
    };
  });
}
