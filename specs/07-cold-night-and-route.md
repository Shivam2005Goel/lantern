# 07 · Cold night and patrol route (Phase 8)

Status: done 19 Dec (approved 19 Dec, all 8 decisions) · Target: Sat 19 Dec 2026

## Goal

On a dangerously cold night, more people sleeping outside are at risk, and more volunteers should go out. At 6 PM, Lantern checks the night's forecast low for Delhi. If it's at or below the threshold, every volunteer is told (a banner in the app and an email), and each volunteer can get an **optimised walking patrol route**: from where they are, past nearby outreach points, to shelters that still have beds.

## Acceptance criteria

1. At **6 PM IST** a scheduled job reads the **Open-Meteo** forecast for Delhi and records tonight's **lowest temperature from 6 PM to 8 AM**. This happens every night, cold or not.
2. If the low is **at or below the threshold** (config, default **7 °C**), it's a **cold night**:
   - an in-app **banner** for volunteers, coordinators and caretakers
   - one **email to volunteers** (and coordinators)
   - a `cold_night` alert in the coordinator feed
3. On a cold night, a volunteer gets a **suggested patrol route of up to 8 stops**, optimised by Amazon Location, drawn on the map with total distance and time, **ready in under 5 s**.
4. No repeats: one cold-night alert and one email per night, however many times the job runs.
5. If Open-Meteo can't be reached, the job retries at 6:30 PM. If that fails too, the coordinator gets a "forecast unavailable" alert. It **never guesses** a temperature.
6. Lint, tests, build and `sam build` pass. A live check runs the job with a test threshold and finds exactly one alert, one email publish and the banner. A browser test gets an 8-stop route in under 5 s.

## Cold-night check

- **Source:** Open-Meteo forecast API (free, no API key). `latitude=28.6139&longitude=77.2090` (central Delhi), `hourly=temperature_2m`, `timezone=Asia/Kolkata`, `past_days=1&forecast_days=2` (so a run after midnight still sees the hours since 6 PM).
- **Tonight's low** = the minimum hourly temperature from 18:00 today to 08:00 tomorrow (15 hours). We store the value and the hour it's expected, e.g. "6.4 °C around 6 AM".
- **Only fixed Delhi coordinates are sent.** No user, shelter or volunteer data goes to Open-Meteo.
- **Schedule:** EventBridge Scheduler at **18:00 and 18:30 IST** (`cron(0,30 18 * * ? *)`, Asia/Kolkata). The 18:30 run does nothing if 18:00 succeeded.
- **Stored every night** in the `alerts` table as `sk = "forecast"`: `{minTempC, minAt, thresholdC, cold, source: "open-meteo", fetchedAt}`. The morning brief (Phase 11) uses this.
- **Cold night:** a `cold_night` alert (same no-repeat markers as spec 06), e.g. "Cold night: Delhi forecast low 6.4 °C around 6 AM (threshold 7 °C). More people outside will be at risk. Patrol routes are ready in the app."
- **Threshold** is the Lambda setting `COLD_THRESHOLD_C` (default 7). For testing and the demo, the job can be invoked with `{"thresholdC": 12}` to force a cold night. That's only possible with AWS credentials (`npm run job:coldnight -- 12`), never from the app, and the alert then says **"(test threshold 12 °C)"** so it can't be mistaken for a real one.
- `npm run job:coldnight` runs the deployed job once, the same way as `job:stale`.

## Banner

- Shown at the top of the volunteer, caretaker and coordinator screens when tonight is a cold night. It comes from `GET /tonight`, refreshed with each screen's existing 15 s refresh.
- Volunteer: "🥶 Cold night — low 6 °C. Check on people sleeping outside. [Patrol route]". Caretaker: "🥶 Cold night — low 6 °C. Expect more people tonight." Hindi by default, like the rest of each screen.
- **The volunteer banner also has the one-tap Call 112** (CLAUDE.md: medical emergency first; hypothermia is the cold-night risk).

### `GET /tonight` (any signed-in role)

`{night, forecast: {minTempC, minAt, thresholdC, cold, test} | null}`. It reads one item. No personal data.

## Email to volunteers

- A second SNS topic, `lantern-dev-volunteer-alerts`, used only for cold nights. Coordinators get the same alert on their own topic, as in spec 06.
- Subscribed with `npm run alerts:subscribe -- --volunteers <email>`. Addresses go to AWS only, never into the repo, and each must be confirmed by email.
- The text is in English and ASCII (SNS subject rules), and ends with "Lantern is a coordination tool, not an official system. In a medical emergency call 112."

## Patrol route

### Stops

- **Outreach points ("hotspots"):** places where outreach teams usually find people sleeping outside, such as railway and bus stations, flyovers, market areas and temple or gurdwara surroundings. They are **public landmarks, not the locations of individuals**. Each holds only a name, a position and `active`. **No counts of people and nothing about anyone.**
  - A new `hotspots` table (`hotspotId`, `name`, `lat`, `lng`, `active`, `demo`), seeded with ~12 **demo** points at public landmarks near the demo shelters.
  - Coordinators manage them in Phase 9.
  - Like shelters, they are visible only to signed-in volunteers and coordinators (CLAUDE.md: never a public map of where people sleep).
- **The 8 stops:** the volunteer's position is the start. Then up to **5 nearest active hotspots** within 3 km, and up to **3 nearest shelters with free beds** (fresh, not Stale) within 3 km. Fewer if fewer are near.

### Optimisation and drawing (from the browser)

