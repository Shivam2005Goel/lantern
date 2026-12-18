import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { canWriteShelter, json, roleOf, subOf, type Role, type UserRow } from "./lib/auth";
import { activeHolds, toView, type HoldItem, type Send, type ShelterItem } from "./shelters";
import type { Tables } from "./beds";

// Spec 05.
export const HOLD_MS = 30 * 60 * 1000;
const MAX_BEDS = 10;
const GROUPS = ["men", "women", "family"];
const KEEP_S = 30 * 24 * 60 * 60;

type Event = Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext" | "pathParameters" | "body" | "isBase64Encoded">;
type Ctx = { send: Send; now: Date; tables: Tables; newId?: () => string };

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const live = (): Ctx => ({
  send: (cmd) => db.send(cmd as never) as ReturnType<Send>,
  now: new Date(),
  tables: { shelters: process.env.SHELTERS_TABLE!, holds: process.env.HOLDS_TABLE!, users: process.env.USERS_TABLE!, bedUpdates: process.env.BED_UPDATES_TABLE! },
});
export const createHandler = (e: APIGatewayProxyEventV2WithJWTAuthorizer) => createHold(e, live());
export const mineHandler = (e: APIGatewayProxyEventV2WithJWTAuthorizer) => myHolds(e, live());
export const cancelHandler = (e: APIGatewayProxyEventV2WithJWTAuthorizer) => cancelHold(e, live());
export const arriveHandler = (e: APIGatewayProxyEventV2WithJWTAuthorizer) => arriveHold(e, live());

const cancelled = (e: unknown) => (e as Error).name === "TransactionCanceledException" || (e as Error).name === "ConditionalCheckFailedException";

/** The caller's users row, only if it agrees with the token's role (spec 02). */
async function caller(event: Event, c: Ctx): Promise<{ sub: string; role: Role; user: UserRow } | null> {
  const sub = subOf(event);
  const role = roleOf(event);
  if (!sub || !role) return null;
  const user = (await c.send(new GetCommand({ TableName: c.tables.users, Key: { userId: sub } }))).Item as UserRow | undefined;
  return user && user.role === role ? { sub, role, user } : null;
}

function parse(event: Event): Record<string, unknown> | null {
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** What the volunteer and caretaker apps see; nothing about who made the hold. */
export const holdView = (h: HoldItem, now: Date) => ({
  holdId: h.holdId,
  shelterId: h.shelterId,
  beds: h.beds,
  groupType: h.groupType,
  status: h.status === "active" && Date.parse(h.expiresAt) <= now.getTime() ? "expired" : h.status,
  createdAt: h.createdAt,
  expiresAt: h.expiresAt,
  ...(h.endedAt ? { endedAt: h.endedAt } : {}),
});

async function holdsOf(c: Ctx, volunteerId: string): Promise<HoldItem[]> {
  const res = await c.send(
    new QueryCommand({
      TableName: c.tables.holds,
      IndexName: "byVolunteer",
      KeyConditionExpression: "volunteerId = :v",
      ExpressionAttributeValues: { ":v": volunteerId },
      ScanIndexForward: false,
      Limit: 5,
    }),
  );
  return (res.Items ?? []) as unknown as HoldItem[];
}
const isActive = (h: HoldItem, now: Date) => h.status === "active" && Date.parse(h.expiresAt) > now.getTime();

/** POST /holds {shelterId, beds, groupType}: the bed check and the write happen together (shelter holdSeq lock). */
export async function createHold(event: Event, c: Ctx) {
  const who = await caller(event, c);
  if (!who || (who.role !== "volunteer" && who.role !== "coordinator")) return json(403, { error: "not_allowed" });
  const body = parse(event);
  const { shelterId, beds, groupType } = body ?? {};
  if (typeof shelterId !== "string" || !Number.isInteger(beds) || (beds as number) < 1 || (beds as number) > MAX_BEDS || typeof groupType !== "string" || !GROUPS.includes(groupType)) {
    return json(400, { error: "invalid_body" });
  }
  const n = beds as number;

  for (let attempt = 0; attempt < 2; attempt++) {
    // shortcut: two holds by one volunteer at two shelters in the same instant could both pass; per-shelter races are locked.
    if ((await holdsOf(c, who.sub)).some((h) => isActive(h, c.now))) return json(409, { error: "one_hold" });
    const shelter = (await c.send(new GetCommand({ TableName: c.tables.shelters, Key: { shelterId } }))).Item as (ShelterItem & { holdSeq?: number }) | undefined;
    if (!shelter) return json(404, { error: "unknown_shelter" });
    const held = await activeHolds(c.send, c.tables.holds, shelterId, c.now);
    const view = toView(shelter, held.reduce((s, h) => s + h.beds, 0), c.now);
    if (!shelter.serves.includes(groupType)) return json(409, { error: "not_available", reason: "group", shelter: view });
    if (view.availableBeds === null || view.availableBeds < n) return json(409, { error: "not_available", reason: view.status, shelter: view });

    const createdAt = c.now.toISOString();
    const hold: HoldItem & { ttl: number } = {
      holdId: (c.newId ?? randomUUID)(),
      shelterId,
      beds: n,
      groupType,
      volunteerId: who.sub,
      status: "active",
      createdAt,
      expiresAt: new Date(c.now.getTime() + HOLD_MS).toISOString(),
      ttl: Math.floor(c.now.getTime() / 1000) + KEEP_S,
    };
    const seq = shelter.holdSeq;
    try {
      await c.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: c.tables.shelters,
                Key: { shelterId },
                UpdateExpression: "SET holdSeq = if_not_exists(holdSeq, :zero) + :one",
                // Any other hold, or a caretaker update, since our read makes this fail.
                ConditionExpression: `updatedAt = :u AND ${seq === undefined ? "attribute_not_exists(holdSeq)" : "holdSeq = :seq"}`,
                ExpressionAttributeValues: { ":zero": 0, ":one": 1, ":u": shelter.updatedAt, ...(seq === undefined ? {} : { ":seq": seq }) },
              },
            },
            { Put: { TableName: c.tables.holds, Item: hold, ConditionExpression: "attribute_not_exists(holdId)" } },
          ],
        }),
      );
    } catch (e) {
      if (cancelled(e)) continue;
      throw e;
    }
    const after = toView(shelter, held.reduce((s, h) => s + h.beds, 0) + n, c.now);
    return json(201, { hold: holdView(hold, c.now), shelter: after });
  }
  return json(409, { error: "busy" });
}

