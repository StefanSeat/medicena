import express from 'express';
import crypto from 'node:crypto';
import { config as cfg } from './config.js';
import { openDb, nowIso, getSetting, setSetting, tx } from './db.js';
import { funnel, stepStats, daily, variantStats, trackingOn } from './stats.js';
import { enrollContacts, getSteps, recordEngagement, unsubscribe, sendStep, variantB } from './engine.js';
import { buildEmail, contactVars, missingVars, newToken, verifyUrl, renderVars } from './templates.js';
import { sendEmail, verifySmtp } from './mailer.js';
import { startScheduler, schedulerStatus } from './scheduler.js';
import { startInboxPoller, pollInbox } from './inbox.js';
import { parseCsv, rowsToContacts } from './csv.js';
import { SOP } from './sop.js';
import { layout, h, fmtPct, fmtNum, fmtDate, fmtRelative, badge, funnelTiles, abSummary, dailyChart, outcomeSelect, OUTCOMES } from './views.js';

export function createApp(db, cfg) {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.urlencoded({ extended: false, limit: '5mb' }));

  const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const noCache = (res) => res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  // ---------- Public tracking endpoints (no login) ----------
  app.get('/o/:token.gif', (req, res) => {
    try { recordEngagement(db, { token: req.params.token, type: 'open', ip: req.ip, userAgent: req.get('user-agent') }); } catch (e) { console.error(e); }
    noCache(res); res.type('gif').send(PIXEL);
  });

  app.get('/c/:token', (req, res) => {
    const url = String(req.query.u || '');
    if (!/^https?:\/\//i.test(url) || !verifyUrl(cfg.trackingSecret, req.params.token, url, String(req.query.s || ''))) {
      return res.status(400).send('Invalid link');
    }
    try { recordEngagement(db, { token: req.params.token, type: 'click', url, ip: req.ip, userAgent: req.get('user-agent') }); } catch (e) { console.error(e); }
    noCache(res); res.redirect(302, url);
  });

  const unsubPage = (msg) => `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Odjava</title>
    <style>body{font:16px system-ui,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#222}button{font:inherit;padding:8px 16px}</style></head><body>${msg}</body></html>`;
  app.get('/u/:token', (req, res) => {
    const m = db.prepare('SELECT id FROM messages WHERE token = ?').get(req.params.token);
    if (!m) return res.status(404).send(unsubPage('<p>Ovaj link više nije važeći.</p>'));
    res.send(unsubPage(`<p>Ne želite više da primate moje poruke? Nema problema.</p><form method="post"><button>Ne šaljite mi više poruke</button></form>`));
  });
  app.post('/u/:token', (req, res) => {
    unsubscribe(db, req.params.token); // also handles RFC 8058 one-click POSTs from mail clients
    res.send(unsubPage('<p>Gotovo. Nećete više primati poruke od mene. Izvinite na smetnji.</p>'));
  });

  // ---------- Dashboard login ----------
  app.use((req, res, next) => {
    if (!cfg.dashboardPassword) return next();
    const [type, b64] = (req.get('authorization') || '').split(' ');
    const [user, ...pw] = type === 'Basic' && b64 ? Buffer.from(b64, 'base64').toString().split(':') : [];
    const ok = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    if (user && ok(user, cfg.dashboardUser) && ok(pw.join(':'), cfg.dashboardPassword)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Medicena outreach"').status(401).send('Login required');
  });

  const page = (req, res, title, body, active) =>
    res.send(layout({ title, body, active, flash: req.query.msg ? String(req.query.msg) : '', dryRun: cfg.dryRun || !cfg.smtp.host }));
  const back = (res, url, msg) => res.redirect(303, msg ? `${url}${url.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}` : url);
  const safeBack = (u, fallback) => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? u : fallback);
  const tz = cfg.timezone;

  // ---------- Dashboard ----------
  app.get('/', (req, res) => {
    const days = ['7', '30', '90', 'all'].includes(req.query.days) ? req.query.days : '30';
    const since = days === 'all' ? null : new Date(Date.now() - Number(days) * 86400000).toISOString();
    const f = funnel(db, { since });
    const tracking = trackingOn(db);
    const abCamp = db.prepare(`SELECT c.id, s.subject, s.subject_b FROM campaigns c JOIN steps s ON s.campaign_id = c.id AND s.position = 1
      WHERE c.status != 'archived' AND s.subject_b IS NOT NULL AND s.subject_b != '' ORDER BY c.status = 'active' DESC, c.id DESC LIMIT 1`).get();
    const abRows = abCamp ? [
      { label: 'A', subject: abCamp.subject, f: funnel(db, { campaignId: abCamp.id, since, variant: 'A' }) },
      { label: 'B', subject: abCamp.subject_b, f: funnel(db, { campaignId: abCamp.id, since, variant: 'B' }) },
      { label: 'Total', subject: '', f: funnel(db, { campaignId: abCamp.id, since }) },
    ] : null;
    const st = schedulerStatus(db, cfg);
    const campaigns = db.prepare(`SELECT * FROM campaigns WHERE status != 'archived' ORDER BY status = 'active' DESC, id DESC`).all();
    const recent = db.prepare(`SELECT r.*, c.first_name, c.last_name, c.company, ca.name campaign, e.outcome FROM replies r
      LEFT JOIN contacts c ON c.id = r.contact_id LEFT JOIN campaigns ca ON ca.id = r.campaign_id
      LEFT JOIN enrollments e ON e.id = r.enrollment_id WHERE r.is_auto = 0 ORDER BY r.received_at DESC LIMIT 6`).all();
    const lastPoll = getSetting(db, 'imap_last_poll', '');

    const body = `
      <div class="row"><h1 class="grow">Dashboard</h1>
        <form class="row"><select name="days" onchange="this.form.submit()">
          ${[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'All time']].map(([v, l]) => `<option value="${v}"${v === days ? ' selected' : ''}>${l}</option>`).join('')}
        </select></form></div>
      <p class="muted small">Sending: ${st.inWindow ? 'inside' : 'outside'} the send window (${cfg.windowStart}:00 to ${cfg.windowEnd}:00, ${h(tz)}) ·
        ${st.sentToday} of ${st.limit} sent today · ${st.due} due now ·
        Inbox checked ${lastPoll ? fmtRelative(lastPoll) : (cfg.imap.host ? 'not yet' : 'never (IMAP not set up)')}</p>
      ${funnelTiles(f, { tracking })}
      ${abRows && abRows[2].f.sent ? `<h2>A/B test</h2><div class="card">${abSummary(abRows)}</div>` : ''}
      ${dailyChart(daily(db, cfg, 14))}
      <h2>Sequences</h2>
      <div class="card">${campaignTable(campaigns, since)}</div>
      <h2>Latest replies</h2>
      <div class="card">${recent.length ? recent.map((r) => replyRow(r)).join('') : '<p class="muted">No replies yet. They show up here once the inbox is checked.</p>'}
      ${recent.length ? '<p><a href="/replies">All replies</a></p>' : ''}</div>`;
    page(req, res, 'Dashboard', body, '/');
  });

  function campaignTable(campaigns, since = null) {
    if (!campaigns.length) return '<p class="muted">No sequences yet. <a href="/campaigns">Create one</a>.</p>';
    const tr = trackingOn(db);
    return `<table><tr><th>Sequence</th><th>Status</th><th class="num">People</th><th class="num">Sent</th>${tr ? '<th class="num">Open</th><th class="num">Click</th>' : ''}<th class="num">Reply</th><th class="num">Positive</th><th class="num">Bounce</th></tr>
      ${campaigns.map((c) => {
        const f = funnel(db, { campaignId: c.id, since });
        const people = db.prepare('SELECT COUNT(*) n FROM enrollments WHERE campaign_id = ?').get(c.id).n;
        return `<tr><td><a href="/campaigns/${c.id}">${h(c.name)}</a></td><td>${badge(c.status)}</td><td class="num">${fmtNum(people)}</td>
          <td class="num">${fmtNum(f.sent)}</td>${tr ? `<td class="num">${fmtPct(f.openRate)}</td><td class="num">${fmtPct(f.clickRate)}</td>` : ''}
          <td class="num"><b>${fmtPct(f.replyRate)}</b></td><td class="num">${fmtNum(f.positive)}</td><td class="num">${fmtPct(f.bounceRate)}</td></tr>`;
      }).join('')}</table>`;
  }

  function replyRow(r, withOutcome = true) {
    const name = [r.first_name, r.last_name].filter(Boolean).join(' ') || r.from_email;
    return `<div style="padding:10px 0;border-bottom:1px solid var(--line)">
      <div class="row"><b><a href="/contacts/${r.contact_id}">${h(name)}</a></b><span class="muted">${h(r.company || '')}</span>
      <span class="muted small">${h(r.campaign || '')} · ${fmtDate(r.received_at, tz)}</span>${r.is_auto ? badge('auto_reply') : ''}
      <span class="grow"></span>${withOutcome && r.enrollment_id && !r.is_auto ? outcomeSelect(r.enrollment_id, r.outcome, '/replies') : ''}</div>
      <div class="small muted">${h(r.subject || '')}</div>
      ${r.snippet ? `<div class="snippet">${h(r.snippet)}</div>` : ''}</div>`;
  }

  // ---------- Campaigns ----------
  app.get('/campaigns', (req, res) => {
    const all = db.prepare('SELECT * FROM campaigns ORDER BY id DESC').all();
    page(req, res, 'Sequences', `<h1>Sequences</h1>
      <div class="card"><form method="post" action="/campaigns" class="row">
        <input type="text" name="name" placeholder="New sequence name, e.g. Private clinics, Ljubljana" class="grow" required>
        <button>Create sequence</button></form></div>
      <div class="card">${campaignTable(all)}</div>`, '/campaigns');
  });

  app.post('/campaigns', (req, res) => {
    const id = db.prepare(`INSERT INTO campaigns (name, created_at) VALUES (?, ?)`).run(String(req.body.name || 'Untitled').trim(), nowIso()).lastInsertRowid;
    db.prepare(`INSERT INTO steps (campaign_id, position, delay_days, subject, body) VALUES (?, 1, 0, ?, ?)`).run(id,
      'Quick question, {{first_name|there}}',
      'Hi {{first_name|there}},\n\nI noticed {{company|your team}} ...\n\nWould it be worth a 15 minute call next week?\n');
    back(res, `/campaigns/${id}`, 'Sequence created. Edit the first email, add follow-ups, then enroll contacts.');
  });

  app.get('/campaigns/:id', (req, res) => {
    const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).send('Not found');
    const steps = stepStats(db, c.id);
    const full = getSteps(db, c.id);
    const f = funnel(db, { campaignId: c.id });
    const filter = ['active', 'replied', 'completed', 'bounced', 'error'].includes(req.query.status) ? req.query.status : '';
    const enr = db.prepare(`SELECT e.*, ct.email, ct.first_name, ct.last_name, ct.company,
        (SELECT COUNT(*) FROM messages m WHERE m.enrollment_id = e.id AND m.sent_at IS NOT NULL) sent,
        (SELECT MAX(first_opened_at IS NOT NULL) FROM messages m WHERE m.enrollment_id = e.id) opened,
        (SELECT MAX(first_clicked_at IS NOT NULL) FROM messages m WHERE m.enrollment_id = e.id) clicked
      FROM enrollments e JOIN contacts ct ON ct.id = e.contact_id WHERE e.campaign_id = ? ${filter ? 'AND e.status = ?' : ''}
      ORDER BY e.status = 'replied' DESC, e.next_send_at IS NULL, e.next_send_at LIMIT 500`).all(...(filter ? [c.id, filter] : [c.id]));
    const tags = [...new Set(db.prepare(`SELECT tags FROM contacts WHERE tags != ''`).all().flatMap((r) => r.tags.split(',').map((t) => t.trim()).filter(Boolean)))].sort();
    const sample = db.prepare(`SELECT ct.id FROM enrollments e JOIN contacts ct ON ct.id = e.contact_id WHERE e.campaign_id = ? LIMIT 1`).get(c.id)
      ?? db.prepare('SELECT id FROM contacts LIMIT 1').get();

    const statusButtons = { draft: [['active', 'Start sending']], active: [['paused', 'Pause']], paused: [['active', 'Resume'], ['archived', 'Archive']], archived: [['paused', 'Unarchive']] }[c.status] || [];
    const body = `
      <div class="row"><h1 class="grow">${h(c.name)} ${badge(c.status)}</h1>
        ${statusButtons.map(([s, l]) => `<form method="post" action="/campaigns/${c.id}/status" class="inline"><input type="hidden" name="status" value="${s}"><button class="${s === 'active' ? '' : 'secondary'}">${l}</button></form>`).join('')}</div>
      ${c.status === 'draft' ? '<p class="muted">Draft: nothing is sent until you press <b>Start sending</b>.</p>' : ''}
      ${funnelTiles(f)}

      <h2>Steps</h2>
      <p class="muted small">Placeholders: <span class="kbd">{{first_name}}</span> <span class="kbd">{{company}}</span> <span class="kbd">{{company_za}}</span> <span class="kbd">{{title}}</span>, any CSV column, and fallbacks like <span class="kbd">{{first_name|there}}</span>.
      Links: paste a URL or write <span class="kbd">[book a call](https://...)</span>. Leave a follow-up's subject empty to send it as a reply in the same thread.</p>
      ${steps.map((s, i) => {
        const st = full[i];
        return `<div class="card step"><form method="post" action="/steps/${s.id}">
          <div class="row"><b>Step ${i + 1}</b>
            <label style="margin:0">${i === 0 ? 'Send after enrolling, days' : 'Days after previous step'}</label>
            <input type="number" name="delay_days" value="${st.delay_days}" min="0" step="0.5" style="width:80px">
            <span class="grow"></span>
            <span class="small muted">${fmtNum(s.sent)} sent · ${fmtPct(s.sent ? s.opened / s.sent : null)} open · ${fmtPct(s.sent ? s.clicked / s.sent : null)} click · <b>${fmtNum(s.replied)} replies</b></span></div>
          <label>Subject${st.subject_b || st.body_b ? ' A' : ''}${i > 0 ? ' (empty = reply in thread)' : ''}</label><input type="text" name="subject" value="${h(st.subject)}" style="width:100%">
          <label>Body${st.subject_b || st.body_b ? ' A' : ''}</label><textarea name="body">${h(st.body)}</textarea>
          <details${st.subject_b || st.body_b ? ' open' : ''} style="margin-top:10px"><summary class="small"><b>Version B (A/B test)</b>: half of the contacts get this. Leave a field empty to reuse version A's.</summary>
            <label>Subject B</label><input type="text" name="subject_b" value="${h(st.subject_b)}" style="width:100%">
            <label>Body B</label><textarea name="body_b">${h(st.body_b)}</textarea>
            ${abTable(s.id)}</details>
          <div class="row" style="margin-top:8px"><button>Save step</button>
            ${sample ? `<a class="btn secondary" href="/steps/${s.id}/preview?contact=${sample.id}">Preview</a>` : ''}
            <button class="secondary" formaction="/steps/${s.id}/test">Send test to me</button>
            <span class="grow"></span>
            ${steps.length > 1 ? `<button class="secondary" formaction="/steps/${s.id}/delete" onclick="return confirm('Delete this step?')">Delete</button>` : ''}</div>
        </form></div>`;
      }).join('')}
      <form method="post" action="/campaigns/${c.id}/steps"><button class="secondary">+ Add follow-up step</button></form>

      <h2>Enroll contacts</h2>
      <div class="card"><form method="post" action="/campaigns/${c.id}/enroll" class="row">
        <select name="tag"><option value="">All active contacts not yet in this sequence</option>
          ${tags.map((t) => `<option value="${h(t)}">Tag: ${h(t)}</option>`).join('')}</select>
        <button>Enroll</button>
        <span class="muted small">Bounced, unsubscribed and do-not-contact people are always skipped.</span></form></div>

      <h2>Settings</h2>
      <div class="card"><form method="post" action="/campaigns/${c.id}" class="row">
        <input type="text" name="name" value="${h(c.name)}" class="grow">
        <label style="margin:0"><input type="checkbox" name="track_opens" value="1"${c.track_opens ? ' checked' : ''}> Track opens</label>
        <label style="margin:0"><input type="checkbox" name="track_clicks" value="1"${c.track_clicks ? ' checked' : ''}> Track clicks</label>
        <button class="secondary">Save</button></form>
        <p class="muted small">Tracking pixels and rewritten links can hurt deliverability for cold email. If inbox placement drops, turn click tracking off first.</p></div>

      <h2>People (${enr.length})</h2>
      <p class="small">${['', 'active', 'replied', 'completed', 'bounced', 'error'].map((s) => `<a href="?status=${s}" ${s === filter ? 'style="font-weight:700"' : ''}>${s || 'all'}</a>`).join(' · ')}</p>
      <div class="card"><table><tr><th>Contact</th><th>Status</th><th>Progress</th><th>Next email</th><th>Engagement</th><th>Outcome</th><th></th></tr>
        ${enr.map((e) => `<tr><td><a href="/contacts/${e.contact_id}">${h([e.first_name, e.last_name].filter(Boolean).join(' ') || e.email)}</a><div class="small muted">${h(e.company || e.email)}</div></td>
          <td>${badge(e.status)}${e.error ? `<div class="small" style="color:var(--bad)">${h(e.error)}</div>` : ''}</td>
          <td class="small">${e.sent} of ${full.length} sent</td>
          <td class="small">${e.status === 'active' && e.next_send_at ? `Step ${e.current_step + 1}, ${fmtRelative(e.next_send_at)}` : '-'}</td>
          <td class="small">${e.opened ? badge('open') : ''} ${e.clicked ? badge('click') : ''}</td>
          <td>${e.status === 'replied' || e.outcome ? outcomeSelect(e.id, e.outcome, `/campaigns/${c.id}`) : ''}</td>
          <td style="white-space:nowrap">${e.status === 'active' ? `<form method="post" action="/enrollments/${e.id}/send-now" class="inline"><button class="secondary small" title="Send the next step now, ignoring the schedule">Send now</button></form>
            <form method="post" action="/enrollments/${e.id}/stop" class="inline"><button class="secondary small">Stop</button></form>`
            : e.status === 'error' ? `<form method="post" action="/enrollments/${e.id}/retry" class="inline"><button class="secondary small">Retry</button></form>` : ''}</td></tr>`).join('')}
      </table>${enr.length ? '' : '<p class="muted">Nobody enrolled yet.</p>'}</div>`;
    page(req, res, c.name, body, '/campaigns');
  });

  function abTable(stepId) {
    const rows = variantStats(db, stepId);
    if (!rows.length) return '';
    const best = rows.length === 2 && rows.every((r) => r.sent >= 50)
      ? rows.reduce((a, b) => (b.replied / b.sent > a.replied / a.sent ? b : a)).variant : null;
    const tr = trackingOn(db);
    return `<table class="small" style="margin-top:8px"><tr><th>Version</th><th class="num">Sent</th>${tr ? '<th class="num">Open rate</th>' : ''}<th class="num">Reply rate</th></tr>
      ${rows.map((r) => `<tr><td>${r.variant}${best === r.variant ? ' <span class="badge good">leading</span>' : ''}</td><td class="num">${r.sent}</td>
        ${tr ? `<td class="num">${fmtPct(r.opened / r.sent)}</td>` : ''}<td class="num"><b>${fmtPct(r.replied / r.sent)}</b></td></tr>`).join('')}</table>
      ${best ? '' : '<p class="small muted">Wait for at least 50 sends per version before picking a winner.</p>'}`;
  }

  app.post('/campaigns/:id', (req, res) => {
    db.prepare('UPDATE campaigns SET name = ?, track_opens = ?, track_clicks = ? WHERE id = ?')
      .run(String(req.body.name || 'Untitled').trim(), req.body.track_opens ? 1 : 0, req.body.track_clicks ? 1 : 0, req.params.id);
    back(res, `/campaigns/${req.params.id}`, 'Saved.');
  });

  app.post('/campaigns/:id/status', (req, res) => {
    const s = String(req.body.status);
    if (!['active', 'paused', 'archived', 'draft'].includes(s)) return res.status(400).send('Bad status');
    db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run(s, req.params.id);
    back(res, `/campaigns/${req.params.id}`, s === 'active' ? 'Sending started. Emails go out inside your send window, one at a time.' : `Sequence ${s}.`);
  });

  app.post('/campaigns/:id/steps', (req, res) => {
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 p FROM steps WHERE campaign_id = ?').get(req.params.id).p;
    db.prepare(`INSERT INTO steps (campaign_id, position, delay_days, subject, body) VALUES (?, ?, 3, '', ?)`)
      .run(req.params.id, pos, 'Hi {{first_name|there}},\n\nJust bumping this up in case it got buried.\n');
    back(res, `/campaigns/${req.params.id}`, 'Follow-up added.');
  });

  app.post('/steps/:id', (req, res) => {
    const s = db.prepare('SELECT * FROM steps WHERE id = ?').get(req.params.id);
    if (!s) return res.status(404).send('Not found');
    db.prepare('UPDATE steps SET delay_days = ?, subject = ?, subject_b = ?, body = ?, body_b = ? WHERE id = ?')
      .run(Math.max(0, Number(req.body.delay_days) || 0), String(req.body.subject || ''), String(req.body.subject_b || ''), String(req.body.body || ''), String(req.body.body_b || ''), s.id);
    back(res, `/campaigns/${s.campaign_id}`, 'Step saved.');
  });

  app.post('/steps/:id/delete', (req, res) => {
    const s = db.prepare('SELECT * FROM steps WHERE id = ?').get(req.params.id);
    if (!s) return res.status(404).send('Not found');
    const idx = getSteps(db, s.campaign_id).findIndex((x) => x.id === s.id);
    tx(db, () => {
      db.prepare('DELETE FROM steps WHERE id = ?').run(s.id);
      // People already past this step move back one index so nobody skips a step.
      db.prepare('UPDATE enrollments SET current_step = current_step - 1 WHERE campaign_id = ? AND current_step > ?').run(s.campaign_id, idx);
    });
    back(res, `/campaigns/${s.campaign_id}`, 'Step deleted.');
  });

  app.get('/steps/:id/preview', (req, res) => {
    const s = db.prepare('SELECT * FROM steps WHERE id = ?').get(req.params.id);
    const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(req.query.contact);
    if (!s || !contact) return res.status(404).send('Not found');
    const camp = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(s.campaign_id);
    const first = getSteps(db, s.campaign_id)[0];
    const hasB = !!(s.subject_b.trim() || s.body_b.trim());
    const v = hasB && req.query.v === 'B' ? 'B' : 'A';
    const shown = v === 'B' ? variantB(s) : s;
    const email = buildEmail({ step: shown, contact, token: 'preview', cfg, signature: getSetting(db, 'signature', ''),
      threadSubject: first.id === s.id ? null : renderVars(first.subject, contactVars(contact)),
      trackOpens: false, trackClicks: false, includeUnsubscribe: getSetting(db, 'unsubscribe_line', '1') === '1' });
    const vars = contactVars(contact);
    const missing = [...new Set([...missingVars(shown.subject, vars), ...missingVars(shown.body, vars)])];
    const others = db.prepare(`SELECT ct.id, ct.email, ct.first_name, ct.last_name FROM enrollments e JOIN contacts ct ON ct.id = e.contact_id WHERE e.campaign_id = ? LIMIT 50`).all(s.campaign_id);
    page(req, res, 'Preview', `<p><a href="/campaigns/${camp.id}">Back to ${h(camp.name)}</a></p><h1>Preview</h1>
      <form class="row">${hasB ? `<select name="v" onchange="this.form.submit()"><option${v === 'A' ? ' selected' : ''}>A</option><option${v === 'B' ? ' selected' : ''}>B</option></select>` : ''}<select name="contact" onchange="this.form.submit()">${(others.length ? others : [contact]).map((o) => `<option value="${o.id}"${o.id === contact.id ? ' selected' : ''}>${h([o.first_name, o.last_name].filter(Boolean).join(' ') || o.email)}</option>`).join('')}</select></form>
      ${missing.length ? `<div class="flash">Empty for this contact (add a fallback like {{${h(missing[0])}|...}}): ${missing.map(h).join(', ')}</div>` : ''}
      <div class="card"><div class="small muted">To: ${h(contact.email)}</div><div><b>${h(email.subject)}</b></div><hr style="border:0;border-top:1px solid var(--line)">
      <div class="preview">${email.html}</div></div>`, '/campaigns');
  });

  app.post('/steps/:id/test', async (req, res) => {
    const s = db.prepare('SELECT * FROM steps WHERE id = ?').get(req.params.id);
    if (!s) return res.status(404).send('Not found');
    // Save the form first so the test uses what's on screen.
    db.prepare('UPDATE steps SET delay_days = ?, subject = ?, subject_b = ?, body = ?, body_b = ? WHERE id = ?')
      .run(Math.max(0, Number(req.body.delay_days) || 0), String(req.body.subject || ''), String(req.body.subject_b || ''), String(req.body.body || ''), String(req.body.body_b || ''), s.id);
    const step = db.prepare('SELECT * FROM steps WHERE id = ?').get(s.id);
    const contact = db.prepare(`SELECT ct.* FROM enrollments e JOIN contacts ct ON ct.id = e.contact_id WHERE e.campaign_id = ? LIMIT 1`).get(s.campaign_id)
      ?? { email: cfg.fromEmail, first_name: 'Test', last_name: 'Person', company: 'Test Clinic', custom: '{}' };
    const versions = step.subject_b.trim() || step.body_b.trim() ? [['A', step], ['B', variantB(step)]] : [['', step]];
    try {
      let r;
      for (const [v, st] of versions) {
        const token = newToken();
        const email = buildEmail({ step: st, contact, token, cfg, signature: getSetting(db, 'signature', ''), threadSubject: '(earlier subject)' });
        db.prepare(`INSERT INTO messages (token, campaign_id, step_id, to_email, subject, is_test, sent_at) VALUES (?,?,?,?,?,1,?)`)
          .run(token, s.campaign_id, s.id, cfg.fromEmail, email.subject, nowIso());
        r = await sendEmail(cfg, { to: cfg.fromEmail, subject: `[TEST${v ? ' ' + v : ''}] ${email.subject}`, text: email.text, html: email.html, token });
      }
      back(res, `/campaigns/${s.campaign_id}`, r.dryRun ? 'Dry run: test email built but not sent. Turn off DRY_RUN to really send.' : `Test sent to ${cfg.fromEmail}${versions.length > 1 ? ' (both versions)' : ''}.`);
    } catch (e) {
      back(res, `/campaigns/${s.campaign_id}`, `Test failed: ${e.message}`);
    }
  });

  app.post('/campaigns/:id/enroll', (req, res) => {
    const tag = String(req.body.tag || '').trim();
    const rows = db.prepare(`SELECT id, tags FROM contacts WHERE status = 'active'
      AND id NOT IN (SELECT contact_id FROM enrollments WHERE campaign_id = ?)`).all(req.params.id);
    const ids = rows.filter((r) => !tag || r.tags.split(',').map((t) => t.trim()).includes(tag)).map((r) => r.id);
    const n = enrollContacts(db, Number(req.params.id), ids);
    back(res, `/campaigns/${req.params.id}`, `${n} contact${n === 1 ? '' : 's'} enrolled.`);
  });

  app.post('/enrollments/:id/outcome', (req, res) => {
    const v = String(req.body.outcome || '');
    if (v && !OUTCOMES.some(([k]) => k === v)) return res.status(400).send('Bad outcome');
    db.prepare('UPDATE enrollments SET outcome = ? WHERE id = ?').run(v || null, req.params.id);
    back(res, safeBack(req.body.back, '/replies'));
  });

  app.post('/enrollments/:id/stop', (req, res) => {
    const e = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(req.params.id);
    db.prepare(`UPDATE enrollments SET status = 'stopped', next_send_at = NULL WHERE id = ?`).run(req.params.id);
    back(res, `/campaigns/${e?.campaign_id ?? ''}`, 'Stopped for this contact.');
  });

  app.post('/enrollments/:id/retry', (req, res) => {
    const e = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(req.params.id);
    db.prepare(`UPDATE enrollments SET status = 'active', error = NULL, next_send_at = ? WHERE id = ?`).run(nowIso(), req.params.id);
    back(res, `/campaigns/${e?.campaign_id ?? ''}`, 'Queued again.');
  });

  // ---------- Contacts ----------
  app.get('/contacts', (req, res) => {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || '');
    const where = [];
    const args = [];
    if (q) { where.push(`(email LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR company LIKE ? OR tags LIKE ?)`); args.push(...Array(5).fill(`%${q}%`)); }
    if (status) { where.push('status = ?'); args.push(status); }
    const rows = db.prepare(`SELECT c.*,
        (SELECT MAX(sent_at) FROM messages m WHERE m.contact_id = c.id AND m.is_test = 0) last_sent,
        (SELECT MAX(received_at) FROM replies r WHERE r.contact_id = c.id AND r.is_auto = 0) last_reply
      FROM contacts c ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.id DESC LIMIT 500`).all(...args);
    const total = db.prepare('SELECT COUNT(*) n FROM contacts').get().n;
    page(req, res, 'Contacts', `<h1>Contacts <span class="muted">(${fmtNum(total)})</span></h1>
      <details class="card"${total ? '' : ' open'}><summary><b>Import CSV</b> <span class="muted small">(export from Apollo, LinkedIn Sales Navigator, a spreadsheet...)</span></summary>
        <form method="post" action="/contacts/import">
          <p class="small muted">Needs an <span class="kbd">email</span> column. Recognised: first_name, last_name, company, title, phone, linkedin, tags. Every other column is kept and usable as a placeholder, e.g. <span class="kbd">{{city}}</span>. Existing emails are updated, not duplicated.</p>
          <input type="file" id="csvfile" accept=".csv,text/csv">
          <label>Or paste CSV</label><textarea name="csv" id="csvtext" placeholder="email,first_name,last_name,company,title,city&#10;ana@clinic.si,Ana,Novak,Klinika Novak,Owner,Ljubljana"></textarea>
          <div class="row"><input type="text" name="tags" placeholder="Tag for this list, e.g. dental-ljubljana"><button>Import</button></div>
        </form></details>
      <form class="row" style="margin-bottom:12px"><input type="search" name="q" value="${h(q)}" placeholder="Search name, email, company, tag" class="grow">
        <select name="status"><option value="">Any status</option>${['active', 'bounced', 'unsubscribed', 'do_not_contact'].map((s) => `<option${s === status ? ' selected' : ''}>${s}</option>`).join('')}</select><button class="secondary">Filter</button></form>
      <div class="card"><table><tr><th>Name</th><th>Company</th><th>Tags</th><th>Status</th><th>Last emailed</th><th>Last reply</th></tr>
      ${rows.map((c) => `<tr><td><a href="/contacts/${c.id}">${h([c.first_name, c.last_name].filter(Boolean).join(' ') || c.company || c.email)}</a><div class="small muted">${h(c.email)}</div></td>
        <td>${h(c.company)}<div class="small muted">${h(c.title)}</div></td><td>${c.tags.split(',').map((t) => t.trim()).filter(Boolean).map((t) => `<span class="badge muted" style="margin:0 4px 4px 0;white-space:nowrap">${h(t)}</span>`).join('')}</td><td>${badge(c.status)}</td>
        <td class="small">${c.last_sent ? fmtDate(c.last_sent, tz) : '-'}</td><td class="small">${c.last_reply ? fmtDate(c.last_reply, tz) : '-'}</td></tr>`).join('')}
      </table></div>`, '/contacts');
  });

  app.post('/contacts/import', (req, res) => {
    const { contacts, skipped } = rowsToContacts(parseCsv(req.body.csv || ''));
    const formTags = String(req.body.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
    let added = 0, updated = 0;
    tx(db, () => {
      for (const c of contacts) {
        // Tags from the form plus any "tags" column in the CSV.
        const tags = [...new Set([...formTags, ...String(c.tags || '').split(/[,;]/).map((t) => t.trim()).filter(Boolean)])];
        const ex = db.prepare('SELECT * FROM contacts WHERE email = ?').get(c.email);
        if (ex) {
          const mergedTags = [...new Set([...ex.tags.split(',').map((t) => t.trim()).filter(Boolean), ...tags])].join(',');
          const custom = JSON.stringify({ ...JSON.parse(ex.custom || '{}'), ...c.custom });
          db.prepare(`UPDATE contacts SET first_name = COALESCE(NULLIF(?, ''), first_name), last_name = COALESCE(NULLIF(?, ''), last_name),
            company = COALESCE(NULLIF(?, ''), company), title = COALESCE(NULLIF(?, ''), title), phone = COALESCE(NULLIF(?, ''), phone),
            linkedin = COALESCE(NULLIF(?, ''), linkedin), tags = ?, custom = ? WHERE id = ?`)
            .run(c.first_name || '', c.last_name || '', c.company || '', c.title || '', c.phone || '', c.linkedin || '', mergedTags, custom, ex.id);
          updated++;
        } else {
          db.prepare(`INSERT INTO contacts (email, first_name, last_name, company, title, phone, linkedin, tags, custom, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
            .run(c.email, c.first_name || '', c.last_name || '', c.company || '', c.title || '', c.phone || '', c.linkedin || '', tags.join(','), JSON.stringify(c.custom), nowIso());
          added++;
        }
      }
    });
    back(res, '/contacts', `Imported: ${added} new, ${updated} updated${skipped ? `, ${skipped} rows skipped (no valid email)` : ''}.`);
  });

  app.get('/contacts/:id', (req, res) => {
    const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).send('Not found');
    const events = db.prepare(`SELECT ev.*, m.subject FROM events ev LEFT JOIN messages m ON m.id = ev.message_id
      WHERE ev.contact_id = ? ORDER BY ev.created_at DESC LIMIT 200`).all(c.id);
    const replies = db.prepare(`SELECT r.*, ca.name campaign, e.outcome FROM replies r LEFT JOIN campaigns ca ON ca.id = r.campaign_id
      LEFT JOIN enrollments e ON e.id = r.enrollment_id WHERE r.contact_id = ? ORDER BY r.received_at DESC`).all(c.id);
    const enr = db.prepare(`SELECT e.*, ca.name FROM enrollments e JOIN campaigns ca ON ca.id = e.campaign_id WHERE e.contact_id = ?`).all(c.id);
    let custom = {};
    try { custom = JSON.parse(c.custom || '{}'); } catch { /* ignore */ }
    page(req, res, c.email, `<p><a href="/contacts">All contacts</a></p>
      <h1>${h([c.first_name, c.last_name].filter(Boolean).join(' ') || c.email)} ${badge(c.status)}</h1>
      <p class="muted">${h(c.title)}${c.title && c.company ? ' at ' : ''}${h(c.company)} · ${h(c.email)}${c.phone ? ` · ${h(c.phone)}` : ''}${c.linkedin ? ` · <a href="${h(c.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>` : ''}</p>
      ${Object.keys(custom).length ? `<p class="small muted">${Object.entries(custom).map(([k, v]) => `${h(k)}: ${h(v)}`).join(' · ')}</p>` : ''}
      <div class="card"><form method="post" action="/contacts/${c.id}">
        <div class="row"><select name="status">${['active', 'do_not_contact', 'unsubscribed', 'bounced'].map((s) => `<option${s === c.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <input type="text" name="tags" value="${h(c.tags)}" placeholder="tags" class="grow"></div>
        <label>Notes</label><textarea name="notes" style="min-height:80px">${h(c.notes)}</textarea><button>Save</button></form></div>
      <h2>Sequences</h2><div class="card">${enr.length ? `<table>${enr.map((e) => `<tr><td><a href="/campaigns/${e.campaign_id}">${h(e.name)}</a></td><td>${badge(e.status)}</td><td>${outcomeSelect(e.id, e.outcome, `/contacts/${c.id}`)}</td></tr>`).join('')}</table>` : '<p class="muted">Not in any sequence.</p>'}</div>
      ${replies.length ? `<h2>Replies</h2><div class="card">${replies.map((r) => replyRow({ ...r, first_name: c.first_name, last_name: c.last_name, company: c.company }, false)).join('')}</div>` : ''}
      <h2>Activity</h2><div class="card"><ul class="timeline">${events.map((e) => `<li>${badge(e.type)} <span class="small muted">${fmtDate(e.created_at, tz)}</span>
        ${h(e.type === 'click' ? e.detail : e.type === 'bounce' ? e.detail : e.subject || e.detail || '')}${e.is_bot ? ' <span class="small muted">(likely a security scanner, not counted)</span>' : ''}</li>`).join('') || '<li class="muted">Nothing yet.</li>'}</ul></div>`, '/contacts');
  });

  app.post('/contacts/:id', (req, res) => {
    const status = ['active', 'do_not_contact', 'unsubscribed', 'bounced'].includes(req.body.status) ? req.body.status : 'active';
    tx(db, () => {
      db.prepare('UPDATE contacts SET status = ?, tags = ?, notes = ? WHERE id = ?')
        .run(status, String(req.body.tags || ''), String(req.body.notes || ''), req.params.id);
      if (status !== 'active') {
        db.prepare(`UPDATE enrollments SET status = ?, next_send_at = NULL WHERE contact_id = ? AND status = 'active'`)
          .run(status === 'do_not_contact' ? 'stopped' : status, req.params.id);
      }
    });
    back(res, `/contacts/${req.params.id}`, 'Saved.');
  });

  // ---------- Replies ----------
  app.get('/replies', (req, res) => {
    const showAuto = req.query.auto === '1';
    const rows = db.prepare(`SELECT r.*, c.first_name, c.last_name, c.company, ca.name campaign, e.outcome FROM replies r
      LEFT JOIN contacts c ON c.id = r.contact_id LEFT JOIN campaigns ca ON ca.id = r.campaign_id
      LEFT JOIN enrollments e ON e.id = r.enrollment_id ${showAuto ? '' : 'WHERE r.is_auto = 0'} ORDER BY r.received_at DESC LIMIT 300`).all();
    page(req, res, 'Replies', `<div class="row"><h1 class="grow">Replies</h1>
      <form method="post" action="/settings/poll" class="inline"><button class="secondary">Check inbox now</button></form>
      <a href="?auto=${showAuto ? '0' : '1'}" class="small">${showAuto ? 'Hide' : 'Show'} out-of-office replies</a></div>
      <p class="muted small">Tag each reply with an outcome. Interested and Meeting booked count as positive replies on the dashboard.</p>
      <div class="card">${rows.map((r) => replyRow(r)).join('') || '<p class="muted">No replies yet.</p>'}</div>`, '/replies');
  });

  // ---------- SOP ----------
  app.get('/sop', (req, res) => {
    const copyBtn = (i) => `<button type="button" class="secondary small copy" data-copy="c${i}">Kopiraj</button>`;
    const body = `<h1>Outreach SOP</h1>
      <p class="muted">A/B test prvog mejla: naslovi i tekstovi za verziju A i B.</p>
      <div class="card"><div class="row"><div class="grow"><b>Napravi sekvencu iz SOP-a</b>
        <div class="small muted">Prvi email kao A/B test (verzija A i verzija B ispod). Follow-up korake dodaješ u sekvenci. Sekvenca je draft dok je ne pokreneš.</div></div>
        <form method="post" action="/sop/sequence" class="row"><button>Napravi</button></form></div></div>
      <h2>Naslovi: A/B test</h2>
      <div class="card"><p class="small muted" style="margin-top:0">${h(SOP.subjectsIntro)}</p>
        <table><tr><th>Verzija</th><th>Naslov</th><th>Ugao</th></tr>
        ${SOP.subjects.map(([v, t, why]) => `<tr><td><b>${v}</b></td><td><b>${h(t)}</b></td><td class="small muted">${h(why)}</td></tr>`).join('')}</table></div>
      <div class="card"><div class="row"><b class="grow">Tekst za verziju A</b><span class="badge info">Prvi email, verzija A</span>${copyBtn('a')}</div>
        <p class="small muted">${h(SOP.bodyANote)}</p>
        <pre class="snippet" id="ca">${h(SOP.bodyA)}</pre></div>
      <div class="card"><div class="row"><b class="grow">Tekst za verziju B</b><span class="badge info">Prvi email, verzija B</span>${copyBtn('b')}</div>
        <p class="small muted">${h(SOP.bodyBNote)}</p>
        <pre class="snippet" id="cb">${h(SOP.bodyB)}</pre>
        <p class="small muted">Izbegavaj uzvičnike, velika slova, reči "besplatno", "akcija", "ponuda", procente i emoji.</p></div>
`;
    page(req, res, 'SOP', body, '/sop');
  });

  app.post('/sop/sequence', (req, res) => {
    const id = tx(db, () => {
      const cid = db.prepare('INSERT INTO campaigns (name, created_at) VALUES (?, ?)').run('SOP: A/B test', nowIso()).lastInsertRowid;
      db.prepare('INSERT INTO steps (campaign_id, position, delay_days, subject, subject_b, body, body_b) VALUES (?,?,?,?,?,?,?)')
        .run(cid, 1, 0, SOP.subjects[0][1], SOP.subjects[1][1], SOP.bodyA, SOP.bodyB);
      return cid;
    });
    back(res, `/campaigns/${id}`, 'Sekvenca napravljena iz SOP-a. Proveri Preview, pa Enroll i Start sending.');
  });

  // ---------- Settings ----------
  app.get('/settings', (req, res) => {
    const sig = getSetting(db, 'signature', '');
    const unsub = getSetting(db, 'unsubscribe_line', '1') === '1';
    const row = (k, v) => `<tr><td class="muted">${k}</td><td>${v}</td></tr>`;
    page(req, res, 'Settings', `<h1>Settings</h1>
      <div class="card"><form method="post" action="/settings">
        <label>Signature (added under every email; placeholders work)</label>
        <textarea name="signature" style="min-height:100px">${h(sig)}</textarea>
        <label style="margin-top:10px"><input type="checkbox" name="unsubscribe_line" value="1"${unsub ? ' checked' : ''}> Add a small "not interested? let me know" opt-out line to each email (recommended, and required in the EU for marketing email)</label>
        <button style="margin-top:10px">Save</button></form></div>
      <h2>Connection</h2>
      <div class="card"><table>
        ${row('Sending', cfg.dryRun || !cfg.smtp.host ? '<b>Dry run</b>: emails are built and logged, never sent' : `SMTP ${h(cfg.smtp.host)}:${cfg.smtp.port} as ${h(cfg.smtp.user)}`)}
        ${row('From', h(cfg.fromName ? `${cfg.fromName} <${cfg.fromEmail}>` : cfg.fromEmail))}
        ${row('Reply detection', cfg.imap.host ? `IMAP ${h(cfg.imap.host)} (${h(cfg.imap.mailbox)}), every ${cfg.imap.pollSeconds}s` : 'Off: set IMAP_HOST')}
        ${row('Last inbox check', h(getSetting(db, 'imap_last_poll', 'never')))}
        ${getSetting(db, 'imap_last_error') ? row('Last inbox error', `<span style="color:var(--bad)">${h(getSetting(db, 'imap_last_error'))}</span>`) : ''}
        ${row('Tracking links point to', `${h(cfg.publicUrl)}${/localhost|127\.0\.0\.1/.test(cfg.publicUrl) ? ' <b style="color:var(--warn)">(localhost: opens and clicks from recipients cannot reach this. Deploy and set PUBLIC_URL.)</b>' : ''}`)}
        ${row('Send window', `${cfg.windowStart}:00 to ${cfg.windowEnd}:00, days ${[...cfg.sendDays].sort().map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}, ${h(cfg.timezone)}`)}
        ${row('Daily limit', `${cfg.dailyLimit} emails, ${cfg.minGapSeconds} to ${cfg.maxGapSeconds}s apart`)}
      </table><p class="small muted">These come from the .env file. Restart after changing it.</p>
      <div class="row"><form method="post" action="/settings/smtp" class="inline"><button class="secondary">Test SMTP</button></form>
      <form method="post" action="/settings/poll" class="inline"><button class="secondary">Check inbox now</button></form></div></div>`, '/settings');
  });

  app.post('/settings', (req, res) => {
    setSetting(db, 'signature', String(req.body.signature || ''));
    setSetting(db, 'unsubscribe_line', req.body.unsubscribe_line ? '1' : '0');
    back(res, '/settings', 'Saved.');
  });

  app.post('/settings/smtp', async (req, res) => {
    try { back(res, '/settings', await verifySmtp(cfg)); } catch (e) { back(res, '/settings', `SMTP failed: ${e.message}`); }
  });

  app.post('/settings/poll', async (req, res) => {
    try {
      const r = await pollInbox(db, cfg);
      back(res, safeBack(req.get('referer') && new URL(req.get('referer')).pathname, '/settings'),
        r.skipped ? r.skipped : `Checked ${r.checked} new emails: ${r.replies} replies, ${r.autoReplies} auto-replies, ${r.bounces} bounces.`);
    } catch (e) { back(res, '/settings', `Inbox check failed: ${e.message}`); }
  });

  // Manual "send the next step now" for one enrollment (handy for testing).
  app.post('/enrollments/:id/send-now', async (req, res) => {
    const e = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(req.params.id);
    if (!e) return res.status(404).send('Not found');
    const r = await sendStep(db, cfg, e);
    back(res, `/campaigns/${e.campaign_id}`, r.error ? `Failed: ${r.error}` : r.skipped ? `Skipped: ${r.skipped}` : 'Sent.');
  });

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (cfg.trackingSecret === 'change-me-please') console.warn('[warn] Set TRACKING_SECRET in .env to a long random string.');
  if (!cfg.dashboardPassword) console.warn('[warn] DASHBOARD_PASSWORD is empty: the dashboard has no login. Set it before deploying.');
  const db = openDb(cfg.dbPath);
  const app = createApp(db, cfg);
  app.listen(cfg.port, () => {
    console.log(`Medicena outreach running on http://localhost:${cfg.port} (${cfg.dryRun || !cfg.smtp.host ? 'DRY RUN' : 'LIVE'})`);
  });
  if (cfg.schedulerEnabled) startScheduler(db, cfg);
  startInboxPoller(db, cfg);
}
