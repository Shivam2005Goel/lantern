import { beforeEach, expect, test } from "vitest";
import { clearPending, flush, readPending, setPending, type Pending } from "./queue";

const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const p = (n: number, id = `u${n}`): Pending => ({ shelterId: "demo-01", userId: "care1", freeBeds: n, openState: "open", tappedAt: "2026-12-18T16:00:00.000Z", clientUpdateId: id });
const respond = (status: number) => async () => new Response(null, { status });

beforeEach(() => mem.clear());

test("keeps only the latest unsent update", () => {
  setPending(p(3), store);
  setPending(p(4), store);
  expect(readPending(store)).toEqual(p(4));
});

test("success and final errors remove it; server errors and network failures keep it", async () => {
  for (const [status, kept] of [[200, false], [400, false], [403, false], [404, false], [500, true], [503, true], [401, true]] as const) {
    setPending(p(5), store);
    await flush(respond(status), store);
    expect(readPending(store) !== null, `status ${status}`).toBe(kept);
  }
  setPending(p(5), store);
  expect(await flush(async () => { throw new TypeError("Failed to fetch"); }, store)).toBeNull();
  expect(readPending(store)).toEqual(p(5));
});

test("a newer tap made while sending is not removed by the older response", async () => {
  setPending(p(5, "old"), store);
  await flush(async () => {
    setPending(p(6, "new"), store);
    return new Response(null, { status: 200 });
  }, store);
  expect(readPending(store)?.clientUpdateId).toBe("new");
  clearPending(undefined, store);
  expect(readPending(store)).toBeNull();
});

test("nothing queued: no request", async () => {
  let called = false;
  expect(await flush(async () => { called = true; return new Response(); }, store)).toBeNull();
  expect(called).toBe(false);
});

test("an empty flush does not block the next one (regression: send never happened after start)", async () => {
  expect(await flush(respond(200), store)).toBeNull(); // app start: nothing queued
  setPending(p(7), store);
  const res = await flush(respond(200), store);
  expect(res?.status).toBe(200);
  expect(readPending(store)).toBeNull();
});
