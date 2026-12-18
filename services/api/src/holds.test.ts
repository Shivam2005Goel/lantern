import { describe, expect, test } from "vitest";
import { GetCommand, QueryCommand, ScanCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { arriveHold, cancelHold, createHold, HOLD_MS, myHolds } from "./holds";
import { expireHolds } from "../jobs/expire-holds";
import type { Send } from "./shelters";

const T0 = new Date("2026-12-18T16:00:00.000Z");
const at = (min: number) => new Date(T0.getTime() + min * 60000);
const tables = { shelters: "shelters", holds: "holds", users: "users", bedUpdates: "bedUpdates" };
const users: Record<string, Record<string, unknown>> = {
  vol1: { userId: "vol1", role: "volunteer", name: "V1" },
  vol2: { userId: "vol2", role: "volunteer", name: "V2" },
  care1: { userId: "care1", role: "caretaker", name: "C1", shelterId: "s1" },
  care2: { userId: "care2", role: "caretaker", name: "C2", shelterId: "s2" },
  coord: { userId: "coord", role: "coordinator", name: "K" },
};
const shelter = (id: string, o: Record<string, unknown> = {}) => ({ shelterId: id, name: id, area: id, address: "x", lat: 1, lng: 1, serves: ["men", "family"], capacity: 40, freeBeds: 5, openState: "open", updatedAt: at(-10).toISOString(), caretakerPhone: "+910000000001", ...o });
const cancelledErr = () => Object.assign(new Error("x"), { name: "TransactionCanceledException" });
const condErr = () => Object.assign(new Error("x"), { name: "ConditionalCheckFailedException" });

/** In-memory DynamoDB enforcing the conditions the handlers rely on. `beforeWrite` lets a test slip a competing write in. */
function fakeDb(rows: Record<string, ReturnType<typeof shelter>> = { s1: shelter("s1"), s2: shelter("s2") }) {
  const shelters: Record<string, Record<string, unknown>> = structuredClone(rows);
  const holds: Record<string, Record<string, unknown>> = {};
  const history: Record<string, unknown>[] = [];
  const state = { beforeWrite: null as null | (() => void) };
  const send: Send = async (cmd) => {
    const i = cmd.input as Record<string, any>;
    if (cmd instanceof GetCommand) {
      const src = i.TableName === "users" ? users : i.TableName === "holds" ? holds : shelters;
      const v = src[Object.values(i.Key as Record<string, string>)[0]];
      return { Item: v && structuredClone(v) };
    }
    if (cmd instanceof QueryCommand) {
      const v = i.ExpressionAttributeValues;
      if (i.IndexName === "byShelter") return { Items: Object.values(holds).filter((h) => h.shelterId === v[":s"] && (h.expiresAt as string) > v[":now"]).map((h) => structuredClone(h)) };
      if (i.IndexName === "byVolunteer") return { Items: Object.values(holds).filter((h) => h.volunteerId === v[":v"]).sort((a, b) => (b.expiresAt as string).localeCompare(a.expiresAt as string)).slice(0, i.Limit) };
    }
    if (cmd instanceof TransactWriteCommand) {
      state.beforeWrite?.();
      state.beforeWrite = null;
      const ops = i.TransactItems as Record<string, any>[];
      // Check every condition first (all or nothing), then apply.
      for (const op of ops) {
        if (op.Update?.TableName === "shelters") {
          const s = shelters[op.Update.Key.shelterId];
          const v = op.Update.ExpressionAttributeValues;
          if (op.Update.ConditionExpression.includes("holdSeq")) {
            if (s.updatedAt !== v[":u"] || (v[":seq"] === undefined ? s.holdSeq !== undefined : s.holdSeq !== v[":seq"])) throw cancelledErr();
          } else if (s.updatedAt !== v[":seen"]) throw cancelledErr();
        }
        if (op.Update?.TableName === "holds" && !["active", "expired"].includes(holds[op.Update.Key.holdId]?.status as string)) throw cancelledErr();
        if (op.Put?.TableName === "holds" && holds[op.Put.Item.holdId]) throw cancelledErr();
      }
      for (const op of ops) {
        if (op.Update?.TableName === "shelters") {
          const s = shelters[op.Update.Key.shelterId];
          const v = op.Update.ExpressionAttributeValues;
          if (op.Update.UpdateExpression.includes("holdSeq")) s.holdSeq = ((s.holdSeq as number) ?? 0) + 1;
          else Object.assign(s, { freeBeds: v[":f"], updatedAt: v[":at"], updatedBy: v[":by"] });
        }
        if (op.Update?.TableName === "holds") Object.assign(holds[op.Update.Key.holdId], { status: "arrived", endedAt: op.Update.ExpressionAttributeValues[":at"] });
        if (op.Put?.TableName === "holds") holds[op.Put.Item.holdId] = structuredClone(op.Put.Item);
        if (op.Put?.TableName === "bedUpdates") history.push(op.Put.Item);
      }
      return {};
    }
    if (cmd instanceof UpdateCommand) {
      const h = holds[i.Key.holdId];
      if (!h || h.status !== "active") throw condErr();
      Object.assign(h, { status: i.ExpressionAttributeValues[":c"] ?? i.ExpressionAttributeValues[":expired"], endedAt: i.ExpressionAttributeValues[":at"] ?? i.ExpressionAttributeValues[":e"] });
      return {};
    }
    if (cmd instanceof ScanCommand) {
      return { Items: Object.values(holds).filter((h) => h.status === "active" && (h.expiresAt as string) <= i.ExpressionAttributeValues[":now"]).map((h) => structuredClone(h)) };
    }
    throw new Error("unexpected command");
  };
  return { send, shelters, holds, history, state };
}

let ids = 0;
const ev = (sub: string, group: string, body?: unknown, holdId?: string) => ({
  requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": `[${group}]` }, scopes: [] } } } as never,
  pathParameters: holdId ? { holdId } : {},
  body: body === undefined ? undefined : JSON.stringify(body),
  isBase64Encoded: false,
});
const ctx = (db: ReturnType<typeof fakeDb>, now = T0) => ({ send: db.send, now, tables, newId: () => `h${++ids}` });
const res = async (p: Promise<{ statusCode: number; body: string }>) => {
  const r = await p;
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const hold = (db: ReturnType<typeof fakeDb>, who = "vol1", body: unknown = { shelterId: "s1", beds: 2, groupType: "men" }, now = T0) => res(createHold(ev(who, users[who].role as string, body), ctx(db, now)));

describe("POST /holds", () => {
  test("holds beds for 30 minutes and lowers the available count", async () => {
    const db = fakeDb();
    const r = await hold(db);
    expect(r.status).toBe(201);
    expect(r.body.hold).toMatchObject({ beds: 2, groupType: "men", status: "active", expiresAt: new Date(T0.getTime() + HOLD_MS).toISOString() });
    expect(r.body.hold.volunteerId).toBeUndefined();
    expect(r.body.shelter).toMatchObject({ availableBeds: 3, heldBeds: 2, lastFreeBeds: 5 });
    expect(db.shelters.s1.freeBeds).toBe(5); // a hold never changes the caretaker's count
  });

  test("refuses bad input, wrong roles and unavailable shelters", async () => {
    const db = fakeDb({ s1: shelter("s1"), stale: shelter("stale", { updatedAt: at(-181).toISOString() }), closed: shelter("closed", { openState: "closed" }), women: shelter("women", { serves: ["women"] }) });
    expect((await hold(db, "vol1", { shelterId: "s1", beds: 0, groupType: "men" })).status).toBe(400);
    expect((await hold(db, "vol1", { shelterId: "s1", beds: 11, groupType: "men" })).status).toBe(400);
    expect((await hold(db, "vol1", { shelterId: "s1", beds: 1, groupType: "kids" })).status).toBe(400);
    expect((await hold(db, "care1", { shelterId: "s1", beds: 1, groupType: "men" })).status).toBe(403);
    expect((await hold(db, "vol1", { shelterId: "nope", beds: 1, groupType: "men" })).status).toBe(404);
    expect((await hold(db, "vol1", { shelterId: "stale", beds: 1, groupType: "men" })).body).toMatchObject({ error: "not_available", reason: "stale" });
    expect((await hold(db, "vol1", { shelterId: "closed", beds: 1, groupType: "men" })).body).toMatchObject({ error: "not_available", reason: "closed" });
    expect((await hold(db, "vol1", { shelterId: "women", beds: 1, groupType: "men" })).body).toMatchObject({ error: "not_available", reason: "group" });
    expect((await hold(db, "vol1", { shelterId: "s1", beds: 6, groupType: "men" })).body).toMatchObject({ error: "not_available" });
    expect(Object.keys(db.holds)).toHaveLength(0);
  });

  test("one active hold per volunteer; a new one is allowed once it ends", async () => {
    const db = fakeDb();
    await hold(db);
    expect((await hold(db, "vol1", { shelterId: "s2", beds: 1, groupType: "men" })).body.error).toBe("one_hold");
    expect((await hold(db, "vol1", { shelterId: "s2", beds: 1, groupType: "men" }, at(31))).status).toBe(201);
  });

  test("no double-booking: a competing hold between read and write is caught and rechecked", async () => {
    const db = fakeDb({ s1: shelter("s1", { freeBeds: 2 }) });
    // vol2 takes both beds in between vol1's check and vol1's write.
    db.state.beforeWrite = () => {
      db.holds.other = { holdId: "other", shelterId: "s1", beds: 2, groupType: "men", volunteerId: "vol2", status: "active", createdAt: T0.toISOString(), expiresAt: at(30).toISOString() };
      db.shelters.s1.holdSeq = 1;
    };
    const r = await hold(db);
    expect(r.body).toMatchObject({ error: "not_available", reason: "full" });
    expect(Object.keys(db.holds)).toEqual(["other"]);
  });

  test("a caretaker update between read and write also forces a recheck", async () => {
    const db = fakeDb();
    db.state.beforeWrite = () => Object.assign(db.shelters.s1, { freeBeds: 1, updatedAt: at(-1).toISOString() });
    expect((await hold(db)).body).toMatchObject({ error: "not_available" });
  });

  test("an expired hold stops counting at once", async () => {
    const db = fakeDb({ s1: shelter("s1", { freeBeds: 2 }) });
    await hold(db);
    expect((await hold(db, "vol2", { shelterId: "s1", beds: 2, groupType: "men" }, at(29))).status).toBe(409);
    expect((await hold(db, "vol2", { shelterId: "s1", beds: 2, groupType: "men" }, at(30))).status).toBe(201);
  });
});

describe("cancel, arrive, mine", () => {
  test("only the volunteer who made it (or a coordinator) can cancel; cancelling frees the beds", async () => {
    const db = fakeDb();
    const id = (await hold(db)).body.hold.holdId;
    expect((await res(cancelHold(ev("vol2", "volunteer", undefined, id), ctx(db)))).status).toBe(403);
    expect((await res(cancelHold(ev("vol1", "volunteer", undefined, "missing"), ctx(db)))).status).toBe(403);
    expect((await res(cancelHold(ev("vol1", "volunteer", undefined, id), ctx(db)))).body.hold.status).toBe("cancelled");
    expect((await res(cancelHold(ev("vol1", "volunteer", undefined, id), ctx(db)))).status).toBe(409);
    expect((await hold(db, "vol2", { shelterId: "s1", beds: 5, groupType: "men" })).status).toBe(201);
  });

  test("arrival: own caretaker only; ends the hold and lowers freeBeds with no jump in available", async () => {
    const db = fakeDb();
    const id = (await hold(db, "vol1", { shelterId: "s1", beds: 3, groupType: "family" })).body.hold.holdId;
    expect((await res(arriveHold(ev("care2", "caretaker", undefined, id), ctx(db)))).status).toBe(403);
    expect((await res(arriveHold(ev("vol1", "volunteer", undefined, id), ctx(db)))).status).toBe(403);
    const r = await res(arriveHold(ev("care1", "caretaker", undefined, id), ctx(db, at(5))));
    expect(r.status).toBe(200);
    expect(r.body.hold.status).toBe("arrived");
    expect(r.body.shelter).toMatchObject({ lastFreeBeds: 2, heldBeds: 0, availableBeds: 2 }); // was 5 free − 3 held = 2
    expect(db.history.at(-1)).toMatchObject({ source: "arrival", freeBeds: 2, holdId: id, byRole: "caretaker" });
    expect((await res(arriveHold(ev("care1", "caretaker", undefined, id), ctx(db)))).status).toBe(409);
  });

  test("arrival after expiry still lowers the count, never below 0", async () => {
    const db = fakeDb({ s1: shelter("s1", { freeBeds: 2 }) });
    const id = (await hold(db)).body.hold.holdId;
    db.shelters.s1.freeBeds = 1;
    const r = await res(arriveHold(ev("coord", "coordinator", undefined, id), ctx(db, at(45))));
    expect(r.status).toBe(200);
    expect(r.body.shelter.lastFreeBeds).toBe(0);
  });

  test("mine shows the active hold, then the ended one", async () => {
    const db = fakeDb();
    const id = (await hold(db)).body.hold.holdId;
    const m = async (now: Date) => (await res(myHolds(ev("vol1", "volunteer"), ctx(db, now)))).body;
    expect((await m(T0)).active.holdId).toBe(id);
    const later = await m(at(31));
    expect(later.active).toBeNull();
    expect(later.last).toMatchObject({ holdId: id, status: "expired" });
    expect((await res(myHolds(ev("care1", "caretaker"), ctx(db)))).status).toBe(403);
  });
});

test("expiry job marks only active holds past their time", async () => {
  const db = fakeDb();
  const a = (await hold(db)).body.hold.holdId;
  const b = (await hold(db, "vol2", { shelterId: "s2", beds: 1, groupType: "men" }, at(10))).body.hold.holdId;
  expect(await expireHolds(db.send, at(20), "holds")).toBe(0);
  expect(await expireHolds(db.send, at(31), "holds")).toBe(1);
  expect(db.holds[a].status).toBe("expired");
  expect(db.holds[b].status).toBe("active");
});
