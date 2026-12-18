// Subscribe an email address to coordinator alerts (spec 06). The address goes to AWS only; it is never stored in the repo.
// Usage: npm run alerts:subscribe -- someone@example.org              coordinator alerts (spec 06)
//        npm run alerts:subscribe -- --volunteers someone@example.org cold-night emails for volunteers (spec 07)
// AWS emails a confirmation link that must be clicked.
import { execFileSync } from "node:child_process";

const volunteers = process.argv.includes("--volunteers");
const email = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Give one email address");
const base = ["--region", "ap-south-1", "--profile", process.env.AWS_PROFILE ?? "lantern"];
const stack = process.env.STACK ?? "lantern-dev";
const topic = execFileSync("aws", ["cloudformation", "describe-stacks", "--stack-name", stack, "--query", `Stacks[0].Outputs[?OutputKey=='${volunteers ? "VolunteerTopicArn" : "AlertsTopicArn"}'].OutputValue`, "--output", "text", ...base], { encoding: "utf8" }).trim();
execFileSync("aws", ["sns", "subscribe", "--topic-arn", topic, "--protocol", "email", "--notification-endpoint", email, ...base], { stdio: "ignore" });
console.log("Subscribed. AWS has emailed a confirmation link; alerts start once it is clicked.");
