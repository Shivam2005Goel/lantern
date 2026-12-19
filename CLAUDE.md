# CLAUDE.md

## Project overview

**Project Lantern** is a live bed board for Delhi's winter night shelters. It replaces phone calls and guesswork: shelter caretakers update their free beds in one tap, and night-patrol volunteers see which shelters near them have a free bed right now, hold that bed and get a route to it.

**Problem:** On the coldest nights, a volunteer who finds someone sleeping outside doesn't know which nearby shelter has space. They call caretakers one by one, or walk to a shelter that turns out to be full, while other shelters sit partly empty. Nobody can see vacancy across the whole network, and nobody notices when a shelter stops reporting.

It is a coordination tool for volunteers and NGOs, not an official government system.

**Homeless people never log in or use the app.** The app stores nothing that identifies them: no names, no photos and no ID numbers.

There are three roles:

- **Caretaker** (one per shelter, uses a basic Android phone):
  - Set free beds with big + / − buttons, and mark the shelter Open, Full or Closed
  - See incoming bed holds and confirm arrivals
  - Use the screen in Hindi or English
- **Volunteer** (night patrol, uses a phone outdoors at night):
  - See shelters on a map and in a list, with free beds and "updated X min ago"
  - Find the nearest shelters with a free bed that suits the person (men, women or family)
  - Hold a bed for 30 minutes, call the caretaker and get a route
  - Get a cold-night alert and a suggested patrol route
- **Coordinator** (NGO or network lead, uses a laptop):
  - See network totals: total beds, free, held, full and stale shelters
  - Get alerts for stale shelters, full clusters and cold nights
  - Manage shelters, caretakers and volunteers
  - Read the morning brief for the night

Each shelter shows one of these statuses: **Beds free · Few left (1–3) · Full · Closed · Stale (no update in 3 hours)**

**Out of scope:** a login or app for homeless people, rescue dispatch or ambulance services, records about individuals, donations, food or blanket distribution, cities other than Delhi, and integration with DUSIB systems.

## Tech stack

- **Next.js** (App Router) + **TypeScript**, **Tailwind CSS** + **shadcn/ui**: web app for all three roles, installable as a PWA
- **AWS Amplify Hosting**: hosts the web app
- **AWS Lambda** (Node.js 24, TypeScript) + **Amazon API Gateway** (HTTP API): backend API
- **AWS SAM** (SAM CLI): defines and deploys the whole backend as one stack
- **Amazon DynamoDB**: shelters, bed updates, holds, users, sightings and alerts
- **Amazon Cognito**: sign-in, with user groups `caretaker`, `volunteer` and `coordinator`
- **Amazon Location Service**: map tiles (with MapLibre GL JS), routes, and waypoint optimisation for patrol routes
- **Amazon EventBridge Scheduler**: stale-data checks, cold-night checks, expiring holds and the morning brief
- **Amazon SNS**: email alerts to coordinators and volunteers
- **Amazon Bedrock** (Amazon Nova Lite by default): writes the morning brief from figures the code has already computed
- **Amazon CloudWatch**: logs, metrics and a billing alarm
- **Open-Meteo** (free, no API key): the night's minimum-temperature forecast for Delhi

All AWS resources live in **ap-south-1 (Mumbai)**. If a service or Bedrock model isn't available there, ask before using another region.

We are on the AWS Free Tier plus hackathon credits. Do not add paid or new external services without asking.

## Key principles

