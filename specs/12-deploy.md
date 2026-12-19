# 12 · Hardening and deployment (Phase 12)

Status: built and live 19 Dec (all 7 decisions approved); phone check passed · Target: Sun 20 Dec 2026

## Goal

Lantern runs on a public HTTPS address. The full flow works from a real phone on mobile data, and it stays up while judges use it.

## Acceptance criteria

1. The web app is live on **AWS Amplify Hosting** in ap-south-1, defined in the same SAM stack as the backend.
2. `npm run api:deploy` deploys the backend and `npm run web:deploy` the web app, from a clean clone.
3. The full flow works on the production URL from a **phone on mobile data**: caretaker updates, volunteer sees it, finds a bed, holds it, gets a route, caretaker confirms arrival, coordinator sees it.
4. On that phone, over 4G: the first screen loads in **under 3 s**, nearest-bed search answers in **under 1 s**, and an 8-stop patrol route is drawn in **under 5 s**.
5. Every screen has a plain message for loading, empty, offline and server-busy.
6. Every route is refused without a token, except `/health`. Each function's permissions are reviewed and unused ones removed.
7. All live checks and browser tests pass against the production URL. CloudWatch shows no errors, and spend is checked.

## What we found (checked 19 Dec)

| Finding | Why it matters |
| --- | --- |
| **The account can run only 10 Lambdas at once.** Our testing alone peaked at **9**. No throttling yet | A few judges at the same time could hit the limit and see errors |
| Every page is static | It can be hosted as plain files, with no server to start up or pay for |
| A static export works (7.7 MB) if `cacheComponents` and `partialPrefetching` are off and the manifest is a plain file | These options only help server-rendered pages, and we have none |
| Node.js 20 on Lambda was deprecated on 30 Apr 2026. It still runs, and updates still work, but it gets no more security patches | 19 functions to move |
| The map key and the API accept only `http://localhost:3000` | The live site needs adding to both |
| The app icon is SVG only | Some Android phones need PNG icons to install the app |
| The seed doesn't switch a demo account back on in Cognito | A judge with the coordinator login could switch one off |
| The 8 Lambda errors in the last 24 hours were all "index still building" from the Phase 6 deploy | Nothing to fix |

## Web hosting

- The Amplify app and its `main` branch go in `template.yaml` (`AWS::Amplify::App`, `AWS::Amplify::Branch`). Address: `https://main.<app-id>.amplifyapp.com`.
- **Deployed from this computer, not connected to GitHub.** `npm run web:deploy` reads the API address, client ID and map key from AWS, builds, and uploads the files with Amplify's `create-deployment` and `start-deployment`. Amplify gets no access to the GitHub account, and no keys are stored anywhere new. Amplify only allows this for static sites, which ours is.
- `/volunteer` and the other pages are rewritten to their `.html` files. `/sw.js` keeps its no-cache header, which moves from `next.config.ts` to the Amplify app.
- Security headers: HTTPS only, no framing by other sites, no content sniffing, and only the origin sent as referrer (the map key needs that much).
- API CORS and the map key allow the Amplify address **and** `localhost:3000`, so local development keeps working.

## Hardening

- **Lambda limit:** ask AWS to raise concurrent runs from 10 to 1,000 (free, but AWS decides and it may take a day or more). Until then:
  - the app shows "Busy, trying again" on a 429 or 503, keeps the last data on screen and retries at the next refresh
  - API Gateway is limited to **25 requests a second, bursts of 50**, so one script can't run up the bill. Each open screen makes about 0.2 requests a second.
- **Node.js 24** for all functions (`CLAUDE.md` says Node 20, so that line changes too).
- **IAM review:** list each function's actions against what its code calls, and remove extras.
- **Error and empty states:** go through every screen with the API blocked, slow, empty and returning 503.
- **Demo logins:** the seed also switches accounts back on. Run `npm run db:seed` before filming and judging; it restores every demo shelter, account and password. Logins go in the submission form, never the repo.
- **PNG icons** (192 and 512 px) drawn from our own SVG.

## Tests

- `npm run check:prod`: the pages and the service worker load over HTTPS with the right headers; CORS accepts the live site and refuses another origin; every API route gives 401 without a token.
- `check:auth`, `check:holds`, `check:alerts`, `check:coldnight` and `check:dashboard` again. The alerts and cold-night checks send test emails to confirmed subscribers.
- All browser tests pointed at the production URL.
- A small load test: 30 screens' worth of refreshes at once, counting throttled requests before and after the limit is raised.

### Phone check (you)

On an Android phone with Wi-Fi off, about 10 minutes. I'll give you the address and tick-list:

1. Open the address, sign in as a caretaker, install to the home screen, change a count.
2. Turn on airplane mode, change it again, see "Not sent yet", turn it off, see it sent.
3. Sign in as a volunteer, allow location, find a bed, hold it, open the route.
4. Tap Patrol route and time it (it took 1.5–5.4 s on the test computer).
5. Sign in as the coordinator and check the totals.

## Results (19 Dec)

Phone check: done by the developer, who reported that everything works.

Live at **https://main.d252l9bl360cl1.amplifyapp.com**.

- `check:prod` and all the other live checks pass on Node.js 24, and every browser test passes against the live address.
- First list on throttled 4G: 1.9 s. Patrol route: 2.1 s.
- **Lambda limit:** AWS has opened a case; still 10 for now. 30 screens refreshing normally: 360 of 360 requests succeeded. 90 requests in the same instant: 70–80 got "busy", which the app shows and retries.
- IAM review: the shelter list function could read two whole tables in every way; now only the one scan and one query it uses.
- Bugs found and fixed: after sending, the caretaker screen briefly went back to the old count, so a quick second tap could be lost; "No internet" was shown when the server was only busy; a caretaker with no connection and no saved data saw "Loading…" forever.
- An unknown address shows our "not found" page, but with status 200: Amplify gives either our page or the right status, not both.

## Out of scope

A custom domain, automatic deploys from GitHub, separate test and production stacks, AWS WAF, database backups, and the README, diagram and video (Phase 13).

## Decisions (approved 19 Dec)

1. **Amplify Hosting as a static site**, deployed by command and not connected to GitHub.
2. **Public address:** anyone can open the sign-in page. Nothing else is visible without an account.
3. **CORS and map key** open to the Amplify address as well as localhost.
4. **Ask AWS to raise the Lambda limit** from 10 to 1,000. This sends a request from your account.
5. **API limit** of 25 requests a second.
6. **Node.js 24** instead of 20.
7. **One stack:** the live site uses `lantern-dev` and its demo data. No second environment.
