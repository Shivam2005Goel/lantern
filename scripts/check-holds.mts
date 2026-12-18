// Live check of spec 05 (holds) against the deployed API. Uses demo shelter demo-06 and the demo accounts.
// Usage: DEMO_PASSWORD=... npm run check:holds   (restores demo-06 to its count at the start; takes ~2 min for the expiry check)
import { execFileSync } from "node:child_process";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const password = process.env.DEMO_PASSWORD ?? "";
if (!password) throw new Error("Set DEMO_PASSWORD");
const aws = (...args: string[]) => execFileSync("aws", [...args, "--region", "ap-south-1", "--output", "json"], { encoding: "utf8" });
const out = Object.fromEntries(JSON.parse(aws("cloudformation", "describe-stacks", "--stack-name", stack, "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]")) as [string, string][]);
const SHELTER = "demo-06";

async function signIn(username: string): Promise<string> {
  const res = await fetch("https://cognito-idp.ap-south-1.amazonaws.com/", {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
    body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: out.WebClientId, AuthParameters: { USERNAME: username, PASSWORD: password } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${username}: ${body.__type}`);
  return body.AuthenticationResult.AccessToken;
}
async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(out.ApiUrl + path, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
let failed = 0;
function check(label: string, pass: boolean, detail: unknown = "") {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail === "" ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const [v1, v2, v3, coord, care6, care1] = await Promise.all(["demo-volunteer-1", "demo-volunteer-2", "demo-volunteer-3", "demo-coordinator", "demo-caretaker-06", "demo-caretaker-01"].map(signIn));
const view = async () => (await call("GET", "/shelters", v1)).json.shelters.find((s: { shelterId: string }) => s.shelterId === SHELTER);
const start = await view();
const group = start.serves[0];
const setBeds = (freeBeds: number) => call("PUT", `/shelters/${SHELTER}/beds`, coord, { freeBeds, openState: "open" });
// End any active holds the demo accounts still have from an earlier run.
for (const t of [v1, v2, v3, coord]) {
  const mine = (await call("GET", "/holds/mine", t)).json;
  if (mine.active) await call("POST", `/holds/${mine.active.holdId}/cancel`, t);
}

try {
  // 1. No double-booking: 4 callers race for 2 beds, 1 bed each.
  await setBeds(2);
  const race = await Promise.all([v1, v2, v3, coord].map((t) => call("POST", "/holds", t, { shelterId: SHELTER, beds: 1, groupType: group })));
  const won = race.filter((r) => r.status === 201);
  check("4 racing holds for 2 beds: exactly 2 succeed", won.length === 2, race.map((r) => r.status).join(","));
  check("losers get 409 (not_available or busy)", race.filter((r) => r.status !== 201).every((r) => r.status === 409 && ["not_available", "busy"].includes(r.json.error)));
  const s = await view();
  check("shelter shows 0 available, 2 held, count still 2", s.availableBeds === 0 && s.heldBeds === 2 && s.lastFreeBeds === 2, `${s.status} available ${s.availableBeds}, held ${s.heldBeds}`);

  // 2. Caretaker sees them as Incoming; nothing about the volunteer.
  const upd = (await call("GET", `/shelters/${SHELTER}/updates`, care6)).json;
  check("caretaker sees 2 incoming holds", upd.incoming?.length === 2, upd.incoming?.map((h: { beds: number }) => h.beds));
  check("incoming holds carry no volunteer id", upd.incoming.every((h: object) => !("volunteerId" in h)));

  // 3. Permissions.
  const first = won[0].json.hold.holdId;
  const owner = [v1, v2, v3, coord][race.indexOf(won[0])];
  const other = owner === v1 ? v2 : v1;
  check("another volunteer cancelling → 403", (await call("POST", `/holds/${first}/cancel`, other === coord ? v3 : other)).status === 403);
  check("caretaker of another shelter arriving → 403", (await call("POST", `/holds/${first}/arrive`, care1)).status === 403);
  check("volunteer marking arrival → 403", (await call("POST", `/holds/${first}/arrive`, v1)).status === 403);
  check("second hold by the same caller → 409 one_hold", (await call("POST", "/holds", owner, { shelterId: SHELTER, beds: 1, groupType: group })).json.error === "one_hold");

  // 4. Arrival lowers the count, no jump in available.
  const arr = await call("POST", `/holds/${first}/arrive`, care6);
  check("own caretaker marks arrival", arr.status === 200 && arr.json.hold.status === "arrived", arr.status);
  const s2 = await view();
  check("after arrival: count 1, held 1, available 0", s2.lastFreeBeds === 1 && s2.heldBeds === 1 && s2.availableBeds === 0, `${s2.lastFreeBeds}/${s2.heldBeds}/${s2.availableBeds}`);
  const hist = (await call("GET", `/shelters/${SHELTER}/updates`, care6)).json.updates[0];
  check("history records the arrival", hist.source === "arrival" && hist.freeBeds === 1);

  // 5. Cancel frees the bed.
  const second = won[1].json.hold.holdId;
  const owner2 = [v1, v2, v3, coord][race.indexOf(won[1])];
  check("owner cancels", (await call("POST", `/holds/${second}/cancel`, owner2)).json.hold?.status === "cancelled");
  const s3 = await view();
  check("cancel frees the bed", s3.availableBeds === 1 && s3.heldBeds === 0, `${s3.availableBeds}`);

  // 6. Expiry: a hold written straight to the table with 1 minute left frees its bed on its own, then the job marks it.
  const now = Date.now();
  const id = `check-${now}`;
  aws("dynamodb", "put-item", "--table-name", `${stack}-holds`, "--item", JSON.stringify({
    holdId: { S: id }, shelterId: { S: SHELTER }, beds: { N: "1" }, groupType: { S: group }, volunteerId: { S: "check-script" }, status: { S: "active" },
    createdAt: { S: new Date(now - 29 * 60000).toISOString() }, expiresAt: { S: new Date(now + 60000).toISOString() }, ttl: { N: String(Math.floor(now / 1000) + 86400) },
  }));
  check("1-minute hold counts while active", (await view()).availableBeds === 0);
  await sleep(65000);
  check("after expiry the bed is free with no job run", (await view()).availableBeds === 1);
  const fn = JSON.parse(aws("cloudformation", "describe-stack-resource", "--stack-name", stack, "--logical-resource-id", "ExpireHoldsFunction", "--query", "StackResourceDetail.PhysicalResourceId"));
  aws("lambda", "invoke", "--function-name", fn, process.platform === "win32" ? "NUL" : "/dev/null");
  const item = JSON.parse(aws("dynamodb", "get-item", "--table-name", `${stack}-holds`, "--key", JSON.stringify({ holdId: { S: id } }))).Item;
  check("expiry job marks it expired", item.status.S === "expired");
} finally {
  await setBeds(start.lastFreeBeds);
}
console.log(failed ? `${failed} check(s) failed` : "All hold checks passed");
process.exit(failed ? 1 : 0);
