// Fills a separate demo database with fake activity so you can see the dashboard.
// Usage: npm run demo, then DB_PATH=./data/demo.db npm start
import { openDb, nowIso } from '../src/db.js';
import { newToken } from '../src/templates.js';
import { dayInTz } from '../src/engine.js';
import { config } from '../src/config.js';
import fs from 'node:fs';

const file = './data/demo.db';
for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
const db = openDb(file);

const first = ['Ana', 'Marko', 'Petra', 'Luka', 'Maja', 'Nejc', 'Eva', 'Jure', 'Tina', 'Matej', 'Sara', 'Rok', 'Nina', 'Blaz', 'Katja'];
const last = ['Novak', 'Horvat', 'Kovac', 'Krajnc', 'Zupan', 'Potocnik', 'Mlakar', 'Vidmar', 'Kos', 'Golob'];
const kinds = ['Dental', 'Dermatology', 'Physio', 'Eye', 'Family Medicine', 'Orthopedic'];
const cities = ['Ljubljana', 'Maribor', 'Celje', 'Koper', 'Kranj'];
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
Math.random = rand;

const camp = (name, status) => db.prepare('INSERT INTO campaigns (name, status, created_at) VALUES (?,?,?)').run(name, status, nowIso()).lastInsertRowid;
const c1 = camp('Private clinics, Ljubljana (demo)', 'active');
const c2 = camp('Dental practices, Styria (demo)', 'active');
const steps = {};
for (const c of [c1, c2]) {
  steps[c] = [
    [0, 'Patient no-shows at {{company}}', 'Hi {{first_name|there}},\n\nMost {{city}} clinics we talk to lose 8 to 12% of appointments to no-shows...\n\nWorth a 15 minute call? [Pick a time](https://cal.com/medicena/intro)'],
    [3, '', 'Hi {{first_name|there}},\n\nQuick follow-up on my note below. Happy to send a 2 minute video instead of a call.'],
    [4, '', 'Hi {{first_name|there}},\n\nShould I close the loop on this, or is someone else at {{company}} the right person?'],
  ].map(([d, s, b], i) => db.prepare('INSERT INTO steps (campaign_id, position, delay_days, subject, body) VALUES (?,?,?,?,?)').run(c, i + 1, d, s, b).lastInsertRowid);
}

const DAY = 86400000;
for (let i = 0; i < 90; i++) {
  const fn = rnd(first), ln = rnd(last), kind = rnd(kinds), city = rnd(cities);
  const company = `${ln} ${kind} Clinic`;
  const email = `${fn}.${ln}${i}@example.com`.toLowerCase();
  const cid = db.prepare(`INSERT INTO contacts (email, first_name, last_name, company, title, tags, custom, created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(email, fn, ln, company, rnd(['Owner', 'Practice Manager', 'Medical Director']), i < 50 ? 'ljubljana' : 'styria', JSON.stringify({ city }), nowIso()).lastInsertRowid;
  const campaign = i < 50 ? c1 : c2;
  const enrolledAt = Date.now() - (2 + rand() * 13) * DAY;
  const eid = db.prepare(`INSERT INTO enrollments (campaign_id, contact_id, status, enrolled_at, next_send_at) VALUES (?,?,?,?,?)`)
    .run(campaign, cid, 'active', new Date(enrolledAt).toISOString(), null).lastInsertRowid;

  let t = enrolledAt;
  let status = 'active', outcome = null, stepIdx = 0;
  const bounces = rand() < 0.03;
  for (let s = 0; s < 3; s++) {
    if (s > 0) t += [0, 3, 4][s] * DAY;
    if (t > Date.now()) break;
    const token = newToken();
    const sentAt = new Date(t);
    const opened = !bounces && rand() < 0.55;
    const clicked = opened && rand() < 0.12;
    const replied = !bounces && rand() < (s === 0 ? 0.07 : 0.05);
    const mid = db.prepare(`INSERT INTO messages (token, enrollment_id, campaign_id, step_id, contact_id, to_email, subject, message_id, sent_at, sent_day,
        open_count, first_opened_at, click_count, first_clicked_at, replied_at, bounced_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(token, eid, campaign, steps[campaign][s], cid, email, s === 0 ? `Patient no-shows at ${company}` : `Re: Patient no-shows at ${company}`,
        `<${token}@demo.local>`, sentAt.toISOString(), dayInTz(sentAt, config.timezone),
        opened ? 1 : 0, opened ? new Date(t + 3600e3).toISOString() : null, clicked ? 1 : 0, clicked ? new Date(t + 3700e3).toISOString() : null,
        replied ? new Date(t + 5 * 3600e3).toISOString() : null, bounces ? new Date(t + 60e3).toISOString() : null).lastInsertRowid;
    db.prepare('INSERT INTO events (message_id, contact_id, type, detail, created_at) VALUES (?,?,?,?,?)').run(mid, cid, 'sent', `Step ${s + 1}`, sentAt.toISOString());
    if (opened) db.prepare('INSERT INTO events (message_id, contact_id, type, created_at) VALUES (?,?,?,?)').run(mid, cid, 'open', new Date(t + 3600e3).toISOString());
    stepIdx = s + 1;
    if (bounces) {
      db.prepare(`UPDATE contacts SET status = 'bounced' WHERE id = ?`).run(cid);
      db.prepare('INSERT INTO events (message_id, contact_id, type, detail, created_at) VALUES (?,?,?,?,?)').run(mid, cid, 'bounce', '550 5.1.1 User unknown', new Date(t + 60e3).toISOString());
      status = 'bounced';
      break;
    }
    if (replied) {
      const at = new Date(t + 5 * 3600e3).toISOString();
      const [snip, oc] = rnd([
        ['Hi, yes this is actually a problem for us. Can you do Thursday afternoon?', 'meeting'],
        ['Send me some more info please, I will look at it next week.', 'interested'],
        ['Not right now, we just signed with another provider. Try again in Q3.', 'not_now'],
        ['Not interested, thanks.', 'not_interested'],
        ['I am not the right person, please contact our practice manager.', 'wrong_person'],
      ]);
      db.prepare(`INSERT INTO replies (message_id, contact_id, campaign_id, enrollment_id, from_email, subject, snippet, imap_message_id, received_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(mid, cid, campaign, eid, email, `Re: Patient no-shows at ${company}`, snip, `<r${token}@example.com>`, at);
      db.prepare('INSERT INTO events (message_id, contact_id, type, detail, created_at) VALUES (?,?,?,?,?)').run(mid, cid, 'reply', snip.slice(0, 60), at);
      status = 'replied';
      outcome = rand() < 0.85 ? oc : null;
      break;
    }
  }
  let next = null;
  if (status === 'active') {
    if (stepIdx >= 3) status = 'completed';
    else next = new Date(t + [0, 3, 4][stepIdx] * DAY).toISOString();
  }
  db.prepare('UPDATE enrollments SET status = ?, outcome = ?, current_step = ?, next_send_at = ? WHERE id = ?').run(status, outcome, stepIdx, next, eid);
}
db.prepare(`INSERT INTO settings (key, value) VALUES ('signature', ?)`).run('Stefan\nMedicena | medicena.example');
console.log(`Demo data written to ${file}. Start it with:  DB_PATH=${file} SCHEDULER_ENABLED=false npm start`);
