// Loads the 25 demo shelters (spec 01) and demo accounts (spec 02). Re-running resets them.
// Usage: DEMO_PASSWORD=... npm run db:seed   (env: AWS_PROFILE, default "lantern"; STACK, default "lantern-dev")
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { promisify } from "node:util";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const password = process.env.DEMO_PASSWORD ?? "";
if (!/^(?=.*\d).{8,}$/.test(password)) {
  console.error("Set DEMO_PASSWORD (8+ characters with a number). It is never stored in the repo.");
  process.exit(1);
}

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

// removeUndefinedValues: optional fields (shelterId, phone) are simply left out of the item.
const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "ap-south-1" }), { marshallOptions: { removeUndefinedValues: true } });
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

// Spec 07: public outreach landmarks for patrol routes. Name and position only; nothing about people.
const hotspots: { hotspotId: string; name: string; lat: number; lng: number }[] = JSON.parse(readFileSync(new URL("./demo-hotspots.json", import.meta.url), "utf8"));
for (const h of hotspots) {
  await db.send(new PutCommand({ TableName: `${stack}-hotspots`, Item: { ...h, active: true, demo: true } }));
}
console.log(`Seeded ${hotspots.length} demo outreach points into ${stack}-hotspots`);

// --- Demo accounts (spec 02). Uses the AWS CLI, so no Cognito SDK dependency. ---
const run = promisify(execFile);
async function aws(...args: string[]) {
  // shortcut: the demo password is passed as a CLI argument, visible to local process listings while it runs; fine on a dev machine.
  const { stdout } = await run("aws", [...args, "--region", "ap-south-1", "--output", "json"]);
  return stdout.trim() ? JSON.parse(stdout) : {};
}

const poolId: string = await aws("cloudformation", "describe-stacks", "--stack-name", stack, "--query", "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue | [0]");

interface DemoUser {
  username: string;
  role: "caretaker" | "volunteer" | "coordinator";
  name: string;
  shelterId?: string;
  phone?: string;
}

const demoUsers: DemoUser[] = [
  ...shelters.map((s, i) => ({ username: `demo-caretaker-${String(i + 1).padStart(2, "0")}`, role: "caretaker" as const, name: `Demo Caretaker · ${s.area}`, shelterId: s.id })),
  ...[1, 2, 3].map((n) => ({ username: `demo-volunteer-${n}`, role: "volunteer" as const, name: `Demo Volunteer ${n}`, phone: `+91000000010${n}` })),
  { username: "demo-coordinator", role: "coordinator", name: "Demo Coordinator" },
];

async function upsertUser(u: DemoUser) {
  const pool = ["--user-pool-id", poolId, "--username", u.username];
  try {
    await aws("cognito-idp", "admin-create-user", ...pool, "--message-action", "SUPPRESS");
  } catch (e) {
    if (!String((e as { stderr?: string }).stderr ?? e).includes("UsernameExistsException")) throw e;
  }
  await aws("cognito-idp", "admin-set-user-password", ...pool, "--password", password, "--permanent");
  await aws("cognito-idp", "admin-enable-user", ...pool); // in case it was switched off in the dashboard
  await aws("cognito-idp", "admin-add-user-to-group", ...pool, "--group-name", u.role);
  const got = await aws("cognito-idp", "admin-get-user", ...pool);
  const sub = (got.UserAttributes as { Name: string; Value: string }[]).find((a) => a.Name === "sub")!.Value;
  await db.send(
    new PutCommand({
      TableName: `${stack}-users`,
      Item: { userId: sub, username: u.username, role: u.role, name: u.name, shelterId: u.shelterId, phone: u.phone, lang: "hi", demo: true },
    }),
  );
}

for (let i = 0; i < demoUsers.length; i += 6) await Promise.all(demoUsers.slice(i, i + 6).map(upsertUser));
console.log(`Seeded ${demoUsers.length} demo accounts into ${poolId.replace(/_.*/, "_…")} and ${stack}-users`);
