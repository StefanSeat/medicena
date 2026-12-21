import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, nowIso } from '../src/db.js';
import { createApp } from '../src/server.js';
import { enrollContacts, sendStep, nextDue } from '../src/engine.js';
import { processRaw, replySnippet } from '../src/inbox.js';
import { funnel } from '../src/stats.js';
import { parseCsv, rowsToContacts } from '../src/csv.js';
import { renderVars, signUrl } from '../src/templates.js';
import { inSendWindow } from '../src/scheduler.js';

const cfg = {
  publicUrl: 'http://track.test', trackingSecret: 'secret', fromName: 'Stefan', fromEmail: 'stefan@medicena.test',
  messageIdDomain: 'medicena.test', dryRun: true, smtp: {}, imap: {}, timezone: 'Europe/Ljubljana',
  dashboardPassword: '', dailyLimit: 50, windowStart: 8, windowEnd: 17, sendDays: new Set([1, 2, 3, 4, 5]),
};

function setup() {
  const db = openDb(':memory:');
  const campaignId = db.prepare(`INSERT INTO campaigns (name, status, created_at) VALUES ('Test', 'active', ?)`).run(nowIso()).lastInsertRowid;
  const add = db.prepare('INSERT INTO steps (campaign_id, position, delay_days, subject, body) VALUES (?,?,?,?,?)');
  add.run(campaignId, 1, 0, 'Hello {{first_name|there}}', 'Hi {{first_name}}, see https://medicena.test/demo');
  add.run(campaignId, 2, 0, '', 'Following up.');
  add.run(campaignId, 3, 0, '', 'Last one.');
  const ins = db.prepare(`INSERT INTO contacts (email, first_name, company, created_at) VALUES (?,?,?,?)`);
  const ids = ['ana@clinic.test', 'marko@clinic.test', 'eva@clinic.test', 'luka@clinic.test'].map((e, i) => ins.run(e, ['Ana', 'Marko', 'Eva', 'Luka'][i], 'Clinic', nowIso()).lastInsertRowid);
  enrollContacts(db, campaignId, ids);
  return { db, campaignId, ids };
}

async function withServer(db, fn) {
  const server = createApp(db, cfg).listen(0);
  await new Promise((r) => server.once('listening', r));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}

const raw = (lines) => Buffer.from(lines.join('\r\n'));

test('templates and csv', () => {
  assert.equal(renderVars('Hi {{first_name|there}} at {{ company }}', { first_name: '', company: 'X' }), 'Hi there at X');
  const { contacts, skipped } = rowsToContacts(parseCsv('Email;First Name;Company;City\nana@x.si;Ana;"Klinika ""A"", d.o.o.";Ljubljana\nbad;Bob;;'));
  assert.equal(skipped, 1);
  assert.deepEqual([contacts[0].email, contacts[0].first_name, contacts[0].company, contacts[0].custom.city], ['ana@x.si', 'Ana', 'Klinika "A", d.o.o.', 'Ljubljana']);
  const tagged = rowsToContacts(parseCsv('email,tags,city\nx@y.rs,"tier-A,lab",Niš'));
  assert.equal(tagged.contacts[0].tags, 'tier-A,lab');
  assert.equal(tagged.contacts[0].custom.city, 'Niš');
  assert.equal(replySnippet('Yes, call me.\n\nOn Mon, Stefan wrote:\n> hi'), 'Yes, call me.');
  // Tuesday 10:00 Ljubljana is inside the window, Saturday is not.
  assert.equal(inSendWindow(cfg, new Date('2026-12-08T09:00:00Z')), true);
  assert.equal(inSendWindow(cfg, new Date('2026-12-12T09:00:00Z')), false);
});

