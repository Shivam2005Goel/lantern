import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { json, roleOf, subOf, type UserRow } from "./lib/auth";
import type { Send } from "./shelters";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  return listHotspots(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, { users: process.env.USERS_TABLE!, hotspots: process.env.HOTSPOTS_TABLE! });
}

/** GET /hotspots (spec 07): volunteers and coordinators; public outreach landmarks, name and position only. */
export async function listHotspots(event: Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext">, send: Send, tables: { users: string; hotspots: string }) {
  const role = roleOf(event);
  const sub = subOf(event);
  const user = sub ? ((await send(new GetCommand({ TableName: tables.users, Key: { userId: sub } }))).Item as UserRow | undefined) : undefined;
  if (!(role === "volunteer" || role === "coordinator") || user?.role !== role) return json(403, { error: "not_allowed" });
  const items = (await send(new ScanCommand({ TableName: tables.hotspots }))).Items ?? [];
  const hotspots = items
    .filter((h) => role === "coordinator" || h.active !== false) // coordinators manage the switched-off ones too (spec 08)
    .map((h) => ({ hotspotId: h.hotspotId, name: h.name, lat: h.lat, lng: h.lng, active: h.active !== false, demo: h.demo === true }));
  return json(200, { hotspots });
}
