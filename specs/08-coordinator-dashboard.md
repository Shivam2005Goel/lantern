# 08 · Coordinator dashboard (Phase 9)

Status: done 19 Dec (all 8 decisions approved 19 Dec; real-phone check deferred to Phase 12) · Target: Sat 19 Dec 2026

## Goal

A coordinator opens one screen and sees the state of the whole network, what needs attention, and how the night is going. They can fix a count and manage shelters, accounts and outreach points without touching the AWS console.

## Acceptance criteria

1. **Totals** for the network: total beds, free, held, full shelters, stale shelters. They match `GET /shelters` exactly.
2. **Free beds over the night** as a chart, 6 PM to 8 AM, with the number of shelters reporting at each point.
3. The **alerts feed** and cold-night banner (already built) sit on the same screen.
4. Everything refreshes **without a page reload**: totals, shelters and alerts within 15 s.
5. A coordinator can **correct a count, add or edit a shelter, add an account, reset a password, move a caretaker, switch an account off, and manage outreach points**.
6. A volunteer or caretaker calling any management route gets **403**.
7. Works on a laptop (1280 px) and a 360 px phone with no sideways scrolling.
8. Lint, tests, build and `sam build` pass, plus a live check and a browser test at both sizes.

## Screen

Three tabs: **Tonight · Shelters · People and places**. Hindi and English, dark theme.

### Tonight

- Five figures, worked out in the browser from the `GET /shelters` data already polled:

| Figure | Rule |
| --- | --- |
| Total beds | Sum of `capacity` over all shelters |
| Free | Sum of `availableBeds` over Beds free and Few left shelters. **Stale and Closed add nothing**; "N shelters not counted" is shown beside it |
| Held | Sum of `heldBeds` |
| Full | Number of shelters with status Full |
| Stale | Number of shelters with status Stale |

- Tapping Full or Stale opens the Shelters tab filtered to them.
- The night chart, then the alerts feed. On a laptop they sit side by side.

### Night chart

- `GET /night` replays tonight's `bedUpdates` at each half hour from 6 PM until now. Before 6 PM it shows the night just gone. For each shelter it takes the last applied count at or before that time.
- A count more than **3 hours old at that moment is left out**, as are Full and Closed shelters' beds. Each point carries `freeBeds` and `reporting` (shelters with a fresh count), so a dip caused by silence isn't mistaken for beds filling up. No gaps are filled in: the line breaks when no shelter was reporting.
- It shows the caretakers' counts. Holds are not subtracted.
- Drawn as a small inline SVG, with a table for screen readers. **No chart library.** Refreshes every 5 minutes.

### Shelters

- Every shelter, problems first (Stale, Full, Few left, Beds free, Closed), with status, free beds, held, "updated X min ago" and a call button.
- **Edit count** uses the existing `PUT /shelters/{id}/beds`. It is recorded in the history as the coordinator's change.
- **Add or edit a shelter:** name, area, address, position (latitude and longitude), who it serves, capacity, caretaker phone.
  - A new shelter has **no count**, so it is Stale until its caretaker's first update.
  - Capacity can't go below the current free-bed count.
  - Shelters are not deleted. Closing one is the existing Closed state.

### People and places

- **Accounts:** name, username, role, shelter (caretakers), phone, on or off. This is the only screen that shows volunteers' phone numbers.
- **Add an account:** username, name, role, phone (optional), shelter (caretakers only). The server makes a random password and **shows it once** for the coordinator to pass on. It is never stored or logged.
- **Reset password:** the same, once. Signs the person out everywhere.
- **Move a caretaker** to another shelter: takes effect on their next request.
- **Switch off / on:** off blocks sign-in and revokes sessions. The `users` row's role becomes `disabled`, so every route that checks that row refuses at once. An access token already issued can still read the shelter list for up to 60 minutes.
- A coordinator **can't switch off or change their own account**, so the network can't lock itself out.
- **Outreach points:** add, rename, move, switch on or off. The form says "a public landmark, never where a person sleeps".

## API

All coordinator-only, with the role checked against both the token and the `users` row.

| Route | What |
| --- | --- |
| `GET /night` | `{night, points: [{at, freeBeds, reporting}]}` |
| `POST /shelters` · `PUT /shelters/{id}` | Add, edit. Can't change `freeBeds`, `openState` or `updatedAt` |
| `GET /users` · `POST /users` · `PUT /users/{id}` | List, add, edit (name, phone, shelter, on/off) |
| `POST /users/{id}/password` | New random password, returned once |
| `POST /hotspots` · `PUT /hotspots/{id}` | Add, edit, on/off |

Adding an account: create in Cognito, set the password, add to the group, write the `users` row. If a later step fails, the Cognito account is deleted, so no half-made accounts remain.

## Data model changes

- `users`: `role` may be `disabled`, with `formerRole` to switch back on.
- `shelters`: a new shelter has no `updatedAt`, which counts as Stale.
- Rows made here have no `demo` flag.

## IAM

- **Users function only:** `cognito-idp:AdminCreateUser`, `AdminSetUserPassword`, `AdminAddUserToGroup`, `AdminDisableUser`, `AdminEnableUser`, `AdminUserGlobalSignOut`, `AdminDeleteUser` (for the failure case) on **this user pool only**; read and write `users`; read `shelters`.
- **Shelter management:** read `users`; read and write `shelters`.
- **Hotspot management:** read `users`; read and write `hotspots`.
- **Night:** read `users`; scan `shelters`; query `bedUpdates`.

## Tests

- **Unit:** totals leave out stale and closed shelters; chart replay (3-hour cut-off, superseded updates ignored, Full and Closed); validation (position inside Delhi, capacity, phone, username); own account can't be switched off; clean-up after a failed account step; the password is never logged.
- **Live (`npm run check:dashboard`):** every management route gives 403 to a volunteer and a caretaker. Create a caretaker, sign in as them, update their shelter, move them, confirm 403 on the old shelter, switch them off, confirm sign-in fails. Test rows are removed afterwards.
- **Browser (1280 and 360 px):** totals match the API; a caretaker's change appears within 15 s; no sideways scrolling.

## Results (19 Dec)

- `npm run check:dashboard` passes live: all 9 management routes refuse no token (401), volunteers and caretakers (403). A caretaker account was added, used, moved, reset, switched off and on, then removed.
- Browser test passes at 1280 and 360 px: totals and chart match the API, a change made elsewhere showed in under 15 s, no sideways scrolling on any tab.

## Out of scope

Deleting shelters or accounts, exports, comparing nights, several coordinators with different areas, a change log beyond bed updates, inviting people by email or SMS, and a coordinator map.

## Decisions (approved 19 Dec)

1. **Accounts made in the app**, with the Cognito admin permissions above, on one function and one pool.
2. **Random password shown once**, passed on by the coordinator. No forced change at first sign-in, because that needs another screen for caretakers.
3. **New dependency:** `@aws-sdk/client-cognito-identity-provider` (Apache-2.0), the same AWS SDK family we use.
4. **Switching off** instead of deleting, with up to 60 minutes of read-only access left on an old token.
5. **Volunteer phone numbers** shown on the People tab, to coordinators only.
6. **Free total leaves out Stale shelters**, with the number left out shown beside it.
7. **Chart** from caretakers' counts only, as inline SVG with no library.
8. **No deleting shelters**: they are marked Closed.
