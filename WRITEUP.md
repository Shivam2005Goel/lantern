# Project Lantern — write-up

**Live app:** https://main.d252l9bl360cl1.amplifyapp.com · **Code:** https://github.com/Shivam2005Goel/lantern

## The problem

On Delhi's coldest nights, a night-patrol volunteer who finds someone sleeping outside doesn't know which nearby shelter has a free bed. They phone caretakers one by one, or walk to a shelter that turns out to be full, while other shelters sit partly empty. Nobody can see vacancy across the whole network, and nobody notices when a shelter stops reporting.

## What we built

A live bed board for winter night shelters, with three roles. Homeless people never log in, and nothing that identifies them is stored.

- **Caretakers** set their free beds in one or two taps on a basic phone, in Hindi or English. Updates queue on the phone when the network drops and show "Not sent yet" until they go through.
- **Volunteers** see shelters on a map and in a list, each with "updated X min ago". They find the nearest beds for 1–N men, women or a family, hold a bed for 30 minutes, call the caretaker and get a walking route. On a cold night they get a banner, an email and an optimised patrol route past outreach points to shelters with beds.
- **Coordinators** see network totals and free beds over the night, correct counts, and manage shelters, accounts and outreach points. They get an alerts feed and email: shelters that have stopped reporting (Stale after 3 hours) and clusters of full shelters, with no manual step.

Principles: a count is only as good as its age (stale counts are greyed out and never shown as available); only caretakers and coordinators change counts; the app is labelled as a coordination tool, not an official system; a one-tap call to 112 comes first in emergencies.

## Where AWS fits

Everything runs in **ap-south-1 (Mumbai)** and the backend is one AWS SAM stack (`npm run api:deploy`).

| Service | What it does in Lantern |
| --- | --- |
| AWS Lambda (Node.js 24, arm64) | One small function per API route and per scheduled job, each with least-privilege IAM |
| Amazon API Gateway (HTTP API) | The API, with a Cognito JWT authorizer on every route except `/health` |
| Amazon Cognito | Sign-in and the `caretaker`, `volunteer` and `coordinator` groups |
| Amazon DynamoDB | Shelters, bed updates, holds, users, alerts and outreach points; holds use transactions so two volunteers can't take the same last bed |
| Amazon Location Service | Dark map tiles (MapLibre GL), walking and driving routes, and waypoint optimisation for patrol routes, all called from the browser with a restricted API key so volunteer locations never reach our servers |
| Amazon EventBridge Scheduler | Stale and full-cluster checks every 30 min overnight, expiring holds every 15 min, the 6 PM cold-night check |
| Amazon SNS | Alert emails to coordinators and cold-night emails to volunteers |
| Amazon CloudWatch | Logs for every function, kept for 14 days |
| AWS Budgets | Emails us when monthly spend nears our limit |
| AWS Amplify Hosting | Hosts the web app as static files, over HTTPS |

Outside AWS, the only service is **Open-Meteo** (free, no key), which gives the night's forecast low for Delhi.

![Architecture diagram](docs/architecture.svg)

## What we learned

- **Show the age of data, not only the data.** The hardest question was never "how many beds?" but "how old is that number?". Stale counts are left out everywhere, including search, holds, totals and routes.
- **Two people will want the last bed.** Holds are DynamoDB transactions, so only one succeeds.
- **The network will drop.** Testing on the live site found a moment after sending when a quick second tap could be lost, and screens that said "No internet" when the server was only busy. Both are fixed.

## Limits

- The shelters, counts and outreach points are made-up demo data. No real shelter uses Lantern yet.
- The Hindi wording hasn't been independently reviewed yet, and alert emails are only in English.
- Our AWS account currently runs at most 10 functions at once. We have asked AWS for more; until then a sudden crowd sees "Busy, trying again" and the app retries.
- Two planned extras aren't built: reporting a sighting, and an AI-written morning brief.

## AI tools used

Every AI coding tool used, per the hackathon rules.

| Tool | How it was used |
| --- | --- |
| **Claude Code** (Anthropic, model Claude Opus 5.5) | Wrote the specs in `specs/`, the application code, tests, SAM template and scripts with the developer, who reviewed and approved each phase's spec before it was built. Ran builds, deploys and the live and browser checks. |
| **Claude Code**, 20 Dec | Volunteer search, sort, saved shelters and share; red-light mode; entrance animations, loading skeletons and animated totals; the key-free network map and donut charts; the README screen tour and diagrams. |
| **Antigravity** (Google DeepMind) | Redesigned the web app's screens ("Nocturnal Beacon" theme) and added frontend features: red-light night-vision mode, animations and loading skeletons, search, sorting, saved shelters, sharing and one-tap hold in the volunteer list, the sign-in-free interactive demo (`/demo`), the network map and the status and bed donut charts on the demo and coordinator dashboard, caretaker quick-adjust presets and staleness countdown, a hypothermia field guide on Find a bed, a hold countdown bar and share button, and an online/offline header badge. |

No other AI coding tools were used. The running app uses no AI.
