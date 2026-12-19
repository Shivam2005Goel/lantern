import { describe, expect, test, vi } from "vitest";
import { GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { chartWindow, nightPoints } from "./lib/night";
import { newUserInput, personInput, shelterInput } from "./lib/validate";
import { saveHotspot, saveShelter } from "./manage";
import { night } from "./night";
import type { Send } from "./shelters";
import { newPassword, users, type Accounts } from "./users";

const tables = { users: "users", shelters: "shelters", hotspots: "hotspots", bedUpdates: "bedUpdates" };
const ev = (sub: string, routeKey: string, body?: unknown, pathParameters?: Record<string, string>) =>
  ({ routeKey, pathParameters, body: body === undefined ? undefined : JSON.stringify(body), isBase64Encoded: false, requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": `[${sub.replace(/\d/g, "")}]` }, scopes: [] } } } }) as never;
const good = { name: "New", area: "Civil Lines", address: "1 Road", lat: 28.68, lng: 77.22, serves: ["men"], capacity: 30, caretakerPhone: "+919999999999" };

function setup() {
  const db: Record<string, Record<string, any>> = {
    users: {
      coordinator1: { userId: "coordinator1", username: "c1", role: "coordinator", name: "K" },
      caretaker1: { userId: "caretaker1", username: "ct1", role: "caretaker", name: "C", shelterId: "s1", phone: "+910000000001" },
      volunteer1: { userId: "volunteer1", username: "v1", role: "volunteer", name: "V", phone: "+910000000101" },
    },
    shelters: { s1: { shelterId: "s1", freeBeds: 10, capacity: 20, openState: "open", updatedAt: "x" }, s2: { shelterId: "s2", freeBeds: 0, capacity: 20 } },
    hotspots: {},
  };
  const log: string[] = [];
  const key = (k: object) => Object.values(k)[0] as string;
  const send: Send = async (cmd) => {
    const i = cmd.input as Record<string, any>;
    if (cmd instanceof GetCommand) return { Item: db[i.TableName][key(i.Key)] };
    if (cmd instanceof ScanCommand) return { Items: Object.values(db[i.TableName]) };
    if (cmd instanceof PutCommand) return (db[i.TableName][key(i.Item)] = i.Item), {};
    if (cmd instanceof UpdateCommand) {
      const row = db[i.TableName][key(i.Key)];
      if (!row || (i.ConditionExpression.includes("freeBeds") && row.freeBeds > i.ExpressionAttributeValues[":capacity"])) throw Object.assign(new Error("x"), { name: "ConditionalCheckFailedException" });
      const [set, remove] = i.UpdateExpression.replace("SET ", "").split(" REMOVE ");
      for (const p of set.split(", ")) {
        const [n, v] = p.split(" = ");
        row[i.ExpressionAttributeNames?.[n] ?? n] = i.ExpressionAttributeValues[v];
      }
      for (const n of remove?.split(", ") ?? []) delete row[n];
      log.push(`row:${row.role ?? ""}`);
      return {};
    }
    throw new Error("unexpected");
  };
  const step = (name: string) => async (u: string) => void log.push(`${name}:${u}`);
  const accounts: Accounts = { create: async (u) => (log.push(`create:${u}`), "new-sub"), setPassword: step("password"), addToGroup: step("group"), enable: step("enable"), disable: step("disable"), signOut: step("signOut"), remove: step("remove") };
  return { db, send, accounts, log };
}
const parse = (r: { body: string }) => JSON.parse(r.body);

describe("only coordinators", () => {
  test.each(["volunteer1", "caretaker1"])("%s gets 403 everywhere", async (who) => {
    const { send, accounts } = setup();
    expect((await saveShelter(ev(who, "POST /shelters", good), send, tables)).statusCode).toBe(403);
    expect((await saveHotspot(ev(who, "POST /hotspots", {}), send, tables)).statusCode).toBe(403);
    expect((await night(ev(who, "GET /night"), send, new Date(), tables)).statusCode).toBe(403);
    for (const r of ["GET /users", "POST /users", "PUT /users/{userId}", "POST /users/{userId}/password"]) expect((await users(ev(who, r, {}, { userId: "volunteer1" }), send, accounts, tables)).statusCode).toBe(403);
  });
  test("a coordinator switched off since signing in gets 403", async () => {
    const { db, send, accounts } = setup();
    db.users.coordinator1.role = "disabled";
    expect((await users(ev("coordinator1", "GET /users"), send, accounts, tables)).statusCode).toBe(403);
  });
});

describe("shelters", () => {
  test("a new shelter has no update time, so it reads as Stale", async () => {
    const { db, send } = setup();
    const r = await saveShelter(ev("coordinator1", "POST /shelters", good), send, tables);
    expect(r.statusCode).toBe(201);
    const row = db.shelters[parse(r).shelterId];
    expect(row).toMatchObject({ ...good, freeBeds: 0 });
    expect(row).not.toHaveProperty("updatedAt");
  });
  test("editing never touches the count, even if sent", async () => {
    const { db, send } = setup();
    expect((await saveShelter(ev("coordinator1", "PUT", { ...good, freeBeds: 1, openState: "closed", updatedAt: "y" }, { shelterId: "s1" }), send, tables)).statusCode).toBe(200);
    expect(db.shelters.s1).toMatchObject({ name: "New", freeBeds: 10, openState: "open", updatedAt: "x" });
  });
  test("capacity can't go below the free beds; unknown shelter is 404", async () => {
    const { send } = setup();
    expect((await saveShelter(ev("coordinator1", "PUT", { ...good, capacity: 9 }, { shelterId: "s1" }), send, tables)).statusCode).toBe(409);
    expect((await saveShelter(ev("coordinator1", "PUT", good, { shelterId: "zz" }), send, tables)).statusCode).toBe(404);
  });
  test("bad input names the field", () => {
    const bad = (o: object) => shelterInput({ ...good, ...o });
    expect(bad({ lat: 77.22, lng: 28.68 })).toEqual({ bad: "position" });
    expect(bad({ capacity: 2.5 })).toEqual({ bad: "capacity" });
    expect(bad({ serves: ["dogs"] })).toEqual({ bad: "serves" });
    expect(bad({ caretakerPhone: "999" })).toEqual({ bad: "caretakerPhone" });
    expect(bad({ name: "  " })).toEqual({ bad: "name" });
  });
});

describe("accounts", () => {
  const add = { username: " New.Care ", role: "caretaker", name: "N", phone: "", shelterId: "s2" };
  test("adding returns a password once; it is neither stored nor logged", async () => {
    const spy = vi.spyOn(console, "log");
    const { db, send, accounts } = setup();
    const r = await users(ev("coordinator1", "POST /users", add), send, accounts, tables);
    expect(r.statusCode).toBe(201);
    const { password } = parse(r);
    expect(password).toMatch(/^[a-z]{4}-\d{4}-[a-z]{4}$/);
    expect(db.users["new-sub"]).toEqual({ userId: "new-sub", username: "new.care", role: "caretaker", name: "N", lang: "hi", shelterId: "s2" });
    expect(spy).not.toHaveBeenCalled();
    expect(newPassword()).not.toBe(newPassword());
  });
  test("a failed step removes the account", async () => {
    const { db, send, accounts, log } = setup();
    accounts.addToGroup = async () => Promise.reject(new Error("boom"));
    await expect(users(ev("coordinator1", "POST /users", add), send, accounts, tables)).rejects.toThrow("boom");
    expect(log.at(-1)).toBe("remove:new.care");
    expect(db.users["new-sub"]).toBeUndefined();
  });
  test("a taken username is 409 and the existing account is not removed", async () => {
    const { send, accounts, log } = setup();
    accounts.create = async () => Promise.reject(Object.assign(new Error("x"), { name: "UsernameExistsException" }));
    expect((await users(ev("coordinator1", "POST /users", add), send, accounts, tables)).statusCode).toBe(409);
    expect(log).toEqual([]);
  });
  test("input checks", async () => {
    expect(newUserInput({ ...add, username: "a b" })).toEqual({ bad: "username" });
    expect(newUserInput({ ...add, role: "admin" })).toEqual({ bad: "role" });
    expect(newUserInput({ ...add, shelterId: "" })).toEqual({ bad: "shelterId" });
    expect(personInput({ name: "V", phone: "12" }, "volunteer")).toEqual({ bad: "phone" });
    const { send, accounts } = setup();
    expect((await users(ev("coordinator1", "POST /users", { ...add, shelterId: "nope" }), send, accounts, tables)).statusCode).toBe(400);
  });
  test("switching off blocks the row first, then sign-in; switching on restores the role", async () => {
    const { db, send, accounts, log } = setup();
    const put = (active: boolean) => users(ev("coordinator1", "PUT /users/{userId}", { name: "C", phone: "", shelterId: "s2", active }, { userId: "caretaker1" }), send, accounts, tables);
    expect((await put(false)).statusCode).toBe(200);
    expect(log).toEqual(["row:disabled", "disable:ct1", "signOut:ct1"]);
    expect(db.users.caretaker1).toMatchObject({ role: "disabled", formerRole: "caretaker", shelterId: "s2" });
    expect(db.users.caretaker1).not.toHaveProperty("phone");
    const listed = parse(await users(ev("coordinator1", "GET /users"), send, accounts, tables)).users.find((u: { userId: string }) => u.userId === "caretaker1");
    expect(listed).toMatchObject({ role: "caretaker", active: false });
    await put(true);
    expect(log.slice(3)).toEqual(["enable:ct1", "row:caretaker"]);
    expect(db.users.caretaker1).not.toHaveProperty("formerRole");
  });
  test("own account can't be changed or reset", async () => {
    const { send, accounts, log } = setup();
    for (const r of ["PUT /users/{userId}", "POST /users/{userId}/password"]) expect((await users(ev("coordinator1", r, { name: "K", active: false }, { userId: "coordinator1" }), send, accounts, tables)).statusCode).toBe(409);
    expect(log).toEqual([]);
  });
  test("a reset signs the person out", async () => {
    const { send, accounts, log } = setup();
    expect(parse(await users(ev("coordinator1", "POST /users/{userId}/password", undefined, { userId: "volunteer1" }), send, accounts, tables)).password).toBeTruthy();
    expect(log).toEqual(["password:v1", "signOut:v1"]);
  });
});

describe("night chart", () => {
  const u = (ist: string, freeBeds: number, o = {}) => ({ at: new Date(`2026-12-19T${ist}:00+05:30`).toISOString(), freeBeds, openState: "open" as const, ...o });
  const at = (ist: string) => Date.parse(`2026-12-19T${ist}:00+05:30`);
  test("last count at each half hour; over 3 h old drops out; full adds 0; superseded ignored", () => {
    const a = [u("17:00", 5), u("18:10", 9), u("18:20", 99, { superseded: true })];
    const b = [u("17:30", 4, { openState: "full" })];
    const c = [u("15:30", 7)];
    expect(nightPoints([a, b, c], at("18:00"), at("18:59")).map((p) => [p.freeBeds, p.reporting])).toEqual([[12, 3], [9, 2]]);
    expect(nightPoints([], at("18:00"), at("17:00"))).toEqual([]);
  });
  test("before 6 PM the window is the night just gone, all of it", () => {
    const iso = (n: number) => new Date(n).toISOString();
    const day = chartWindow(new Date("2026-12-19T15:00:00+05:30"));
    expect([day.night, iso(day.start), iso(day.end)]).toEqual(["2026-12-18", "2026-12-18T12:30:00.000Z", "2026-12-19T02:30:00.000Z"]);
    const eve = chartWindow(new Date("2026-12-19T19:00:00+05:30"));
    expect([eve.night, iso(eve.end)]).toEqual(["2026-12-19", "2026-12-19T13:30:00.000Z"]);
    expect(chartWindow(new Date("2026-12-20T02:00:00+05:30")).night).toBe("2026-12-19");
  });
});
