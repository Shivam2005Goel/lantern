# 00 · Setup (Phase 1)

Status: done (18 Dec; phone check on mobile data deferred to Phase 12) · Target: Fri 18 Dec 2026

## Goal

A web app that runs locally, calls a **deployed** `GET /health` Lambda through API Gateway in ap-south-1, and shows the result. Every later phase builds on this skeleton.

## Acceptance criteria

1. `npm run dev` serves the web app on `localhost:3000`.
2. `npm run api:deploy` deploys stack `lantern-dev` to ap-south-1 in one command.
3. The home page calls `GET {NEXT_PUBLIC_API_URL}/health` and shows "API OK" with the region it reports, or "API unreachable" if the call fails.
4. A billing alert exists and has been confirmed by email.
5. `npm run lint`, `npm run test`, `npm run build` and `npm run api:build` all pass.
6. The repo is public on GitHub, with at least one commit per step below.

## Repo layout

npm workspaces at the root, so the root `package.json` holds every command listed in `CLAUDE.md`.

```text
package.json            workspaces: apps/web, services/api; root scripts
apps/web/               Next.js (App Router, TS, Tailwind, shadcn/ui)
services/api/
  template.yaml         SAM template (the whole backend)
  samconfig.toml        stack lantern-dev, region ap-south-1
  src/health.ts         first handler
  .env.example
scripts/                empty for now
specs/                  this folder
docs/                   empty for now
```

## Health endpoint

`GET /health` is public (no auth), because it only proves the wiring works.

Response `200`:

```json
{ "ok": true, "service": "lantern-api", "region": "ap-south-1", "time": "2026-12-18T12:00:00.000Z" }
```

- `region` comes from `process.env.AWS_REGION`, not a hard-coded string.
- Logs one line per call so it shows up in CloudWatch for the demo.
- Unit test: the handler returns 200, and `ok` is true.

## SAM template (Phase 1 contents)

- `AWS::Serverless::HttpApi` with CORS allowing `http://localhost:3000` (the Amplify URL is added in Phase 12).
- `HealthFunction`: Node.js 20 (`nodejs20.x`), arm64, 128 MB, 5 s timeout, built with esbuild (`Metadata: BuildMethod: esbuild`).
- Log group with 14-day retention, so logs don't pile up and cost money.
- No IAM permissions beyond basic Lambda execution.
- Stack output: `ApiUrl`.

No auth, DynamoDB or other services yet. Those arrive in Phases 2–3.

## Env vars

| File | Var | Value |
| --- | --- | --- |
| `apps/web/.env.example` → `apps/web/.env.local` | `NEXT_PUBLIC_API_URL` | `ApiUrl` output from deploy |
| `services/api/.env.example` → `.env` | `AWS_REGION` | `ap-south-1` |

Real `.env` files are git-ignored. No secrets exist yet.

## Billing alert

AWS only publishes billing metrics in **us-east-1**, so a CloudWatch billing alarm can't live in ap-south-1. Decided (18 Dec): use an **AWS Budget** instead (monthly, USD 10, email at 50 / 80 / 100 % of actual spend). Budgets are global, free for the first two, and need no regional resource. It is created once in the console (or by CLI), not in the SAM stack, because it covers the whole account.

## Dependencies (approved 18 Dec)

All of these are either named in the stack or needed to build it:

- Web: `next` 16.5, `react` 19, `react-dom`, `typescript`, `tailwindcss` 4 + `@tailwindcss/turbopack`, `eslint` + `eslint-config-next`
- shadcn/ui (style `base-nova`), as installed by `shadcn init` on 18 Dec: `shadcn` (for its CSS), `@base-ui/react` (component primitives), `class-variance-authority`, `cn` (shadcn's replacement for `clsx` + `tailwind-merge`), `lucide-react` (icons), `tw-animate-css`
- API: `typescript` (7.x, native compiler; type-checks in `npm test`), `esbuild` (SAM's TS build), `@types/aws-lambda`, `@types/node` 22 (Vitest 5 needs ≥ 22; SAM installs without the lockfile, so the conflict breaks `sam build`)
- Both: `vitest`

## Machine prerequisites

| Tool | Status on dev machine |
| --- | --- |
| Git, Node (v22 locally; Lambda runs 20), npm, AWS CLI v2 | installed |
| **AWS SAM CLI** | **missing**: needed for `api:build` / `api:deploy` |
| **Docker** | **missing**: needed only for `api:local` and `job:*`; not blocking Phase 1 |
| AWS credentials for ap-south-1 (`aws configure` or SSO) | not checked |

## Steps (one commit each)

1. Root `package.json` with workspaces and scripts, `.gitignore`.
2. `apps/web` scaffold (Next.js + Tailwind + shadcn), dark theme by default.
3. `services/api` SAM template + health handler + test.
4. First `sam deploy`, then put `ApiUrl` into `apps/web/.env.local`.
5. Home page health check.
6. Budget alert; push to public GitHub repo.

## Out of scope

Auth, data, PWA manifest, Amplify Hosting, CI. Each belongs to a later phase.

## Open questions

1. ~~Budget or billing alarm?~~ Budget (decided 18 Dec).
2. ~~Budget limit?~~ Kept the account's existing "My Monthly Cost Budget" (USD 20 a month, whole account) instead of adding one (18 Dec).
3. ~~GitHub repo?~~ Public at github.com/Shivam2005Goel/lantern (18 Dec).
4. ~~Which AWS account?~~ Decided 18 Dec: IAM user `lantern-deploy` (CLI profile `lantern`) in the same account as another project, so the budget covers both. First deploy done: `GET /health` OK.
5. Runtime: `nodejs20.x` was deprecated on 30 Apr 2026. Lambda still lets us create functions on it until 29 Jul 2027, so it works for the hackathon, but `nodejs22.x` is a one-line change if we want a supported runtime.

## Notes

- Root scripts for `db:seed` and `job:*` are added in the phases that create them (2, 7, 8, 11), so no script points at missing code.
