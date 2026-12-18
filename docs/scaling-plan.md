# Wassal scaling plan

Written 2026-12-18, after load tests v1–v9. What the app needs to stay up, to be watched, and to grow, in order, each step with the number that says it is time.

*Measured* = from a load test. *Estimate* = reasoning; a new test must confirm it. "Customers at once" means people tapping in the app at the same moment, not accounts or downloads.

## 1. Where we are

| | Measured (v8, real-day test, the production server) |
|---|---|
| Good (95% of answers under 1 s) | **200 customers at once** at a dinner peak, **150** when many of them order |
| Broken (95% over 5 s) | 400 (dinner peak), 350 (order-heavy) |
| Whole app down | 750 (dinner peak), 450 (order-heavy) |
| How it fails | It gets slow. No restart, and memory stayed at about a third of its limit |

- **Plan for 100 at once, 150 at the most:** about 2,300 to 3,500 customers a day (*estimate*). That holds only once drivers and stores have the new app.
- The same afternoon v7b was good to 250 and 200 but broke at 300. The server's changing speed moves these numbers (next section).
- On a steadier machine (v9, GCP) the same code was good to **500 customers at once** in both tests. Before the live-update fixes: 300 and 200.

### What limits us

1. **One API process.** Node runs our code on one core. The API is full at about 150% of a core, while the server has 8. This is the ceiling in every test since v1.
2. **The server's CPU is not steady.** The host pauses it and its cache speed changes during the day (measured on 2026-12-18: 0.2–4.4% of the time lost after the move to a new host, 7–21% before it). The same code needed about 5 times more CPU there than on a quiet machine before the move.
3. **MySQL is next:** 65–78% of a core at 250 customers, over 100% from 300 on in the order-heavy test. It can use several cores, so it has room.

Memory, disk and bandwidth are not near their limits.

## 2. What to do, in order

| # | Item | Cost | Why | Status |
|---|---|---|---|---|
| 1 | Backup off the server every 12 hours, and one real restore (section 3) | free tier likely enough | A lost disk today loses every customer and order | **Open, before launch** |
| 2 | "The backup did not run" alert (section 3) | free plan | A backup nobody checks stops silently | **Open, before launch** |
| 3 | "The app is down" alert (section 4) | free plan | Nothing tells us today | **Open, before launch** |
| 4 | New app build for drivers and stores | — | Phones reload their lists on every order until they update | **Open, before launch** |
| 5 | Error alerts (section 4) | free plan | An app that is up but failing at checkout looks fine from outside | Open |
| 6 | Server monitoring: Beszel (section 4) | free | Shows when a step of section 5 is due | Open |
| 7 | Steady CPU: prove the host over several days, or change it (5.2) | free to prove | Every other number depends on it | Open |
| 8 | Dashboards reload the chat inbox on every message | free (code) | 58% of all requests in the chat test | Open |
| 9 | Several API copies on the same server (5.3) | free (code) | Uses the idle cores: the biggest gain left | Open |
| 10 | Cloudflare (section 6) | free plan | Photos off the server, protection from floods | Open |
| 11 | Staging (section 7) | small | Try items 9 and 10 before customers see them | Later |

## 3. Backups

Today there is no automatic backup. A deploy takes one and deletes it once everything is green.

**What to set up** (the same way as the Capella store):
- Every 12 hours: a dump of the database, and the new upload files, copied to a private Cloudflare R2 bucket.
- Dumps stay 5 days on the server and 30 days in R2. Uploads are copied, never synced, so a file deleted here stays there.
- The key opens that one bucket only, and lives on the server only.
- The script calls **Healthchecks.io** at the end. No call for 13 hours: it alerts us.

**What we can lose:** up to 12 hours of orders. Once there are more than about 500 orders a day, go to every hour, or keep MySQL's binary log (off today) to restore to the minute.

**Restore test**, once now and then every 3 months:
1. Load the newest dump from R2 into an empty MySQL container.
2. Compare the number of users, orders and products with production.
3. Open a few photos from the R2 copy.
4. Write the date and how long it took here: _not done yet_.

## 4. Monitoring

| Tool | The question it answers | Runs on |
|---|---|---|
| **UptimeRobot** | Is the app up, seen from outside? | Their servers |
| **Healthchecks.io** | Did the backup run? | Their servers |
| **Sentry** | What is failing for customers, and since which version? | Their servers |
| **Beszel** | Is CPU, memory or disk running out, and which container uses it? | A small agent here; its main part on **another** server, or it goes down with this one |

Grafana Cloud (slow pages, log search) only once these four no longer answer our questions. Never host Grafana on this server.

Already there: container health checks, MySQL's log of queries over 0.5 s, and the app's crash reports, kept 90 days for admins. None of them sends an alert.

### What to watch from outside
- The API's health address. It also fails when the database is down.
- The dashboard's sign-in page and the public website.

### Alerts

| Alert | When | What to do |
|---|---|---|
| App down | 2 failed checks in a row | Section 8 |
| API busy | CPU over **100% of a core for 5 minutes** | It was still fine there in the tests and broke at about 150%. Look for a campaign or an ad, then section 5 |
| API memory | Over 700 MB of its 1 GB | Likely a leak: restart at a quiet hour, then find it |
| MySQL busy | CPU over 200% for 5 minutes | Read the slow query log |
| Disk | Over 80% | Clean old images; see what grows |
| Worker stopped | Its health check fails | Campaigns are not being sent; orders are not affected |
| No backup | 13 hours without one | Run it by hand, then find out why |
| New error | First time seen, or back after a deploy | Read it the same day |

