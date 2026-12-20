<div align="center">

# 🏮 Project Lantern

### A live bed board for Delhi's winter night shelters

**One tap for caretakers. The nearest free bed for volunteers. The whole network at a glance for coordinators.**

[![AWS](https://img.shields.io/badge/Runs%20on-AWS%20ap--south--1-FF9900?logo=amazonwebservices&logoColor=white)](services/api/template.yaml)
[![Next.js](https://img.shields.io/badge/Next.js-App%20Router-000000?logo=nextdotjs)](apps/web)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](apps/web)
[![PWA](https://img.shields.io/badge/PWA-works%20offline-5A0FC8)](apps/web/public)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE)

**[Live app](https://main.d252l9bl360cl1.amplifyapp.com)** · **[Try the demo, no sign-in](https://main.d252l9bl360cl1.amplifyapp.com/demo)** · [Architecture](#architecture) · [Deploy your own](#deploy-your-own)

![Sign-in page: how Lantern works in three steps and the AWS services it runs on](docs/screenshots/sign-in.png)

</div>

On the coldest nights, a volunteer who finds someone sleeping outside has to phone caretakers one by one to find a free bed. Lantern shows them which shelters near them have a bed **right now**, holds the bed for 30 minutes and gives them a route there.

## At a glance

| Built for the street, at night | |
| --- | --- |
| ⚡ **One-tap updates** | A caretaker changes the free-bed count in one or two taps, in Hindi by default. If the network drops, the update waits on the phone and sends itself later. |
| 🕒 **Every count shows its age** | Each count says how long ago it was updated. After 3 hours it turns **Stale** and is never offered as a free bed. |
| 🛏️ **Hold a bed for 30 minutes** | The volunteer holds a bed, calls the caretaker, gets a route, and the caretaker confirms the person arrived. |
| ❄️ **Cold-night alerts** | A 6 PM check of the Open-Meteo forecast warns volunteers on cold nights and builds a patrol route. |
| 🔴 **Red-light mode** | One tap turns the screen red, so volunteers outdoors keep their night vision. |
| 🔒 **Privacy first** | Nothing that identifies a homeless person is stored: no names, photos or ID numbers. |

## Screens

<table>
<tr>
<td width="33%"><img src="docs/screenshots/mobile-caretaker.png" alt="Caretaker screen on a phone: big bed count, plus and minus, quick presets, an incoming hold"></td>
<td width="33%"><img src="docs/screenshots/mobile-volunteer.png" alt="Volunteer screen on a phone: find a bed by group size, top matches, one-tap hold"></td>
<td width="33%"><img src="docs/screenshots/mobile-red-light.png" alt="The same caretaker screen in red-light mode"></td>
</tr>
<tr>
<td align="center"><b>Caretaker</b>: update beds in one tap</td>
<td align="center"><b>Volunteer</b>: the nearest bed that fits</td>
<td align="center"><b>Red-light mode</b>: keeps night vision</td>
</tr>
</table>

![Coordinator view: network totals, a live night brief and free beds per shelter](docs/screenshots/demo-coordinator.png)

![Volunteer view on a laptop: find a bed next to the full shelter list](docs/screenshots/demo-volunteer.png)

<details>
<summary><b>More screenshots from the live app</b></summary>

| Caretaker (Hindi) | Volunteer: map | Volunteer: find a bed |
| --- | --- | --- |
| ![Caretaker screen with a large bed count and plus and minus buttons](docs/screenshots/caretaker.png) | ![Map of central Delhi with colour-coded shelters](docs/screenshots/map.png) | ![Nearest shelters with a free bed and a hold button](docs/screenshots/find.png) |

![Coordinator dashboard with totals, free beds over the night and alerts](docs/screenshots/dashboard.png)

</details>

Everything shown is made-up demo data.

## The problem

On the coldest nights, a volunteer who finds someone sleeping outside doesn't know which nearby shelter has space. They phone caretakers one by one, or walk to a shelter that turns out to be full, while others sit partly empty. Nobody can see vacancy across the network, and nobody notices when a shelter stops reporting.

## What each person can do

- **Caretaker:** set free beds, mark the shelter open, full or closed, see who is on the way and confirm arrivals. With no signal, the update waits on the phone and sends itself later.
- **Volunteer:** find the nearest bed for men, women or a family, hold it for 30 minutes, call the caretaker and get a route. On a cold night, they get an alert and a patrol route.
- **Coordinator:** see network totals and alerts, correct counts, and manage shelters, accounts and outreach points.
- **Try it without an account:** the sign-in screen opens an interactive demo (`/demo`) of all three roles, running on made-up data in the browser only.

A count is only as good as its age. Every count shows when it was updated, and after 3 hours it turns **Stale** and is never offered as a free bed. If you open the demo and see many stale shelters, that is this rule at work.

## Architecture

![Architecture: browser, Amplify Hosting, API Gateway with Cognito, Lambda, DynamoDB, EventBridge Scheduler, SNS, Amazon Location and CloudWatch](docs/architecture.svg)

Everything runs on AWS in Mumbai (`ap-south-1`) and is defined in one SAM template, [`services/api/template.yaml`](services/api/template.yaml). [`WRITEUP.md`](WRITEUP.md) says what each service does. The behaviour of every feature is in [`specs/`](specs/README.md).

```
apps/web/           Next.js web app (static export)
services/api/       SAM template, Lambda functions and scheduled jobs
scripts/            Seed, deploy and live-check scripts
specs/              Feature specs
docs/               Architecture diagram, demo script, screenshots
```

## Deploy your own

You need Node.js 22.6 or newer, the [AWS CLI](https://aws.amazon.com/cli/), the [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html), and an AWS profile named `lantern` that can create the resources (`aws configure --profile lantern`). AWS usage may cost money, so set a budget alert first.

```bash
npm install
npm run api:deploy     # the whole backend, in one command
npm run web:deploy     # build and publish the web app; prints its address
```

Then load the demo data. Choose your own password (8+ characters with a number); every demo account gets it.

```bash
# macOS, Linux, Git Bash
DEMO_PASSWORD='choose-your-own-1' npm run db:seed
```

```powershell
# Windows PowerShell
$env:DEMO_PASSWORD = 'choose-your-own-1'; npm run db:seed
```

Sign in as `demo-caretaker-01`, `demo-volunteer-1` or `demo-coordinator`. Run the seed again whenever the counts have gone stale; it resets the demo shelters and accounts.

Alert emails are optional: `npm run alerts:subscribe -- you@example.org`.

To remove everything, run `sam delete` in `services/api`.

## Run the web app locally

It uses your deployed API. Copy `apps/web/.env.example` to `apps/web/.env.local`, fill in the three values (the file says where each comes from), then:

```bash
npm run dev            # http://localhost:3000
```

## Checks

```bash
npm run lint
npm run test
npm run build
```

`npm run check:auth`, `check:holds`, `check:alerts`, `check:coldnight`, `check:dashboard` and `check:prod` test a deployed stack. They need `DEMO_PASSWORD` and change demo data.

## Privacy and limits

- People without a home never use the app, and nothing that identifies them is stored: no names, photos or ID numbers.
- A volunteer's location is used in the browser and by Amazon Location for routes. It never reaches our servers.
- Only coordinators see volunteers' phone numbers. No map shows where people sleep.
- Lantern is a coordination tool for volunteers and NGOs. It is **not** an official government system. In a medical emergency, call **112**.

## Credits and licence

Code: [MIT](LICENSE). Third-party packages, data and fonts: [`CREDITS.md`](CREDITS.md). AI tools used: [`WRITEUP.md`](WRITEUP.md#ai-tools-used).
