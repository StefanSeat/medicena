# Medicena outreach

A small, self-hosted BDR tool: run cold email sequences from your own mailbox and track
what happens to every email, like Apollo's sequences but yours.

- **Sequences**: multi-step emails with delays, `{{first_name|there}}` placeholders, any CSV column as a variable,
  follow-ups threaded as replies in the same conversation.
- **Tracking**: sent, opened (pixel), clicked (signed redirect links), replied, out-of-office, bounced, unsubscribed.
- **Reply detection**: polls your inbox over IMAP, matches replies by Message-ID headers (fallback: sender address),
  and **stops the sequence** for anyone who replies, bounces or opts out.
- **Dashboard**: reply rate, open/click/bounce rate, positive replies and meetings, per sequence and per step,
  emails per day, latest replies. Tag each reply: interested, meeting booked, not now, not interested, wrong person.
- **Safe sending**: daily cap, send window and weekdays in your time zone, random 90 to 240 s gap between emails,
  dry-run mode, List-Unsubscribe headers, opt-out line.
- **Contacts**: CSV import (Apollo / Sales Navigator / spreadsheet exports), tags, notes, per-contact timeline.

No build step, no external database: Node 22.13+ with its built-in SQLite.

## Try it with demo data

```bash
npm install
npm run demo
DB_PATH=./data/demo.db SCHEDULER_ENABLED=false npm start
```

Open http://localhost:3000.

## Use it for real

1. `cp .env.example .env` and fill it in. For Google Workspace, create an App Password
   (Google Account → Security → 2-Step Verification → App passwords) and use it for SMTP and IMAP.
2. `npm start`, open the dashboard, set your signature under **Settings**, press **Test SMTP**.
3. **Contacts → Import CSV** with a tag (e.g. `dental-ljubljana`).
4. **Sequences → Create**, write the steps, **Preview**, **Send test to me**.
5. **Enroll** by tag, then **Start sending**. Keep `DRY_RUN=true` for the first run and watch the console.
6. Set `DRY_RUN=false` when happy.

### Hosting

Open and click tracking only works if recipients' mail clients can reach `PUBLIC_URL`, so run it on a
small server (any VPS, Railway, Render, Fly.io) with a persistent disk for `data/`, behind HTTPS.
A tracking subdomain such as `track.yourdomain.com` is better for deliverability than a shared domain.
Set `DASHBOARD_PASSWORD` and `TRACKING_SECRET` before exposing it.

## How the numbers are counted

| Metric | Definition |
|---|---|
| Reply rate | people who replied (not out-of-office) / people who received at least one email |
| Positive replies | replies tagged *Interested* or *Meeting booked* |
| Open rate | emails opened at least once / delivered (sent minus bounced) |
| Click rate | emails with at least one click / delivered |
| Bounce rate | bounced / sent. Keep under 2 to 3%: verify lists before importing |

Opens are a soft signal: Apple Mail Privacy Protection preloads images (inflates opens) and many clients
block them (deflates opens). Reply rate is the number to trust. Opens within 10 s and clicks within 60 s of
sending, or from known security scanners (Safe Links, Proofpoint, Mimecast...), are logged but not counted.

## Deliverability checklist

- SPF, DKIM and DMARC set up on the sending domain. Ideally a separate domain for cold email (e.g. `getmedicena.com`).
- Warm up new mailboxes: start around 10 to 20 a day and raise slowly. Stay under ~50 per mailbox per day.
- Plain, short, personal emails. One link at most in the first email. Turn click tracking off if placement drops.
- Keep the opt-out line on. In the EU (GDPR / ePrivacy), cold B2B email needs a legitimate-interest basis,
  a clear sender identity and an easy opt-out.

## Project layout

```
src/server.js     routes, dashboard pages, tracking endpoints
src/engine.js     enroll, send steps, record opens/clicks/replies/bounces
src/scheduler.js  send window, daily cap, pacing
src/inbox.js      IMAP polling, reply / auto-reply / bounce parsing
src/stats.js      funnel and per-step numbers
src/templates.js  placeholders, HTML/text bodies, link signing, bot filter
src/views.js      layout, tiles, chart
scripts/demo.js   fake data for a demo database
test/             end-to-end test (npm test)
```
