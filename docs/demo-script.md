# Demo video script

Target **2:50**; the limit is 3:00. It covers what the form asks for: the project, the stack and architecture, how we used AWS, and what we learned. Everything on screen is demo data.

## Before filming

1. `npm run db:seed`, then `npm run job:coldnight -- 30` and `npm run job:stale`. Film within 90 minutes of the seed. Early in the evening the night chart is nearly empty, so show the totals, donuts, map and alerts instead.
2. Put two narrow browser windows side by side, signed in before recording:
   - **Left, caretaker:** `demo-caretaker-02`, in Hindi, in a private window
   - **Right, volunteer:** `demo-volunteer-1`, in English, on **List**. Tap **Pick an area**, then **Demo location: Kashmere Gate**
3. In a third window, sign in as `demo-coordinator`, on **Tonight**.
4. Open the AWS pages below in tabs, region **Mumbai**, with the top bar cropped out.
5. Turn on Do Not Disturb. Hide bookmarks.

## The script

| Time | Show | Say |
| --- | --- | --- |
| 0:00 | Volunteer's **Map**, zooming slowly | "It's a freezing night in Delhi. A volunteer finds four men sleeping outside. Which shelter has beds? Today, they phone around, one by one. So we built Lantern: a live bed board for night shelters." |
| 0:18 | Both windows. Caretaker: **+**, then **भेजें**. The volunteer's count for Yamuna Pushta changes | "On the left, a caretaker, in Hindi. Tap plus, send. On the right, the volunteer sees the new count within seconds, and how old it is. After three hours without an update, we never offer that bed." |
| 0:38 | Volunteer: **Find a bed**, **+** until 4, **Men**, **Find a bed**, **Hold 4 beds** at Yamuna Pushta | "Four men. Lantern finds the nearest match and holds the beds for thirty minutes. Two volunteers can never take the same last bed." |
| 0:54 | Volunteer: **Route**. Caretaker: **पहुँच गए ✓** | "Here's the route. The caretaker sees them coming, and confirms they've arrived." |
| 1:05 | Volunteer: cold-night banner, **Patrol route** | "When the forecast drops, volunteers are alerted. This one is a test. One tap plans a patrol past eight stops." |
| 1:17 | Coordinator: totals, donuts, alerts, network map | "Coordinators see the whole network, and are alerted when a shelter goes quiet." |
| 1:28 | `docs/architecture.svg` | "The app is Next.js and TypeScript, hosted on AWS Amplify. The backend is fully serverless, in Mumbai, defined in one open-source AWS SAM template and deployed with one command." |
| 1:42 | **DynamoDB**: the caretaker's update as the newest row | "Let's follow that one tap. Cognito checks who's signed in, API Gateway passes it to Lambda, and here it is in DynamoDB. Holds use DynamoDB transactions." |
| 1:57 | **Lambda** list, then **CloudWatch** logs | "Nineteen Lambda functions, each with only the permissions it needs, and their live logs in CloudWatch." |
| 2:08 | **EventBridge** schedules | "EventBridge Scheduler checks for quiet shelters through the night, SNS emails the alerts, and Amazon Location draws the maps and plans the patrols." |
| 2:22 | Caretaker or volunteer screen | "What we learned: the hard question isn't how many beds, it's how old that number is. And our new AWS account could run just ten functions at once, so we taught the app to handle being busy." |
| 2:38 | App home page with the link | "No names. No photos. Just where the beds are. This is Lantern. Try the demo, no sign-in needed." |

## AWS pages to show

1. **DynamoDB** → Explore items → `lantern-dev-bedUpdates` → **Query**, `shelterId` = `demo-02`, sort descending. Run it again after the caretaker's tap.
2. **Lambda** → Functions, with `lantern-dev` in the search box
3. **CloudWatch** → log group `/aws/lambda/lantern-dev-BedsFunction…` → newest stream
4. **EventBridge** → Scheduler → Schedules

**The AWS account number must not be seen.** It's in the top-right menu and in anything starting `arn:aws:`. Don't open a function, a topic, the Billing pages or the `lantern-dev-users` table. Also keep off camera: passwords, `.local` files, email inboxes and the **People and places** tab.

## After filming

- `npm run job:coldnight` puts the real forecast back.
- Watch it once for private details, then once for the length.
- Upload to YouTube as **Unlisted** or **Public**, and open the link in a private window.
- Add the link to `README.md` and `WRITEUP.md`.
