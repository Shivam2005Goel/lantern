import { expect, test } from "vitest";
import { parseRoute } from "./route";

test("walking route totals come from the legs", () => {
  const r = parseRoute({ Routes: [{ Legs: [{ Geometry: { LineString: [[77.2, 28.6], [77.21, 28.61]] }, PedestrianLegDetails: { Summary: { Overview: { Distance: 2395, Duration: 2428 } } } }] }] });
  expect(r).toEqual({ km: 2.395, minutes: 40, line: [[77.2, 28.6], [77.21, 28.61]] });
});

test("car route and several legs add up", () => {
  const leg = (d: number) => ({ Geometry: { LineString: [[1, 2]] as [number, number][] }, VehicleLegDetails: { Summary: { Overview: { Distance: d, Duration: 60 } } } });
  expect(parseRoute({ Routes: [{ Legs: [leg(1000), leg(500)] }] })).toMatchObject({ km: 1.5, minutes: 2 });
});

test("no route is an error", () => {
  expect(() => parseRoute({ Routes: [] })).toThrow();
});
