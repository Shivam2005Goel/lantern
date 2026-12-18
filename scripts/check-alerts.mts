// Live check of spec 06 (alerts) against the deployed stack. Changes demo shelters for a moment and restores them.
// Usage: DEMO_PASSWORD=... npm run check:alerts
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const password = process.env.DEMO_PASSWORD ?? "";
if (!password) throw new Error("Set DEMO_PASSWORD");
const aws = (...args: string[]) => execFileSync("aws", [...args, "--region", "ap-south-1", "--output", "json"], { encoding: "utf8" });
const out = Object.fromEntries(JSON.parse(aws("cloudformation", "describe-stacks", "--stack-name", stack, "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]")) as [string, string][]);
const jobFn = JSON.parse(aws("cloudformation", "describe-stack-resource", "--stack-name", stack, "--logical-resource-id", "CheckNetworkFunction", "--query", "StackResourceDetail.PhysicalResourceId"));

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
const call = async (method: string, path: string, token: string, body?: unknown) => {
  const res = await fetch(out.ApiUrl + path, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
function runJob(): { alerts: { type: string; shelterIds: string[]; messageId?: string; emailError?: string }[] } {
  const file = join(tmpdir(), `lantern-check-${Date.now()}.json`);
  aws("lambda", "invoke", "--function-name", jobFn, file);
  const r = JSON.parse(readFileSync(file, "utf8"));
  rmSync(file);
  return r;
}
let failed = 0;
function check(label: string, pass: boolean, detail: unknown = "") {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail === "" ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}

const [coord, vol] = await Promise.all([signIn("demo-coordinator"), signIn("demo-volunteer-1")]);
const shelters = (await call("GET", "/shelters", coord)).json.shelters as { shelterId: string; lastFreeBeds: number; openState: string; updatedAt: string; status: string }[];
const byId = new Map(shelters.map((s) => [s.shelterId, s]));
const STALE = "demo-10";
const CLUSTER = ["demo-01", "demo-02", "demo-03", "demo-04", "demo-05"]; // all within 2 km of Kashmere Gate
const setUpdatedAt = (id: string, at: string) =>
  aws("dynamodb", "update-item", "--table-name", `${stack}-shelters`, "--key", JSON.stringify({ shelterId: { S: id } }), "--update-expression", "SET updatedAt = :u", "--expression-attribute-values", JSON.stringify({ ":u": { S: at } }));

// Anything already stale tonight is alerted by this first run too; settle it so the checks below see only our changes.
runJob();
try {
  // 1. A shelter left 3 h 5 min without an update → one stale alert naming it, emailed.
  check(`${STALE} starts fresh`, byId.get(STALE)!.status !== "stale", byId.get(STALE)!.status);
  setUpdatedAt(STALE, new Date(Date.now() - 185 * 60000).toISOString());
  const r1 = runJob();
  const stale = r1.alerts.filter((a) => a.type === "stale");
  check("one stale alert naming it", stale.length === 1 && stale[0].shelterIds.includes(STALE), stale.map((a) => a.shelterIds));
  check("emailed through SNS", !!stale[0]?.messageId, stale[0]?.messageId ?? stale[0]?.emailError);
  check("a second run adds nothing", runJob().alerts.length === 0);

  // 2. Five neighbouring shelters full → one full-cluster alert.
  for (const id of CLUSTER) await call("PUT", `/shelters/${id}/beds`, coord, { freeBeds: byId.get(id)!.lastFreeBeds, openState: "full" });
  const r2 = runJob();
  const cl = r2.alerts.filter((a) => a.type === "full_cluster");
  check("one full-cluster alert with all 5", cl.length === 1 && CLUSTER.every((id) => cl[0].shelterIds.includes(id)), cl.map((a) => a.shelterIds));
  check("cluster alert emailed", !!cl[0]?.messageId);
  check("again: nothing new", runJob().alerts.length === 0);

  // 3. Feed.
  const feed = await call("GET", "/alerts", coord);
  const types = (feed.json.alerts as { type: string; message: string }[]).map((a) => a.type);
  check("coordinator feed has both, newest first", feed.status === 200 && types[0] === "full_cluster" && types.includes("stale"), types);
  console.log("      " + feed.json.alerts[0].message);
  check("volunteer gets 403", (await call("GET", "/alerts", vol)).status === 403);
} finally {
  setUpdatedAt(STALE, byId.get(STALE)!.updatedAt);
  for (const id of CLUSTER) await call("PUT", `/shelters/${id}/beds`, coord, { freeBeds: byId.get(id)!.lastFreeBeds, openState: byId.get(id)!.openState });
}
console.log(failed ? `${failed} check(s) failed` : "All alert checks passed");
process.exit(failed ? 1 : 0);
