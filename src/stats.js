import { dayInTz } from './engine.js';

const pct = (a, b) => (b > 0 ? a / b : null);

/** Funnel numbers for all campaigns or one, optionally since a date. */
export function funnel(db, { campaignId = null, since = null, variant = null } = {}) {
  const where = ['m.is_test = 0', 'm.sent_at IS NOT NULL'];
  const args = [];
  if (campaignId) { where.push('m.campaign_id = ?'); args.push(campaignId); }
  if (since) { where.push('m.sent_at >= ?'); args.push(since); }
  if (variant) { where.push('m.variant = ?'); args.push(variant); }
  const w = where.join(' AND ');

  const m = db.prepare(`SELECT COUNT(*) sent,
      SUM(m.first_opened_at IS NOT NULL) opened,
      SUM(m.first_clicked_at IS NOT NULL) clicked,
      SUM(m.bounced_at IS NOT NULL) bounced,
      COUNT(DISTINCT m.contact_id) contacted,
      COUNT(DISTINCT CASE WHEN m.replied_at IS NOT NULL THEN m.contact_id END) replied
    FROM messages m WHERE ${w}`).get(...args);

  const o = db.prepare(`SELECT
      SUM(e.outcome IN ('interested','meeting')) positive,
      SUM(e.outcome = 'meeting') meetings
    FROM enrollments e WHERE e.id IN (SELECT DISTINCT m.enrollment_id FROM messages m WHERE ${w})`).get(...args);

  const d = db.prepare(`SELECT
      SUM(d.status = 'won') won, SUM(CASE WHEN d.status = 'won' THEN d.mrr_rsd ELSE 0 END) mrr,
      SUM(d.status = 'pilot') pilots, SUM(CASE WHEN d.status = 'pilot' THEN d.mrr_rsd ELSE 0 END) pipeline
    FROM deals d WHERE d.contact_id IN (SELECT DISTINCT m.contact_id FROM messages m WHERE ${w})`).get(...args);

  const sent = m.sent || 0;
  const delivered = sent - (m.bounced || 0);
  return {
    sent, delivered,
    opened: m.opened || 0, clicked: m.clicked || 0, bounced: m.bounced || 0,
    contacted: m.contacted || 0, replied: m.replied || 0,
    positive: o.positive || 0, meetings: o.meetings || 0,
    won: d.won || 0, mrr: d.mrr || 0, pilots: d.pilots || 0, pipeline: d.pipeline || 0,
    openRate: pct(m.opened || 0, delivered),
    clickRate: pct(m.clicked || 0, delivered),
    bounceRate: pct(m.bounced || 0, sent),
    replyRate: pct(m.replied || 0, m.contacted || 0),
    positiveRate: pct(o.positive || 0, m.contacted || 0),
  };
}

export function stepStats(db, campaignId) {
  return db.prepare(`SELECT s.id, s.position, s.subject, s.delay_days,
      COUNT(m.id) sent,
      SUM(m.first_opened_at IS NOT NULL) opened,
      SUM(m.first_clicked_at IS NOT NULL) clicked,
      SUM(m.replied_at IS NOT NULL) replied,
      SUM(m.bounced_at IS NOT NULL) bounced
    FROM steps s LEFT JOIN messages m ON m.step_id = s.id AND m.sent_at IS NOT NULL AND m.is_test = 0
    WHERE s.campaign_id = ? GROUP BY s.id ORDER BY s.position, s.id`).all(campaignId);
}

/** Sends and replies per local day for the last N days. */
export function daily(db, cfg, days = 14) {
  const out = [];
  const byDay = new Map();
  for (let i = days - 1; i >= 0; i--) {
    const d = dayInTz(new Date(Date.now() - i * 86400000), cfg.timezone);
    const row = { day: d, sent: 0, replies: 0 };
    out.push(row);
    byDay.set(d, row);
  }
  for (const r of db.prepare('SELECT sent_day, COUNT(*) n FROM messages WHERE is_test = 0 AND sent_day >= ? GROUP BY sent_day').all(out[0].day)) {
    if (byDay.has(r.sent_day)) byDay.get(r.sent_day).sent = r.n;
  }
  const since = new Date(Date.now() - (days + 1) * 86400000).toISOString();
  for (const r of db.prepare('SELECT received_at FROM replies WHERE is_auto = 0 AND received_at >= ?').all(since)) {
    const d = dayInTz(new Date(r.received_at), cfg.timezone);
    if (byDay.has(d)) byDay.get(d).replies++;
  }
  return out;
}

/** Per-version numbers for a step with an A/B subject. */
export function variantStats(db, stepId) {
  return db.prepare(`SELECT variant, COUNT(*) sent,
      SUM(first_opened_at IS NOT NULL) opened,
      SUM(replied_at IS NOT NULL) replied
    FROM messages WHERE step_id = ? AND variant IS NOT NULL AND sent_at IS NOT NULL AND is_test = 0
    GROUP BY variant ORDER BY variant`).all(stepId);
}

/** True when any live sequence tracks opens or clicks; otherwise those numbers mean nothing and are hidden. */
export function trackingOn(db) {
  return !!db.prepare(`SELECT 1 FROM campaigns WHERE status != 'archived' AND (track_opens = 1 OR track_clicks = 1) LIMIT 1`).get();
}
