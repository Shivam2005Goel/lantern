import { describe, expect, it } from "vitest";
import { buildDemoShelters, sheltersToCsv } from "./demo-data";

describe("demo-data", () => {
  it("marks every sandbox shelter as demo and never offers beds from stale or closed shelters", () => {
    const shelters = buildDemoShelters();
    expect(shelters.length).toBeGreaterThanOrEqual(10);
    expect(shelters.every((s) => s.demo)).toBe(true);

    const stale = shelters.find((s) => s.shelterId === "demo-18");
    expect(stale?.status).toBe("stale");
    expect(stale?.availableBeds).toBeNull();

    const closed = shelters.find((s) => s.shelterId === "demo-23");
    expect(closed?.status).toBe("closed");
    expect(closed?.availableBeds).toBeNull();

    const fewLeft = shelters.find((s) => s.shelterId === "demo-01");
    expect(fewLeft?.status).toBe("few_left");
    expect(fewLeft?.availableBeds).toBe(3);
  });

  it("exports shelter rows to escaped CSV", () => {
    const shelters = buildDemoShelters();
    shelters[0] = { ...shelters[0], name: 'Kashmere Gate, "North"' };
    const csv = sheltersToCsv(shelters.slice(0, 2));
    const lines = csv.split("\n");
    expect(lines[0]).toBe("shelterId,name,area,status,availableBeds,lastFreeBeds,heldBeds,capacity,serves,ageMinutes");
    expect(lines[1]).toContain('"Kashmere Gate, ""North"""');
    expect(lines).toHaveLength(3);
  });
});
