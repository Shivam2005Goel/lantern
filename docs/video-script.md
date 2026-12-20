# Video script: hook, agenda and shot list

**Length:** 2:50 (the limit is 3:00). **Voice-over:** about 330 words, roughly 120 words a minute, so there is room to pause.
**Must show (hackathon rules):** who the app is for, the working flow, and where AWS fits.

Setup before filming, the AWS pages to open and the privacy checklist are in [`demo-script.md`](demo-script.md). Follow that first: seed the data, sign in on all three screens so no password is filmed, and keep the AWS account number off camera.

## Structure at a glance

| # | Section | Time | Goal |
| --- | --- | --- | --- |
| 0 | Hook | 0:00 – 0:12 | Make them feel the problem in one image |
| 1 | Agenda | 0:12 – 0:20 | Tell them what they'll see |
| 2 | Caretaker | 0:20 – 0:45 | One tap, Hindi, works offline |
| 3 | Volunteer | 0:45 – 1:30 | Find, hold, route, arrive |
| 4 | Cold night and coordinator | 1:30 – 2:05 | Alerts, patrol route, the whole network |
| 5 | AWS | 2:05 – 2:35 | Where every AWS service fits |
| 6 | Close | 2:35 – 2:50 | Privacy, demo link, title card |

## The script

### 0. Hook (0:00 – 0:12)

| Shot | On screen | Say |
| --- | --- | --- |
| Black screen, wind sound. White text fades in line by line | **Delhi. 2 AM.** / **Someone is sleeping outside.** | *(silence for 2 s)* |
| Volunteer's phone in hand, dialling. Cut to a "Full" status chip | **Which shelter has a bed?** | "Every winter night, volunteers in Delhi find people sleeping in the cold. And then they start phoning shelters, one by one." |
| Quick cut: the Lantern logo flame lighting up on the sign-in screen | — | "What if every free bed in the city was one tap away?" |

### 1. Agenda (0:12 – 0:20)

| Shot | On screen | Say |
| --- | --- | --- |
| Sign-in page on the laptop (the "How it works" timeline is animating) | Title card: **Lantern: a live bed board for Delhi's night shelters**. Four chips slide in: **Caretaker · Volunteer · Coordinator · AWS** | "This is Lantern. In the next two and a half minutes: the caretaker, the volunteer, the coordinator, and the AWS that runs it." |

### 2. Caretaker (0:20 – 0:45)

| Shot | On screen | Say |
| --- | --- | --- |
| Caretaker phone, in Hindi. Tap **+**, then **भेजें**. "✓ भेजा गया" appears | Caption: **Caretaker · basic Android phone · Hindi** | "At the shelter, the caretaker taps plus, and send. In Hindi, on a basic phone." |
| Turn on airplane mode, tap **+** and **भेजें**. "भेजा नहीं गया" appears. Turn airplane mode off; it clears | Caption: **No signal? Queued, then sent** | "No signal? The update waits on the phone, and sends itself when the network is back." |
| Close-up of "updated 0 min ago" | — | "Every count carries its age." |

### 3. Volunteer (0:45 – 1:30)

| Shot | On screen | Say |
| --- | --- | --- |
| Volunteer phone, **List**. Yamuna Pushta shows the new count | Caption: **Seen by volunteers within 15 s** | "Seconds later, the volunteer sees it. After three hours without an update, Lantern stops calling a bed free. It never guesses." |
| **Find a bed**: **+** to 4 people, **Men**, **Find a bed** | — | "Four men need beds. Lantern finds the nearest shelters that fit…" |
| Tap **Hold 4 beds**. The countdown bar starts | Caption: **Held for 30 minutes** | "…and holds the beds for thirty minutes, so nobody else takes them." |
| Tap **Route**. The route draws on the Amazon Location map | — | "Here's the way there." |
| Caretaker phone: the hold under **आने वाले**. Tap **पहुँच गए ✓** | — | "The caretaker sees them coming, and confirms when they arrive." |
| Volunteer taps **Red light**; the screen turns red | Caption: **Red-light mode keeps night vision** | "Out in the dark, one tap turns the screen red to protect night vision." |

### 4. Cold night and coordinator (1:30 – 2:05)

