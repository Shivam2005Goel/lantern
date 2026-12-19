import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { json } from "./lib/auth";
import { chartWindow, nightPoints, type CountUpdate } from "./lib/night";
import { STALE_AFTER_MS } from "./lib/status";
import { coordinatorId, scanAll } from "./manage";
import type { Send } from "./shelters";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler = (event: APIGatewayProxyEventV2WithJWTAuthorizer) =>
  night(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), { users: process.env.USERS_TABLE!, shelters: process.env.SHELTERS_TABLE!, bedUpdates: process.env.BED_UPDATES_TABLE! });

/** GET /night (spec 08), coordinators only. */
export async function night(event: Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext">, send: Send, now: Date, tables: { users: string; shelters: string; bedUpdates: string }) {
  if (!(await coordinatorId(event, send, tables.users))) return json(403, { error: "coordinators_only" });
  const w = chartWindow(now);
  const shelters = await scanAll(send, tables.shelters);
  const updates = await Promise.all(
    shelters.map(async (s) => {
      const items: CountUpdate[] = [];
      let ExclusiveStartKey: Record<string, unknown> | undefined;
      do {
        const page = await send(
          new QueryCommand({
            TableName: tables.bedUpdates,
            KeyConditionExpression: "shelterId = :s AND #at BETWEEN :from AND :to",
            ExpressionAttributeNames: { "#at": "at" },
            ExpressionAttributeValues: { ":s": s.shelterId, ":from": new Date(w.start - STALE_AFTER_MS).toISOString(), ":to": new Date(w.end).toISOString() },
            ExclusiveStartKey,
          }),
        );
        items.push(...((page.Items ?? []) as unknown as CountUpdate[]));
        ExclusiveStartKey = page.LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items;
    }),
  );
  return json(200, { night: w.night, points: nightPoints(updates, w.start, w.end) });
}
