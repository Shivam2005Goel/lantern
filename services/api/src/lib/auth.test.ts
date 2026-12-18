import { describe, expect, test } from "vitest";
import { canWriteShelter, roleOf, rolesFrom, type UserRow } from "./auth";

const ev = (claims: Record<string, unknown> | undefined) =>
  ({ requestContext: { authorizer: claims ? { jwt: { claims, scopes: [] } } : undefined } }) as never;

describe("rolesFrom", () => {
  test("parses the HTTP API string forms and arrays", () => {
    expect(rolesFrom(ev({ "cognito:groups": "[caretaker]" }))).toEqual(["caretaker"]);
    expect(rolesFrom(ev({ "cognito:groups": "[coordinator volunteer]" }))).toEqual(["coordinator", "volunteer"]);
    expect(rolesFrom(ev({ "cognito:groups": "caretaker" }))).toEqual(["caretaker"]);
    expect(rolesFrom(ev({ "cognito:groups": ["volunteer"] }))).toEqual(["volunteer"]);
  });
  test("ignores unknown groups and missing claims", () => {
    expect(rolesFrom(ev({ "cognito:groups": "[admin]" }))).toEqual([]);
    expect(rolesFrom(ev({}))).toEqual([]);
    expect(rolesFrom(ev(undefined))).toEqual([]);
  });
  test("roleOf needs exactly one group", () => {
    expect(roleOf(ev({ "cognito:groups": "[caretaker]" }))).toBe("caretaker");
    expect(roleOf(ev({ "cognito:groups": "[coordinator volunteer]" }))).toBeNull();
  });
});

describe("canWriteShelter", () => {
  const caretaker: UserRow = { userId: "u1", role: "caretaker", name: "C", shelterId: "demo-01" };
  const coordinator: UserRow = { userId: "u2", role: "coordinator", name: "K" };
  const volunteer: UserRow = { userId: "u3", role: "volunteer", name: "V" };

  test("caretaker: own shelter only", () => {
    expect(canWriteShelter("caretaker", caretaker, "demo-01")).toBe(true);
    expect(canWriteShelter("caretaker", caretaker, "demo-02")).toBe(false);
    expect(canWriteShelter("caretaker", { ...caretaker, shelterId: undefined }, "demo-01")).toBe(false);
  });
  test("coordinator: any shelter; volunteer: none", () => {
    expect(canWriteShelter("coordinator", coordinator, "demo-07")).toBe(true);
    expect(canWriteShelter("volunteer", volunteer, "demo-01")).toBe(false);
  });
  test("denied without a user row, role, shelter id, or when token role differs from users.role", () => {
    expect(canWriteShelter("caretaker", undefined, "demo-01")).toBe(false);
    expect(canWriteShelter(null, caretaker, "demo-01")).toBe(false);
    expect(canWriteShelter("caretaker", caretaker, undefined)).toBe(false);
    expect(canWriteShelter("coordinator", { ...coordinator, role: "volunteer" }, "demo-01")).toBe(false);
  });
});
