// Live check of spec 12: hosting, headers, CORS, sign-in wall, and how the API copes with a burst.
// Usage: DEMO_PASSWORD=... npm run check:prod
import { execFileSync } from "node:child_process";

process.env.AWS_PROFILE ??= "lantern";
const password = process.env.DEMO_PASSWORD ?? "";
if (!password) throw new Error("Set DEMO_PASSWORD");
const out = Object.fromEntries(
  JSON.parse(execFileSync("aws", ["cloudformation", "describe-stacks", "--stack-name", process.env.STACK ?? "lantern-dev", "--region", "ap-south-1", "--output", "json", "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]"], { encoding: "utf8" })) as [string, string][],
);
let failed = 0;
function check(label: string, got: unknown, want: unknown) {
  const pass = got === want;
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}: ${got}${pass ? "" : ` (want ${want})`}`);
}

// 1. Pages, without redirects (the service worker can't serve a redirected page offline).
for (const p of ["/", "/sign-in", "/caretaker", "/volunteer", "/coordinator", "/manifest.webmanifest", "/icon-192.png", "/sw.js"]) check(`GET ${p}`, (await fetch(out.WebUrl + p, { redirect: "manual" })).status, 200);
// Amplify answers 200 here, but people see our own page.
check("unknown page shows ours", (await (await fetch(out.WebUrl + "/nope")).text()).includes("This page could not be found"), true);
const page = (await fetch(out.WebUrl + "/volunteer")).headers;
for (const [h, v] of [["strict-transport-security", "max-age=31536000"], ["x-frame-options", "DENY"], ["x-content-type-options", "nosniff"], ["referrer-policy", "strict-origin-when-cross-origin"]]) check(h, page.get(h), v);
check("sw.js is never cached", (await fetch(out.WebUrl + "/sw.js")).headers.get("cache-control"), "no-cache, no-store, must-revalidate");
check("http goes to https", (await fetch(out.WebUrl.replace("https", "http") + "/", { redirect: "manual" })).headers.get("location")?.startsWith("https://"), true);

// 2. CORS: the live site and local development, nobody else.
for (const [origin, ok] of [[out.WebUrl, true], ["http://localhost:3000", true], ["https://example.com", false]] as const) {
  const res = await fetch(out.ApiUrl + "/shelters", { method: "OPTIONS", headers: { origin, "access-control-request-method": "GET", "access-control-request-headers": "authorization" } });
  check(`CORS for ${origin}`, res.headers.get("access-control-allow-origin") === origin, ok);
}

// 3. No token: refused everywhere but /health.
const routes = JSON.parse(execFileSync("aws", ["apigatewayv2", "get-routes", "--api-id", new URL(out.ApiUrl).hostname.split(".")[0], "--region", "ap-south-1", "--output", "json", "--query", "Items[].RouteKey"], { encoding: "utf8" })) as string[];
const open: string[] = [];
for (const r of routes) {
  const [method, path] = r.split(" ");
  const res = await fetch(out.ApiUrl + path.replace(/\{\w+\}/g, "x"), { method, body: method === "GET" ? undefined : "{}" });
  if (res.status !== 401) open.push(`${r} ${res.status}`);
}
check(`${routes.length} routes, open without a token`, open.join(", "), "GET /health 200");

// 4. Thirty screens refreshing at the same moment.
const auth = await fetch("https://cognito-idp.ap-south-1.amazonaws.com/", {
  method: "POST",
  headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
  body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: out.WebClientId, AuthParameters: { USERNAME: "demo-volunteer-1", PASSWORD: password } }),
});
const token = (await auth.json()).AuthenticationResult.AccessToken;
const counts: Record<string, number> = {};
const times: number[] = [];
let corsOnErrors = true;
await Promise.all(
  Array.from({ length: 30 }, () => ["/shelters", "/tonight", "/holds/mine"]).flat().map(async (p) => {
    const t = performance.now();
    const res = await fetch(out.ApiUrl + p, { headers: { authorization: `Bearer ${token}`, origin: out.WebUrl } });
    await res.text();
    counts[res.status] = (counts[res.status] ?? 0) + 1;
    if (res.status === 200) times.push(performance.now() - t);
    else if (res.headers.get("access-control-allow-origin") !== out.WebUrl) corsOnErrors = false;
  }),
);
times.sort((a, b) => a - b);
console.log(`INFO  90 requests at once: ${JSON.stringify(counts)}, median ${Math.round(times[times.length >> 1])} ms, slowest ${Math.round(times.at(-1)!)} ms`);
check("the browser can read a busy answer", corsOnErrors, true);
check("only 200, 429 or 503", Object.keys(counts).every((s) => ["200", "429", "503"].includes(s)), true);

console.log(failed ? `${failed} check(s) failed` : "All production checks passed");
process.exit(failed ? 1 : 0);
