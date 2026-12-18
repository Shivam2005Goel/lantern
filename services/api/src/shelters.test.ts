import { expect, test } from "vitest";
import { QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { listShelters, type Send } from "./shelters";

const now = new Date("2026-12-18T16:00:00.000Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const base = { name: "Demo", address: "x", lat: 28.6, lng: 77.2, serves: ["men"], capacity: 50, caretakerPhone: "+910000000001", demo: true };

test("pages through shelters, subtracts live holds and reports status and age", async () => {
  const scans: unknown[] = [];
  const send: Send = async (cmd) => {
    if (cmd instanceof ScanCommand) {
      scans.push(cmd.input.ExclusiveStartKey);
      return cmd.input.ExclusiveStartKey
        ? { Items: [{ ...base, shelterId: "b", area: "Area B", freeBeds: 6, openState: "open", updatedAt: minsAgo(200) }] }
        : { Items: [{ ...base, shelterId: "a", area: "Area A", freeBeds: 5, openState: "open", updatedAt: minsAgo(40) }], LastEvaluatedKey: { shelterId: "a" } };
    }
    const q = cmd as QueryCommand;
    expect(q.input).toMatchObject({ TableName: "holds", IndexName: "byShelter" });
    const id = q.input.ExpressionAttributeValues?.[":s"];
    return { Items: id === "a" ? [{ beds: 2, status: "active", expiresAt: "2026-12-18T16:20:00.000Z" }] : [] };
  };

  const res = await listShelters(send, now, { shelters: "shelters", holds: "holds" });

  expect(scans).toEqual([undefined, { shelterId: "a" }]);
  expect(res.now).toBe(now.toISOString());
  expect(res.shelters.map((s) => s.shelterId)).toEqual(["a", "b"]);
  expect(res.shelters[0]).toMatchObject({ status: "few_left", availableBeds: 3, lastFreeBeds: 5, heldBeds: 2, ageMinutes: 40, demo: true });
  expect(res.shelters[1]).toMatchObject({ status: "stale", availableBeds: null, lastFreeBeds: 6, ageMinutes: 200 });
});
