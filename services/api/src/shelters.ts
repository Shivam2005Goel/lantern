import type { APIGatewayProxyResultV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { heldBeds, shelterStatus, type Hold, type OpenState } from "./lib/status";

export interface ShelterItem {
  shelterId: string;
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  serves: string[];
  capacity: number;
  freeBeds: number;
  openState: OpenState;
  updatedAt: string;
  caretakerPhone: string;
  demo?: boolean;
}

// Any DocumentClient command; tests pass a hand-written fake.
export type Send = (cmd: { input: object }) => Promise<{ Item?: Record<string, unknown>; Items?: Record<string, unknown>[]; LastEvaluatedKey?: Record<string, unknown> }>;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(): Promise<APIGatewayProxyResultV2> {
  const body = await listShelters((cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), {
    shelters: process.env.SHELTERS_TABLE!,
    holds: process.env.HOLDS_TABLE!,
  });
  return { statusCode: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

export async function listShelters(send: Send, now: Date, tables: { shelters: string; holds: string }) {
  const items: ShelterItem[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const page = await send(new ScanCommand({ TableName: tables.shelters, ExclusiveStartKey: startKey }));
    items.push(...((page.Items ?? []) as unknown as ShelterItem[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  const nowIso = now.toISOString();
  // shortcut: one holds query per shelter, fine for ~25 shelters; batch or cache if the network grows to hundreds.
  const shelters = await Promise.all(items.map(async (s) => toView(s, await heldFor(send, tables.holds, s.shelterId, now), now)));
  shelters.sort((a, b) => a.area.localeCompare(b.area));
  return { now: nowIso, shelters };
}

export async function heldFor(send: Send, holdsTable: string, shelterId: string, now: Date): Promise<number> {
  return heldBeds(await activeHolds(send, holdsTable, shelterId, now), now);
}

/** Holds still counting against a shelter: active and not yet expired, soonest-expiring first. */
export async function activeHolds(send: Send, holdsTable: string, shelterId: string, now: Date): Promise<HoldItem[]> {
  const res = await send(
    new QueryCommand({
      TableName: holdsTable,
      IndexName: "byShelter",
      KeyConditionExpression: "shelterId = :s AND expiresAt > :now",
      ExpressionAttributeValues: { ":s": shelterId, ":now": now.toISOString() },
    }),
  );
  return ((res.Items ?? []) as unknown as HoldItem[]).filter((h) => h.status === "active");
}

export interface HoldItem extends Hold {
  holdId: string;
  shelterId: string;
  groupType: string;
  volunteerId: string;
  createdAt: string;
  endedAt?: string;
}

/** The shape every shelter read returns (spec 01). */
export function toView(s: ShelterItem, held: number, now: Date) {
  const { status, availableBeds, ageMinutes } = shelterStatus(s, held, now);
  return {
    shelterId: s.shelterId,
    name: s.name,
    area: s.area,
    address: s.address,
    lat: s.lat,
    lng: s.lng,
    serves: s.serves,
    capacity: s.capacity,
    status,
    openState: s.openState,
    availableBeds,
    lastFreeBeds: s.freeBeds,
    heldBeds: held,
    updatedAt: s.updatedAt,
    ageMinutes,
    caretakerPhone: s.caretakerPhone,
    demo: s.demo === true,
  };
}