1. **`OptimizeWaypoints`** (Amazon Location, Pedestrian) with the volunteer as `Origin` and the stops as waypoints. It returns the **best order** plus distance and time per leg.
2. **`CalculateRoutes`** (Pedestrian) through the stops in that order, to draw the path.
3. The map shows numbered stops (1–8, hotspots in purple and shelters in their status colour), the path, and "8 stops · 13.8 km · ~4 h". A list below gives each stop in order with its leg distance. Shelter stops have Call and Hold.

- Both calls go **from the browser** with the restricted map key (extended to `geo-routes:OptimizeWaypoints`), so our servers never see the volunteer's position, as in spec 05.
- **Only when the volunteer taps "Patrol route"**, never automatically.
- If routing fails: the stops in straight-line nearest-next order, marked "approximate".
- The route is offered on any night. On a cold night the banner points to it.

### Timing

Measured with the AWS CLI, the optimisation call itself takes well under a second; most of the 6 s measured was the CLI starting. The 5-second target covers both calls, from tap to drawn route, and is checked in the browser test.

## Data model changes (spec 01)

- New table **`hotspots`**, as above, with `demo: true` on seeded rows.
- **`alerts`**: new type `forecast_unavailable`, and a per-night `sk = "forecast"` item (kept 30 days).
- Nothing about people.

## IAM

- `ColdNight` job: `GetItem`/`PutItem` on `alerts` (and `TransactWriteItems`), `sns:Publish` on the two topics. It calls Open-Meteo over HTTPS, so no AWS permission is needed for that.
- `Tonight` API function: `GetItem` on `alerts`.
- `Hotspots` API function: `GetItem` on `users` (role check), `Scan` on `hotspots`.

## API

| Route | Who | What |
| --- | --- | --- |
| `GET /tonight` | any signed-in role | Tonight's forecast and cold-night flag |
| `GET /hotspots` | volunteer, coordinator | Active hotspots (name, position) |

## Tests

- **Unit:**
  - tonight's low picks 18:00–08:00 only
  - at the threshold counts as cold; 0.1 °C above doesn't
  - missing or invalid data throws, never guesses
  - the test threshold is labelled
  - the 18:30 run skips if 18:00 stored the forecast
  - no repeat alert
  - stop selection: up to 5 hotspots and 3 fresh shelters with beds within 3 km, nearest first; none if none are near
  - parsing the optimise response (order, totals)
  - the straight-line fallback order
- **Live check (`npm run check:coldnight`):**
  - run with the real threshold: a forecast is stored, with no alert if warm
  - run with test threshold 30 °C: one `cold_night` alert marked as a test, published to both topics
  - run again: nothing new
  - `GET /tonight` shows `cold: true, test: true`
  - afterwards the test forecast item is replaced with the real one, so tonight isn't left flagged
- **Browser (360 px, production build):** the cold banner shows on the volunteer and caretaker screens. "Patrol route" from Kashmere Gate gives 8 numbered stops drawn on the map in under 5 s. Call 112 is in the banner.

## Results (19 Dec)

- `check:coldnight` 10/10 live. Tonight's real low was 9.5 °C, so not cold. With test threshold 30 °C: one labelled alert and both topics published; a repeat run sent nothing; all three roles saw it; the real forecast was then restored.
- Browser test at 360 px: banner with Call 112 and the Open-Meteo credit on the volunteer and caretaker screens; 8 stops (5 outreach points, 3 shelters), 7.4 km, optimised. Tap to drawn route for 8 stops took 1.5–1.8 s in three runs and 4.2 s, 4.5 s and 5.4 s in three others. In the 4.2 s run, request timings show both Amazon Location calls done by 1.9 s; the rest came after the network finished, most likely the map's first draw in headless Chrome (software rendering). Outreach points are now fetched when the screen opens, which takes that request (0.1–0.5 s) out of the wait. **Still to check on a real phone (Phase 12).**
- Found in testing: without `past_days`, a run after midnight saw only 9 of the 15 night hours and refused to guess, as designed.

## Out of scope

Temperatures for other cities or per-neighbourhood, wind chill or "feels like", SMS, cold-night push notifications, real hotspot data from sightings (Phase 10 may add it), sharing routes between volunteers, and live tracking of volunteers.

## Decisions (approved 19 Dec)

A new external service, AWS use, a new table and privacy-relevant data, so per `CLAUDE.md` they need your OK:

1. **Open-Meteo** (new external service: free, no key). Called from the Lambda with fixed Delhi coordinates only. It's free for non-commercial use, and its CC BY 4.0 data credit goes in `CREDITS.md` and the app's footer.
2. **The cold-night rule:** tonight's lowest hourly forecast 6 PM–8 AM at or below **7 °C**, checked at 6 PM, with a retry at 6:30 PM. If the forecast is unavailable, the coordinator is told and nothing is guessed. (Tonight's forecast low is 11.5 °C, so a real cold night won't happen during testing.)
3. **A test threshold** for the demo and tests, only via an AWS invoke, and always labelled "test" in the alert, email and banner.
4. **Volunteer emails** on a second SNS topic. The tester's address was subscribed to both topics with the command; it is not recorded in the repo.
5. **Hotspots:** a new `hotspots` table of public outreach landmarks (name and position only). Seeded with ~12 demo points; visible only to signed-in volunteers and coordinators.
6. **Patrol route** from the browser: Amazon Location **`OptimizeWaypoints`** (billed in the "Advanced" tier, price unknown as before) plus `CalculateRoutes`, only when tapped; the key gets `geo-routes:OptimizeWaypoints`.
7. **The 8 stops:** up to 5 hotspots and 3 shelters with beds, within 3 km.
8. **The cold banner on all three roles' screens**, with Call 112 on the volunteer's banner.
