<div align="center">

<img src="apps/web/public/icon.svg" alt="Project Lantern logo" width="72" height="72" />

# Project Lantern

**A live bed board for Delhi's winter night shelters, built on AWS.**

[**Live app**](https://main.d252l9bl360cl1.amplifyapp.com) · [**Try the demo, no sign-in**](https://main.d252l9bl360cl1.amplifyapp.com/demo) · [**Demo video**](https://youtube.com/shorts/E1-E5x8BiEo) · [**Write-up**](WRITEUP.md) · [**Specs**](specs/README.md)

### ▶️ Demo video

<!-- GitHub does not allow embedded players in READMEs, so the thumbnail opens the video on YouTube. -->
<a href="https://youtube.com/shorts/E1-E5x8BiEo" title="Watch the Project Lantern demo on YouTube">
  <img src="https://img.youtube.com/vi/E1-E5x8BiEo/hqdefault.jpg" alt="Project Lantern demo video: click to play on YouTube" width="360" />
</a>

**[▶ Watch the demo on YouTube](https://youtube.com/shorts/E1-E5x8BiEo)**

</div>

## The problem

On Delhi's coldest nights, a volunteer who finds someone sleeping outside doesn't know which nearby shelter has space. They call caretakers one by one, or walk to a shelter that turns out to be full while others sit partly empty. When a shelter stops reporting, nobody notices.

Lantern replaces those calls. Caretakers update their free beds in one or two taps, and volunteers see which shelters near them have a free bed right now, hold it and get a route.

## Who it's for

| Role | What they can do |
| :--- | :--- |
| **Caretaker**, on a basic phone | Set free beds with big + / − buttons, mark the shelter Open, Full or Closed, and confirm arrivals. Updates made offline are sent when the signal returns. |
| **Volunteer**, outdoors at night | Find the nearest shelters with a bed for men, women or a family, hold it for 30 minutes, call the caretaker and get a route. On cold nights, get an alert and an optimised patrol route. |
| **Coordinator**, on a laptop | See live totals, free beds over the night and alerts for stale shelters, full areas and cold nights. Manage shelters, accounts and outreach points. |

The app is in Hindi and English, with a dark theme and a red-light mode for night vision.

## Screenshots

| Caretaker | Volunteer | Coordinator | Red-light mode |
| :---: | :---: | :---: | :---: |
| ![Caretaker screen: bed count with plus and minus buttons and an incoming hold](docs/screenshots/mobile-caretaker.png) | ![Volunteer screen: find a bed by group size, with top matches and a hold button](docs/screenshots/mobile-volunteer.png) | ![Coordinator screen: network totals and a shelter status chart](docs/screenshots/mobile-coordinator.png) | ![Caretaker screen in red-light mode](docs/screenshots/mobile-red-light.png) |

### Charts for the coordinator

Every chart uses the live counts and nothing else: stale shelters are greyed and never coloured as available.

**Free-bed heatmap.** Each tile is a shelter, grouped by who it serves. The deeper the green, the bigger the share of beds free; amber is few left, red is full, grey is closed, and striped grey is stale.

![Free-bed heatmap: one colour-coded tile per shelter, grouped into men, women and family](docs/screenshots/heatmap.png)

**Status and bed charts.** Shelters by status, and tonight's beds split into free, held and not available.

![Donut charts: shelters by status, and beds free, held and not available](docs/screenshots/charts.png)

**Network map.** Shelters to scale around the volunteer, coloured by status and sized by capacity, with 1, 2 and 5 km rings. Pins with free beds pulse.

![Network map with colour-coded shelter pins and distance rings](docs/screenshots/network-map.png)

| Heatmap on a phone | The whole coordinator view on a laptop |
| :---: | :---: |
| <img src="docs/screenshots/mobile-heatmap.png" alt="Free-bed heatmap on a phone" width="260" /> | ![Coordinator view on a laptop: totals, charts, heatmap, network map and free beds per shelter](docs/screenshots/demo-coordinator.png) |

All screenshots show made-up demo data.

## How it works

- **A count is only as good as its age.** Every count shows when it was last updated. After 3 hours without an update, a shelter turns **Stale**, is greyed out and is never offered as available.
- **No double-booking.** Holds use DynamoDB transactions, so two volunteers can't take the same last bed. Unused holds expire after 30 minutes.
- **Caretakers own the counts.** Only a shelter's own caretaker or a coordinator can change its count. A hold lowers the beds shown, not the caretaker's count.
- **Alerts run by themselves.** Scheduled jobs look for stale shelters and full areas every 30 minutes from 7 PM to 8 AM, and check the cold-night forecast at 6 PM.

| Status | Meaning |
| :--- | :--- |
| **Beds free** | Open, with 4 or more beds not held |
| **Few left** | Open, with 1–3 beds not held |
| **Full** | Marked Full, or no beds left that aren't held |
| **Closed** | Marked Closed |
| **Stale** | No update for 3 hours, or no count yet |

## Architecture

![Architecture: browser, Amplify Hosting, API Gateway with Cognito, Lambda, DynamoDB, EventBridge Scheduler, SNS, Amazon Location and CloudWatch](docs/architecture.svg)

The whole backend runs in `ap-south-1` (Mumbai) and is defined in one AWS SAM template, [`services/api/template.yaml`](services/api/template.yaml).

| Service | What it does |
| :--- | :--- |
| **AWS Amplify Hosting** | Hosts the Next.js web app |
| **Amazon API Gateway** | HTTP API with 21 routes; all but `/health` need a sign-in token |
| **AWS Lambda** | 19 functions: 16 for the API and 3 scheduled jobs |
| **Amazon DynamoDB** | Shelters, bed updates, holds, users, alerts and outreach points |
| **Amazon Cognito** | Sign-in and the three user groups |
| **Amazon Location Service** | Map, walking and driving routes, and patrol route order |
| **Amazon EventBridge Scheduler** | Hold expiry, network checks and the cold-night check |
| **Amazon SNS** | Email alerts to coordinators and volunteers |
| **Amazon CloudWatch** | Logs |

The night's forecast comes from [Open-Meteo](https://open-meteo.com).

## Privacy and safety

- Homeless people never sign in, and the app stores no names, photos or ID numbers for them.
- The app never shows a map of where people sleep.
- A volunteer's location is never sent to Lantern's backend. It goes only to Amazon Location, to work out a route.
- Only coordinators can see volunteers' phone numbers.
- Lantern is not an official government system. In a medical emergency, call **112**.

## Deploy your own

You need Node.js 22.6 or later, the [AWS CLI](https://aws.amazon.com/cli/), the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) and an AWS profile named `lantern`.

```bash
npm install
npm run api:deploy     # Deploy the whole backend
npm run web:deploy     # Build and publish the web app
```

Then load the demo data, choosing your own password (8 or more characters, with a number):

```bash
DEMO_PASSWORD='choose-your-own-1' npm run db:seed
```

In PowerShell, use `$env:DEMO_PASSWORD = 'choose-your-own-1'; npm run db:seed`.

Sign in with that password as `demo-caretaker-01`, `demo-volunteer-1` or `demo-coordinator`. Demo counts turn stale after 3 hours, so run the seed again to refresh them.

To remove everything from AWS, run `sam delete` in `services/api`.

## Develop

Copy [`apps/web/.env.example`](apps/web/.env.example) to `apps/web/.env.local` and fill in the values from your deployed stack.

```bash
npm run dev            # Web app at localhost:3000, using your deployed API
npm run lint
npm run test
npm run build
```

```text
apps/web/           Next.js web app
services/api/       SAM template, Lambda functions and scheduled jobs
scripts/            Seed, deploy and live-check scripts
specs/              Feature specs
docs/               Architecture diagram, demo script and screenshots
```

## Team

[Shivam Goel](https://github.com/Shivam2005Goel) and [Ayush Upadhyay](https://github.com/batmandevx)

## Licence and credits

[MIT](LICENSE). Third-party code, data and fonts are listed in [`CREDITS.md`](CREDITS.md), and the AI tools we used in [`WRITEUP.md`](WRITEUP.md).
