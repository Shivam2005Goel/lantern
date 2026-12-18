import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { canWriteShelter, json, roleOf, subOf, type UserRow } from "./lib/auth";
import { heldFor, toView, type Send, type ShelterItem } from "./shelters";

const OPEN_STATES = ["open", "full", "closed"];
const HISTORY_TTL_S = 30 * 24 * 60 * 60;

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

/** PUT /shelters/{shelterId}/beds (spec 02). Auth is checked before anything about the shelter is revealed. */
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

  let body: { freeBeds?: unknown; openState?: unknown };
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
    body = JSON.parse(raw) ?? {};
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const { freeBeds, openState } = body;
  if (!Number.isInteger(freeBeds) || (freeBeds as number) < 0 || typeof openState !== "string" || !OPEN_STATES.includes(openState)) {
    return json(400, { error: "invalid_body" });
  }

  const shelter = (await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item as ShelterItem | undefined;
  if (!shelter) return json(404, { error: "unknown_shelter" });
  if ((freeBeds as number) > shelter.capacity) return json(400, { error: "more_than_capacity" });

  const at = now.toISOString();
  // shortcut: bedUpdates is keyed by time, so two updates to one shelter in the same millisecond keep one history row; Phase 4 adds clientUpdateId.
  await send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tables.shelters,
            Key: { shelterId },
            UpdateExpression: "SET freeBeds = :f, openState = :o, updatedAt = :at, updatedBy = :by",
            ConditionExpression: "attribute_exists(shelterId)",
            ExpressionAttributeValues: { ":f": freeBeds, ":o": openState, ":at": at, ":by": sub },
          },
        },
        {
          Put: {
            TableName: tables.bedUpdates,
            Item: { shelterId, at, freeBeds, openState, byUserId: sub, byRole: role, ttl: Math.floor(now.getTime() / 1000) + HISTORY_TTL_S },
          },
        },
      ],
    }),
  );

  const updated: ShelterItem = { ...shelter, freeBeds: freeBeds as number, openState: openState as ShelterItem["openState"], updatedAt: at };
  return json(200, toView(updated, await heldFor(send, tables.holds, shelterId!, now), now));
}
