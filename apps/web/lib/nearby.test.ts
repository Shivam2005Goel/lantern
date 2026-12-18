import { expect, test } from "vitest";
import { arrange, distanceKm, effectiveStatus, type ShelterView } from "./nearby";

const KG = { lat: 28.6675, lng: 77.2283 };
const s = (id: string, lat: number, lng: number, o: Partial<ShelterView> = {}): ShelterView => ({
  shelterId: id, name: id, area: id, lat, lng, serves: ["men"], capacity: 50, status: "beds_free", openState: "open",
  availableBeds: 10, lastFreeBeds: 10, heldBeds: 0, updatedAt: "2026-12-18T16:00:00.000Z", ageMinutes: 10, caretakerPhone: "+910000000001", demo: true, ...o,
});
const all = { groups: [], freeOnly: true, radiusKm: 2 };

const yamuna = s("yamuna", 28.662, 77.239);
const chandni = s("chandni", 28.6562, 77.23, { status: "few_left", availableBeds: 2 });
const tis = s("tis", 28.6665, 77.216, { serves: ["women"] });
const shahdara = s("shahdara", 28.6735, 77.2895, { status: "stale", availableBeds: null, ageMinutes: 200 });
const nearStale = s("nearStale", 28.668, 77.229, { status: "stale", availableBeds: null, ageMinutes: 190 });
const nearFull = s("nearFull", 28.666, 77.228, { status: "full", availableBeds: 0 });
const nearClosed = s("nearClosed", 28.667, 77.227, { status: "closed", availableBeds: null, ageMinutes: 600 });
const far = s("far", 28.5893, 77.2507);

test("distance Kashmere Gate to Yamuna Pushta is about 1.2 km", () => {
  expect(distanceKm(KG, yamuna)).toBeCloseTo(1.21, 1);
  expect(distanceKm(KG, KG)).toBe(0);
});

test("with beds, within 2 km, nearest first; far ones cut", () => {
  const r = arrange([far, chandni, yamuna, tis], KG, all);
  expect(r.available.map((x) => x.shelterId).sort()).toEqual(["chandni", "tis", "yamuna"]);
  const km = r.available.map((x) => x.km);
  expect(km).toEqual([...km].sort((a, b) => a - b));
  expect(km.every((d) => d <= 2)).toBe(true);
  expect(arrange([far], KG, { ...all, radiusKm: null }).available).toHaveLength(1);
});

test("stale goes in its own section; full and closed hidden while 'has free beds' is on", () => {
  const r = arrange([nearStale, nearFull, nearClosed, yamuna], KG, all);
  expect(r.available.map((x) => x.shelterId)).toEqual(["yamuna"]);
  expect(r.stale.map((x) => x.shelterId)).toEqual(["nearStale"]);
  expect(r.other).toEqual([]);
  expect(arrange([nearFull, nearClosed], KG, { ...all, freeOnly: false }).other.map((x) => x.shelterId).sort()).toEqual(["nearClosed", "nearFull"]);
  expect(arrange([shahdara], KG, { ...all, radiusKm: null }).stale).toHaveLength(1); // ~6 km away
});

test("group filter matches who the shelter serves", () => {
  expect(arrange([yamuna, tis], KG, { ...all, groups: ["women"] }).available.map((x) => x.shelterId)).toEqual(["tis"]);
  expect(arrange([yamuna, tis], KG, { ...all, groups: ["women", "men"] }).available).toHaveLength(2);
  expect(arrange([yamuna, tis], KG, { ...all, groups: ["family"] }).available).toHaveLength(0);
});

test("a cached count turns Stale on the phone once total age reaches 3 h; Closed stays Closed", () => {
  expect(effectiveStatus(yamuna, 169)).toBe("beds_free"); // 10 + 169 = 179
  expect(effectiveStatus(yamuna, 170)).toBe("stale"); // 180
  expect(effectiveStatus(nearClosed, 0)).toBe("closed");
  expect(effectiveStatus(s("x", 0, 0, { ageMinutes: null }), 0)).toBe("stale");
  const r = arrange([yamuna], KG, all, 170);
  expect(r.available).toHaveLength(0);
  expect(r.stale[0]).toMatchObject({ shown: "stale", age: 180 });
});

test("nothing in range gives empty sections", () => {
  expect(arrange([far], KG, all)).toEqual({ available: [], stale: [], other: [] });
});
