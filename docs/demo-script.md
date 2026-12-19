# Demo video script

Target **2:40**; the limit is 3:00. Everything on screen is demo data.

## Before filming

1. Evening before, around 7 PM and again around 10 PM: `npm run db:seed`. The "Free beds over the night" chart shows the last night, so this gives it something to draw.
2. Just before filming: `npm run db:seed`, then `npm run job:coldnight -- 30`. The first run each night emails every confirmed address. Film within 3 hours, or counts turn Stale.
3. Sign in on all three screens, so no password is ever on camera:
   - **Caretaker phone:** `demo-caretaker-02`, left in Hindi
   - **Volunteer phone:** `demo-volunteer-1`, switched to English. Tap **Pick an area**, then **Demo location: Kashmere Gate**
   - **Laptop:** `demo-coordinator`, in English
4. Turn on Do Not Disturb. Hide bookmarks and other tabs.
5. Open the AWS pages listed below in tabs, region **Mumbai**.

With one phone, film the caretaker on the phone and the volunteer in a narrow browser window.

## The script (about 205 words, so there is time to pause)

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Volunteer's **Map**, then slowly zoom | "It's a freezing night in Delhi. A volunteer finds someone sleeping outside. Which shelter has a bed? Today, they phone around, one by one. This is Lantern." |
| 0:20 | Caretaker: tap **+**, then the wide **भेजें** button. "✓ भेजा गया" appears | "At the shelter, the caretaker taps plus, and send. In Hindi, on a basic phone." |
| 0:32 | Airplane mode on, tap **+** and **भेजें**. "भेजा नहीं गया" appears. Airplane mode off; it clears | "No signal? The update waits, and sends itself." |
| 0:45 | Volunteer: **List**. Yamuna Pushta shows the new count | "Within seconds the volunteer sees it, with its age. After three hours without an update, we stop calling a bed free." |
| 0:58 | **Find a bed** → **+** until 4 people → **Men** → **Find a bed** → **Hold 4 beds** at Yamuna Pushta | "Four men need beds. Lantern finds the nearest match, and holds them for thirty minutes." |
| 1:10 | **Route** | "Here's the way there." |
| 1:16 | Caretaker: the hold is under **आने वाले**. Tap **पहुँच गए ✓** | "The caretaker sees them coming, and confirms when they arrive." |
| 1:26 | Volunteer: cold-night banner, then **Patrol route** | "When the forecast drops, volunteers are alerted. This is a test alert. One tap plans a patrol past outreach points and shelters with beds." |
| 1:46 | Laptop: **Tonight** tab, totals, chart, alerts | "The coordinator sees the whole network, and is alerted when a shelter goes quiet or an area fills up. Nobody has to notice." |
| 2:06 | `docs/architecture.svg` | "It all runs on AWS, from one SAM template. Amplify serves the app, Cognito signs people in, and API Gateway calls Lambda and DynamoDB." |
| 2:18 | AWS pages below | "EventBridge Scheduler runs the checks, SNS sends the alerts, Amazon Location draws the routes, and here are the live logs." |
| 2:34 | Lantern on the phone, with the link on screen | "We store no names and no photos. Just where the beds are. Lantern." |

## AWS pages to show

About 4 seconds each.

1. **CloudFormation** → `lantern-dev` → **Resources**, with `Function` typed in the search box
2. **Lambda** → **Functions** (the list)
3. **DynamoDB** → Explore items → `lantern-dev-bedUpdates`
4. **EventBridge** → **Schedules**
5. **CloudWatch** → log group `/aws/lambda/lantern-dev-ColdNightFunction…` → newest stream

**The AWS account number must not be seen.** It's in the top-right menu, in anything starting `arn:aws:`, on CloudFormation's **Stack info** tab, and next to the SNS topics under **Resources**. Crop the top bar out, and don't open a function, a topic or the Billing pages. Also keep these off camera: `.local` files, email inboxes, and the **People and places** tab (it shows phone numbers).

## After filming

- `npm run job:coldnight` puts the real forecast back.
- Watch it once, looking only for private details, then once for the length.
- Upload to YouTube as **Unlisted** or **Public** ("Private" won't work for judges). Title: `Project Lantern: live bed board for Delhi's night shelters`.
- Open the link in a private window, on a phone too.
- Add the link to `README.md` and `WRITEUP.md`.
