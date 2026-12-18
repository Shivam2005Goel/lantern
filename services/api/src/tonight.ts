import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { json } from "./lib/auth";
import { nightOf } from "./lib/status";
import type { Send } from "./shelters";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler() {
  return tonight((cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), process.env.ALERTS_TABLE!);
}

/** GET /tonight (spec 07): any signed-in role. Tonight's forecast and cold-night flag; nothing personal. */
export async function tonight(send: Send, now: Date, alertsTable: string) {
  const night = nightOf(now);
  const f = (await send(new GetCommand({ TableName: alertsTable, Key: { night, sk: "forecast" } }))).Item;
  return json(200, {
    night,
    forecast: f ? { minTempC: f.minTempC, minAt: f.minAt, thresholdC: f.thresholdC, cold: f.cold === true, test: f.test === true } : null,
  });
}
