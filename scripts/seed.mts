// Loads the 25 demo shelters (spec 01-data-model.md). Re-running resets them.
// Usage: npm run db:seed   (env: AWS_PROFILE, default "lantern"; STACK, default "lantern-dev")
import { existsSync, readFileSync } from "node:fs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";

interface DemoShelter {
  id: string;
  area: string;
  lat: number;
  lng: number;
  serves: string[];
  capacity: number;
  freeBeds: number;
  openState: "open" | "full" | "closed";
  minutesAgo: number;
}

const shelters: DemoShelter[] = JSON.parse(readFileSync(new URL("./demo-shelters.json", import.meta.url), "utf8"));
// Real phones for filming the demo live in a git-ignored file: { "demo-01": "+91..." }.
const phonesFile = new URL("./demo-phones.local.json", import.meta.url);
const phones: Record<string, string> = existsSync(phonesFile) ? JSON.parse(readFileSync(phonesFile, "utf8")) : {};

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "ap-south-1" }));
const now = Date.now();
const ttl = Math.floor(now / 1000) + 30 * 24 * 60 * 60;

for (const [i, s] of shelters.entries()) {
  const updatedAt = new Date(now - s.minutesAgo * 60000).toISOString();
  await db.send(
    new PutCommand({
      TableName: `${stack}-shelters`,
      Item: {
        shelterId: s.id,
        name: `Demo Shelter · ${s.area}`,
        area: s.area,
        address: `Demo address, ${s.area}, Delhi`,
        lat: s.lat,
        lng: s.lng,
        serves: s.serves,
        capacity: s.capacity,
        freeBeds: s.freeBeds,
        openState: s.openState,
        updatedAt,
        updatedBy: "seed",
        // Placeholder that can't be dialled, unless a local demo phone is set.
        caretakerPhone: phones[s.id] ?? `+9100000000${String(i + 1).padStart(2, "0")}`,
        holdSeq: 0,
        demo: true,
      },
    }),
  );
  await db.send(
    new PutCommand({
      TableName: `${stack}-bedUpdates`,
      Item: { shelterId: s.id, at: updatedAt, freeBeds: s.freeBeds, openState: s.openState, byUserId: "seed", byRole: "coordinator", clientUpdateId: "seed", ttl, demo: true },
    }),
  );
}
console.log(`Seeded ${shelters.length} demo shelters into ${stack}-shelters`);
