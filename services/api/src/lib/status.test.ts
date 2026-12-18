import { describe, expect, test } from "vitest";
import { heldBeds, nightOf, shelterStatus, type ShelterCount } from "./status";

const now = new Date("2026-12-18T16:00:00.000Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const shelter = (o: Partial<ShelterCount> = {}): ShelterCount => ({
  freeBeds: 10,
  openState: "open",
  updatedAt: minsAgo(10),
  ...o,
});

describe("shelterStatus", () => {
  test("closed beats everything, including stale", () => {
    expect(shelterStatus(shelter({ openState: "closed" }), 0, now)).toMatchObject({ status: "closed", availableBeds: null });
    expect(shelterStatus(shelter({ openState: "closed", updatedAt: minsAgo(600) }), 0, now).status).toBe("closed");
  });

  test("stale at exactly 3 h, not at 2 h 59 min", () => {
    expect(shelterStatus(shelter({ updatedAt: minsAgo(180) }), 0, now)).toMatchObject({ status: "stale", availableBeds: null, ageMinutes: 180 });
    expect(shelterStatus(shelter({ updatedAt: minsAgo(179) }), 0, now).status).toBe("beds_free");
  });

  test("stale beats full and an unreadable time is stale", () => {
    expect(shelterStatus(shelter({ openState: "full", updatedAt: minsAgo(200) }), 0, now).status).toBe("stale");
    expect(shelterStatus(shelter({ updatedAt: "" }), 0, now)).toMatchObject({ status: "stale", availableBeds: null, ageMinutes: null });
  });

  test("full when marked full or nothing left after holds", () => {
    expect(shelterStatus(shelter({ openState: "full" }), 0, now)).toMatchObject({ status: "full", availableBeds: 0 });
    expect(shelterStatus(shelter({ freeBeds: 0 }), 0, now).status).toBe("full");
    expect(shelterStatus(shelter({ freeBeds: 2 }), 5, now)).toMatchObject({ status: "full", availableBeds: 0 });
  });

  test("few left at 1-3 available, beds free at 4+", () => {
    expect(shelterStatus(shelter({ freeBeds: 1 }), 0, now)).toMatchObject({ status: "few_left", availableBeds: 1 });
    expect(shelterStatus(shelter({ freeBeds: 5 }), 2, now)).toMatchObject({ status: "few_left", availableBeds: 3 });
    expect(shelterStatus(shelter({ freeBeds: 4 }), 0, now)).toMatchObject({ status: "beds_free", availableBeds: 4 });
  });

  test("a future time (phone clock ahead) gives age 0, not negative", () => {
    expect(shelterStatus(shelter({ updatedAt: minsAgo(-5) }), 0, now).ageMinutes).toBe(0);
  });
});

describe("heldBeds", () => {
  test("counts only active, unexpired holds", () => {
    const later = new Date(now.getTime() + 60000).toISOString();
    expect(
      heldBeds(
        [
          { beds: 2, status: "active", expiresAt: later },
          { beds: 3, status: "active", expiresAt: now.toISOString() }, // expires exactly now
          { beds: 4, status: "arrived", expiresAt: later },
          { beds: 1, status: "cancelled", expiresAt: later },
        ],
        now,
      ),
    ).toBe(2);
  });
});

describe("nightOf", () => {
  test("a night runs 7 PM to 8 AM IST and takes the evening's date", () => {
    expect(nightOf(new Date("2026-12-18T19:00:00+05:30"))).toBe("2026-12-18");
    expect(nightOf(new Date("2026-12-19T07:59:00+05:30"))).toBe("2026-12-18");
    expect(nightOf(new Date("2026-12-19T08:00:00+05:30"))).toBe("2026-12-19");
  });
});
