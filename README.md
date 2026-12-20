<div align="center">

<img src="apps/web/public/icon.svg" alt="Project Lantern logo" width="72" height="72" />

# Project Lantern

**A real-time winter night shelter bed board for Delhi.**  
Caretakers update free beds in **1–2 taps** (even offline). Night-patrol volunteers see verified nearby beds, **hold a bed for 30 minutes**, and get turn-by-turn routes. Coordinators monitor the entire network in real time.

[![Live App](https://img.shields.io/badge/Live_App-Amplify_Hosting-f59e0b?style=for-the-badge&logo=amazonaws&logoColor=black)](https://main.d252l9bl360cl1.amplifyapp.com)
[![Interactive Demo](https://img.shields.io/badge/Try_Demo-No_Sign--In_Needed-10b981?style=for-the-badge)](https://main.d252l9bl360cl1.amplifyapp.com/demo)
[![AWS Region](https://img.shields.io/badge/AWS-ap--south--1_(Mumbai)-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)](services/api/template.yaml)
[![Specs](https://img.shields.io/badge/Feature_Specs-13_Phases-38bdf8?style=for-the-badge)](specs/README.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-a78bfa?style=for-the-badge)](LICENSE)

[**Open Live App →**](https://main.d252l9bl360cl1.amplifyapp.com) · [**Interactive Demo (`/demo`) →**](https://main.d252l9bl360cl1.amplifyapp.com/demo) · [**Architecture & Write-up**](WRITEUP.md) · [**Feature Specs**](specs/README.md) · [**Deploy Your Own**](#-deploy-your-own)

> **Try it without an account:** Open the [interactive demo (`/demo`)](https://main.d252l9bl360cl1.amplifyapp.com/demo) from the sign-in screen to explore all three roles in your browser using made-up demo data—no credentials required.

</div>

---

## Why Lantern?

On Delhi's coldest nights, a volunteer who finds someone sleeping outdoors faces an impossible guessing game:

- **No network visibility:** Volunteers call caretakers one by one—or walk someone across a neighbourhood to a shelter that is already full while another shelter nearby has empty beds.
- **Stale information:** Nobody knows whether a reported count is from 5 minutes ago or 6 hours ago.
- **Double-booking:** Two volunteers heading for the last free bed arrive at the same door.
- **Silent failures:** When a shelter stops reporting overnight, nobody notices until it is too late.

**Project Lantern** replaces guesswork and phone tag with a **privacy-first, offline-resilient, serverless coordination network** built for dark winter nights on both **laptops** and **basic 360 px phones**.

![Sign-in page: how Lantern works in three steps and the AWS services it runs on](docs/screenshots/sign-in.png)

---

## Screens & Experience

Lantern adapts to each role with a high-contrast dark **Nocturnal Beacon** UI—multi-column command views on laptops and large, glove-friendly touch targets on mobile phones, complete with a live online/offline header badge and emergency `112` shortcuts.

| Caretaker (Hindi by default) | Volunteer · Live Map | Volunteer · Find a Bed |
| :---: | :---: | :---: |
| ![Caretaker screen with a large bed count and plus and minus buttons](docs/screenshots/caretaker.png) | ![Map of central Delhi with colour-coded shelters](docs/screenshots/map.png) | ![Nearest shelters with a free bed and a hold button](docs/screenshots/find.png) |

| Caretaker · Phone | Volunteer · Phone | Red-light night-vision mode |
| :---: | :---: | :---: |
| ![Caretaker screen on a phone: big bed count, plus and minus, quick presets and an incoming hold](docs/screenshots/mobile-caretaker.png) | ![Volunteer screen on a phone: find a bed by group size, top matches and a one-tap hold](docs/screenshots/mobile-volunteer.png) | ![The caretaker screen in red-light mode, which keeps volunteers' night vision outdoors](docs/screenshots/mobile-red-light.png) |

| Coordinator · Network totals, live night brief and free beds per shelter |
| :---: |
| ![Coordinator view with animated totals, a live night brief and a bar for each shelter's free beds](docs/screenshots/demo-coordinator.png) |

| Volunteer · Find a bed next to the full shelter list (laptop) |
| :---: |
| ![Volunteer view on a laptop with find a bed beside a searchable shelter list](docs/screenshots/demo-volunteer.png) |

| Coordinator Command Dashboard (Laptop & Mobile) |
| :---: |
| ![Coordinator dashboard with totals, free beds over the night and alerts](docs/screenshots/dashboard.png) |

---

## Three Roles, One Live Network

| Role | Primary Device | Core Capabilities |
| :--- | :--- | :--- |
| **Caretaker** | Basic Android phone (`360 px`, Hindi/English) | • Adjust free beds with oversized `−` / `+` buttons, quick-adjust presets, or numeric input (**≤ 2 taps**)<br>• Toggle **Open / Full / Closed**, track a **staleness countdown**, and confirm incoming holds in one tap<br>• **Offline queue** automatically holds and syncs updates when signal returns |
| **Volunteer** | Phone outdoors at night / Laptop | • Live shelter **List** & **Amazon Location Map** with distance, group filters (`Men`, `Women`, `Family`), and `"updated X min ago"`<br>• **Find a Bed** matcher returns the top 3 nearest eligible shelters with walking time, **112 emergency call**, and a **hypothermia field guide**<br>• Lock a **30-minute atomic bed hold** with a live countdown bar, share hold details, call the caretaker, and view **Pedestrian/Car routes**<br>• Receive **Cold-Night alerts** and generate an optimised **multi-stop patrol route** across outreach points and shelters<br>• **Search, sort by most beds, save shelters** and **share** a shelter's details; **red-light mode** keeps night vision outdoors |
| **Coordinator** | Laptop / Phone | • Live **Network Totals** (`Total`, `Free`, `Held`, `Full`, `Stale`) refreshed every 15 s without reload<br>• **Free Beds Over the Night** telemetry chart (`6 PM – 8 AM IST`) alongside shelters reporting<br>• Real-time **Alerts Feed** (stale shelters, full clusters, cold nights)<br>• Full **Shelter, Account & Outreach Point management** (one-time passwords, role assignment, instant account disable) |
| **Interactive Demo** | Any browser (`/demo`) | • Try Caretaker, Volunteer, and Coordinator workflows side-by-side in the browser without signing in |

---

## Key Design Principles

1. **A count is only as good as its age:** Every shelter displays when it was last updated. After **3 hours** without an update, it turns **Stale**, is greyed out everywhere, excluded from network free totals, and never offered in bed searches. If you open the demo and see stale shelters, that is this rule at work.
2. **Atomic bed holds (no double-booking):** Holds use **DynamoDB transactions** so two volunteers racing for the last bed never double-book. Holds lower the visible available beds immediately, appear on the caretaker's screen, and expire automatically after 30 minutes.
3. **Works when the network drops:** Caretaker screens load cached state offline via a custom service worker (`public/sw.js`) and queue the latest absolute count in `localStorage`, showing *"Not sent yet"* until connectivity returns.
4. **Dignity & privacy by design:** Homeless individuals never log in and **zero identifying data** (no names, photos, or IDs) is ever stored. Volunteer GPS coordinates never leave the browser.

### Shelter Status Rules

| Status | Meaning | Shown as Available? |
| :--- | :--- | :---: |
| **Beds free** | Open with 4+ unheld beds, updated `< 3 h` ago | Yes |
| **Few left** | Open with 1–3 unheld beds, updated `< 3 h` ago | Yes |
| **Full** | Caretaker marked Full, or all free beds are currently held | No |
| **Closed** | Shelter marked Closed | No |
| **Stale** | No update in `≥ 3 hours` (or newly created with no count yet) | **Never** (shows *"call first"*) |

---

## Architecture

![Architecture: browser, Amplify Hosting, API Gateway with Cognito, Lambda, DynamoDB, EventBridge Scheduler, SNS, Amazon Location and CloudWatch](docs/architecture.svg)

All infrastructure lives in **Mumbai (`ap-south-1`)** and is defined in a single AWS SAM template: [`services/api/template.yaml`](services/api/template.yaml). See [`WRITEUP.md`](WRITEUP.md) for architectural trade-offs and [`specs/`](specs/README.md) for feature specifications.

| AWS Service / Tool | Role in Project Lantern |
| :--- | :--- |
| **AWS Amplify Hosting** | Serves the statically exported Next.js PWA over HTTPS with strict security headers |
| **Amazon API Gateway (HTTP API)** | Exposes REST endpoints protected by a Cognito JWT authorizer (except `GET /health`) |
| **AWS Lambda (Node.js, arm64)** | Single-purpose API handlers and scheduled background jobs with least-privilege IAM |
| **Amazon Cognito** | Authentication and RBAC user groups (`caretaker`, `volunteer`, `coordinator`) |
| **Amazon DynamoDB** | Stores shelters, bed updates, transactional holds, users, alerts, and outreach hotspots |
| **Amazon Location Service** | Dark-mode Delhi vector tiles (MapLibre GL, India political view), routes, and patrol waypoint optimisation |
| **Amazon EventBridge Scheduler** | Runs overnight stale-shelter & full-cluster checks (every 30 min), hold expiry (every 15 min), and 6 PM cold-night check |
| **Amazon SNS** | Sends email alerts to coordinators and cold-night advisories to volunteers |
| **Amazon CloudWatch & AWS Budgets** | 14-day function log retention and account spend alerts |
| **Open-Meteo** *(external, free)* | Fetches Delhi's nightly minimum temperature forecast for cold-night triggers (default `≤ 7 °C`) |

---

## Repository Layout

```text
apps/web/           Next.js 16 (App Router, TypeScript, Tailwind CSS v4, shadcn/ui, MapLibre GL)
services/api/       AWS SAM template, Lambda handlers, scheduled jobs, shared domain logic
scripts/            Seeding, Amplify deployment, and live end-to-end verification scripts
specs/              Source-of-truth feature specifications (Phases 00–13)
docs/               Architecture diagram, demo script, submission notes, and screenshots
```

---

## Deploy Your Own

### Prerequisites
- **Node.js 22.6+**
- **[AWS CLI](https://aws.amazon.com/cli/)** and **[AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)**
- An AWS profile named `lantern` with permissions to deploy the stack (`aws configure --profile lantern`). Set an AWS Budget alert before deploying.

### 1. Install, Deploy Backend & Publish Web App

```bash
npm install
npm run api:deploy     # Builds and deploys the entire SAM stack to ap-south-1
npm run web:deploy     # Builds apps/web with stack outputs and publishes to Amplify Hosting
```

### 2. Seed Demo Data (25 Delhi Shelters, Outreach Points & Accounts)

Choose a password (8+ characters with a number) to assign to the demo accounts:

```bash
# macOS / Linux / Git Bash
DEMO_PASSWORD='choose-your-own-1' npm run db:seed
```

```powershell
# Windows PowerShell
$env:DEMO_PASSWORD = 'choose-your-own-1'; npm run db:seed
```

Sign in with any demo role:
- **Caretaker:** `demo-caretaker-01` (through `demo-caretaker-25`)
- **Volunteer:** `demo-volunteer-1` (through `demo-volunteer-3`)
- **Coordinator:** `demo-coordinator`

> **Tip:** Re-run `npm run db:seed` whenever demo shelter counts pass the 3-hour staleness window to reset fresh counts.

### Optional: Subscribe to Email Alerts & Clean Up

```bash
npm run alerts:subscribe -- you@example.org   # Subscribe to SNS coordinator/volunteer topics
```

To tear down all AWS resources:

```bash
cd services/api && sam delete
```

---

## Run Locally

The local web app connects to your deployed API. Copy [`apps/web/.env.example`](apps/web/.env.example) to `apps/web/.env.local`, fill in the three stack outputs (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COGNITO_CLIENT_ID`, `NEXT_PUBLIC_LOCATION_API_KEY`), and run:

```bash
npm run dev            # http://localhost:3000
```

---

## Verification & Checks

Run static analysis, unit test suites across web & API, and the production static build:

```bash
npm run lint           # ESLint across workspaces
npm run test           # TypeScript check + Vitest unit suites (web & api)
npm run build          # Next.js static export build
```

Live integration suites against a deployed stack (requires `DEMO_PASSWORD`):

```bash
npm run check:auth         # Role isolation & 401/403 enforcement
npm run check:holds        # Concurrent hold race condition, arrival, cancel & expiry
npm run check:alerts       # Stale-shelter & full-cluster EventBridge jobs + SNS
npm run check:coldnight    # Open-Meteo forecast & cold-night banner/alerts
npm run check:dashboard    # Coordinator CRUD, password resets & account disable
npm run check:prod         # Security headers, CORS, cache rules & burst load check
```

---

## Privacy & Safety Boundaries

- **Zero PII for beneficiaries:** People experiencing homelessness never sign in and no names, photos, or ID numbers are recorded.
- **On-device volunteer location:** Distance sorting and nearest-shelter matching execute in the browser; volunteer coordinates are never sent to Lantern's backend.
- **Role-scoped phone visibility:** Only coordinators can view volunteers' phone numbers; public maps never display where people sleep.
- **Not an official system:** Lantern is an independent volunteer & NGO coordination tool—not affiliated with DUSIB or government dispatch. For medical emergencies, the app surfaces a one-tap **Call 112** button first.

---

## Credits & Licence

- **Code Licence:** [MIT](LICENSE)
- **Third-Party Packages, Data & Fonts:** [`CREDITS.md`](CREDITS.md)
- **Detailed Write-Up & AI Tools Disclosure:** [`WRITEUP.md`](WRITEUP.md)