- **AWS for the whole backend, and show it.** Every backend part runs on AWS and is defined in the SAM template. The rules require the demo video to show AWS in use, so keep the architecture diagram, the console and CloudWatch logs ready to film.
- **A count is only as good as its age.** Every bed count shows when it was last updated. A count older than 3 hours is marked Stale and greyed out, and is never shown as available. Never guess, estimate or fill in a count.
- **Caretakers own the counts.** Only a caretaker (for their own shelter) or a coordinator can change a bed count. A hold lowers the free beds shown but does not change the caretaker's count. The AI never writes counts or statuses.
- **One tap for caretakers.** Updating beds takes at most 2 taps on a 360px screen. Hindi is the default with English as an option, the buttons are big, and text is short. If the network drops, queue the update on the phone, retry it, and show "Not sent yet" until it goes through.
- **Built for phones at night.** Caretakers and volunteers use the app outdoors in the dark, so design for phones first: dark theme by default, high contrast and large touch targets. The coordinator dashboard must also work well on a laptop.
- **Fast on a weak connection.** The first screen loads in under 3 s on 4G. Search for the nearest bed responds in under 1 s. The map and list refresh every 15 s without a page reload.
- **Dignity and privacy first.** Store nothing that identifies a homeless person. Sightings hold only a location, time, group size and a short note, and are deleted after 24 hours. Never show a public map of where people sleep. Only coordinators see volunteers' phone numbers. Follow India's DPDP rules.
- **Honest about what it is.** Demo data is labelled "Demo". The app never claims to be official. In a medical emergency (for example, signs of hypothermia), it shows a one-tap call to 112 first.
- **The AI only narrates.** Bedrock turns figures already computed in code into a short brief. Every number in the brief comes from the database, and the code checks this before the brief is saved.
- **Secure.** A Cognito JWT authorizer protects every write route. Role and shelter checks run on the server. Each Lambda gets least-privilege IAM. Keep secrets out of the repo and the client.

## Hackathon rules we must meet

- All code is written after 8 AM IST on 17 Dec 2026, and the commit history must show it. Commit small and often.
- The repository is public, with a README, an architecture diagram and a one-command deploy (`npm run api:deploy`).
- The demo video is under 3 minutes on YouTube (public or unlisted, checked in a signed-out browser). It shows who the app is for, the working flow and where AWS fits.
- `WRITEUP.md` covers the problem, what we built and where AWS fits, and lists **every AI coding tool used** (Claude, Kiro, Q Developer, Copilot and any others).
- Third-party code, data and assets are credited with their licences in `CREDITS.md`.
- Submit by **midnight IST on Sun 20 Dec 2026**. Our own target is 6 PM IST.

## Repo layout

```
apps/web/           Next.js app (caretaker, volunteer and coordinator screens)
services/api/       SAM template, Lambda handlers, shared types
services/api/jobs/  Scheduled Lambdas (stale check, cold night, holds, morning brief)
scripts/            Seed and helper scripts
specs/              Feature specs (source of truth)
docs/               Architecture diagram, demo script, screenshots
```

## Commands

```bash
npm run dev            # Web app (localhost:3000) against the deployed dev API
npm run api:local      # SAM local API (localhost:3001), needs Docker
npm run api:build      # sam build
npm run api:deploy     # sam deploy to stack lantern-dev in ap-south-1
npm run web:deploy     # Build the web app and publish it to Amplify Hosting
npm run db:seed        # Load 25 demo shelters, caretakers and volunteers
npm run job:stale      # Run the stale-data check once (sam local invoke)
npm run job:coldnight  # Run the cold-night check once
npm run job:brief      # Generate the morning brief once
npm run lint           # ESLint
npm run test           # Vitest
npm run build          # Production build of the web app
```

Env vars: copy `apps/web/.env.example` to `apps/web/.env.local` (web) and `services/api/.env.example` to `services/api/.env` (local API). Deploy settings live in `samconfig.toml`.

## Build plan

Build the phases in the order below. Each phase must meet its acceptance criteria before the next one starts, and each needs a spec in `specs/` before work begins. **Phases 1–9, 12 and 13 form the core product.** Phases 10–11 are stretch goals: start them only if phases 1–9 are done by 10 PM IST on Saturday.

