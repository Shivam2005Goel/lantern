import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { hourLabel, isCold, OPEN_METEO_URL, tonightsLow } from "../src/lib/forecast";
import { safeSubject } from "../src/lib/alerts";
import { nightOf } from "../src/lib/status";
import type { Send } from "../src/shelters";

const KEEP_S = 30 * 24 * 60 * 60;
const IST_MS = 5.5 * 60 * 60 * 1000;
const FOOTER = "Lantern is a coordination tool for volunteers and NGOs, not an official system. In a medical emergency call 112.";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});

/** Event `{thresholdC}` forces a labelled test run (AWS invoke only; spec 07). */
export async function handler(event: { thresholdC?: unknown } = {}) {
  const test = typeof event?.thresholdC === "number";
  const result = await coldNight({
    send: (cmd) => db.send(cmd as never) as ReturnType<Send>,
    fetchForecast: async () => {
      const res = await fetch(OPEN_METEO_URL, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`open-meteo ${res.status}`);
      return res.json();
    },
    publish: async (topic, subject, message) => (await sns.send(new PublishCommand({ TopicArn: topic, Subject: subject, Message: message }))).MessageId,
    now: new Date(),
    alertsTable: process.env.ALERTS_TABLE!,
    topics: { coordinators: process.env.ALERTS_TOPIC_ARN!, volunteers: process.env.VOLUNTEER_TOPIC_ARN! },
    thresholdC: test ? (event.thresholdC as number) : Number(process.env.COLD_THRESHOLD_C ?? 7),
    test,
  });
  console.log(JSON.stringify({ job: "coldNight", ...result }));
  return result;
}

export interface ColdCtx {
  send: Send;
  fetchForecast: () => Promise<unknown>;
  publish: (topic: string, subject: string, message: string) => Promise<string | undefined>;
  now: Date;
  alertsTable: string;
  topics: { coordinators: string; volunteers: string };
  thresholdC: number;
  test: boolean;
}

/** The 18:00 run; anything else (18:30, a manual run) is the last try before telling the coordinator. */
const isFirstTry = (now: Date) => {
  const m = Math.floor(((now.getTime() + IST_MS) % 86400000) / 60000);
  return m >= 17 * 60 + 55 && m < 18 * 60 + 25;
};

async function alertOnce(c: ColdCtx, night: string, marker: string, type: string, message: string, figures: object) {
  const createdAt = c.now.toISOString();
  const alertId = randomUUID();
  const ttl = Math.floor(c.now.getTime() / 1000) + KEEP_S;
  try {
    await c.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: c.alertsTable, Item: { night, sk: `dedupe#${marker}`, ttl }, ConditionExpression: "attribute_not_exists(sk)" } },
          { Put: { TableName: c.alertsTable, Item: { night, sk: `${createdAt}#${alertId}`, alertId, type, createdAt, shelterIds: [], message, figures, ttl } } },
        ],
      }),
    );
    return alertId;
  } catch (e) {
    if ((e as Error).name === "TransactionCanceledException") return null; // already alerted tonight
    throw e;
  }
}

/** Spec 07: store tonight's low every night; on a cold night alert once and email volunteers and coordinators. */
export async function coldNight(c: ColdCtx) {
  const night = nightOf(c.now);
  const existing = (await c.send(new GetCommand({ TableName: c.alertsTable, Key: { night, sk: "forecast" } }))).Item;
  // 18:30 does nothing if 18:00 worked; a real run replaces a test forecast so tonight isn't left flagged.
  if (existing && !existing.test && !c.test) return { night, skipped: true };

  let low;
  try {
    low = tonightsLow(await c.fetchForecast(), night);
  } catch (e) {
    const error = (e as Error).message;
    if (isFirstTry(c.now) && !c.test) return { night, error, retryAt: "18:30" };
    const message = "Cold-night check: the Delhi temperature forecast could not be fetched tonight, so Lantern cannot say whether it is a cold night. Check the forecast yourself.";
    const alertId = await alertOnce(c, night, "forecast_unavailable", "forecast_unavailable", message, { error });
    if (alertId) await c.publish(c.topics.coordinators, "Lantern: cold-night forecast unavailable", `${message}\n\n${FOOTER}`).catch(() => undefined);
    return { night, error, alertId };
  }

  const cold = isCold(low.minTempC, c.thresholdC);
  await c.send(
    new PutCommand({
      TableName: c.alertsTable,
      Item: { night, sk: "forecast", ...low, thresholdC: c.thresholdC, cold, test: c.test, source: "open-meteo", fetchedAt: c.now.toISOString(), ttl: Math.floor(c.now.getTime() / 1000) + KEEP_S },
    }),
  );
  if (!cold) return { night, ...low, thresholdC: c.thresholdC, cold };

  const label = c.test ? ` (test threshold ${c.thresholdC} °C)` : ` (threshold ${c.thresholdC} °C)`;
  const message = `Cold night: Delhi forecast low ${low.minTempC} °C around ${hourLabel(low.minAt)}${label}. More people sleeping outside will be at risk. Patrol routes are ready in the app.`;
  const alertId = await alertOnce(c, night, c.test ? "cold_night#test" : "cold_night", "cold_night", message, { ...low, thresholdC: c.thresholdC, test: c.test });
  if (!alertId) return { night, ...low, thresholdC: c.thresholdC, cold, repeat: true };

  const subject = safeSubject(`Lantern: cold night, low ${low.minTempC} C${c.test ? " (TEST)" : ""}`);
  const body = `${message.replace(/°/g, " deg")}\n\n${FOOTER}`;
  const sent: Record<string, string | undefined> = {};
  for (const [who, topic] of Object.entries(c.topics)) {
    try {
      sent[who] = await c.publish(topic, subject, body);
    } catch (e) {
      console.error(JSON.stringify({ job: "coldNight", emailFailed: who, error: (e as Error).message }));
    }
  }
  return { night, ...low, thresholdC: c.thresholdC, cold, test: c.test, alertId, sent };
}
