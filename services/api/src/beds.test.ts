import { describe, expect, test } from "vitest";
import { GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { updateBeds, updateTime, type Tables } from "./beds";
import type { Send } from "./shelters";

const now = new Date("2026-12-18T16:00:00.000Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const tables: Tables = { shelters: "shelters", holds: "holds", users: "users", bedUpdates: "bedUpdates" };
const users: Record<string, object> = {
  care1: { userId: "care1", role: "caretaker", name: "C", shelterId: "demo-01" },
  vol1: { userId: "vol1", role: "volunteer", name: "V" },
  coord: { userId: "coord", role: "coordinator", name: "K" },
};
const shelterRow = (id: string) => ({ shelterId: id, name: "Demo", area: id, address: "x", lat: 1, lng: 1, serves: ["men"], capacity: 40, freeBeds: 3, openState: "open", updatedAt: minsAgo(60), caretakerPhone: "+910000000001", demo: true });

/** In-memory DynamoDB that enforces the same conditions the handler relies on. */
function fakeDb() {
  const shelters: Record<string, Record<string, unknown>> = { "demo-01": shelterRow("demo-01"), "demo-02": shelterRow("demo-02") };
  const history = new Map<string, Record<string, unknown>>();
  const cancelled = () => Object.assign(new Error("cancelled"), { name: "TransactionCanceledException" });
  const send: Send = async (cmd) => {
    if (cmd instanceof GetCommand) {
      const key = cmd.input.Key as Record<string, string>;
      return { Item: cmd.input.TableName === "users" ? (users[key.userId] as Record<string, unknown>) : shelters[key.shelterId] && { ...shelters[key.shelterId] } };
    }
    if (cmd instanceof QueryCommand) return { Items: [] };
    if (cmd instanceof TransactWriteCommand) {
      const [u, p] = cmd.input.TransactItems!;
      const id = (u.Update!.Key as Record<string, string>).shelterId;
      const v = u.Update!.ExpressionAttributeValues!;
      const item = p.Put!.Item as Record<string, unknown>;
      const hkey = `${item.shelterId}|${item.at}`;
      if (!shelters[id] || !((shelters[id].updatedAt as string) < (v[":at"] as string)) || history.has(hkey)) throw cancelled();
      Object.assign(shelters[id], { freeBeds: v[":f"], openState: v[":o"], updatedAt: v[":at"], updatedBy: v[":by"] });
      history.set(hkey, item);
      return {};
    }
    if (cmd instanceof PutCommand) {
      const item = cmd.input.Item as Record<string, unknown>;
      const hkey = `${item.shelterId}|${item.at}`;
      if (history.has(hkey)) throw Object.assign(new Error("exists"), { name: "ConditionalCheckFailedException" });
      history.set(hkey, item);
      return {};
    }
    throw new Error("unexpected command");
  };
  return { send, shelters, history };
}

const event = (sub: string, groups: string, shelterId: string, body: unknown) => ({
  requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": groups }, scopes: [] } } } as never,
  pathParameters: { shelterId },
  body: typeof body === "string" ? body : JSON.stringify(body),
  isBase64Encoded: false,
});
const ok = { freeBeds: 7, openState: "open" };
const put = (db: ReturnType<typeof fakeDb>, body: unknown, who: [string, string] = ["care1", "[caretaker]"], id = "demo-01") =>
  updateBeds(event(who[0], who[1], id, body), db.send, now, tables).then((r) => ({ status: r.statusCode, body: JSON.parse(r.body) }));

describe("PUT /shelters/{id}/beds: auth and validation (spec 02)", () => {
  test("caretaker updates own shelter: shelter and history written together", async () => {
    const db = fakeDb();
    const res = await put(db, ok);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applied: true, shelter: { shelterId: "demo-01", status: "beds_free", availableBeds: 7, ageMinutes: 0 } });
    expect(db.shelters["demo-01"]).toMatchObject({ freeBeds: 7, updatedAt: now.toISOString(), updatedBy: "care1" });
    expect([...db.history.values()]).toEqual([expect.objectContaining({ shelterId: "demo-01", freeBeds: 7, byUserId: "care1", byRole: "caretaker", at: now.toISOString() })]);
  });

  test("403 for another shelter, a volunteer, a role mismatch or an unknown user; nothing written", async () => {
    for (const [who, id] of [[["care1", "[caretaker]"], "demo-02"], [["vol1", "[volunteer]"], "demo-01"], [["care1", "[coordinator]"], "demo-02"], [["ghost", "[coordinator]"], "demo-01"]] as const) {
      const db = fakeDb();
      expect((await put(db, ok, [...who], id)).status).toBe(403);
      expect(db.history.size).toBe(0);
    }
  });

  test("coordinator can update any shelter", async () => {
    expect((await put(fakeDb(), ok, ["coord", "[coordinator]"], "demo-02")).status).toBe(200);
  });

  test("400 for bad bodies, 404 for an unknown shelter", async () => {
    for (const body of [{ freeBeds: -1, openState: "open" }, { freeBeds: 2.5, openState: "open" }, { freeBeds: 41, openState: "open" }, { freeBeds: 3, openState: "maybe" }, { freeBeds: "3", openState: "open" }, "not json", { ...ok, tappedAt: "yesterday-ish" }, { ...ok, tappedAt: minsAgo(24 * 60 + 1) }]) {
      const db = fakeDb();
      expect((await put(db, body, ["coord", "[coordinator]"])).status).toBe(400);
      expect(db.history.size).toBe(0);
    }
    expect((await put(fakeDb(), ok, ["coord", "[coordinator]"], "demo-99")).status).toBe(404);
  });
});