| # | Phase | Target | Scope | Acceptance criteria |
| --- | --- | --- | --- | --- |
| 1 | Setup | Fri | New public repo, Next.js app, SAM stack skeleton, AWS account in ap-south-1, billing alarm, env vars | Web app runs locally and calls a deployed "health" Lambda through API Gateway |
| 2 | Data model | Fri | DynamoDB tables for shelters, bed updates, holds, users, sightings and alerts; status logic; seed script | Schema deployed, 25 demo shelters seeded, `GET /shelters` returns them with status and age |
| 3 | Roles and sign-in | Fri | Cognito user pool and groups, caretaker linked to one shelter, route guards on web and API | Each role sees only its own screens, and a caretaker can't update another shelter (API returns 403) |
| 4 | Caretaker update | Fri | One-screen Hindi/English update: + / −, set count, Open/Full/Closed, update history, offline queue | Count updated in 2 taps or fewer on a 360px phone and visible to volunteers within 15 s |
| 5 | Live map and list | Sat | Amazon Location map, colour-coded status, list view, filters (men/women/family, free beds > 0), "updated X min ago" | Volunteer sees shelters with free beds within 2 km, sorted by distance, with stale ones greyed out |
| 6 | Nearest bed and hold | Sat | "Find a bed" for 1–N people of a type, top 3 matches, route, call caretaker, 30-minute hold, caretaker confirms arrival | A hold lowers the free beds shown everywhere, appears on the caretaker screen and expires on its own |
| 7 | Stale and capacity alerts | Sat | EventBridge Scheduler every 30 min (7 PM–8 AM IST): stale shelters, full clusters; SNS email and an in-app alert feed | A shelter left without an update for 3 hours turns Stale, and the coordinator is alerted with no manual step |
| 8 | Cold night and patrol route | Sat | 6 PM check of the Open-Meteo minimum for Delhi (threshold in config, default 7 °C); cold-night banner and email; patrol route through hotspots and shelters with beds | On a cold night volunteers are alerted, and an optimised route for 8 stops is ready in under 5 s |
| 9 | Coordinator dashboard | Sat | Totals (beds, free, held, full, stale), free beds over the night, alerts feed, shelter and user management | Dashboard updates without a page reload and works on a laptop and on a 360px phone |
| 10 | Sightings (stretch) | Sat | Volunteer pins "someone sleeping outside" (location, time, group size, short note, no photo); nearby volunteers see it; resolved as moved, declined or not found; deleted after 24 hours | A sighting can be resolved into a bed hold, and nothing about it remains after 24 hours |
| 11 | Morning brief (stretch) | Sun | 7 AM job: code computes the night's figures, Bedrock writes a 5-line brief, and the code checks every number against the figures | The brief appears on the dashboard and by email, and every number matches the database |
| 12 | Hardening and deployment | Sun | Error and empty states, auth review, IAM review, latency check, Amplify Hosting, final `sam deploy` | The full flow works on the production URL from a phone on mobile data |
| 13 | Submission | Sun | Architecture diagram, README, `WRITEUP.md`, `CREDITS.md`, demo video under 3 minutes showing AWS, submission form | Video plays in a signed-out browser, repo is public, and the form is submitted by 6 PM IST |

## Specs

Feature specs live in [`specs/`](specs/README.md) and are the source of truth for behaviour, including the data model, roles, bed counts and status rules, holds, alerts and schedules, the cold-night trigger, the patrol route, the dashboard, privacy rules and the demo script. Read the relevant spec before building a feature, and update it when a decision changes.

Planned specs: `01-data-model.md`, `02-roles-auth.md`, `03-caretaker-update.md`, `04-map-and-list.md`, `05-find-bed-and-hold.md`, `06-alerts-scheduler.md`, `07-cold-night-and-route.md`, `08-coordinator-dashboard.md`, `09-sightings.md`, `10-morning-brief.md`, `11-privacy.md`, `12-deploy.md`, `13-demo-and-submission.md`.

## Working rules

- Keep changes small, commit often with clear messages, and explain what changed. The commit history is checked by the judges.
- Ask before adding dependencies, adding AWS services, or changing auth, IAM, privacy or bed-count logic.
- Test caretaker and volunteer flows on a real phone on mobile data before saying a task is done.
- Make sure lint, tests and the build pass, and that `sam build` succeeds, before saying a task is done.
- After each deploy, check AWS Billing and the CloudWatch logs for errors.
- Add every AI tool you use to `WRITEUP.md` as you go, not at the end.
- Never commit secrets, AWS keys or real personal data. Seed data must be clearly marked as demo.
