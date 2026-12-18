// Run a deployed scheduled job once and print what it did (spec 06: no Docker, so no `sam local invoke`).
// Usage: npm run job:stale | npm run job:coldnight [-- <test threshold °C>]
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const logical = process.argv[2];
if (!logical) throw new Error("Give the job's logical id, e.g. CheckNetworkFunction");
const base = ["--region", "ap-south-1", "--profile", process.env.AWS_PROFILE ?? "lantern"];
const stack = process.env.STACK ?? "lantern-dev";
const fn = execFileSync("aws", ["cloudformation", "describe-stack-resource", "--stack-name", stack, "--logical-resource-id", logical, "--query", "StackResourceDetail.PhysicalResourceId", "--output", "text", ...base], { encoding: "utf8" }).trim();
const out = join(tmpdir(), `lantern-job-${Date.now()}.json`);
// A number after the job forces a labelled test threshold (cold-night job only, spec 07).
const testThreshold = process.argv[3] === undefined ? null : Number(process.argv[3]);
if (testThreshold !== null && !Number.isFinite(testThreshold)) throw new Error("The test threshold must be a number");
const payload = testThreshold === null ? [] : ["--cli-binary-format", "raw-in-base64-out", "--payload", JSON.stringify({ thresholdC: testThreshold })];
execFileSync("aws", ["lambda", "invoke", "--function-name", fn, ...payload, out, ...base], { stdio: ["ignore", "ignore", "inherit"] });
console.log(readFileSync(out, "utf8"));
rmSync(out);
