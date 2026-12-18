import { expect, test } from "vitest";
import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { Tables } from "./beds";
import { shelterUpdates } from "./updates";
import type { Send } from "./shelters";

const now = new Date("2026-12-18T16:00:00.000Z");
const tables: Tables = { shelters: "shelters", holds: "holds", users: "users", bedUpdates: "bedUpdates" };
const users: Record<string, Record<string, unknown>> = {
  care1: { userId: "care1", role: "caretaker", name: "C", shelterId: "demo-01" },
  coord: { userId: "coord", role: "coordinator", name: "K" },
};
const shelter = { shelterId: "demo-01", name: "Demo", area: "A", address: "x", lat: 1, lng: 1, serves: ["men"], capacity: 40, freeBeds: 3, openState: "open", updatedAt: "2026-12-18T15:50:00.000Z", caretakerPhone: "+910000000001", demo: true };

const queries: QueryCommand[] = [];
const send: Send = async (cmd) => {
  if (cmd instanceof GetCommand) {
    const key = cmd.input.Key as Record<string, string>;
    return { Item: cmd.input.TableName === "users" ? users[key.userId] : key.shelterId === "demo-01" ? shelter : undefined };
  }
  const q = cmd as QueryCommand;
  if (q.input.TableName === "holds") return { Items: [] };
  queries.push(q);
  return {
    Items: [
      { shelterId: "demo-01", at: "2026-12-18T15:50:00.000Z", freeBeds: 3, openState: "open", byUserId: "care1", byRole: "caretaker" },
      { shelterId: "demo-01", at: "2026-12-18T15:10:00.000Z", freeBeds: 9, openState: "open", byUserId: "coord", byRole: "coordinator", superseded: true, source: "caretaker" },
    ],
  };
};
const event = (sub: string, groups: string, shelterId: string) => ({
  requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": groups }, scopes: [] } } } as never,
  pathParameters: { shelterId },
});

test("own caretaker gets the shelter and its last 10 updates, newest first", async () => {
  const res = await shelterUpdates(event("care1", "[caretaker]", "demo-01"), send, now, tables);
  expect(res.statusCode).toBe(200);
  const body = JSON.parse(res.body);
  expect(body.shelter).toMatchObject({ shelterId: "demo-01", status: "few_left", ageMinutes: 10 });
  expect(body.updates).toEqual([
    { at: "2026-12-18T15:50:00.000Z", freeBeds: 3, openState: "open", byRole: "caretaker", byMe: true, superseded: false, source: "caretaker" },
    { at: "2026-12-18T15:10:00.000Z", freeBeds: 9, openState: "open", byRole: "coordinator", byMe: false, superseded: true, source: "caretaker" },
  ]);
  expect(queries.at(-1)!.input).toMatchObject({ TableName: "bedUpdates", ScanIndexForward: false, Limit: 10 });
});

test("another shelter's caretaker gets 403; coordinator 200; unknown shelter 404", async () => {
  expect((await shelterUpdates(event("care1", "[caretaker]", "demo-02"), send, now, tables)).statusCode).toBe(403);
  expect((await shelterUpdates(event("coord", "[coordinator]", "demo-01"), send, now, tables)).statusCode).toBe(200);
  expect((await shelterUpdates(event("coord", "[coordinator]", "demo-99"), send, now, tables)).statusCode).toBe(404);
});
