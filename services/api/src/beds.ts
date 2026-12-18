import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { canWriteShelter, json, roleOf, subOf, type UserRow } from "./lib/auth";
import { heldFor, toView, type Send, type ShelterItem } from "./shelters";

const OPEN_STATES = ["open", "full", "closed"];
const HISTORY_TTL_S = 30 * 24 * 60 * 60;
const MAX_TAP_AGE_MS = 24 * 60 * 60 * 1000;

export interface Tables {
  shelters: string;
  holds: string;
  users: string;
  bedUpdates: string;
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  return updateBeds(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), {
    shelters: process.env.SHELTERS_TABLE!,
    holds: process.env.HOLDS_TABLE!,
    users: process.env.USERS_TABLE!,
    bedUpdates: process.env.BED_UPDATES_TABLE!,
  });
}

/** PUT /shelters/{shelterId}/beds (specs 02, 03). Auth is checked before anything about the shelter is revealed. */
export async function updateBeds(
  event: Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext" | "pathParameters" | "body" | "isBase64Encoded">,
  send: Send,
  now: Date,
  tables: Tables,
) {
  const shelterId = event.pathParameters?.shelterId;
  const role = roleOf(event);
  const sub = subOf(event);
  const user = sub ? ((await send(new GetCommand({ TableName: tables.users, Key: { userId: sub } }))).Item as UserRow | undefined) : undefined;
  if (!canWriteShelter(role, user, shelterId)) return json(403, { error: "not_your_shelter" });

  let body: { freeBeds?: unknown; openState?: unknown; tappedAt?: unknown; clientUpdateId?: unknown };
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
    body = JSON.parse(raw) ?? {};
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const { freeBeds, openState, tappedAt, clientUpdateId } = body;
  if (!Number.isInteger(freeBeds) || (freeBeds as number) < 0 || typeof openState !== "string" || !OPEN_STATES.includes(openState)) {
    return json(400, { error: "invalid_body" });
  }
  const at = updateTime(tappedAt, now);
  if (!at) return json(400, { error: "invalid_tapped_at" });

  const shelter = (await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item as ShelterItem | undefined;
  if (!shelter) return json(404, { error: "unknown_shelter" });
  if ((freeBeds as number) > shelter.capacity) return json(400, { error: "more_than_capacity" });

  const history = {
    shelterId,
    at,
    freeBeds,
    openState,
    byUserId: sub,
    byRole: role,
    ...(typeof clientUpdateId === "string" ? { clientUpdateId: clientUpdateId.slice(0, 64) } : {}),
    ttl: Math.floor(now.getTime() / 1000) + HISTORY_TTL_S,
  };

  let applied = true;
  try {
    await send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: tables.shelters,
              Key: { shelterId },
              UpdateExpression: "SET freeBeds = :f, openState = :o, updatedAt = :at, updatedBy = :by",
              // Spec 03: applied only if newer. A retry of an applied update has the same `at`, so it changes nothing.
              ConditionExpression: "attribute_exists(shelterId) AND (attribute_not_exists(updatedAt) OR updatedAt < :at)",
              ExpressionAttributeValues: { ":f": freeBeds, ":o": openState, ":at": at, ":by": sub },
            },
          },
          { Put: { TableName: tables.bedUpdates, Item: history, ConditionExpression: "attribute_not_exists(shelterId)" } },
        ],
      }),
    );
  } catch (e) {
    if ((e as Error).name !== "TransactionCanceledException") throw e;
    applied = false;
    // A newer update already arrived (or this is a retry): keep this one in history as superseded, at most once.
    try {
      await send(new PutCommand({ TableName: tables.bedUpdates, Item: { ...history, superseded: true }, ConditionExpression: "attribute_not_exists(shelterId)" }));
    } catch (e2) {
      if ((e2 as Error).name !== "ConditionalCheckFailedException") throw e2;
    }
  }

  const current = applied
    ? { ...shelter, freeBeds: freeBeds as number, openState: openState as ShelterItem["openState"], updatedAt: at }
    : ((await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item as unknown as ShelterItem);
  return json(200, { applied, shelter: toView(current, await heldFor(send, tables.holds, shelterId!, now), now) });
}

/** Spec 03: the tap time, capped at server time; missing means now; invalid or older than 24 h means null. */
export function updateTime(tappedAt: unknown, now: Date): string | null {
  if (tappedAt === undefined) return now.toISOString();
  if (typeof tappedAt !== "string") return null;
  const t = Date.parse(tappedAt);
  if (Number.isNaN(t) || now.getTime() - t > MAX_TAP_AGE_MS) return null;
  return new Date(Math.min(t, now.getTime())).toISOString();
}
