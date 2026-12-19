// Live check of spec 07 (cold night) against the deployed stack. Uses a labelled test threshold, then restores tonight's real forecast.
// Usage: DEMO_PASSWORD=... npm run check:coldnight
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
const fn = JSON.parse(aws("cloudformation", "describe-stack-resource", "--stack-name", stack, "--logical-resource-id", "ColdNightFunction", "--query", "StackResourceDetail.PhysicalResourceId"));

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
const get = async (path: string, token: string) => {
  const res = await fetch(out.ApiUrl + path, { headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, json: await res.json().catch(() => null) };
};
function invoke(payload?: object) {
  const file = join(tmpdir(), `lantern-cold-${Date.now()}.json`);
  aws("lambda", "invoke", "--function-name", fn, ...(payload ? ["--cli-binary-format", "raw-in-base64-out", "--payload", JSON.stringify(payload)] : []), file);
  const r = JSON.parse(readFileSync(file, "utf8"));
  rmSync(file);
  return r;
}
let failed = 0;
function check(label: string, pass: boolean, detail: unknown = "") {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail === "" ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}

const [vol, care, coord] = await Promise.all([signIn("demo-volunteer-1"), signIn("demo-caretaker-01"), signIn("demo-coordinator")]);

// 1. A real run stores tonight's forecast (it is warm this week, so no alert).
const real = invoke();
check("real run reads Open-Meteo and stores tonight's low", typeof (real.minTempC ?? null) === "number" || real.skipped === true, real);
const t1 = await get("/tonight", vol);
check("GET /tonight for a volunteer", t1.status === 200 && typeof t1.json.forecast?.minTempC === "number", t1.json.forecast);

try {
  // 2. A labelled test threshold above tonight's low: one cold-night alert, emailed to both topics.
  const test = invoke({ thresholdC: 30 });
  // One alert per night: a second run of this check on the same night sends nothing.
  if (test.repeat) console.log("INFO  already alerted tonight by an earlier run, so no new email");
  check("test threshold 30 °C: cold, labelled test", test.cold === true && (test.test === true || test.repeat === true), { minTempC: test.minTempC, alertId: !!test.alertId });
  if (!test.repeat) check("emailed to coordinators and volunteers", !!test.sent?.coordinators && !!test.sent?.volunteers, test.sent);
  check("run again: no new alert", invoke({ thresholdC: 30 }).repeat === true);
  for (const [who, tok] of [["volunteer", vol], ["caretaker", care], ["coordinator", coord]] as const) {
    const f = (await get("/tonight", tok)).json.forecast;
    check(`${who} sees cold: true, test: true`, f?.cold === true && f?.test === true);
  }
  const feed = (await get("/alerts", coord)).json.alerts as { type: string; message: string }[];
  const cold = feed.find((a) => a.type === "cold_night");
  check("cold-night alert in the coordinator feed, marked test", !!cold && cold.message.includes("test threshold 30"), cold?.message);
} finally {
  // 3. A real run replaces the test forecast so tonight isn't left flagged.
  const restored = invoke();
  const f = (await get("/tonight", vol)).json.forecast;
  check("real forecast restored, not cold, not test", f?.test === false && f?.cold === (f?.minTempC <= 7), { restored: restored.minTempC, forecast: f });
}
console.log(failed ? `${failed} check(s) failed` : "All cold-night checks passed");
process.exit(failed ? 1 : 0);
