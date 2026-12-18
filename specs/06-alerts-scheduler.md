# 06 · Stale and capacity alerts (Phase 7)

Status: done 19 Dec (live check 10/10; browser 4/4; scheduled 01:00 IST run alerted a stale shelter and emailed it with no manual step; real-phone check deferred to Phase 12)

## Goal

Nobody should have to watch the board all night to notice problems. Every 30 minutes through the night, a scheduled job looks at the whole network. It tells the coordinator, by email and in the app, when a shelter has stopped reporting or when a whole area has filled up.

## Acceptance criteria

1. A shelter left without an update for 3 hours **turns Stale** (already true on read, spec 01), and the **coordinator is alerted with no manual step**: by the next scheduled run (at most 30 min later), there's an in-app alert and an email.
2. A **full cluster** (an area where every reporting shelter is full) raises one alert naming the area and the nearest shelter with a free bed.
3. The job runs **every 30 minutes from 7 PM to 7:30 AM IST**, and never outside those hours.
4. **No repeats:** the same stale episode or the same cluster is alerted once, however many runs see it. A shelter that reports again and later goes stale again is a new alert.
5. Several shelters going stale in one run become **one alert and one email**, not one each.
6. The **alert feed** shows tonight's alerts, newest first, to coordinators only, and refreshes every 15 s without a reload.
7. Lint, tests, build and `sam build` pass. A live check makes a shelter stale, runs the job, and finds exactly one alert and one email publish. A second run adds nothing.

## What raises an alert

The job (`jobs/check-network.ts`) reads every shelter and its holds, and works out status with the same `shelterStatus` function the API uses (spec 01). So the alerts can never disagree with what volunteers see.

### Stale

- A shelter whose status is **Stale** (not Closed, no update for 3 hours).
- **Episode** = the shelter plus the `updatedAt` it went stale on. One alert per episode. If the caretaker updates and the shelter later goes stale again, that's a new episode and a new alert.
- All new episodes found in one run make **one alert**: "3 shelters have not updated in 3 hours: Shahdara (5 h), Seelampur (3 h 10 min), … Call the caretakers."
- The first run at 7 PM will list every shelter that hasn't reported since the morning. That's intended: it is the coordinator's "who hasn't started tonight" list.

### Full cluster

- Around each shelter, look at the **non-Closed shelters within 2 km** (including itself).
- It's a **full cluster** if **at least 3 of them are fresh** (not Stale) **and every fresh one has 0 available beds** (Full, or all beds held). Stale ones don't count as free, because their counts can't be trusted (spec 01).
- Overlapping clusters found in the same run are merged into one alert: "Kashmere Gate area: 4 shelters full within 2 km. Nearest free bed: Paharganj, 9 beds, 2.8 km."
- One alert per night per **set of shelters**. If the set changes (one more fills up), it's a new alert.
- Radius (2 km) and minimum size (3) are in config (`CLUSTER_RADIUS_KM`, `CLUSTER_MIN`), not in code.

### Figures

Each alert stores the numbers behind it in `figures`: shelter ids, ages in minutes, free and held beds, and the distance to the nearest free bed. The morning brief (Phase 11) is checked against these. Nothing about any person is stored.

## Schedule

- **EventBridge Scheduler**: `cron(0/30 0-7,19-23 * * ? *)` with timezone **Asia/Kolkata**, i.e. 7:00 PM, 7:30 PM … 7:30 AM IST. That's 26 runs a night.
- The Phase 6 hold expiry job stays on its own 15-minute schedule.
- `npm run job:stale` runs the deployed job once (`aws lambda invoke`), for testing and the demo. CLAUDE.md said `sam local invoke`, but Docker is skipped (Phase 1). The command is the same in use.

## Email (Amazon SNS)

- One SNS topic, `lantern-dev-coordinator-alerts`. The job publishes **one message per new alert**.
- Subject in English, ASCII, under 100 characters (an SNS rule), e.g. `Lantern: 3 shelters not updated in 3 h`. The body is the alert text, the shelters' caretaker phone numbers, and the time. **No personal data about anyone helped**, and no volunteer details.
- **Subscribers are not in the repo.** Email addresses are added with `npm run alerts:subscribe -- <email>` (wraps `aws sns subscribe`). The person must click the confirmation link AWS sends. The stack outputs only the topic ARN.
- Volunteers get cold-night emails in Phase 8, on their own topic.

