import { randomUUID } from "node:crypto";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { bodyOf, json, roleOf, subOf, type UserRow } from "./lib/auth";
import { hotspotInput, shelterInput } from "./lib/validate";
import type { Send } from "./shelters";

export type ApiEvent = Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext" | "routeKey" | "pathParameters" | "body" | "isBase64Encoded">;

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const send = (cmd: { input: object }) => db.send(cmd as never) as ReturnType<Send>;

export const sheltersHandler = (event: APIGatewayProxyEventV2WithJWTAuthorizer) => saveShelter(event, send, { users: process.env.USERS_TABLE!, shelters: process.env.SHELTERS_TABLE! });
export const hotspotsHandler = (event: APIGatewayProxyEventV2WithJWTAuthorizer) => saveHotspot(event, send, { users: process.env.USERS_TABLE!, hotspots: process.env.HOTSPOTS_TABLE! });

/** The caller's userId if both the token and the users row say coordinator (spec 08), else null. */
export async function coordinatorId(event: Pick<ApiEvent, "requestContext">, send: Send, usersTable: string): Promise<string | null> {
  const sub = subOf(event);
  if (!sub || roleOf(event) !== "coordinator") return null;
  const user = (await send(new GetCommand({ TableName: usersTable, Key: { userId: sub } }))).Item as UserRow | undefined;
  return user?.role === "coordinator" ? sub : null;
}

const conditionFailed = (e: unknown) => (e as Error).name === "ConditionalCheckFailedException";

/** POST /shelters, PUT /shelters/{shelterId}: details only. The count, state and update time are never touched here. */
export async function saveShelter(event: ApiEvent, send: Send, tables: { users: string; shelters: string }) {
  if (!(await coordinatorId(event, send, tables.users))) return json(403, { error: "coordinators_only" });
  const body = bodyOf(event);
  const input = body ? shelterInput(body) : { bad: "json" };
  if ("bad" in input) return json(400, { error: "invalid", field: input.bad });

  const shelterId = event.pathParameters?.shelterId;
  if (!shelterId) {
    const id = `sh-${randomUUID().slice(0, 8)}`;
    // No updatedAt: nobody has counted yet, so it reads as Stale until the caretaker's first update.
    await send(new PutCommand({ TableName: tables.shelters, Item: { shelterId: id, ...input.ok, freeBeds: 0, openState: "open", holdSeq: 0 }, ConditionExpression: "attribute_not_exists(shelterId)" }));
    return json(201, { shelterId: id });
  }
  const fields = Object.entries(input.ok);
  try {
    await send(
      new UpdateCommand({
        TableName: tables.shelters,
        Key: { shelterId },
        UpdateExpression: `SET ${fields.map(([k]) => `#${k} = :${k}`).join(", ")}`,
        ConditionExpression: "attribute_exists(shelterId) AND freeBeds <= :capacity",
        ExpressionAttributeNames: Object.fromEntries(fields.map(([k]) => [`#${k}`, k])),
        ExpressionAttributeValues: Object.fromEntries(fields.map(([k, v]) => [`:${k}`, v])),
      }),
    );
  } catch (e) {
    if (!conditionFailed(e)) throw e;
    const exists = (await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item;
    return exists ? json(409, { error: "capacity_below_free_beds", field: "capacity" }) : json(404, { error: "unknown_shelter" });
  }
  return json(200, { shelterId });
}

/** POST /hotspots, PUT /hotspots/{hotspotId}: a public landmark, never where a person sleeps. */
export async function saveHotspot(event: ApiEvent, send: Send, tables: { users: string; hotspots: string }) {
  if (!(await coordinatorId(event, send, tables.users))) return json(403, { error: "coordinators_only" });
  const body = bodyOf(event);
  const input = body ? hotspotInput(body) : { bad: "json" };
  if ("bad" in input) return json(400, { error: "invalid", field: input.bad });

  const hotspotId = event.pathParameters?.hotspotId;
  if (!hotspotId) {
    const id = `hs-${randomUUID().slice(0, 8)}`;
    await send(new PutCommand({ TableName: tables.hotspots, Item: { hotspotId: id, ...input.ok }, ConditionExpression: "attribute_not_exists(hotspotId)" }));
    return json(201, { hotspotId: id });
  }
  const { name, lat, lng, active } = input.ok;
  try {
    await send(
      new UpdateCommand({
        TableName: tables.hotspots,
        Key: { hotspotId },
        UpdateExpression: "SET #n = :n, lat = :lat, lng = :lng, active = :a",
        ConditionExpression: "attribute_exists(hotspotId)",
        ExpressionAttributeNames: { "#n": "name" },
        ExpressionAttributeValues: { ":n": name, ":lat": lat, ":lng": lng, ":a": active },
      }),
    );
  } catch (e) {
    if (conditionFailed(e)) return json(404, { error: "unknown_hotspot" });
    throw e;
  }
  return json(200, { hotspotId });
}

/** Every row of a small table. */
export async function scanAll(send: Send, TableName: string) {
  const items: Record<string, unknown>[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const page = await send(new ScanCommand({ TableName, ExclusiveStartKey }));
    items.push(...(page.Items ?? []));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}
