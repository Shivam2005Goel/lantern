# 02 · Roles and sign-in (Phase 3)

Status: done 18 Dec (live API 13/13 via `npm run check:auth`; browser flows 14/14 at 360 px; real-phone check deferred to Phase 12)

## Goal

Everyone signs in. Each role sees only its own screens. The API checks role and shelter on the server, so a caretaker can change only their own shelter's count, whatever the web app does.

## Acceptance criteria

1. Without a token, every route except `GET /health` returns `401`.
2. Caretaker of `demo-01`: `PUT /shelters/demo-01/beds` → `200`; `PUT /shelters/demo-02/beds` → `403`.
3. A volunteer calling `PUT /shelters/{id}/beds` → `403`. A coordinator → `200` for any shelter.
4. In the web app, each role lands on its own home after sign-in. Opening another role's page sends them back to their own. Signed-out users are sent to `/sign-in`.
5. Sign-in works in Hindi and English on a 360 px screen, and a caretaker stays signed in for 30 days.
6. Tests cover the role and shelter checks. Lint, tests, build and `sam build` pass.

## Roles

| Role | Cognito group | Can |
| --- | --- | --- |
| Caretaker | `caretaker` | Read shelters; update **their own** shelter's beds and state; see and confirm holds for it (Phase 6) |
| Volunteer | `volunteer` | Read shelters; create and cancel their own holds (Phase 6); sightings (Phase 10) |
| Coordinator | `coordinator` | Everything, for every shelter; manage users and shelters (Phase 9); see volunteers' phones |

Each user is in exactly one group.

## Cognito user pool

- **Sign-in with username and password.** Usernames are case-insensitive. Coordinators create accounts; there is **no self sign-up** (`AllowAdminCreateUserOnly`), so nobody can make themselves a volunteer.
- **No SMS.** SMS sign-in in India needs DLT sender registration and costs money per message, so it's out of scope.
- **Password policy:** at least 8 characters including a number, no uppercase or symbol requirement. Caretakers type on basic phones, often with a Hindi keyboard.
- **Feature plan: Lite.** No hosted UI, no MFA, no threat protection. Our own sign-in screen does the Hindi UI.
- **App client** for the web app: no client secret (it runs in the browser); flows `ALLOW_USER_PASSWORD_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH`; `PreventUserExistenceErrors` on (wrong username and wrong password give the same message); token revocation on.
- **Tokens:** access token 60 min, refresh token 30 days.
- **No custom attributes.** Cognito custom attributes can never be removed, and they're not in access tokens anyway.

## Where role and shelter come from

| Fact | Source | Why |
| --- | --- | --- |
| Signed in | HTTP API **JWT authorizer** (Cognito issuer, audience = app client ID) | Checked before any Lambda runs |
| Role | `cognito:groups` claim of the access token | No database call. The HTTP API passes it to Lambda as a string like `"[caretaker]"`, so it is parsed, not read as an array |
| Caretaker's shelter | `users` table, looked up by `sub` on every write | Always current: a coordinator can move a caretaker to another shelter without waiting for a token refresh |

A user with no `users` row, a caretaker without a `shelterId`, or a token role that differs from `users.role` (for example, a coordinator demoted less than an hour ago) gets `403` on every write.

## API

