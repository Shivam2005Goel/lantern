import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { json, roleOf, subOf, type UserRow } from "./lib/auth";
import { nightOf } from "./lib/status";
import type { Send } from "./shelters";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  return listAlerts(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), { users: process.env.USERS_TABLE!, alerts: process.env.ALERTS_TABLE! });
}

/** GET /alerts?night=YYYY-MM-DD (spec 06): coordinators only; newest first; dedupe markers never returned. */
export async function listAlerts(event: Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext" | "queryStringParameters">, send: Send, now: Date, tables: { users: string; alerts: string }) {
  const sub = subOf(event);
  const user = sub ? ((await send(new GetCommand({ TableName: tables.users, Key: { userId: sub } }))).Item as UserRow | undefined) : undefined;
  if (roleOf(event) !== "coordinator" || user?.role !== "coordinator") return json(403, { error: "coordinators_only" });
  const asked = event.queryStringParameters?.night;
  if (asked !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) return json(400, { error: "invalid_night" });
  const night = asked ?? nightOf(now);
  const res = await send(
    new QueryCommand({
      TableName: tables.alerts,
      KeyConditionExpression: "night = :n AND sk < :a", // alerts start with a timestamp; markers ("dedupe#…") sort after
      ExpressionAttributeValues: { ":n": night, ":a": "a" },
      ScanIndexForward: false,
      Limit: 100,
    }),
  );
  const alerts = (res.Items ?? []).map((a) => ({ alertId: a.alertId, type: a.type, createdAt: a.createdAt, message: a.message, shelterIds: a.shelterIds, figures: a.figures }));
  return json(200, { night, now: now.toISOString(), alerts });
}
