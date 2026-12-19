# 13 · Demo and submission (Phase 13)

Status: approved 19 Dec (all 6 decisions) · Target: Sun 20 Dec 2026, submitted by **6 PM IST** (deadline: midnight IST)

## Goal

A judge who has never seen Lantern understands the problem, sees it working on AWS, and can try it and deploy it.

## Acceptance criteria

1. `README.md` says what Lantern is, links the live app and video, shows the diagram, and takes a new developer from clone to running app.
2. `docs/architecture.svg` shows every AWS service in use and nothing that isn't built.
3. `WRITEUP.md` covers the problem, what we built and where AWS fits, and lists **every** AI coding tool used.
4. `CREDITS.md` lists every third-party package, data source and font.
5. The video is **under 3 minutes**, on YouTube, and plays in a signed-out browser. It shows who the app is for, the working flow and AWS in use.
6. The repo opens signed out, and the commit history starts after 8 AM IST on 17 Dec 2026.
7. The form is submitted by 6 PM IST, and the confirmation is saved.

## Progress (19 Dec)

- Done: README, diagram, licence, write-up, credits and [demo script](../docs/demo-script.md).
- Clean-clone test passed: signed-out clone, install, lint, 101 tests and build.
- The caretaker, volunteer and hold steps of the demo script were rehearsed on the live site and work.
- Phone check done.
- Draft form answers and YouTube text: [submission.md](../docs/submission.md). The form's own questions are still to come.
- Left: video, GitHub description, video links, new demo password, form.

## Where we stood before (checked 19 Dec)

| Item | State |
| --- | --- |
| Repo | Public. 70 commits, the first on 18 Dec at 5:48 PM IST |
| Secrets | No demo password, map key or AWS key anywhere in the history |
| Live app | https://main.d252l9bl360cl1.amplifyapp.com |
| `WRITEUP.md`, `CREDITS.md` | Written; need a final pass |
| Main `README.md`, diagram, demo script | Missing |
| `apps/web/README.md` | Next.js's own starter text; to be removed |
| Licence | None, so nobody may legally reuse the code |
| GitHub description and website link | Empty |

## Who does what

| I do | You do |
| --- | --- |
| README, diagram, write-up, credits, licence file | Phone check from spec 12 |
| Demo script with exact words and taps | Record the screen and your voice |
| Set up the demo data just before filming | Edit and upload to YouTube |
| Check the links signed out | Fill in and send the form |
| Draft the form's text once you paste its questions | Tell me about any other AI tools used |

## README

In this order: one-line summary and a screenshot · live link and video · the problem · what each role does · the diagram · how it's built, with a link to `specs/` · run it locally · **deploy it** · tests and checks · privacy · what it isn't (not an official system, demo data) · credits and licence.

Deploying needs an AWS account, the AWS and SAM command-line tools, Node 22.6+ and an AWS profile called `lantern`. Then: `npm install`, `npm run api:deploy`, `npm run web:deploy`, `npm run db:seed`. The rules ask for one command for the backend, which is `npm run api:deploy`.

**Clean-clone test:** clone into an empty folder, install, lint, test and build by following only the README. I won't deploy a second copy of the stack.

## Architecture diagram

One hand-made SVG, readable on a phone and in GitHub's light and dark themes: three roles → Amplify → API Gateway with Cognito → Lambda → DynamoDB; EventBridge Scheduler → jobs → SNS; the browser straight to Amazon Location; the cold-night job to Open-Meteo. Bedrock is left out unless the morning brief gets built.

## Video (target 2:40)

| Time | Shows | Says |
| --- | --- | --- |
| 0:00–0:20 | Title, then the live map | On a cold Delhi night, a volunteer finds someone sleeping outside. Which shelter has a bed? Today they phone around. |
| 0:20–0:45 | Caretaker on a phone, in Hindi | One tap on +, one on Send. With no signal it waits, then sends itself. |
| 0:45–1:25 | Volunteer on a phone | The count is already there, with its age. Find a bed, hold it for 30 minutes, get the route. The caretaker sees it coming and confirms arrival. |
| 1:25–1:45 | Cold-night banner and patrol route | When the forecast drops, volunteers are alerted and get a walking route past outreach points to free beds. |
| 1:45–2:05 | Coordinator on a laptop | Totals, free beds over the night, and alerts when a shelter goes quiet. Old counts are never shown as free. |
| 2:05–2:35 | Diagram, then the AWS console | The stack, Lambda, DynamoDB, the scheduler and a CloudWatch log. |
| 2:35–2:40 | Closing line and link | No names, no photos. Just where the beds are. |

- The cold night is a **test**, and the banner says so. The video says it's a demonstration too. Delhi's forecast low is 10.6 °C, above our 7 °C threshold.
- Everything on screen is demo data, labelled "Demo".
- **Never on screen:** the AWS account number, billing, real phone numbers, email addresses, passwords or the `.local` files.
- Before filming: `npm run db:seed`, then `npm run job:coldnight -- 30`. After filming: `npm run job:coldnight`, which puts the real forecast back.
- `docs/demo-script.md` has the full words, taps and console pages to open.

## Giving judges access

- If the form has a private field for it, give one login per role there: `demo-caretaker-01`, `demo-volunteer-1`, `demo-coordinator`. **Never in the repo, the README or the video.** If it has none, the README says "ask us for a demo login".
- The demo password is changed just before submitting, since it has been used throughout testing.
- The coordinator login can change demo data and switch accounts off. `npm run db:seed` puts every demo shelter, account and password back. Added shelters and accounts stay until removed.
- Counts go Stale 3 hours after seeding, which is how the app should behave but looks empty to a judge. Re-seed on Sunday evening. The README explains why counts may show as Stale.
- After judging, change the demo password again.

## Sunday's order

1. Phone check, and fix anything it finds
2. README, diagram, licence, final write-up
3. Clean-clone test
4. Seed, film, edit, upload
5. Signed-out check of the repo, video and live app
6. New demo password, seed, submit by 6 PM
7. Copy of the confirmation, and a last check that everything is pushed

If time runs short, cut the stretch features, then the video's AWS section to 15 seconds. Never cut the AWS section completely: the rules require it.

## Out of scope

Slides, a landing page, a custom domain, background music, and sightings or the morning brief (Phases 10 and 11) unless you ask for them.

## Decisions (approved 19 Dec)

1. **Licence: MIT**, in your name as it appears on the commits. It lets anyone reuse the code with credit.
2. **Judge logins** for all three roles, only through a private field on the form.
3. **Change the demo password** just before submitting.
4. **The labelled test cold night in the video.** It sends one email to each confirmed address, unless tonight's has already gone out.
5. **GitHub page:** add a short description and the live link.
6. **Skip Phases 10 and 11**, so Sunday goes to the phone check and the video.
