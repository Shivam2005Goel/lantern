# Submission answers

In the order of the Winter Hacks form. Replace `VIDEO_LINK` once the video is uploaded. Logins never go in this file.

## Project title

Project Lantern: a live bed board for Delhi's winter night shelters

## Links

- GitHub: https://github.com/Shivam2005Goel/lantern
- Deployed app: https://main.d252l9bl360cl1.amplifyapp.com
- Video: VIDEO_LINK

## What does your project do?

On Delhi's coldest nights, a volunteer who finds someone sleeping outside doesn't know which nearby shelter has a free bed. They phone caretakers one by one, or walk to a shelter that turns out to be full while others sit partly empty. When a shelter stops reporting, nobody notices.

Lantern is a live bed board for these shelters. It has three users:

- **Caretakers** update their free beds in one or two taps on a basic phone, in Hindi or English. If the network drops, the update waits on the phone and is sent later.
- **Night-patrol volunteers** find the nearest shelters with a suitable bed for men, women or a family, hold it for 30 minutes, call the caretaker and get a route. On a cold night they get an alert and an optimised patrol route.
- **NGO coordinators** see live totals, a chart of free beds over the night, and alerts when a shelter goes quiet or an area fills up. They also manage shelters and accounts.

Homeless people never need to use the app, and it stores no names, photos or ID numbers for them.

What makes it different is that it treats a bed count as only as good as its age. Every count shows when it was last updated. After 3 hours without an update, the shelter is marked Stale and its beds are never offered. Holds also make sure that two volunteers can't take the same last bed.

Try it without signing in: https://main.d252l9bl360cl1.amplifyapp.com/demo

All shelters and counts are made-up demo data, and no real shelter uses Lantern yet. It is a volunteer coordination tool, not an official government system. Our next step would be a trial with one NGO and a few shelters.

Tech stack: Next.js, TypeScript, Tailwind CSS, MapLibre GL and a serverless AWS backend.

AI coding tools used: Claude Code and Antigravity. Details are in WRITEUP.md. The running app uses no AI.

## How did you use AWS in your project?

Lantern shows volunteers which shelters have a free bed, lets them hold one, and alerts coordinators when something goes wrong. The whole backend runs on AWS in Mumbai (ap-south-1).

**AWS open source**

- **AWS SAM and the SAM CLI:** the whole backend is one SAM template, built and deployed with one command.
- **AWS SDK for JavaScript v3:** our Lambda functions use it to work with DynamoDB, Cognito and SNS.
- **AWS CLI and the `aws-actions/setup-sam` GitHub Action:** every push to `main` runs our tests, then deploys the backend and the website.

**AWS services**

- **AWS Amplify Hosting:** serves the web app over HTTPS.
- **Amazon Cognito:** sign-in, with separate groups for caretakers, volunteers and coordinators.
- **Amazon API Gateway:** 21 routes. All except the health check need a valid Cognito token.
- **AWS Lambda:** 19 functions, 16 for the API and 3 for scheduled jobs, each with only the permissions it needs.
- **Amazon DynamoDB:** stores shelters, bed updates, holds, users and alerts. Holds use transactions, so the same last bed can't be held twice.
- **Amazon EventBridge Scheduler:** expires old holds every 15 minutes, checks for quiet shelters and full areas every 30 minutes overnight, and checks the cold-night forecast at 6 PM.
- **Amazon SNS:** emails alerts to coordinators and volunteers.
- **Amazon Location Service:** the map, walking and driving routes, and the best order of stops for a patrol.
- **Amazon CloudWatch and AWS Budgets:** logs for every function, and an email if spending gets close to our limit.

**One tap, end to end:** a caretaker taps "send", API Gateway checks their Cognito token, Lambda checks that it's their own shelter, and DynamoDB saves the count. Volunteers see it within about 15 seconds.

## Team leader's contributions (Ayush Upadhyay)

Frontend features and presentation:

- Built the interactive demo that needs no sign-in, so anyone can try all three roles.
- Added search, sorting, saved shelters, sharing and one-tap hold to the volunteer list, and a countdown for holds.
- Added quick-adjust buttons and a stale countdown for caretakers, and the hypothermia guide for volunteers.
- Added red-light mode for night vision, animations and loading states.
- Added the network map and the shelter and bed charts for coordinators.
- Took the README screenshots.

## Second team member's contributions (Shivam Goel)

Project design, backend, core app and deployment:

- Wrote the feature specs, data model and privacy rules.
- Built the AWS backend: SAM template, Lambda functions, DynamoDB tables, Cognito roles, scheduled jobs and SNS alerts.
- Built the core caretaker, volunteer and coordinator screens, including offline updates, bed holds, the Amazon Location map and patrol routes, and led the later redesign.
- Set up Amplify Hosting and the automatic deploy from GitHub.
- Wrote the tests and live checks, the architecture diagram and the write-up.

## Feedback: what we didn't like about the AWS services

- **AWS Lambda:** our new account could run only 10 functions at once. When we sent 90 requests together, most got a 503 error. AWS raised it to 1,000 about five hours after we asked, which helped, but that is a long wait in a hackathon. The low limit should be shown clearly when you create an account.
- **AWS Amplify Hosting:** deploying a ready-built site without connecting a Git repository took several steps: create a deployment, upload each file to its own URL, start it, then keep checking. When an upload failed, the deployment stayed pending until we cancelled it. One CLI command that did all of this would help.
- **Amplify rewrites:** we couldn't show our own "page not found" page and also return a 404 status. We got one or the other.
- **AWS SAM:** building and deploying our 19 functions took over 11 minutes at first. Building them in parallel brought it under 4. That should be the default, or at least suggested.
- **AWS Lambda memory:** our first cold request took 2.9 seconds, and more memory cut it to 0.8 seconds. It wasn't obvious that memory also controls CPU speed.

## Feedback: what we liked about the AWS services

- **AWS SAM:** one file describes the whole backend, so we could review, change and deploy everything together.
- **Amazon DynamoDB:** transactions solved our hardest problem, two volunteers wanting the last bed, without any locking code.
- **Amazon Cognito with API Gateway:** the built-in token check protects every route before our code runs, and groups fitted our three roles well.
- **Amazon EventBridge Scheduler:** it supports the Asia/Kolkata time zone directly, so "every 30 minutes from 7 PM to 8 AM" needed no time conversion.
- **Amazon Location Service:** maps, routes and the best order of stops came from one service. An 8-stop patrol route was ready in under 4 seconds on our live site.
- **Amazon CloudWatch:** each function's logs were there without any setup, which made problems quick to find.
- **Cost:** the whole project had cost only about $3 in total by Saturday evening.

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