test('send, open, click, reply, auto-reply, bounce, unsubscribe', async () => {
  const { db, campaignId, ids } = setup();

  // Send step 1 to everyone.
  let e;
  const sent = [];
  while ((e = nextDue(db)) && sent.length < 4) {
    const r = await sendStep(db, cfg, e);
    assert.ok(r.sent, JSON.stringify(r));
    sent.push(db.prepare('SELECT * FROM messages WHERE id = ?').get(r.messageId));
  }
  assert.equal(sent.length, 4);
  assert.equal(sent[0].subject, 'Hello Ana');
  assert.match(sent[0].message_id, /^<[a-f0-9]{24}@medicena\.test>$/);

  // Follow-up for Ana is threaded as a reply.
  const ana = db.prepare('SELECT * FROM enrollments WHERE contact_id = ?').get(ids[0]);
  const f = await sendStep(db, cfg, ana);
  assert.equal(db.prepare('SELECT subject FROM messages WHERE id = ?').get(f.messageId).subject, 'Re: Hello Ana');

  // Make sends look old enough that engagement isn't flagged as a scanner.
  db.prepare(`UPDATE messages SET sent_at = ?`).run(new Date(Date.now() - 3600e3).toISOString());

  await withServer(db, async (base) => {
    const ua = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Outlook' };
    let r = await fetch(`${base}/o/${sent[0].token}.gif`, { headers: ua });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/gif');

    const url = 'https://medicena.test/demo';
    r = await fetch(`${base}/c/${sent[1].token}?u=${encodeURIComponent(url)}&s=${signUrl('secret', sent[1].token, url)}`, { headers: ua, redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), url);

    r = await fetch(`${base}/c/${sent[1].token}?u=${encodeURIComponent('https://evil.test')}&s=bad`, { redirect: 'manual' });
    assert.equal(r.status, 400, 'unsigned redirects are refused');

    // Security scanner click: logged but not counted.
    await fetch(`${base}/c/${sent[2].token}?u=${encodeURIComponent(url)}&s=${signUrl('secret', sent[2].token, url)}`, { headers: { 'user-agent': 'Proofpoint URL Defense' }, redirect: 'manual' });

    r = await fetch(`${base}/u/${sent[3].token}`, { method: 'POST' });
    assert.equal(r.status, 200);

    r = await fetch(`${base}/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Reply rate/);
    r = await fetch(`${base}/campaigns/${campaignId}`);
    assert.equal(r.status, 200);
  });

  // Out-of-office from Marko: recorded, sequence continues.
  let res = await processRaw(db, cfg, raw([
    'From: Marko <marko@clinic.test>', 'To: stefan@medicena.test', 'Subject: Automatic reply: Hello Marko',
    'Auto-Submitted: auto-replied', `In-Reply-To: ${sent[1].message_id}`, 'Message-ID: <ooo1@clinic.test>', '', 'I am away until Monday.']));
  assert.ok(res.autoReply);
  assert.equal(db.prepare('SELECT status FROM enrollments WHERE contact_id = ?').get(ids[1]).status, 'active');

  // Real reply from Ana (to the follow-up, matched through References).
  res = await processRaw(db, cfg, raw([
    'From: Ana <ana@clinic.test>', 'To: stefan@medicena.test', 'Subject: Re: Hello Ana',
    `In-Reply-To: <unknown@x>`, `References: ${sent[0].message_id} <other@x>`, 'Message-ID: <r1@clinic.test>', '',
    'Sounds interesting, can we talk Thursday?', '', 'On Tue, Stefan wrote:', '> Hi Ana']));
  assert.ok(res.reply);
  assert.equal(db.prepare('SELECT status FROM enrollments WHERE contact_id = ?').get(ids[0]).status, 'replied');
  assert.equal(db.prepare('SELECT snippet FROM replies WHERE contact_id = ? AND is_auto = 0').get(ids[0]).snippet, 'Sounds interesting, can we talk Thursday?');
  // Same message again is ignored.
  res = await processRaw(db, cfg, raw(['From: ana@clinic.test', 'Subject: Re: Hello Ana', `In-Reply-To: ${sent[0].message_id}`, 'Message-ID: <r1@clinic.test>', '', 'dup']));
  assert.equal(res.ignored, 'already recorded');

  // Hard bounce for Eva.
  res = await processRaw(db, cfg, raw([
    'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>', 'To: stefan@medicena.test', 'Subject: Delivery Status Notification (Failure)',
    'Message-ID: <b1@google>', 'Content-Type: multipart/report; report-type=delivery-status; boundary="B"', '', '--B', 'Content-Type: text/plain', '',
    'Address not found', '--B', 'Content-Type: message/delivery-status', '', 'Final-Recipient: rfc822; eva@clinic.test',
    'Diagnostic-Code: smtp; 550 5.1.1 The email account does not exist', '--B', 'Content-Type: text/rfc822-headers', '',
    `Message-ID: ${sent[2].message_id}`, '--B--']));
  assert.ok(res.bounce);
  assert.equal(db.prepare('SELECT status FROM contacts WHERE id = ?').get(ids[2]).status, 'bounced');

  // Luka unsubscribed: nothing more goes to him.
  assert.equal(db.prepare('SELECT status FROM enrollments WHERE contact_id = ?').get(ids[3]).status, 'unsubscribed');

  const s = funnel(db, { campaignId });
  assert.equal(s.sent, 5);
  assert.equal(s.contacted, 4);
  assert.equal(s.replied, 1);
  assert.equal(s.opened, 2); // Ana opened, Marko clicked (counts as open); the scanner click is ignored
  assert.equal(s.clicked, 1);
  assert.equal(s.bounced, 1);
  assert.equal(s.replyRate, 0.25);

  // Only Marko is still due.
  const due = nextDue(db);
  assert.equal(due.contact_id, ids[1]);
});

test('A/B subject split and company_za', async () => {
  const db = openDb(':memory:');
  const cid = db.prepare(`INSERT INTO campaigns (name, status, created_at) VALUES ('AB', 'active', ?)`).run(nowIso()).lastInsertRowid;
  db.prepare('INSERT INTO steps (campaign_id, position, delay_days, subject, subject_b, body) VALUES (?,?,?,?,?,?)')
    .run(cid, 1, 0, 'Profil za {{company_za}} na Medicena.rs', 'Više pregleda za {{company_za}}', 'Dobar dan {{first_name}}');
  const ins = db.prepare(`INSERT INTO contacts (email, first_name, company, custom, created_at) VALUES (?,?,?,?,?)`);
  const ids = [];
  for (let i = 0; i < 10; i++) ids.push(ins.run(`p${i}@x.test`, 'P', 'Poliklinika Zdravlje', i === 0 ? '{"company_za":"Polikliniku Zdravlje"}' : '{}', nowIso()).lastInsertRowid);
  enrollContacts(db, cid, ids);
  let e;
  while ((e = nextDue(db))) await sendStep(db, cfg, e);
  const rows = db.prepare('SELECT variant, COUNT(*) n FROM messages GROUP BY variant ORDER BY variant').all();
  assert.deepEqual(rows.map((r) => [r.variant, r.n]), [['A', 5], ['B', 5]]);
  const subjects = db.prepare('SELECT subject FROM messages ORDER BY id').all().map((r) => r.subject);
  assert.ok(subjects.includes('Više pregleda za Polikliniku Zdravlje') || subjects.includes('Profil za Polikliniku Zdravlje na Medicena.rs'));
  assert.ok(subjects.some((s) => s.endsWith('za Poliklinika Zdravlje') || s.includes('za Poliklinika Zdravlje na')));
});

test('version B uses its own body and fills CSV columns', async () => {
  const { SOP } = await import('../src/sop.js');
  const { buildEmail } = await import('../src/templates.js');
  const { variantB } = await import('../src/engine.js');
  const step = { subject: SOP.subjects[0][1], subject_b: SOP.subjects[1][1], body: SOP.bodyA, body_b: SOP.bodyB };
  const contact = { first_name: 'Ana', company: 'Medigroup', custom: JSON.stringify({ oblast: 'stomatologije', grad_u: 'Beogradu', profil_link: 'https://medicena.rs/ustanova/medigroup' }) };
  const b = buildEmail({ step: variantB(step), contact, token: 't', cfg, trackClicks: false });
  assert.equal(b.subject, 'Medigroup među istaknutim ustanovama na Medicena.rs?');
  assert.match(b.text, /^Poštovana Ana,/);
  assert.match(b.text, /upoređuju cene medicinskih usluga u Srbiji i biraju kome će se javiti\./);
  assert.match(b.text, /Medigroup je već na listi, ali trenutno izgleda isto kao i sve ostale ustanove\./);
  assert.match(b.text, /Ustanove sa kojima sarađujemo imaju istaknut profil/);
  assert.match(b.text, /dogovorimo online sastanak od 15 minuta\?/);
  assert.doesNotMatch(b.text, /https?:\/\/medicena/);
  const noName = buildEmail({ step: variantB(step), contact: { ...contact, first_name: '' }, token: 't', cfg, trackClicks: false });
  assert.match(noName.text, /^Poštovani,\n\nSvakog dana/);
  const nikola = buildEmail({ step: variantB(step), contact: { ...contact, first_name: 'Nikola' }, token: 't', cfg, trackClicks: false });
  assert.match(nikola.text, /^Poštovani Nikola,/);
});

test('SOP sequence uses version A and B texts', async () => {
  const { SOP } = await import('../src/sop.js');
  const { buildEmail } = await import('../src/templates.js');
  const contact = { first_name: '', company: 'Medigroup', custom: JSON.stringify({ profil_link: 'https://medicena.rs/ustanova/medigroup' }) };
  const a = buildEmail({ step: { subject: SOP.subjects[0][1], body: SOP.bodyA }, contact, token: 't', cfg, trackClicks: false });
  assert.equal(a.subject, 'Profil za Medigroup na Medicena.rs');
  assert.match(a.text, /^Poštovani,\n\nVaša ustanova već ima profil na Medicena\.rs, gde pacijenti/);
  assert.match(a.text, /istaknut prikaz za Medigroup izgledao kroz saradnju sa nama/);
  assert.match(a.text, /upoređuju cene medicinskih usluga u Srbiji\./);
  assert.match(a.text, /\n\nSvaka 14\. pretraga/);
});
