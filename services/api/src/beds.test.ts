import { describe, expect, test } from "vitest";
import { GetCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { updateBeds, type Tables } from "./beds";
import type { Send } from "./shelters";

const now = new Date("2026-12-18T16:00:00.000Z");
const tables: Tables = { shelters: "shelters", holds: "holds", users: "users", bedUpdates: "bedUpdates" };
const users: Record<string, object> = {
  care1: { userId: "care1", role: "caretaker", name: "C", shelterId: "demo-01" },
  vol1: { userId: "vol1", role: "volunteer", name: "V" },
  coord: { userId: "coord", role: "coordinator", name: "K" },
};
const shelters: Record<string, object> = {
  "demo-01": { shelterId: "demo-01", name: "Demo", area: "A", address: "x", lat: 1, lng: 1, serves: ["men"], capacity: 40, freeBeds: 3, openState: "open", updatedAt: "2026-12-18T10:00:00.000Z", caretakerPhone: "+910000000001", demo: true },
  "demo-02": { shelterId: "demo-02", name: "Demo", area: "B", address: "x", lat: 1, lng: 1, serves: ["men"], capacity: 40, freeBeds: 3, openState: "open", updatedAt: "2026-12-18T10:00:00.000Z", caretakerPhone: "+910000000002", demo: true },
};

function fakeDb() {
  const writes: TransactWriteCommand[] = [];
  const send: Send = async (cmd) => {
    if (cmd instanceof GetCommand) {
      const key = cmd.input.Key as Record<string, string>;
      return { Item: (cmd.input.TableName === "users" ? users[key.userId] : shelters[key.shelterId]) as Record<string, unknown> | undefined };
    }
    if (cmd instanceof QueryCommand) return { Items: [] };
    if (cmd instanceof TransactWriteCommand) writes.push(cmd);
    return {};
  };
  return { send, writes };
}

const event = (sub: string, groups: string, shelterId: string, body: unknown) => ({
  requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": groups }, scopes: [] } } } as never,
  pathParameters: { shelterId },
  body: typeof body === "string" ? body : JSON.stringify(body),
  isBase64Encoded: false,
});
const ok = { freeBeds: 7, openState: "open" };

describe("PUT /shelters/{id}/beds", () => {
  test("caretaker updates own shelter: shelter and history written together", async () => {
    const db = fakeDb();
    const res = await updateBeds(event("care1", "[caretaker]", "demo-01", ok), db.send, now, tables);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ shelterId: "demo-01", status: "beds_free", availableBeds: 7, ageMinutes: 0 });
    expect(db.writes).toHaveLength(1);
    const items = db.writes[0].input.TransactItems!;
    expect(items[0].Update).toMatchObject({ TableName: "shelters", Key: { shelterId: "demo-01" } });
    expect(items[1].Put).toMatchObject({ TableName: "bedUpdates", Item: { shelterId: "demo-01", freeBeds: 7, byUserId: "care1", byRole: "caretaker", at: now.toISOString() } });
  });

  test("403 for another shelter, a volunteer, a role mismatch or an unknown user; nothing written", async () => {
    for (const e of [
      event("care1", "[caretaker]", "demo-02", ok),
      event("vol1", "[volunteer]", "demo-01", ok),
      event("care1", "[coordinator]", "demo-02", ok),
      event("ghost", "[coordinator]", "demo-01", ok),
    ]) {
      const db = fakeDb();
      expect((await updateBeds(e, db.send, now, tables)).statusCode).toBe(403);
      expect(db.writes).toHaveLength(0);
    }
  });

  test("coordinator can update any shelter", async () => {
    expect((await updateBeds(event("coord", "[coordinator]", "demo-02", ok), fakeDb().send, now, tables)).statusCode).toBe(200);
  });

  test("400 for bad bodies, 404 for an unknown shelter", async () => {
    for (const body of [{ freeBeds: -1, openState: "open" }, { freeBeds: 2.5, openState: "open" }, { freeBeds: 41, openState: "open" }, { freeBeds: 3, openState: "maybe" }, { freeBeds: "3", openState: "open" }, "not json"]) {
      const db = fakeDb();
      expect((await updateBeds(event("coord", "[coordinator]", "demo-01", body), db.send, now, tables)).statusCode).toBe(400);
      expect(db.writes).toHaveLength(0);
    }
    expect((await updateBeds(event("coord", "[coordinator]", "demo-99", ok), fakeDb().send, now, tables)).statusCode).toBe(404);
  });
});
