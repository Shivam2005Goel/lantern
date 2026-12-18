import { describe, expect, test } from "vitest";
import { formatAge, fullClusters, safeSubject, staleCandidate, staleEpisodes, type NetView } from "./alerts";

const v = (id: string, lat: number, lng: number, o: Partial<NetView> = {}): NetView => ({
  shelterId: id, name: `Shelter ${id}`, area: `Area ${id}`, lat, lng, status: "full", availableBeds: 0, lastFreeBeds: 0, heldBeds: 0,
  updatedAt: "2026-12-18T15:00:00.000Z", ageMinutes: 30, caretakerPhone: "+910000000001", ...o,
});
// ~0.5 km apart around Kashmere Gate; "far" is ~10 km away.
const a = v("a", 28.6675, 77.2283);
const b = v("b", 28.6705, 77.2283);
const c = v("c", 28.6675, 77.2333);
const d = v("d", 28.6645, 77.2283);
const free = v("free", 28.69, 77.2283, { status: "beds_free", availableBeds: 9, lastFreeBeds: 9 });
const far = v("far", 28.58, 77.2283, { status: "beds_free", availableBeds: 4 });

describe("full clusters", () => {
  test("3 full fresh shelters within 2 km make one cluster, naming the nearest free bed", () => {
    const r = fullClusters([a, b, c, free, far], 2, 3);
    expect(r).toHaveLength(1);
    expect(r[0].shelterIds).toEqual(["a", "b", "c"]);
    expect(r[0].message).toContain("Nearest free bed: Shelter free, 9 beds, 2.");
    expect(r[0].figures.nearestFree).toMatchObject({ shelterId: "free", availableBeds: 9 });
  });
  test("2 full shelters are not a cluster", () => {
    expect(fullClusters([a, b, far], 2, 3)).toEqual([]);
  });
  test("one with a free bed nearby breaks it (it is within 2 km of the centre)", () => {
    expect(fullClusters([a, b, c, v("e", 28.668, 77.229, { status: "few_left", availableBeds: 1 })], 2, 3)).toEqual([]);
  });
  test("stale ones don't count as free and don't break it; they're not counted as members either", () => {
    const stale = v("s", 28.668, 77.229, { status: "stale", availableBeds: null, ageMinutes: 200 });
    expect(fullClusters([a, b, stale], 2, 3)).toEqual([]);
    expect(fullClusters([a, b, c, stale], 2, 3)[0].shelterIds).toEqual(["a", "b", "c"]);
  });
  test("closed shelters are ignored; all beds held counts as full", () => {
    const held = v("h", 28.668, 77.229, { status: "full", availableBeds: 0, lastFreeBeds: 2, heldBeds: 2 });
    expect(fullClusters([a, b, held, v("x", 28.667, 77.228, { status: "closed", availableBeds: null })], 2, 3)[0].shelterIds).toEqual(["a", "b", "h"]);
  });
  test("overlapping clusters merge into one", () => {
    // a-b-c and c-d-e chains: e is ~2.5 km from a but within 2 km of c/d.
    const e = v("e", 28.6675, 77.252);
    const f = v("f", 28.6675, 77.245);
    expect(fullClusters([a, b, c, d, f, e], 2, 3).map((x) => x.shelterIds)).toEqual([["a", "b", "c", "d", "e", "f"]]);
  });
  test("no free bed anywhere is said plainly", () => {
    expect(fullClusters([a, b, c], 2, 3)[0].message).toContain("No free bed anywhere");
  });
});

describe("stale", () => {
  test("episodes: stale only (not closed), keyed by shelter and updatedAt", () => {
    const s1 = v("s1", 1, 1, { status: "stale", ageMinutes: 190 });
    const r = staleEpisodes([s1, a, v("cl", 1, 1, { status: "closed", ageMinutes: 900 })]);
    expect(r.map((x) => x.key)).toEqual(["stale#s1#2026-12-18T15:00:00.000Z"]);
    expect(staleEpisodes([{ ...s1, updatedAt: "2026-12-18T16:00:00.000Z" }])[0].key).not.toBe(r[0].key);
  });
  test("several stale shelters make one alert, oldest first", () => {
    const r = staleCandidate([v("x", 1, 1, { status: "stale", ageMinutes: 190, name: "Seelampur" }), v("y", 1, 1, { status: "stale", ageMinutes: 300, name: "Shahdara" })])!;
    expect(r.message).toBe("2 shelters have not updated in 3 hours: Shahdara (5 h), Seelampur (3 h 10 min). Call the caretakers.");
    expect(r.subject).toBe("Lantern: 2 shelters not updated in 3 h");
    expect(staleCandidate([])).toBeNull();
  });
});

test("SNS subject is ASCII, one line, under 100 characters", () => {
  const s = safeSubject(`Lantern: शेल्टर ${"x".repeat(200)}\n`);
  expect(s.length).toBeLessThan(100);
  expect(/^[\x20-\x7E]*$/.test(s)).toBe(true);
});

test("ages read naturally", () => {
  expect([formatAge(45), formatAge(180), formatAge(305), formatAge(null)]).toEqual(["45 min", "3 h", "5 h 5 min", "never"]);
});
