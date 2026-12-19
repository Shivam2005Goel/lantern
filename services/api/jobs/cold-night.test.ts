import { describe, expect, test } from "vitest";
import { GetCommand, PutCommand, ScanCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { coldNight, type ColdCtx } from "./cold-night";
import { tonight } from "../src/tonight";
import { listHotspots } from "../src/hotspots";
import type { Send } from "../src/shelters";

const at = (iso: string) => new Date(iso);
const SIX_PM = at("2026-12-19T12:30:00Z"); // 18:00 IST
const SIX_THIRTY = at("2026-12-19T13:00:00Z");

function forecast(low: number) {
  const time: string[] = [];
  const temperature_2m: number[] = [];
  for (let i = 0; i < 48; i++) {
    time.push(new Date(Date.UTC(2026, 11, 19, i)).toISOString().slice(0, 16));
    temperature_2m.push(i === 30 ? low : 14); // 20 Dec 06:00
  }
  return { hourly: { time, temperature_2m } };
}

function fakeDb() {
  const items = new Map<string, Record<string, unknown>>();
  const k = (i: Record<string, unknown>) => `${i.night}|${i.sk}`;
  const send: Send = async (cmd) => {
    const i = cmd.input as Record<string, any>;
    if (cmd instanceof GetCommand) return { Item: items.get(k(i.Key)) };
    if (cmd instanceof PutCommand) return items.set(k(i.Item), i.Item), {};
    if (cmd instanceof TransactWriteCommand) {
      const puts = i.TransactItems.map((t: any) => t.Put);
      if (puts.some((p: any) => p.ConditionExpression && items.has(k(p.Item)))) throw Object.assign(new Error("x"), { name: "TransactionCanceledException" });
      for (const p of puts) items.set(k(p.Item), p.Item);
      return {};
    }
    throw new Error("unexpected");
  };
  return { send, items };
}

function ctx(db: ReturnType<typeof fakeDb>, o: Partial<ColdCtx> & { low?: number | "fail" } = {}) {
  const emails: { topic: string; subject: string; message: string }[] = [];
  const low = o.low ?? 6.4;
  const c: ColdCtx = {
    send: db.send,
    fetchForecast: async () => {
      if (low === "fail") throw new Error("open-meteo 503");
      return forecast(low);
    },
    publish: async (topic, subject, message) => (emails.push({ topic, subject, message }), `m${emails.length}`),
    now: SIX_PM,
    alertsTable: "alerts",
    topics: { coordinators: "coord-topic", volunteers: "vol-topic" },
    thresholdC: 7,
    test: false,
    ...o,
  };
  return { c, emails };
}
const alerts = (db: ReturnType<typeof fakeDb>) => [...db.items.values()].filter((i) => /^\d/.test(i.sk as string));

describe("cold-night job", () => {
  test("a warm night stores the forecast, no alert, no email", async () => {
    const db = fakeDb();
    const { c, emails } = ctx(db, { low: 11.5 });
    expect(await coldNight(c)).toMatchObject({ minTempC: 11.5, cold: false });
    expect(db.items.get("2026-12-19|forecast")).toMatchObject({ minTempC: 11.5, cold: false, test: false, minAt: "2026-12-20T06:00" });
    expect(alerts(db)).toEqual([]);
    expect(emails).toEqual([]);
  });

  test("a cold night alerts once and emails volunteers and coordinators; the 18:30 run does nothing", async () => {
    const db = fakeDb();
    const { c, emails } = ctx(db);
    const r = await coldNight(c);
    expect(r).toMatchObject({ cold: true, sent: { coordinators: "m1", volunteers: "m2" } });
    expect(emails.map((e) => e.topic)).toEqual(["coord-topic", "vol-topic"]);
    expect(emails[0].subject).toBe("Lantern: cold night, low 6.4 C");
    expect(emails[0].message).toContain("call 112");
    expect(/^[\x20-\x7E\n]*$/.test(emails[0].message)).toBe(true);
    expect(alerts(db)[0]).toMatchObject({ type: "cold_night" });
    expect(alerts(db)[0].message).toBe("Cold night: Delhi forecast low 6.4 °C around 6 AM (threshold 7 °C). More people sleeping outside will be at risk. Patrol routes are ready in the app.");
    const later = ctx(db, { now: SIX_THIRTY });
    expect(await coldNight(later.c)).toMatchObject({ skipped: true });
    expect(later.emails).toEqual([]);
  });

  test("a test threshold is labelled, alerts once, and a later real run replaces it", async () => {
    const db = fakeDb();
    const t = ctx(db, { low: 11.5, thresholdC: 30, test: true, now: at("2026-12-19T19:00:00Z") });
    expect(await coldNight(t.c)).toMatchObject({ cold: true, test: true });
    expect(t.emails[0].subject).toBe("Lantern: cold night, low 11.5 C (TEST)");
    expect(alerts(db)[0].message).toContain("(test threshold 30 °C)");
    const again = ctx(db, { low: 11.5, thresholdC: 30, test: true, now: at("2026-12-19T19:05:00Z") });
    expect(await coldNight(again.c)).toMatchObject({ repeat: true });
    expect(again.emails).toEqual([]);
    const real = ctx(db, { low: 11.5, now: at("2026-12-19T19:10:00Z") });
    await coldNight(real.c);
    expect(db.items.get("2026-12-19|forecast")).toMatchObject({ cold: false, test: false, thresholdC: 7 });
  });

  test("no forecast: 18:00 waits for 18:30; 18:30 tells the coordinator once, never guesses", async () => {
    const db = fakeDb();
    expect(await coldNight(ctx(db, { low: "fail" }).c)).toMatchObject({ retryAt: "18:30" });
    expect(db.items.size).toBe(0);
    const last = ctx(db, { low: "fail", now: SIX_THIRTY });
    await coldNight(last.c);
    expect(alerts(db)[0]).toMatchObject({ type: "forecast_unavailable" });
    expect(last.emails.map((e) => e.topic)).toEqual(["coord-topic"]);
    expect(db.items.has("2026-12-19|forecast")).toBe(false);
    const again = ctx(db, { low: "fail", now: at("2026-12-19T13:30:00Z") });
    await coldNight(again.c);
    expect(again.emails).toEqual([]);
  });
});

test("GET /tonight: the stored forecast, or null", async () => {
  const db = fakeDb();
  expect(JSON.parse((await tonight(db.send, SIX_PM, "alerts")).body)).toEqual({ night: "2026-12-19", forecast: null });
  await coldNight(ctx(db).c);
  expect(JSON.parse((await tonight(db.send, SIX_THIRTY, "alerts")).body).forecast).toEqual({ minTempC: 6.4, minAt: "2026-12-20T06:00", thresholdC: 7, cold: true, test: false });
});

test("GET /hotspots: volunteers and coordinators; active only; name and position only", async () => {
  const send: Send = async (cmd) => {
    const i = cmd.input as Record<string, any>;
    if (cmd instanceof GetCommand) return { Item: { userId: i.Key.userId, role: i.Key.userId } };
    if (cmd instanceof ScanCommand) return { Items: [{ hotspotId: "h1", name: "Station", lat: 1, lng: 2, active: true, demo: true, note: "x" }, { hotspotId: "h2", name: "Old", lat: 1, lng: 2, active: false }] };
    throw new Error("unexpected");
  };
  const ev = (role: string) => ({ requestContext: { authorizer: { jwt: { claims: { sub: role, "cognito:groups": `[${role}]` }, scopes: [] } } } as never });
  const tables = { users: "users", hotspots: "hotspots" };
  expect((await listHotspots(ev("caretaker"), send, tables)).statusCode).toBe(403);
  expect(JSON.parse((await listHotspots(ev("volunteer"), send, tables)).body).hotspots).toEqual([{ hotspotId: "h1", name: "Station", lat: 1, lng: 2, active: true, demo: true }]);
});
