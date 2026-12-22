import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, nowIso } from '../src/db.js';
import { funnel, trackingOn } from '../src/stats.js';
import { abSummary, funnelTiles } from '../src/views.js';

test('A/B funnel splits by version and hides untracked metrics', () => {
  const db = openDb(':memory:');
  const cid = db.prepare("INSERT INTO campaigns (name, status, track_opens, track_clicks, created_at) VALUES ('t','active',0,0,?)").run(nowIso()).lastInsertRowid;
  const sid = db.prepare("INSERT INTO steps (campaign_id, position, delay_days, subject, subject_b, body) VALUES (?,1,0,'SA','SB','x')").run(cid).lastInsertRowid;
  const at = nowIso();
  ['A', 'A', 'B'].forEach((v, i) => {
    const c = db.prepare('INSERT INTO contacts (email, created_at) VALUES (?, ?)').run(`p${i}@x.rs`, at).lastInsertRowid;
    const e = db.prepare("INSERT INTO enrollments (campaign_id, contact_id, status, enrolled_at) VALUES (?,?,'completed',?)").run(cid, c, at).lastInsertRowid;
    db.prepare('INSERT INTO messages (token, enrollment_id, campaign_id, step_id, contact_id, to_email, subject, sent_at, sent_day, variant, replied_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run('t' + i, e, cid, sid, c, `p${i}@x.rs`, 's', at, at.slice(0, 10), v, i === 0 ? at : null);
  });
  assert.equal(trackingOn(db), false);
  const a = funnel(db, { campaignId: cid, variant: 'A' });
  const b = funnel(db, { campaignId: cid, variant: 'B' });
  assert.equal(a.sent, 2); assert.equal(a.replied, 1); assert.equal(b.sent, 1); assert.equal(b.replied, 0);
  const html = abSummary([{ label: 'A', subject: 'SA', f: a }, { label: 'B', subject: 'SB', f: b }, { label: 'Total', subject: '', f: funnel(db, { campaignId: cid }) }]);
  assert.match(html, /50\.0%|50%/);
  assert.match(html, /Wait for at least 50/);
  assert.doesNotMatch(funnelTiles(a, { tracking: false }), /Open rate|Click rate/);
  assert.match(funnelTiles(a), /Open rate/);
  // revenue: contact 1 (A) pays 2000/mo, contact 3 (B) on pilot
  db.prepare("INSERT INTO deals (contact_id, package, mrr_rsd, status) VALUES (1,'Starter',2000,'won'), (3,'Starter',2000,'pilot')").run();
  const a2 = funnel(db, { campaignId: cid, variant: 'A' }), b2 = funnel(db, { campaignId: cid, variant: 'B' });
  assert.equal(a2.mrr, 2000); assert.equal(a2.won, 1); assert.equal(b2.mrr, 0); assert.equal(b2.pilots, 1);
  assert.match(funnelTiles(a2, { tracking: false }), /Revenue \(MRR\)[\s\S]*2,000 RSD/);
});
