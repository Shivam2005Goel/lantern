// Spec 12: build the web app as static files and publish them to Amplify Hosting. Usage: npm run web:deploy
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.AWS_PROFILE ??= "lantern";
const stack = process.env.STACK ?? "lantern-dev";
const aws = (...args: string[]) => JSON.parse(execFileSync("aws", [...args, "--region", "ap-south-1", "--output", "json"], { encoding: "utf8" }));
const out = Object.fromEntries(aws("cloudformation", "describe-stacks", "--stack-name", stack, "--query", "Stacks[0].Outputs[].[OutputKey,OutputValue]") as [string, string][]);

const root = fileURLToPath(new URL("..", import.meta.url));
// Settings come from the stack, so a clean clone needs no .env.local. All three are public browser values.
execSync("npm run build", {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_API_URL: out.ApiUrl,
    NEXT_PUBLIC_COGNITO_CLIENT_ID: out.WebClientId,
    NEXT_PUBLIC_LOCATION_API_KEY: aws("location", "describe-key", "--key-name", out.MapsApiKeyName).Key,
  },
});

const dir = join(root, "apps/web/out");
const files = new Map(
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const path = join(f.parentPath, f.name);
      return [path.slice(dir.length + 1).replaceAll("\\", "/"), readFileSync(path)] as const;
    }),
);
const target = { appId: out.WebAppId, branchName: "main" };
const request = join(tmpdir(), `lantern-deploy-${Date.now()}.json`);
writeFileSync(request, JSON.stringify({ ...target, fileMap: Object.fromEntries([...files].map(([name, body]) => [name, createHash("md5").update(body).digest("hex")])) }));
const { jobId, fileUploadUrls } = aws("amplify", "create-deployment", "--cli-input-json", `file://${request}`) as { jobId: string; fileUploadUrls: Record<string, string> };
rmSync(request);

async function upload([name, url]: [string, string], tries = 4): Promise<void> {
  const res = await fetch(url, { method: "PUT", body: files.get(name)! }).catch((e) => {
    if (tries <= 1) throw e;
  });
  if (!res) return upload([name, url], tries - 1);
  if (!res.ok) throw new Error(`upload ${name}: ${res.status}`);
}
// Six at a time: opening every connection at once times out on a slow network.
const uploads = Object.entries(fileUploadUrls);
for (let i = 0; i < uploads.length; i += 6) await Promise.all(uploads.slice(i, i + 6).map((u) => upload(u)));
const job = ["--app-id", target.appId, "--branch-name", target.branchName, "--job-id", jobId];
aws("amplify", "start-deployment", ...job);
let status = "PENDING";
while (!["SUCCEED", "FAILED", "CANCELLED"].includes(status)) {
  await new Promise((r) => setTimeout(r, 3000));
  status = aws("amplify", "get-job", ...job).job.summary.status;
}
console.log(`${files.size} files, ${status}: ${out.WebUrl}`);
process.exit(status === "SUCCEED" ? 0 : 1);
