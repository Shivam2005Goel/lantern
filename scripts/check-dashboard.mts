// Live check of spec 08 against the deployed API. Creates a test shelter, account and outreach point, then removes them.
// Usage: DEMO_PASSWORD=... npm run check:dashboard
import { execFileSync } from "node:child_process";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const demoPassword = process.env.DEMO_PASSWORD ?? "";
if (!demoPassword) throw new Error("Set DEMO_PASSWORD");
const aws = (...args: string[]) => execFileSync("aws", [...args, "--region", "ap-south-1", "--output", "json"], { encoding: "utf8" });
const out = Object.fromEntries(JSON.parse(aws("cloudformation", "describe-stacks", "--stack-name", stack, "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]")) as [string, string][]);

async function signIn(username: string, password = demoPassword): Promise<string | null> {
  const res = await fetch("https://cognito-idp.ap-south-1.amazonaws.com/", {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
    body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: out.WebClientId, AuthParameters: { USERNAME: username, PASSWORD: password } }),
  });
  return res.ok ? (await res.json()).AuthenticationResult.AccessToken : null;
}
async function call(method: string, path: string, token: string | null, body?: unknown) {
  const res = await fetch(out.ApiUrl + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
let failed = 0;
function check(label: string, got: unknown, want: unknown) {
  const pass = got === want;
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}: ${got}${pass ? "" : ` (want ${want})`}`);
}

const [coord, vol, care] = await Promise.all([signIn("demo-coordinator"), signIn("demo-volunteer-1"), signIn("demo-caretaker-01")]);
const routes: [string, string][] = [["GET", "/night"], ["GET", "/users"], ["POST", "/users"], ["PUT", "/users/x"], ["POST", "/users/x/password"], ["POST", "/shelters"], ["PUT", "/shelters/demo-01"], ["POST", "/hotspots"], ["PUT", "/hotspots/demo-h01"]];
for (const [who, token, want] of [["no token", null, 401], ["volunteer", vol, 403], ["caretaker", care, 403]] as const) {
  const got = await Promise.all(routes.map(([m, p]) => call(m, p, token, m === "GET" ? undefined : {})));
  check(`${who}: all ${routes.length} management routes refuse`, got.every((r) => r.status === want), true);
}

const username = `check-${Date.now().toString(36)}`;
let shelterId = "";
let hotspotId = "";
let userId = "";
try {
  const n = await call("GET", "/night", coord);
  check("night chart", n.status, 200);
  console.log(`      night ${n.json.night}, ${n.json.points.length} points, last ${JSON.stringify(n.json.points.at(-1))}`);

  const details = { name: "Check Shelter (test)", area: "Test", address: "Test", lat: 28.65, lng: 77.2, serves: ["men"], capacity: 10, caretakerPhone: "+910000000099" };
  const made = await call("POST", "/shelters", coord, details);
  check("add a shelter", made.status, 201);
  shelterId = made.json.shelterId;
  const view = async () => (await call("GET", "/shelters", coord)).json.shelters.find((s: { shelterId: string }) => s.shelterId === shelterId);
  const fresh = await view();
  check("new shelter is Stale with no beds offered", `${fresh.status} ${fresh.availableBeds} ${fresh.ageMinutes}`, "stale null null");
  check("bad position", (await call("POST", "/shelters", coord, { ...details, lat: 77, lng: 28 })).json.field, "position");

  const person = { name: "Check Caretaker (test)", phone: "", shelterId };
  const added = await call("POST", "/users", coord, { ...person, username, role: "caretaker" });
  check("add a caretaker", added.status, 201);
  userId = added.json.userId;
  check("same username again", (await call("POST", "/users", coord, { ...person, username, role: "caretaker" })).status, 409);
  const token = await signIn(username, added.json.password);
  check("caretaker signs in with the one-time-shown password", !!token, true);
  check("updates own shelter", (await call("PUT", `/shelters/${shelterId}/beds`, token, { freeBeds: 8, openState: "open" })).status, 200);
  check("count shows", (await view()).availableBeds, 8);
  check("capacity below free beds", (await call("PUT", `/shelters/${shelterId}`, coord, { ...details, capacity: 7 })).status, 409);
  check("edit details", (await call("PUT", `/shelters/${shelterId}`, coord, { ...details, capacity: 12 })).status, 200);
  check("count untouched by the edit", (await view()).lastFreeBeds, 8);

  check("move to another shelter", (await call("PUT", `/users/${userId}`, coord, { ...person, shelterId: "demo-25", active: true })).status, 200);
  check("old shelter now refuses, same token", (await call("PUT", `/shelters/${shelterId}/beds`, token, { freeBeds: 1, openState: "open" })).status, 403);

  const reset = await call("POST", `/users/${userId}/password`, coord);
  check("reset password", reset.status, 200);
  check("old password fails", await signIn(username, added.json.password), null);
  check("new password works", !!(await signIn(username, reset.json.password)), true);

  check("switch off", (await call("PUT", `/users/${userId}`, coord, { ...person, shelterId: "demo-25", active: false })).status, 200);
  check("old token refused at once", (await call("GET", "/me", token)).status, 403);
  check("sign-in fails", await signIn(username, reset.json.password), null);
  check("switch on", (await call("PUT", `/users/${userId}`, coord, { ...person, shelterId: "demo-25", active: true })).status, 200);
  check("sign-in works again", !!(await signIn(username, reset.json.password)), true);

  const users = (await call("GET", "/users", coord)).json.users as { userId: string; me: boolean }[];
  const own = users.find((u) => u.me)!;
  check("own account can't be switched off", (await call("PUT", `/users/${own.userId}`, coord, { name: "x", active: false })).status, 409);

  const spot = { name: "Check point (test)", lat: 28.65, lng: 77.2, active: false };
  const h = await call("POST", "/hotspots", coord, spot);
  check("add an outreach point", h.status, 201);
  hotspotId = h.json.hotspotId;
  const sees = async (t: string | null) => (await call("GET", "/hotspots", t)).json.hotspots.some((x: { hotspotId: string }) => x.hotspotId === hotspotId);
  check("switched off: coordinator sees it, volunteer doesn't", `${await sees(coord)} ${await sees(vol)}`, "true false");
  await call("PUT", `/hotspots/${hotspotId}`, coord, { ...spot, active: true });
  check("switched on: volunteer sees it", await sees(vol), true);
} finally {
  const drop = (table: string, key: Record<string, string>) => aws("dynamodb", "delete-item", "--table-name", `${stack}-${table}`, "--key", JSON.stringify(Object.fromEntries(Object.entries(key).map(([k, v]) => [k, { S: v }]))));
  if (shelterId) {
    const history = JSON.parse(aws("dynamodb", "query", "--table-name", `${stack}-bedUpdates`, "--key-condition-expression", "shelterId = :s", "--expression-attribute-values", JSON.stringify({ ":s": { S: shelterId } }))).Items as { at: { S: string } }[];
    for (const u of history) drop("bedUpdates", { shelterId, at: u.at.S });
    drop("shelters", { shelterId });
  }
  if (hotspotId) drop("hotspots", { hotspotId });
  if (userId) {
    drop("users", { userId });
    aws("cognito-idp", "admin-delete-user", "--user-pool-id", out.UserPoolId, "--username", username);
  }
  console.log("Test rows removed");
}
console.log(failed ? `${failed} check(s) failed` : "All dashboard checks passed");
process.exit(failed ? 1 : 0);
