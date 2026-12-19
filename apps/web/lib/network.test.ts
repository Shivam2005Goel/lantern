import { expect, test } from "vitest";
import { summarise } from "./network";
import type { ShelterView } from "./nearby";

const s = (id: string, o: Partial<ShelterView>): ShelterView => ({
  shelterId: id, name: id, area: id, lat: 28.6, lng: 77.2, serves: ["men"], capacity: 20, status: "beds_free", openState: "open",
  availableBeds: 10, lastFreeBeds: 10, heldBeds: 0, updatedAt: "", ageMinutes: 10, caretakerPhone: "", demo: true, ...o,
});
const net = [
  s("free", { heldBeds: 2 }),
  s("few", { status: "few_left", availableBeds: 3 }),
  s("full", { status: "full", availableBeds: 0, heldBeds: 1 }),
  s("closed", { status: "closed", availableBeds: null, ageMinutes: 900 }),
  s("stale", { status: "stale", availableBeds: null, lastFreeBeds: 15, ageMinutes: 200 }),
  s("ageing", { availableBeds: 8, ageMinutes: 175 }),
];

test("totals leave out stale and closed beds; problems are listed first", () => {
  const r = summarise(net);
  expect([r.total, r.free, r.held, r.full, r.stale]).toEqual([120, 21, 3, 1, 1]);
  expect(r.rows.map((x) => x.shelterId)).toEqual(["stale", "full", "few", "ageing", "free", "closed"]);
});

test("a count that passes 3 hours while the screen is open stops counting", () => {
  const r = summarise(net, 5);
  expect([r.free, r.stale]).toEqual([13, 2]);
});