The JWT authorizer is the **default for every route**. Only `GET /health` opts out.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /health` | anyone | Unchanged |
| `GET /shelters` | any signed-in role | Was public in Phase 2 |
| `GET /me` | any signed-in role | `{ userId, role, name, shelterId, lang }`. The web app routes on this |
| `PUT /shelters/{shelterId}/beds` | caretaker of that shelter, or coordinator | See below |

### `PUT /shelters/{shelterId}/beds`

Phase 3 builds this route because the 403 test needs a real write. Phase 4 adds the offline queue rules (tap time, `clientUpdateId`).

Body: `{ "freeBeds": 5, "openState": "open" }`

- `freeBeds`: whole number, 0 to the shelter's `capacity`. `openState`: `open`, `full` or `closed`.
- Updates `freeBeds`, `openState`, `updatedAt` (server time) and `updatedBy` on the shelter, and adds a `bedUpdates` entry, in one DynamoDB transaction.
- Responds `200` with the shelter as `GET /shelters` returns it (status, available beds, age).
- Errors: `400` invalid body; `401` no or bad token (authorizer); `403` wrong role or another shelter; `404` unknown shelter.

### Shared check

`services/api/src/lib/auth.ts`:

- `rolesFrom(event)` parses `cognito:groups` (`"[caretaker]"`, `"caretaker"` or an array) into a list.
- `canWriteShelter(role, user, shelterId)` returns true for a coordinator, or a caretaker whose `users.shelterId` equals `shelterId`. Everything else is false.

Every handler that writes calls these. The web app's guards are for convenience only; the API is the real check.

### IAM

- `GET /me`: read `users`.
- `PUT …/beds`: read `users`; read and update `shelters`; write `bedUpdates`. Nothing else.

## Web app

- **Pages:** `/sign-in`, `/caretaker`, `/volunteer`, `/coordinator`. `/` sends a signed-in user to their role's page.
- **Sign-in screen:** Hindi by default with an English switch, large fields and button, short text, and errors in plain words ("Wrong username or password"). The choice of language is kept on the phone.
- **Talking to Cognito:** the browser calls Cognito's `InitiateAuth` directly with `fetch` (`USER_PASSWORD_AUTH`, then `REFRESH_TOKEN_AUTH`). **No new dependency:** no Amplify library or Cognito SDK.
- **Tokens** are kept in `localStorage`, so the offline queue (Phase 4) can send updates after a restart. A small API helper adds `Authorization: Bearer <access token>`, refreshes the token when it is within 5 minutes of expiring, and on `401` tries one refresh before sending the user to sign-in.
- **Sign out** revokes the refresh token in Cognito, then clears storage.
- **Guards:** each role page checks `/me` (cached for the session) and redirects if the role doesn't match.

## Demo users

`npm run db:seed` also creates demo accounts in Cognito and the `users` table (all with `demo: true`):

- `demo-caretaker-01` … `demo-caretaker-25`, each linked to `demo-01` … `demo-25`
- `demo-volunteer-1` … `demo-volunteer-3`
- `demo-coordinator`

Passwords come from the `DEMO_PASSWORD` environment variable and are set as permanent, so there's no forced password change. The script refuses to run without it, and **the password is never committed**. If judges need to sign in, the credentials go in the submission form, not the repo.

Re-running the seed updates existing users instead of failing.

## Tests

- `rolesFrom`: `"[caretaker]"`, `"[coordinator volunteer]"`, `"caretaker"`, an array, missing claim → `[]`.
- `canWriteShelter`: caretaker own shelter → true; other shelter → false; caretaker without `shelterId` → false; volunteer → false; coordinator → true; no user row → false.
- `PUT …/beds` handler (DynamoDB mocked by hand): 400 for `freeBeds` of −1, 2.5, more than capacity, or a bad `openState`; 403 and 404 cases; 200 writes the shelter and history together.
- After deploy, a script checks acceptance criteria 1–3 against the live API with the demo accounts.

## Out of scope

Coordinator screens to create and manage users (Phase 9), password reset by email or SMS, MFA, the caretaker update screen itself (Phase 4).

## Decisions (approved 18 Dec)

These change auth, so per `CLAUDE.md` they needed approval. All seven were approved on 18 Dec.

1. **Username and password only, accounts made by coordinators, no self sign-up, no SMS.**
2. **Relaxed password policy:** 8+ characters with a number; no uppercase or symbol needed.
3. **Browser talks to Cognito directly with `fetch`; tokens in `localStorage`.** No new dependency, and the offline queue can use them. The risk: a cross-site scripting bug could read the tokens. We keep that risk low by never rendering user-supplied HTML.
4. **Role from the token's groups claim; caretaker's shelter from the `users` table** on every write.
5. **`GET /shelters` needs sign-in** from now on. Only `GET /health` stays public.
6. **Caretakers stay signed in for 30 days** (refresh token), so they rarely type a password on a basic phone. A lost phone is handled by a coordinator disabling the account (Phase 9).
7. **Phase 3 builds `PUT /shelters/{id}/beds`** (auth, validation, write and history) so the 403 check runs against a real route. Phase 4 adds the offline rules and the screen.
