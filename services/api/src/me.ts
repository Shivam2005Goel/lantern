import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { json, roleOf, subOf, type UserRow } from "./lib/auth";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
  const sub = subOf(event);
  const role = roleOf(event);
  const user = sub ? ((await db.send(new GetCommand({ TableName: process.env.USERS_TABLE!, Key: { userId: sub } }))).Item as UserRow | undefined) : undefined;
  if (!user || user.role !== role) return json(403, { error: "no_access" });
  return json(200, { userId: user.userId, role: user.role, name: user.name, shelterId: user.shelterId ?? null, lang: user.lang ?? "hi" });
}
