import { expect, test } from "vitest";
import { GetCommand, QueryCommand, ScanCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { checkNetwork } from "./check-network";
import { listAlerts } from "../src/alerts";
import type { Send } from "../src/shelters";

const now = new Date("2026-12-18T17:00:00.000Z"); // 10:30 PM IST, night 2026-12-18
const ago = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const row = (id: string, lat: number, o: Record<string, unknown> = {}) => ({ shelterId: id, name: id, area: id, address: "x", lat, lng: 77.2283, serves: ["men"], capacity: 40, freeBeds: 0, openState: "open", updatedAt: ago(20), caretakerPhone: "+910000000001", ...o });

function fakeDb(shelters: Record<string, unknown>[]) {
  const alerts = new Map<string, Record<string, unknown>>();
  const send: Send = async (cmd) => {
    const i = cmd.input as Record<string, any>;
    if (cmd instanceof ScanCommand) return { Items: structuredClone(shelters) as Record<string, unknown>[] };
    if (cmd instanceof QueryCommand && i.TableName === "holds") return { Items: [] };
    if (cmd instanceof QueryCommand && i.TableName === "alerts") {
      const n = i.ExpressionAttributeValues[":n"];
      let items = [...alerts.values()].filter((a) => a.night === n);
      if (i.ExpressionAttributeValues[":d"]) items = items.filter((a) => (a.sk as string).startsWith("dedupe#"));
      if (i.ExpressionAttributeValues[":a"]) items = items.filter((a) => (a.sk as string) < "a");
      items.sort((a, b) => (a.sk as string).localeCompare(b.sk as string));
      if (i.ScanIndexForward === false) items.reverse();
      return { Items: items };
    }
    if (cmd instanceof GetCommand) return { Item: { userId: i.Key.userId, role: i.Key.userId.startsWith("coord") ? "coordinator" : "volunteer" } };
    if (cmd instanceof TransactWriteCommand) {
      const puts = (i.TransactItems as { Put: { Item: Record<string, unknown>; ConditionExpression?: string } }[]).map((t) => t.Put);
      if (puts.some((p) => p.ConditionExpression && alerts.has(`${p.Item.night}|${p.Item.sk}`))) throw Object.assign(new Error("x"), { name: "TransactionCanceledException" });
      for (const p of puts) alerts.set(`${p.Item.night}|${p.Item.sk}`, p.Item);
      return {};
    }
    throw new Error("unexpected " + cmd.constructor.name);
  };
  return { send, alerts };
}

function ctx(db: ReturnType<typeof fakeDb>, at = now, fail = false) {
  const emails: { subject: string; message: string }[] = [];
  return {
    emails,
    c: {
      send: db.send,
      publish: async (subject: string, message: string) => {
        if (fail) throw Object.assign(new Error("down"), { name: "InternalError" });
        emails.push({ subject, message });
        return `m${emails.length}`;
      },
      now: at,
      tables: { shelters: "shelters", holds: "holds", alerts: "alerts" },
      radiusKm: 2,
      min: 3,
    },
  };
}

// Three full shelters together, two stale ones elsewhere, one with beds far away.
const network = [
  row("a", 28.6675), row("b", 28.6705), row("c", 28.6645),
  row("s1", 28.5, { updatedAt: ago(190), freeBeds: 4 }), row("s2", 28.52, { updatedAt: ago(300), freeBeds: 2 }),
  row("ok", 28.4, { freeBeds: 9 }),
];

test("one stale alert for several shelters and one cluster alert; each emailed once", async () => {
  const db = fakeDb(network);
  const { c, emails } = ctx(db);
  const r = await checkNetwork(c);
  expect(r.alerts.map((a) => a.type).sort()).toEqual(["full_cluster", "stale"]);
  expect(r.alerts.find((a) => a.type === "stale")!.shelterIds).toEqual(["s2", "s1"]);
  expect(emails).toHaveLength(2);
  expect(emails.map((e) => e.subject).sort()).toEqual(["Lantern: 2 shelters not updated in 3 h", "Lantern: a area full (3 shelters)"]);
  expect(emails[0].message).toContain("not an official system");
});

test("a second run with the same state stores and sends nothing", async () => {
  const db = fakeDb(network);
  await checkNetwork(ctx(db).c);
  const size = db.alerts.size;
  const again = ctx(db, new Date(now.getTime() + 30 * 60000));
  expect((await checkNetwork(again.c)).alerts).toEqual([]);
  expect(again.emails).toEqual([]);
  expect(db.alerts.size).toBe(size);
});

test("a new stale shelter later gets its own alert; a shelter that updates and goes stale again is new", async () => {
  const db = fakeDb(network);
  await checkNetwork(ctx(db).c);
  network[0] = row("a", 28.6675, { updatedAt: ago(185) }); // a now stale too (and the cluster breaks)
  const r = await checkNetwork(ctx(db, new Date(now.getTime() + 60000)).c);
  network[0] = row("a", 28.6675);
  expect(r.alerts.map((a) => [a.type, a.shelterIds])).toEqual([["stale", ["a"]]]);
});

test("a failed email keeps the alert in the feed and isn't retried", async () => {
  const db = fakeDb(network);
  const r = await checkNetwork(ctx(db, now, true).c);
  expect(r.alerts.every((a) => a.emailError === "InternalError")).toBe(true);
  const retry = ctx(db, new Date(now.getTime() + 30 * 60000));
  await checkNetwork(retry.c);
  expect(retry.emails).toEqual([]);
  const feed = JSON.parse((await listAlerts(ev("coord1"), db.send, now, { users: "users", alerts: "alerts" })).body);
  expect(feed.alerts).toHaveLength(2);
});

const ev = (sub: string, night?: string) => ({
  requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": sub.startsWith("coord") ? "[coordinator]" : "[volunteer]" }, scopes: [] } } } as never,
  queryStringParameters: night ? { night } : undefined,
});

test("feed: coordinators only, newest first, markers never shown, night chosen or tonight", async () => {
  const db = fakeDb(network);
  await checkNetwork(ctx(db).c);
  await checkNetwork(ctx(fakeDb([]), now).c);
  const tables = { users: "users", alerts: "alerts" };
  expect((await listAlerts(ev("vol1"), db.send, now, tables)).statusCode).toBe(403);
  const body = JSON.parse((await listAlerts(ev("coord1"), db.send, now, tables)).body);
  expect(body.night).toBe("2026-12-18");
  expect(body.alerts).toHaveLength(2);
  expect(body.alerts.every((a: { alertId?: string }) => a.alertId)).toBe(true);
  expect(JSON.parse((await listAlerts(ev("coord1", "2026-12-17"), db.send, now, tables)).body).alerts).toEqual([]);
  expect((await listAlerts(ev("coord1", "nope"), db.send, now, tables)).statusCode).toBe(400);
});
