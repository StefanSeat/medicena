// Sends due sequence steps one at a time, inside the sending window, under the daily cap,
// with a random human-like gap between emails.
import { nextDue, sendStep, dayInTz } from './engine.js';

export function localParts(date, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: 'numeric', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { hour: Number(parts.hour), weekday };
}

export function inSendWindow(cfg, date = new Date()) {
  const { hour, weekday } = localParts(date, cfg.timezone);
  return cfg.sendDays.has(weekday) && hour >= cfg.windowStart && hour < cfg.windowEnd;
}

export function sentToday(db, cfg, date = new Date()) {
  return db.prepare('SELECT COUNT(*) n FROM messages WHERE sent_day = ? AND is_test = 0').get(dayInTz(date, cfg.timezone)).n;
}

export function schedulerStatus(db, cfg) {
  const now = new Date();
  const due = db.prepare(`SELECT COUNT(*) n FROM enrollments e JOIN campaigns c ON c.id = e.campaign_id
    WHERE c.status = 'active' AND e.status = 'active' AND e.next_send_at <= ?`).get(now.toISOString()).n;
  return { inWindow: inSendWindow(cfg, now), sentToday: sentToday(db, cfg, now), limit: cfg.dailyLimit, due };
}

export function startScheduler(db, cfg, { tickMs = 15000 } = {}) {
  let busy = false;
  let nextAllowedAt = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = new Date();
      if (Date.now() < nextAllowedAt || !inSendWindow(cfg, now)) return;
      if (sentToday(db, cfg, now) >= cfg.dailyLimit) return;
      const e = nextDue(db, now);
      if (!e) return;
      const r = await sendStep(db, cfg, e);
      if (r.sent || r.error) {
        const gap = cfg.minGapSeconds + Math.random() * Math.max(0, cfg.maxGapSeconds - cfg.minGapSeconds);
        nextAllowedAt = Date.now() + gap * 1000;
      }
      if (r.error) console.error(`[scheduler] send failed for enrollment ${e.id}: ${r.error}`);
    } catch (err) {
      console.error('[scheduler]', err);
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(tick, tickMs);
  tick();
  return () => clearInterval(timer);
}
