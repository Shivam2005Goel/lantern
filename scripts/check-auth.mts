// Live check of spec 02 acceptance criteria 1-3 against the deployed API.
// Usage: DEMO_PASSWORD=... npm run check:auth   (writes back each shelter's current count, so only updatedAt changes)
import { execFileSync } from "node:child_process";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const password = process.env.DEMO_PASSWORD ?? "";
if (!password) throw new Error("Set DEMO_PASSWORD");

const outputs: [string, string][] = JSON.parse(
  execFileSync("aws", ["cloudformation", "describe-stacks", "--stack-name", stack, "--region", "ap-south-1", "--output", "json", "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]"], { encoding: "utf8" }),
);
const out = Object.fromEntries(outputs);
const api = out.ApiUrl;
const clientId = out.WebClientId;

async function signIn(username: string): Promise<string> {
  const res = await fetch("https://cognito-idp.ap-south-1.amazonaws.com/", {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
    body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: clientId, AuthParameters: { USERNAME: username, PASSWORD: password } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${username}: ${body.__type}`);
  return body.AuthenticationResult.AccessToken;
}

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(api + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
}

let failed = 0;
function check(label: string, got: unknown, want: unknown) {
  const pass = got === want;
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}: ${got}${pass ? "" : ` (want ${want})`}`);
}

// 1. No token: everything but /health is 401.
check("no token GET /health", (await call("GET", "/health")).status, 200);
for (const [m, p] of [["GET", "/shelters"], ["GET", "/me"], ["PUT", "/shelters/demo-01/beds"]]) check(`no token ${m} ${p}`, (await call(m, p, undefined, m === "PUT" ? {} : undefined)).status, 401);

const caretaker = await signIn("demo-caretaker-01");
const volunteer = await signIn("demo-volunteer-1");
const coordinator = await signIn("demo-coordinator");

const me = await call("GET", "/me", caretaker);
check("caretaker /me role", me.json?.role, "caretaker");
check("caretaker /me shelterId", me.json?.shelterId, "demo-01");

const list = await call("GET", "/shelters", volunteer);
check("volunteer GET /shelters", list.status, 200);
check("shelter count", list.json?.shelters?.length, 25);
const current = (id: string) => {
  const s = list.json.shelters.find((x: { shelterId: string }) => x.shelterId === id);
  const openState = s.status === "closed" ? "closed" : s.status === "full" && s.lastFreeBeds > 0 ? "full" : "open";
  return { freeBeds: s.lastFreeBeds, openState };
};

// 2. Caretaker: own shelter only.
check("caretaker PUT own demo-01", (await call("PUT", "/shelters/demo-01/beds", caretaker, current("demo-01"))).status, 200);
check("caretaker PUT other demo-02", (await call("PUT", "/shelters/demo-02/beds", caretaker, current("demo-02"))).status, 403);
// 3. Volunteer never; coordinator any.
check("volunteer PUT demo-01", (await call("PUT", "/shelters/demo-01/beds", volunteer, current("demo-01"))).status, 403);
check("coordinator PUT demo-02", (await call("PUT", "/shelters/demo-02/beds", coordinator, current("demo-02"))).status, 200);
check("caretaker bad body", (await call("PUT", "/shelters/demo-01/beds", caretaker, { freeBeds: -1, openState: "open" })).status, 400);

console.log(failed ? `${failed} check(s) failed` : "All checks passed");
process.exit(failed ? 1 : 0);