| Shot | On screen | Say |
| --- | --- | --- |
| Volunteer: the cold-night banner, then **Patrol route** with numbered stops | Caption: **Open-Meteo forecast ≤ 7 °C** | "When the forecast drops, volunteers are alerted. This is a test alert. One tap plans a patrol past outreach points and shelters with beds." |
| Laptop, coordinator **Tonight** tab. The totals count up | — | "The coordinator sees the whole network at once:" |
| Scroll slowly: status and bed donuts, then the network map with pulsing pins | — | "how many beds are free, which shelters are full, and where." |
| Alerts feed with a stale shelter | Caption: **No update for 3 h = alert** | "When a shelter goes quiet or an area fills up, they're alerted. Nobody has to notice." |

### 5. AWS (2:05 – 2:35)

| Shot | On screen | Say |
| --- | --- | --- |
| `docs/architecture.svg`, slow zoom from left to right | Captions follow the voice: **Amplify → Cognito → API Gateway → Lambda → DynamoDB** | "It all runs on AWS in Mumbai, from one SAM template. Amplify serves the app, Cognito signs people in, and API Gateway calls Lambda and DynamoDB." |
| CloudFormation resources, Lambda list, DynamoDB items (4 s each) | **19 Lambda functions · 7 DynamoDB tables** | "Nineteen Lambda functions, seven tables." |
| EventBridge Schedules, then the CloudWatch log stream | **EventBridge · SNS · Amazon Location · CloudWatch** | "EventBridge Scheduler runs the night checks, SNS sends the alerts, Amazon Location draws maps and routes, and these are the live logs." |

### 6. Close (2:35 – 2:50)

| Shot | On screen | Say |
| --- | --- | --- |
| Caretaker phone showing the big bed count | **No names. No photos. No ID numbers.** | "We store nothing about the people we help. Only where the beds are." |
| End card: the Lantern logo with links | **Try it: `/demo`, no sign-in** · repo URL · **Built on AWS** | "Lantern. Try the demo yourself: no account needed." |

## Editing notes

- **Captions:** burn in subtitles for every line, since many people watch with the sound off. Keep the Hindi on screen and the voice in English.
- **Music:** soft, slow ambient music under everything, ducked under the voice. Cut it for the 2 s silence in the hook.
- **Pace:** cut on taps. Speed up waits (map loading, the airplane-mode toggle) to 2×, never the taps themselves.
- **Phone frames:** film the phone screens with screen recording, then place them in a phone frame on a dark background so they read at small sizes.
- **Zoom:** add a slight zoom on each new number: the bed count, the countdown, the totals.
- **Highlights:** circle the "updated X min ago" text and the **Stale** chip once each. This is the rule judges should remember.
- **Last check:** watch once for private details (account number, phone numbers, email), then once for timing.

## Backup plan with no live API

If the live stack is down, film sections 2–4 from the **interactive demo** (`/demo`). It shows all three roles, the network map, the donuts and red-light mode, with no sign-in. Say "in the demo" once. You lose the offline queue, the route and the cold-night banner, so cut those lines. Section 5 still needs the AWS console.

## YouTube

**Title:** `Project Lantern: live bed board for Delhi's winter night shelters`
**Visibility:** Unlisted or Public, never Private. Check the link in a signed-out browser.

**Description:**

```
Lantern is a live bed board for Delhi's winter night shelters, built for the AWS hackathon.
Caretakers update free beds in one tap, even offline. Night-patrol volunteers find the
nearest free bed, hold it for 30 minutes and get a route. Coordinators see the whole
network and are alerted when a shelter goes quiet.

Runs on AWS (ap-south-1): Amplify Hosting, Amazon Cognito, Amazon API Gateway, AWS Lambda,
Amazon DynamoDB, Amazon EventBridge Scheduler, Amazon SNS, Amazon Location Service and
Amazon CloudWatch, all from one AWS SAM template.

Try the demo (no sign-in): https://main.d252l9bl360cl1.amplifyapp.com/demo
Code: https://github.com/Shivam2005Goel/lantern

All data in this video is made-up demo data. Lantern is a volunteer coordination tool,
not an official government system. In a medical emergency, call 112.

0:00 The problem
0:12 What you'll see
0:20 Caretaker: one-tap update
0:45 Volunteer: find, hold, route
1:30 Cold night and the coordinator
2:05 Where AWS fits
2:35 Privacy and demo
```