/** GET /holds/mine: the caller's active hold, and their most recent other hold (to show arrived / expired / cancelled). */
export async function myHolds(event: Event, c: Ctx) {
  const who = await caller(event, c);
  if (!who || (who.role !== "volunteer" && who.role !== "coordinator")) return json(403, { error: "not_allowed" });
  const list = await holdsOf(c, who.sub);
  const active = list.find((h) => isActive(h, c.now));
  const last = list.find((h) => h !== active);
  return json(200, { now: c.now.toISOString(), active: active ? holdView(active, c.now) : null, last: last ? holdView(last, c.now) : null });
}

async function loadHold(event: Event, c: Ctx) {
  const holdId = event.pathParameters?.holdId;
  return holdId ? ((await c.send(new GetCommand({ TableName: c.tables.holds, Key: { holdId } }))).Item as HoldItem | undefined) : undefined;
}

/** POST /holds/{holdId}/cancel: the volunteer who made it, or a coordinator. */
export async function cancelHold(event: Event, c: Ctx) {
  const who = await caller(event, c);
  if (!who) return json(403, { error: "not_allowed" });
  const hold = await loadHold(event, c);
  // Same answer for "not yours" and "doesn't exist", so hold ids can't be probed.
  if (!hold || !(who.role === "coordinator" || (who.role === "volunteer" && hold.volunteerId === who.sub))) return json(403, { error: "not_your_hold" });
  try {
    await c.send(
      new UpdateCommand({
        TableName: c.tables.holds,
        Key: { holdId: hold.holdId },
        UpdateExpression: "SET #s = :c, endedAt = :at, endedBy = :by",
        ConditionExpression: "#s = :active",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: { ":c": "cancelled", ":active": "active", ":at": c.now.toISOString(), ":by": who.sub },
      }),
    );
  } catch (e) {
    if (cancelled(e)) return json(409, { error: "not_active", hold: holdView(hold, c.now) });
    throw e;
  }
  return json(200, { hold: holdView({ ...hold, status: "cancelled", endedAt: c.now.toISOString() }, c.now) });
}

/** POST /holds/{holdId}/arrive: that shelter's caretaker or a coordinator. Ends the hold and lowers freeBeds in one step. */
export async function arriveHold(event: Event, c: Ctx) {
  const who = await caller(event, c);
  const hold = await loadHold(event, c);
  if (!who || !hold || !canWriteShelter(who.role, who.user, hold.shelterId)) return json(403, { error: "not_your_shelter" });
  if (hold.status !== "active" && hold.status !== "expired") return json(409, { error: "not_active", hold: holdView(hold, c.now) });

  const at = c.now.toISOString();
  for (let attempt = 0; attempt < 2; attempt++) {
    const shelter = (await c.send(new GetCommand({ TableName: c.tables.shelters, Key: { shelterId: hold.shelterId } }))).Item as unknown as ShelterItem;
    // People already in the shelter: the count goes down even if the hold had expired, never below 0.
    const freeBeds = Math.max(0, shelter.freeBeds - hold.beds);
    try {
      await c.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: c.tables.holds,
                Key: { holdId: hold.holdId },
                UpdateExpression: "SET #s = :arrived, endedAt = :at, endedBy = :by",
                ConditionExpression: "#s IN (:active, :expired)",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: { ":arrived": "arrived", ":active": "active", ":expired": "expired", ":at": at, ":by": who.sub },
              },
            },
            {
              Update: {
                TableName: c.tables.shelters,
                Key: { shelterId: hold.shelterId },
                UpdateExpression: "SET freeBeds = :f, updatedAt = :at, updatedBy = :by",
                ConditionExpression: "updatedAt = :seen",
                ExpressionAttributeValues: { ":f": freeBeds, ":at": at, ":by": who.sub, ":seen": shelter.updatedAt },
              },
            },
            {
              Put: {
                TableName: c.tables.bedUpdates,
                Item: { shelterId: hold.shelterId, at, freeBeds, openState: shelter.openState, byUserId: who.sub, byRole: who.role, source: "arrival", holdId: hold.holdId, ttl: Math.floor(c.now.getTime() / 1000) + KEEP_S },
                ConditionExpression: "attribute_not_exists(shelterId)",
              },
            },
          ],
        }),
      );
    } catch (e) {
      if (!cancelled(e)) throw e;
      const again = await loadHold(event, c);
      if (again && again.status !== "active" && again.status !== "expired") return json(409, { error: "not_active", hold: holdView(again, c.now) });
      continue;
    }
    const held = await activeHolds(c.send, c.tables.holds, hold.shelterId, c.now);
    return json(200, {
      hold: holdView({ ...hold, status: "arrived", endedAt: at }, c.now),
      shelter: toView({ ...shelter, freeBeds, updatedAt: at }, held.reduce((s, h) => s + h.beds, 0), c.now),
    });
  }
  return json(409, { error: "busy" });
}
