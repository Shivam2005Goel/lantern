import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { Send } from "../src/shelters";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler() {
  const n = await expireHolds((cmd) => db.send(cmd as never) as ReturnType<Send>, new Date(), process.env.HOLDS_TABLE!);
  console.log(JSON.stringify({ job: "expireHolds", expired: n }));
  return { expired: n };
}

/** Spec 05: bookkeeping only. Beds already free themselves at expiresAt because holds are counted on read. */
export async function expireHolds(send: Send, now: Date, table: string): Promise<number> {
  const nowIso = now.toISOString();
  let n = 0;
  let startKey: Record<string, unknown> | undefined;
  do {
    // shortcut: a filtered scan of a table that keeps 30 days of holds; add a sparse "active" index if it grows large.
    const page = await send(
      new ScanCommand({
        TableName: table,
        FilterExpression: "#s = :active AND expiresAt <= :now",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: { ":active": "active", ":now": nowIso },
        ExclusiveStartKey: startKey,
      }),
    );
    for (const h of page.Items ?? []) {
      try {
        await send(
          new UpdateCommand({
            TableName: table,
            Key: { holdId: h.holdId },
            UpdateExpression: "SET #s = :expired, endedAt = :e",
            ConditionExpression: "#s = :active",
            ExpressionAttributeNames: { "#s": "status" },
            ExpressionAttributeValues: { ":expired": "expired", ":active": "active", ":e": h.expiresAt },
          }),
        );
        n++;
      } catch (e) {
        if ((e as Error).name !== "ConditionalCheckFailedException") throw e; // arrived or cancelled meanwhile
      }
    }
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return n;
}
