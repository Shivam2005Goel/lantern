import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { canWriteShelter, json, roleOf, subOf, type UserRow } from "./lib/auth";
import type { Tables } from "./beds";
import { holdView } from "./holds";
import { activeHolds, toView, type Send, type ShelterItem } from "./shelters";

const HISTORY_LIMIT = 10;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  return shelterUpdates(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), {
    shelters: process.env.SHELTERS_TABLE!,
    holds: process.env.HOLDS_TABLE!,
    users: process.env.USERS_TABLE!,
    bedUpdates: process.env.BED_UPDATES_TABLE!,
  });
}

/** GET /shelters/{shelterId}/updates (spec 03): the shelter's own caretaker or a coordinator. */
export async function shelterUpdates(event: Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext" | "pathParameters">, send: Send, now: Date, tables: Tables) {
  const shelterId = event.pathParameters?.shelterId;
  const sub = subOf(event);
  const user = sub ? ((await send(new GetCommand({ TableName: tables.users, Key: { userId: sub } }))).Item as UserRow | undefined) : undefined;
  if (!canWriteShelter(roleOf(event), user, shelterId)) return json(403, { error: "not_your_shelter" });

  const shelter = (await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item as unknown as ShelterItem | undefined;
  if (!shelter) return json(404, { error: "unknown_shelter" });

  const [history, incoming] = await Promise.all([
    send(
      new QueryCommand({
        TableName: tables.bedUpdates,
        KeyConditionExpression: "shelterId = :s",
        ExpressionAttributeValues: { ":s": shelterId },
        ScanIndexForward: false,
        Limit: HISTORY_LIMIT,
      }),
    ),
    activeHolds(send, tables.holds, shelterId!, now),
  ]);

  const updates = (history.Items ?? []).map((u) => ({
    at: u.at,
    freeBeds: u.freeBeds,
    openState: u.openState,
    byRole: u.byRole,
    byMe: u.byUserId === sub,
    superseded: u.superseded === true,
    source: u.source ?? "caretaker",
  }));
  // Spec 05: the caretaker's Incoming list comes with the same 15 s refresh. Nothing about the volunteer.
  const held = incoming.reduce((s, h) => s + h.beds, 0);
  return json(200, { now: now.toISOString(), shelter: toView(shelter, held, now), updates, incoming: incoming.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).map((h) => holdView(h, now)) });
}