describe("offline updates (spec 03)", () => {
  test("a queued update uses its tap time", async () => {
    const db = fakeDb();
    const res = await put(db, { ...ok, tappedAt: minsAgo(20), clientUpdateId: "q1" });
    expect(res.body).toMatchObject({ applied: true, shelter: { ageMinutes: 20 } });
    expect([...db.history.values()][0]).toMatchObject({ at: minsAgo(20), clientUpdateId: "q1" });
  });

  test("a tap time in the future is capped at server time", () => {
    expect(updateTime(new Date(now.getTime() + 3600_000).toISOString(), now)).toBe(now.toISOString());
    expect(updateTime(undefined, now)).toBe(now.toISOString());
    expect(updateTime(minsAgo(24 * 60), now)).toBe(minsAgo(24 * 60));
    expect(updateTime(minsAgo(24 * 60 + 1), now)).toBeNull();
    expect(updateTime(12345, now)).toBeNull();
  });

  test("an update older than the shelter's is kept as superseded and changes nothing", async () => {
    const db = fakeDb(); // shelter updated 60 min ago
    const res = await put(db, { freeBeds: 1, openState: "open", tappedAt: minsAgo(90) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applied: false, shelter: { lastFreeBeds: 3, ageMinutes: 60 } });
    expect(db.shelters["demo-01"].freeBeds).toBe(3);
    expect([...db.history.values()]).toEqual([expect.objectContaining({ at: minsAgo(90), freeBeds: 1, superseded: true })]);
  });

  test("retrying an update that already got through changes nothing and adds no history row", async () => {
    const db = fakeDb();
    const body = { ...ok, tappedAt: minsAgo(5), clientUpdateId: "q2" };
    expect((await put(db, body)).body.applied).toBe(true);
    const retry = await put(db, body);
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ applied: false, shelter: { lastFreeBeds: 7 } });
    expect(db.history.size).toBe(1);
  });

  test("a newer update is applied after an older one", async () => {
    const db = fakeDb();
    await put(db, { freeBeds: 5, openState: "open", tappedAt: minsAgo(10) });
    const res = await put(db, { freeBeds: 4, openState: "full", tappedAt: minsAgo(2) });
    expect(res.body).toMatchObject({ applied: true, shelter: { status: "full", availableBeds: 0, lastFreeBeds: 4 } });
  });
});
