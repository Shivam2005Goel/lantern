import { expect, test } from "vitest";
import { nearestNext, parseOptimised, selectStops, type Hotspot } from "./patrol";
import type { ShelterView } from "./nearby";

const KG = { lat: 28.6675, lng: 77.2283 };
const h = (id: string, lat: number): Hotspot => ({ hotspotId: id, name: id, lat, lng: 77.2283 });
const s = (id: string, lat: number, o: Partial<ShelterView> = {}): ShelterView => ({
  shelterId: id, name: id, area: id, lat, lng: 77.2283, serves: ["men"], capacity: 50, status: "beds_free", openState: "open",
  availableBeds: 5, lastFreeBeds: 5, heldBeds: 0, updatedAt: "", ageMinutes: 10, caretakerPhone: "", demo: true, ...o,
});

test("stops: 5 nearest hotspots and 3 nearest fresh shelters with beds, within 3 km", () => {
  const hotspots = [h("h1", 28.668), h("h2", 28.67), h("h3", 28.672), h("h4", 28.674), h("h5", 28.676), h("h6", 28.678), h("far", 28.8)];
  const shelters = [s("s1", 28.66), s("s2", 28.655), s("s3", 28.65), s("s4", 28.645), s("full", 28.6676, { status: "full", availableBeds: 0 }), s("stale", 28.6677, { status: "stale", availableBeds: null, ageMinutes: 200 }), s("old", 28.6678, { ageMinutes: 175 })];
  const stops = selectStops(KG, hotspots, shelters, 10);
  expect(stops.filter((x) => x.kind === "hotspot").map((x) => x.id)).toEqual(["h1", "h2", "h3", "h4", "h5"]);
  // "old" turns stale on the phone after 10 more minutes; full and stale never count.
  expect(stops.filter((x) => x.kind === "shelter").map((x) => x.id)).toEqual(["s1", "s2", "s3"]);
  expect(selectStops(KG, [h("far", 28.8)], [s("far", 28.8)])).toEqual([]);
});

test("optimise response gives the order, totals and leg distances", () => {
  const stops = selectStops(KG, [h("a", 28.668), h("b", 28.66)], [s("c", 28.65)]);
  const r = parseOptimised({ OptimizedWaypoints: [{ Id: "Origin" }, { Id: "b" }, { Id: "a" }, { Id: "c" }], Distance: 3500, Duration: 3000, Connections: [{ From: "Origin", To: "b", Distance: 900 }, { From: "b", To: "a", Distance: 1200 }, { From: "a", To: "c", Distance: 1400 }] }, stops);
  expect(r.stops.map((x) => [x.id, x.legKm])).toEqual([["b", 0.9], ["a", 1.2], ["c", 1.4]]);
  expect([r.km, r.minutes]).toEqual([3.5, 50]);
  expect(() => parseOptimised({ OptimizedWaypoints: [{ Id: "Origin" }, { Id: "zz" }] }, stops)).toThrow();
});

test("fallback order goes to the nearest remaining stop each time", () => {
  const stops = selectStops(KG, [h("far", 28.69), h("near", 28.668), h("mid", 28.68)], []);
  expect(nearestNext(KG, stops).map((x) => x.id)).toEqual(["near", "mid", "far"]);
});
