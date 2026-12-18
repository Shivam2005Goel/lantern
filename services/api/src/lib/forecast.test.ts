import { expect, test } from "vitest";
import { hourLabel, isCold, tonightsLow } from "./forecast";

// 48 hours from 19 Dec 00:00 IST, with a dip at 20 Dec 06:00 and a colder value outside the window.
const body = (patch: (t: number[]) => void = () => {}) => {
  const time: string[] = [];
  const temps: number[] = [];
  for (let i = 0; i < 48; i++) {
    const d = new Date(Date.UTC(2026, 11, 19, i));
    time.push(d.toISOString().slice(0, 16));
    temps.push(15);
  }
  temps[time.indexOf("2026-12-20T06:00")] = 6.4;
  temps[time.indexOf("2026-12-19T05:00")] = 2; // last night: ignored
  temps[time.indexOf("2026-12-20T09:00")] = 3; // after 8 AM: ignored
  patch(temps);
  return { hourly: { time, temperature_2m: temps } };
};

test("tonight's low is from 6 PM to 8 AM only", () => {
  expect(tonightsLow(body(), "2026-12-19")).toEqual({ minTempC: 6.4, minAt: "2026-12-20T06:00" });
});

test("missing values, wrong shape or a short forecast throw instead of guessing", () => {
  expect(() => tonightsLow(body((t) => (t[30] = null as unknown as number)), "2026-12-19")).toThrow();
  expect(() => tonightsLow({ hourly: { time: [], temperature_2m: [] } }, "2026-12-19")).toThrow();
  expect(() => tonightsLow({}, "2026-12-19")).toThrow();
  expect(() => tonightsLow(body(), "2026-12-21")).toThrow(); // beyond the forecast
});

test("at the threshold is cold; just above is not", () => {
  expect(isCold(7, 7)).toBe(true);
  expect(isCold(7.1, 7)).toBe(false);
});

test("hour labels", () => {
  expect([hourLabel("2026-12-20T06:00"), hourLabel("2026-12-20T00:00"), hourLabel("2026-12-19T18:00")]).toEqual(["6 AM", "12 AM", "6 PM"]);
});
