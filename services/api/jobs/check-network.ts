import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { listShelters, type Send } from "../src/shelters";
import { fullClusters, staleCandidate, staleEpisodes, type Candidate, type NetView } from "../src/lib/alerts";
import { nightOf } from "../src/lib/status";

const KEEP_S = 30 * 24 * 60 * 60;
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});

export async function handler() {
  const result = await checkNetwork({
    send: (cmd) => db.send(cmd as never) as ReturnType<Send>,
    publish: async (subject, message) => (await sns.send(new PublishCommand({ TopicArn: process.env.ALERTS_TOPIC_ARN, Subject: subject, Message: message }))).MessageId,
    now: new Date(),
    tables: { shelters: process.env.SHELTERS_TABLE!, holds: process.env.HOLDS_TABLE!, alerts: process.env.ALERTS_TABLE! },
    radiusKm: Number(process.env.CLUSTER_RADIUS_KM ?? 2),
    min: Number(process.env.CLUSTER_MIN ?? 3),
  });
  console.log(JSON.stringify({ job: "checkNetwork", ...result }));
  return result;
}

export interface JobCtx {
  send: Send;
  publish: (subject: string, message: string) => Promise<string | undefined>;
  now: Date;
  tables: { shelters: string; holds: string; alerts: string };
  radiusKm: number;
  min: number;
}

/** Spec 06: find new stale episodes and full clusters, store each new alert once with its figures, then email it. */
export async function checkNetwork(c: JobCtx) {
  const { shelters } = await listShelters(c.send, c.now, c.tables);
  const views = shelters as unknown as NetView[];
  const night = nightOf(c.now);

  // Markers already written tonight: what has been alerted.
  const seen = new Set<string>();
  let startKey: Record<string, unknown> | undefined;
  do {
    const page = await c.send(
      new QueryCommand({
        TableName: c.tables.alerts,
        KeyConditionExpression: "night = :n AND begins_with(sk, :d)",
        ExpressionAttributeValues: { ":n": night, ":d": "dedupe#" },
        ProjectionExpression: "sk",
        ExclusiveStartKey: startKey,
      }),
    );
    for (const i of page.Items ?? []) seen.add((i.sk as string).slice("dedupe#".length));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  const fresh = staleEpisodes(views).filter((e) => !seen.has(e.key));
  const work: { candidate: Candidate; markers: string[] }[] = [];
  const stale = staleCandidate(fresh.map((e) => e.view));
  if (stale) work.push({ candidate: stale, markers: fresh.map((e) => e.key) });
  for (const cl of fullClusters(views, c.radiusKm, c.min)) {
    const key = `full_cluster#${cl.key}`;
    if (!seen.has(key)) work.push({ candidate: cl, markers: [key] });
  }

  const sent: { type: string; alertId: string; shelterIds: string[]; messageId?: string; emailError?: string }[] = [];
  for (const { candidate, markers } of work) {
    const createdAt = c.now.toISOString();
    const alertId = randomUUID();
    const ttl = Math.floor(c.now.getTime() / 1000) + KEEP_S;
    try {
      await c.send(
        new TransactWriteCommand({
          TransactItems: [
            ...markers.map((m) => ({ Put: { TableName: c.tables.alerts, Item: { night, sk: `dedupe#${m}`, ttl }, ConditionExpression: "attribute_not_exists(sk)" } })),
            { Put: { TableName: c.tables.alerts, Item: { night, sk: `${createdAt}#${alertId}`, alertId, type: candidate.type, createdAt, shelterIds: candidate.shelterIds, message: candidate.message, figures: candidate.figures, ttl } } },
          ],
        }),
      );
    } catch (e) {
      // Another run stored it first: nothing to send.
      if ((e as Error).name === "TransactionCanceledException") continue;
      throw e;
    }
    // Stored first, then emailed once; a failed email is logged, not retried (no duplicates), and stays in the feed.
    try {
      const messageId = await c.publish(candidate.subject, `${candidate.message}\n\n${new Date(createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST\n\nLantern is a coordination tool for volunteers and NGOs, not an official system.`);
      sent.push({ type: candidate.type, alertId, shelterIds: candidate.shelterIds, messageId });
    } catch (e) {
      console.error(JSON.stringify({ job: "checkNetwork", emailFailed: alertId, error: (e as Error).message }));
      sent.push({ type: candidate.type, alertId, shelterIds: candidate.shelterIds, emailError: (e as Error).name });
    }
  }
  return { night, shelters: views.length, alerts: sent };
}