Customer phones, addresses and tokens are removed before anything goes to Sentry.

## 5. How to scale

Cheapest first. Do a step when its trigger shows on real traffic, not before, and run the real-day test after each one.

| Step | Trigger | Gain |
|---|---|---|
| 1. Less waste in the code | Always first | Measured: 12 times fewer requests from drivers' phones after one fix |
| 2. A server with steady CPU | Time lost over 2% at busy hours on several days | *Estimate:* the quiet test machine did API-like work 1.7 times faster |
| 3. 2–4 API copies on one server | API over 100% of a core at busy hours most days, or **100 customers at once** on normal days | *Estimate:* close to double with 2 copies, less for each one after |
| 4. A bigger server | All its cores over 70% at busy hours, **after** step 3 | Only helps once several copies run |
| 5. MySQL on its own server | MySQL and the API fight for CPU, or step 6 | Room for both |
| 6. Several app servers and a load balancer | One server is full after steps 1–5, or the app must survive a server dying | Grows by adding servers |
| 7. A MySQL read replica | Reports slow customers down | Reports read the copy |

### 5.1 Less waste first
Most of the gains so far came from code, not hardware. Next: the dashboards' chat reloads, then whatever the next real-day test shows at the top.

### 5.2 A server with steady CPU
- Repeat the freeze check on several days, at lunch, dinner and at night, before deciding.
- If it stays noisy: try a plan with **dedicated** cores, or another provider. Rent it for a day, run the same checks and the real-day test there, and move only if it wins.
- **A bigger plan of the same kind is not the answer.** It adds cores we don't use yet, on hardware that may be as crowded.

### 5.3 Several API copies on one server
nginx shares the requests between 2–4 copies of the same container. Not ready today, because each copy would keep these to itself:

| Kept in one process today | What goes wrong with two | Fix |
|---|---|---|
| Live messages (new orders, offers, chat) | A store connected to copy A never hears an order placed on copy B | Socket.IO's Redis adapter |
| Drivers' last positions | The customer's map stops moving | Keep them in Redis |
| Sign-in limits | Each copy counts alone, so the limit doubles | Count in Redis |
| Catalog cache | Copies can differ for a few seconds after an edit | Acceptable, or Redis |
| Timed jobs (late orders, expired approvals, wallet, clean-up) | They run twice | Run them in the worker only |
| Database connections | 20 for each copy; MySQL allows 151 | 4 copies use 84 with the worker: fits |

- The phones connect by WebSocket only, so a phone does not need to come back to the same copy.
- Uploads stay in one folder that all copies on the server share.
- Redis is one more thing that can fail: it gets a memory limit, a health check and an alert.
- A deploy can then replace one copy at a time, with no pause.
- Start with **2 copies**, test, then decide on more.

### 5.4 MySQL on its own server
- In the same data centre, on a private network. Each query then takes about 0.2–1 ms more (*estimate*).
- First try the cheap part: more memory for MySQL (it has 2 GB; the server has 24).

### 5.5 Several app servers
Needs 5.3 and 5.4 first. Also: uploads move to R2, because the servers no longer share a disk; and a load balancer that checks health.

### 5.6 Not needed now
- **Kubernetes:** for many servers and someone to run them.
- **Microservices:** one API is easier to run, and its limits have simpler fixes.
- **Sharding the database:** far beyond our size.

## 6. Cloudflare

- **Gives:** photos and the public website served near the customer, protection from floods, and a hidden server address.
- **Never cached:** anything under the API except public photos, the dashboard, and private photos (prescriptions, complaints, chats).
- **Check before turning it on:** WebSockets work; the API still sees each customer's own address, or the sign-in limits count everyone as one; the certificate still renews.
- Try it on the photos first, then the API.

## 7. Staging

A copy of the app with scrambled customer data, where a change is tried first. Worth it for API copies, Cloudflare, a server move or a MySQL upgrade; normal changes are covered by tests and the deploy's rollback. The load test's copy of the app is most of the way there. Best on a small server of its own, never one that shares the live database.

## 8. Launch day

**The day before**
- Items 1–4 of section 2 are done, and a restore was tried.
- The new app version is live in both stores.
- No deploys from now until the rush is over.

**On the day**
- Open one area or a few stores first.
- Send notifications in groups, some minutes apart, never to everyone and never at dinner time.
- Start ads small and raise them over a few days.
- One person watches Beszel and Sentry from 7 pm to midnight, and has the server's access at hand.

**If it gets slow**
1. Stop the ads and any campaign still going.
2. See who is busy: the API, MySQL, or the host (the server is slow while both are calm).
3. Started after a deploy: go back to the previous version. Its image is kept on the server.
4. Still slow: close some areas or stores for a while. A short "closed" is better than lost orders.
5. Don't restart again and again: every phone reconnects at once and makes it worse.

**If it is down:** check the containers, then MySQL, then nginx, then the disk. If the server itself is gone, build a new one from the repo and restore the last backup; time that once, before it is needed.

## 9. Keeping this honest

- Run the real-day test after every step, and before a big campaign.
- Compare two versions only on the same machine at the same hour, or on a quiet one: a noisy host can hide a fix.
- Compare the tests with Beszel after two weeks of real customers: real people are not our script.
- Update the numbers in section 1 and the status in section 2 each time.
