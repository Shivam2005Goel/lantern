# 01 · Data model (Phase 2)

Status: done 18 Dec (built and deployed; seed must be re-run within 3 h of a demo or every shelter turns Stale)

## Goal

The data the whole app stands on: DynamoDB tables, the rule that turns a bed count into a status, a seed of 25 demo shelters, and `GET /shelters` returning them with their status and age.

## Acceptance criteria

1. All six tables are defined in `template.yaml` and deployed with `npm run api:deploy`.
2. `npm run db:seed` loads 25 demo shelters, and running it again resets them (no duplicates).
3. `GET /shelters` returns all 25, each with `status`, `availableBeds`, `updatedAt` and `ageMinutes`, in under 1 s.
4. The seed produces every status at least once: Beds free, Few left, Full, Closed and Stale.
5. Unit tests cover every row of the status table below, including the 3-hour boundary.
6. `npm test`, `npm run lint`, `npm run build` and `npm run api:build` pass.

## Conventions

- **Times** are ISO 8601 strings in UTC (`2026-12-18T15:54:08.218Z`). The UI shows them in IST.
- **TTL** attributes are epoch seconds in a field named `ttl`.
- **IDs** are `crypto.randomUUID()`. No new dependency.
- **Night of**: a night runs 7 PM–8 AM IST. `nightOf(t)` is the IST calendar date of `t − 8 h` (any shift between 8 h and 19 h splits days in the daytime gap), so 18 Dec 7 PM to 19 Dec 8 AM is the night of `2026-12-18`. Alerts and the morning brief use it.
- **Demo data**: every seeded item has `demo: true`, and the API passes it on so the UI can show a "Demo" label.
- **Billing**: all tables are on-demand (`PAY_PER_REQUEST`). At demo volumes the cost is a few cents at most.
- **Table names** are `${StackName}-<name>`, for example `lantern-dev-shelters`, so the seed script can find them without reading stack outputs.

## Tables

One table per entity, rather than a single shared table. It is easier to read in the console during the demo, and each Lambda's IAM policy can name exactly the tables it touches.

### `shelters`

Key: `shelterId` (S).

| Field | Type | Notes |
| --- | --- | --- |
| `shelterId` | S | |
| `name` | S | |
| `area` | S | e.g. "Kashmere Gate" |
| `address` | S | Public shelter address |
| `lat`, `lng` | N | |
| `serves` | L of S | Any of `men`, `women`, `family` |
| `capacity` | N | Total beds |
| `freeBeds` | N | **The caretaker's count.** Only a caretaker (own shelter) or a coordinator changes it |
| `openState` | S | `open`, `full` or `closed`, set by caretaker or coordinator |
| `updatedAt` | S | Time of the last caretaker or coordinator update, including "same count, confirmed". Missing on a new shelter, which counts as Stale (spec 08) |
| `updatedBy` | S | userId |
| `caretakerPhone` | S | Shown to volunteers for "call caretaker" |
| `holdSeq` | N | Optimistic lock for creating holds (Phase 6) |
| `demo` | BOOL | |

### `bedUpdates`

History of every count change. Key: `shelterId` (S) + `at` (S, the update time).

| Field | Notes |
| --- | --- |
| `freeBeds`, `openState` | Values after the update |
| `byUserId`, `byRole` | `caretaker` or `coordinator` |
| `clientUpdateId` | Set by the phone, kept for tracing only. Retries are made safe by the "applied only if newer" rule (spec 03), not by this ID |
| `superseded` | `true` when a newer update had already arrived, so this one was recorded but not applied (spec 03) |
| `source`, `holdId` | `source: "arrival"` when the count was lowered by a caretaker confirming a hold's arrival (spec 05), with that `holdId`; absent means a normal update |
| `ttl` | 30 days |

Rule for offline updates (detailed in Phase 4): `at` is the time the caretaker tapped, capped at server time. An update is applied to `shelters` only if `at` is newer than the shelter's `updatedAt`, so a late queued update never overwrites a newer one. It is still written to history.

### `holds`

Key: `holdId` (S). GSI `byShelter`: `shelterId` + `expiresAt`. GSI `byVolunteer`: `volunteerId` + `expiresAt` (spec 05: one active hold per volunteer, `GET /holds/mine`).

