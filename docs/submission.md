# Submission text

Ready to paste. Replace `VIDEO_LINK` once the video is uploaded. Logins never go in this file.

## Links

- Live app: https://main.d252l9bl360cl1.amplifyapp.com
- Code: https://github.com/Shivam2005Goel/lantern
- Video: VIDEO_LINK

## One line

Lantern is a live bed board for Delhi's winter night shelters: caretakers update free beds in two taps, and volunteers find, hold and reach one.

## Short description (about 100 words)

On Delhi's coldest nights, a volunteer who finds someone sleeping outside doesn't know which shelter has a bed. They phone around, or walk to one that is full while others sit partly empty.

Lantern shows free beds across the network, each with its age. Caretakers update in two taps, in Hindi, even without signal. Volunteers find the nearest suitable bed, hold it for 30 minutes and get a route. Coordinators are alerted when a shelter stops reporting or an area fills up. On cold nights, volunteers get a patrol route. Nothing that identifies a homeless person is stored.

## Who is it for?

Shelter caretakers, night-patrol volunteers, and the NGO coordinators who support them. Homeless people never need to use it.

## How does it use AWS?

The whole backend is one AWS SAM stack in Mumbai. Amplify Hosting serves the web app. Cognito signs people in, API Gateway checks every request, and 16 Lambda functions read and write DynamoDB. EventBridge Scheduler runs three more: stale and full-area checks, hold expiry, and the cold-night forecast check. SNS sends the alert emails. Amazon Location provides maps, routes and patrol-route order. CloudWatch keeps the logs.

## What makes it different?

It treats a bed count as only as good as its age. After 3 hours without an update, a shelter is marked Stale and its beds are never offered. Holds use DynamoDB transactions, so two volunteers can't take the same last bed.

## Hardest part

Being honest about uncertain data. Every screen, total, search and route has to leave out old counts, including on a phone that has been offline for hours.

## What isn't done?

The data is made up and no real shelter uses Lantern yet. Reporting a sighting and an AI-written morning brief were planned but not built. Next would be a trial with one NGO and a few shelters.

## AI tools used

Claude Code (Anthropic, Claude Opus 5.5) helped write the specs, code, tests and documents, and ran the builds, deploys and checks. The developer approved each phase's spec. Antigravity (Google DeepMind) redesigned the web app's screens and added frontend features: red-light mode, animations, search, sorting and one-tap hold in the volunteer list, the sign-in-free demo, the network map and donut charts, quick-adjust buttons and a stale countdown for caretakers, the hypothermia guide, the hold countdown and share button, and the online/offline badge. No other AI coding tools were used, and the running app uses no AI.

## YouTube

**Title:** Project Lantern: live bed board for Delhi's night shelters

**Description:**

> Lantern helps night-patrol volunteers in Delhi find a free shelter bed on a cold night, hold it and get there. Built on AWS.
>
> Live app: https://main.d252l9bl360cl1.amplifyapp.com
> Code: https://github.com/Shivam2005Goel/lantern
>
> All shelters and counts shown are demo data, and the cold night is a test. Lantern is a volunteer coordination tool, not an official government system. In a medical emergency in India, call 112.
>
> Weather data by Open-Meteo.com. Maps © AWS, HERE.