## Storage (`alerts` table, spec 01)

- An alert: `night` = `nightOf(now)`, `sk` = `createdAt#alertId`, `type` (`stale` or `full_cluster`), `shelterIds`, `message`, `figures`, `ttl` 30 days.
- **No repeats:** in the same transaction, a marker item `sk = "dedupe#<type>#<key>"` is written with `attribute_not_exists(sk)`. If the marker exists, the alert was already sent and nothing is written or emailed. The key is the shelter id plus `updatedAt` for stale, or the sorted shelter ids for a cluster.
- Markers sort after alerts (`dedupe#…` > `2026-…`), so the feed reads `sk < "a"` and never sees them.
- An email is published **after** the alert is stored. If the publish fails, the alert is still in the feed and the error is logged. The job doesn't retry the email, to avoid duplicates.

## API and feed

| Route | Who | What |
| --- | --- | --- |
| `GET /alerts` (`?night=YYYY-MM-DD`, default tonight) | coordinator | That night's alerts, newest first: `{night, now, alerts: [{alertId, type, createdAt, message, shelterIds, figures}]}` |

- On `/coordinator` (still a placeholder until Phase 9): an **Alerts** list with the type, time and message, refreshing every 15 s. Phase 9 builds the full dashboard around it.
- Caretakers and volunteers get 403. They already see stale and full shelters on their own screens.

## IAM

- `CheckNetwork` job: read `shelters` (Scan), Query `holds.byShelter`, `PutItem` on `alerts` via `TransactWriteItems`, `sns:Publish` on that one topic.
- `Alerts` API function: `GetItem` on `users`, Query on `alerts`.

## Tests

- **Unit:**
  - stale episodes: Closed excluded; a new `updatedAt` means a new episode
  - clusters:
    - 3 full fresh shelters within 2 km → one cluster
    - 2 → none
    - one with a free bed → none
    - a Stale one inside → doesn't count, doesn't break the cluster
    - overlapping clusters merge
    - nearest free bed found
  - batching: 3 stale in one run → one alert
  - no repeats: a second run with the same state writes and publishes nothing
  - the email subject is ASCII and under 100 characters
  - the schedule expression covers 19:00–07:30 IST
- **Live check (`npm run check:alerts`):**
  - set a demo shelter's `updatedAt` to 3 h 5 min ago
  - invoke the job: exactly one new stale alert naming it, and an SNS publish (`MessageId` in the job's log)
  - invoke again: no new alert
  - set 3 neighbouring demo shelters Full, invoke: one full-cluster alert
  - `GET /alerts` as a coordinator shows both; as a volunteer gets 403
  - restore the shelters
- **Browser:** the coordinator page shows a new alert within 15 s without a reload.
- **"No manual step":** after a deploy, CloudWatch shows the job running on schedule (two runs 30 min apart) with no invoke from us.

## Out of scope

The cold-night check and volunteer emails (Phase 8), the full dashboard (Phase 9), the morning brief (Phase 11), SMS or WhatsApp alerts, alerts to caretakers (they have the 2-hour nudge on their screen), and acknowledging or snoozing alerts.

## Decisions (approved 18 Dec)

These add an AWS service (SNS) and send email, so per `CLAUDE.md` they need your OK:

1. **Amazon SNS email** to coordinators: one topic, one email per new alert, English subject. Subscribers are added by a command, never stored in the repo, and each must confirm by email. The test subscriber was given at approval and subscribed with the command; it is not recorded in the repo.
2. **Schedule:** every 30 min, 7 PM–7:30 AM IST (26 runs a night) via EventBridge Scheduler.
3. **Full cluster:** at least 3 fresh, non-Closed shelters within 2 km, all with 0 available beds. Stale ones don't count as free. Radius and minimum are in config.
4. **No repeats:** once per stale episode (shelter and `updatedAt`) and once per night per cluster set, using marker items in the `alerts` table.
5. **Batching:** one alert and one email per run per type, listing all affected shelters.
6. **The 7 PM run lists every shelter not yet reporting tonight** as stale. That's intended, as the coordinator's start-of-night list.
7. **Feed is for coordinators only** (`GET /alerts`). Volunteers and caretakers already see stale and full shelters on their screens.
8. **`job:stale` uses `aws lambda invoke`** on the deployed job, instead of `sam local invoke` (no Docker).