| Field | Notes |
| --- | --- |
| `shelterId` | |
| `beds` | Number of beds held (group size) |
| `groupType` | `men`, `women` or `family` |
| `volunteerId` | Who holds it |
| `status` | `active`, `arrived`, `cancelled` or `expired` |
| `createdAt`, `expiresAt` | `expiresAt` = `createdAt` + 30 min |
| `endedAt`, `endedBy` | Set when the hold is cancelled, arrives or expires (spec 05) |
| `ttl` | 30 days (kept for the night's figures and the brief) |

Nothing about the person being helped is stored: no name, photo, ID or note.

### `users`

Key: `userId` (S, the Cognito `sub`). Filled in Phase 3.

| Field | Notes |
| --- | --- |
| `username` | The Cognito username |
| `role` | `caretaker`, `volunteer` or `coordinator` (mirrors the Cognito group), or `disabled` when switched off (spec 08) |
| `formerRole` | Only while `disabled`: the role to switch back on to |
| `name`, `phone` | Volunteer phones are returned only to coordinators |
| `shelterId` | Caretakers only: the one shelter they may update |
| `lang` | `hi` (default) or `en` |
| `demo` | |

### `sightings` (stretch, Phase 10)

Key: `sightingId` (S).

| Field | Notes |
| --- | --- |
| `lat`, `lng` | |
| `createdAt` | |
| `groupSize` | |
| `note` | Up to 140 characters. No names or descriptions of people |
| `status` | `open`, `moved`, `declined` or `not_found` |
| `holdId` | Set when resolved into a hold |
| `reportedBy` | volunteerId |
| `ttl` | createdAt + 24 h |

DynamoDB deletes expired items within about 48 hours, not on the dot, so a scheduled job also deletes sightings older than 24 h, and every read filters them out (Phase 10).

### `alerts`

Key: `night` (S, `nightOf`) + `sk` (S, `createdAt#alertId`), so the feed for one night is a single query, newest last.

| Field | Notes |
| --- | --- |
| `type` | `stale`, `full_cluster`, `cold_night`, `forecast_unavailable` or `brief` |
| `shelterIds` | Affected shelters |
| `message` | Short text for the feed and email |
| `figures` | Map of the numbers behind the alert (the brief is checked against these) |
| `ttl` | 30 days |

Also per night: `sk = "forecast"` holds tonight's low (`minTempC`, `minAt`, `thresholdC`, `cold`, `test`, `source`, `fetchedAt`) from the 6 PM cold-night check (spec 07), and `sk = "dedupe#…"` markers stop repeat alerts (spec 06). The feed reads only `sk < "a"`.

### `hotspots` (spec 07)

Public outreach landmarks for patrol routes (stations, flyovers, markets). Key: `hotspotId` (S). Fields: `name`, `lat`, `lng`, `active`, `demo`. **Nothing about people**: no counts and no sightings. Visible only to signed-in volunteers and coordinators.

## Status rules

Status is **computed when read, never stored**, so a stored status can never go stale itself. One pure function in `services/api/src/lib/status.ts`, shared by the API and the scheduled jobs:

```text
held          = sum of beds of this shelter's holds with status active and expiresAt > now
availableBeds = max(0, freeBeds − held)
age           = now − updatedAt
```

Checked in this order; the first match wins:

| # | Condition | Status | `availableBeds` returned |
| --- | --- | --- | --- |
| 1 | `openState = closed` | Closed | `null` |
| 2 | `age ≥ 3 h` | Stale | `null` |
| 3 | `openState = full` or `availableBeds = 0` | Full | `0` |
| 4 | `availableBeds` is 1–3 | Few left | the number |
| 5 | otherwise | Beds free | the number |

- A Stale shelter is never shown as available: the API returns `availableBeds: null` and the last reported count only as `lastFreeBeds`, for display in grey.
- Holds are counted at read time from the `holds` table, so an expired hold stops lowering the count the moment it expires, with no job needed. The Phase 6 job only sets old holds' `status` to `expired` for the record.
- Holds lower `availableBeds` only. They never change `freeBeds`.

## `GET /shelters`

Public for now (demo data only). Phase 3 puts it behind Cognito.

Response `200`:

```json
{
  "now": "2026-12-18T16:00:00.000Z",
  "shelters": [
    {
      "shelterId": "…",
      "name": "Demo Shelter · Kashmere Gate",
      "area": "Kashmere Gate",
      "lat": 28.6675,
      "lng": 77.2283,
      "serves": ["men"],
      "capacity": 60,
      "status": "few_left",
      "availableBeds": 2,
      "lastFreeBeds": 3,
      "heldBeds": 1,
      "updatedAt": "2026-12-18T15:20:00.000Z",
      "ageMinutes": 40,
      "caretakerPhone": "+910000000001",
      "demo": true
    }
  ]
}
```

- `status` is one of `beds_free`, `few_left`, `full`, `closed` or `stale`. The UI translates it.
- `now` is server time, so the client works out "updated X min ago" without trusting the phone's clock.
- Implementation: one `Scan` of `shelters` (25 items) and one `Query` per shelter on `holds.byShelter` with `expiresAt > now`, run in parallel. Fine at 25 shelters. Sorting by distance and filters come in Phase 5.
- IAM: read-only on `shelters` and `holds` (and its index), nothing else.

## Seed data

`npm run db:seed` runs `scripts/seed.mts` with data from `scripts/demo-shelters.json` (Node's built-in type stripping, no new runner). It uses the `lantern` AWS profile unless `AWS_PROFILE` is set, and the `lantern-dev` stack unless `STACK` is set.

- 25 fictional shelters named "Demo Shelter · <area>", placed in real Delhi areas where night shelters are common: Kashmere Gate, Yamuna Pushta, Jama Masjid, Chandni Chowk, Paharganj, Ajmeri Gate, Hanuman Mandir, Nizamuddin, Sarai Kale Khan, AIIMS, Safdarjung, Lodhi Road, Rajghat, ITO, Karol Bagh, Azadpur, Shahdara, Okhla, Mehrauli, Dwarka, Rohini, Seelampur, Geeta Colony, Tis Hazari and Lajpat Nagar. They are not real shelters, and the data must never look like a real shelter's live count.
- Fixed shelter IDs and fixed data, so every run gives the same board. `updatedAt` is set relative to the time of seeding.
- Status mix: about 15 Beds free, 4 Few left, 3 Full (2 of them close together, Nizamuddin and Sarai Kale Khan, to demo a full cluster in Phase 7), 1 Closed and 2 Stale. At least 4 shelters with free beds lie within 2 km of Kashmere Gate, the demo volunteer's start point.
- `serves` mix: mostly men, at least 4 women-only and 3 family shelters.
- Capacities 20–120 beds.
- `caretakerPhone` values are placeholders that can't be dialled (`+9100000000NN`). For the video, real demo phones are set from a local, git-ignored file, never committed.
- Each shelter also gets one `bedUpdates` entry.
- Holds, users, sightings and alerts are not seeded in Phase 2. Users come with Cognito in Phase 3.

## Tests

- `status.test.ts`: each row of the status table; age exactly 3 h → Stale; age 2 h 59 min → not Stale; expired holds not counted; holds greater than free beds → 0, not negative; Closed takes precedence over Stale.
- `nightOf` test: 18 Dec 19:00 IST and 19 Dec 07:59 IST both give `2026-12-18`; 19 Dec 08:00 IST gives `2026-12-19`.
- Handler test for `GET /shelters` with the DynamoDB client mocked by hand (no mocking library).

## Dependencies (approved 18 Dec)

- `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` (official AWS SDK v3). Lambda's Node runtime already includes them, so esbuild leaves them out of the bundle (`External: ["@aws-sdk/*"]`); they are installed for types, tests and the seed script.

## Out of scope

Writing counts (Phase 4), creating holds (Phase 6), the stale job and alerts (Phase 7), users and auth (Phase 3), distance sorting (Phase 5).

## Decisions (approved 18 Dec)

These change bed-count or status logic, so per `CLAUDE.md` they needed approval. All four were approved on 18 Dec; #4 is built in Phase 6.

1. **Closed beats Stale.** A shelter marked Closed stays Closed however old its update is, so a shelter shut for the season doesn't trigger a stale alert every night. Everything else goes Stale after 3 h.
2. **Holds counted at read time, not stored as a counter.** An expired hold frees its bed instantly with no job, and the count can never drift. The cost: creating a hold reads the shelter's active holds first. Two volunteers holding the last bed at the same moment is prevented by the `holdSeq` optimistic lock (Phase 6).
3. **Late offline updates don't overwrite newer ones.** An update queued on the phone is applied only if it was tapped after the shelter's last update.
4. **Confirming an arrival (decided in spec 05: yes, the same tap lowers `freeBeds`).** When a caretaker confirms an arrival, should the same tap also lower their `freeBeds` by the group size? It is the caretaker's own action, so the rule that only caretakers change counts still holds. Otherwise the bed shows as free again once the hold leaves `active`, until the caretaker updates the count by hand.
