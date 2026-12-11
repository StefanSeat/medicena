// Sequence logic: enrolling, sending the next step, and recording what happens to each email.
import { nowIso, getSetting, tx } from './db.js';
import { buildEmail, newToken, isLikelyBot } from './templates.js';
import { sendEmail } from './mailer.js';

const DAY_MS = 86400000;

export function dayInTz(date, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function getSteps(db, campaignId) {
  return db.prepare('SELECT * FROM steps WHERE campaign_id = ? ORDER BY position, id').all(campaignId);
}

/** Enroll contacts into a campaign. Skips contacts already in it or not active. */
export function enrollContacts(db, campaignId, contactIds) {
  const steps = getSteps(db, campaignId);
  const firstDelay = steps.length ? steps[0].delay_days : 0;
  const ins = db.prepare(`INSERT OR IGNORE INTO enrollments (campaign_id, contact_id, current_step, next_send_at, status, enrolled_at)
    SELECT ?, id, 0, ?, 'active', ? FROM contacts WHERE id = ? AND status = 'active'`);
  let added = 0;
  tx(db, () => {
    for (const id of contactIds) {
      const at = new Date(Date.now() + firstDelay * DAY_MS).toISOString();
      added += ins.run(campaignId, at, nowIso(), id).changes;
    }
  });
  return added;
}

/** Stop every running sequence for a contact (on reply, bounce, unsubscribe). */
export function stopContact(db, contactId, status) {
  db.prepare(`UPDATE enrollments SET status = ?, next_send_at = NULL WHERE contact_id = ? AND status = 'active'`)
    .run(status, contactId);
}

export function addEvent(db, { messageId = null, contactId = null, type, detail = null, ip = null, userAgent = null, isBot = 0, at = nowIso() }) {
  db.prepare('INSERT INTO events (message_id, contact_id, type, detail, ip, user_agent, is_bot, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(messageId, contactId, type, detail, ip, userAgent, isBot ? 1 : 0, at);
}

/** Pick the next due enrollment of an active campaign, or null. */
export function nextDue(db, now = new Date()) {
  return db.prepare(`SELECT e.* FROM enrollments e JOIN campaigns c ON c.id = e.campaign_id
    WHERE c.status = 'active' AND e.status = 'active' AND e.next_send_at <= ?
    ORDER BY e.next_send_at, e.id LIMIT 1`).get(now.toISOString()) ?? null;
}

/** Version B of a step: its own subject and body where set, else version A's. */
export function variantB(step) {
  return { ...step, subject: step.subject_b?.trim() ? step.subject_b : step.subject, body: step.body_b?.trim() ? step.body_b : step.body };
}

/** Send the current step of one enrollment and advance it. */
export async function sendStep(db, cfg, enrollment) {
  const e = enrollment;
  const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(e.campaign_id);
  const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(e.contact_id);
  const steps = getSteps(db, e.campaign_id);
  const step = steps[e.current_step];

  if (!step) {
    db.prepare(`UPDATE enrollments SET status = 'completed', next_send_at = NULL WHERE id = ?`).run(e.id);
    return { skipped: 'no more steps' };
  }
  if (!contact || contact.status !== 'active') {
    const st = contact?.status === 'bounced' ? 'bounced' : contact?.status === 'unsubscribed' ? 'unsubscribed' : 'stopped';
    db.prepare('UPDATE enrollments SET status = ?, next_send_at = NULL WHERE id = ?').run(st, e.id);
    return { skipped: `contact ${contact?.status ?? 'missing'}` };
  }

  // Earlier emails of this sequence, for threading follow-ups.
  const prior = db.prepare(`SELECT subject, message_id FROM messages
    WHERE enrollment_id = ? AND sent_at IS NOT NULL AND message_id IS NOT NULL ORDER BY sent_at`).all(e.id);
  const token = newToken();
  // A/B subject test: alternate by enrollment so each version gets half of the contacts.
  const variant = step.subject_b?.trim() || step.body_b?.trim() ? (e.id % 2 ? 'A' : 'B') : null;
  const email = buildEmail({
    step: variant === 'B' ? variantB(step) : step, contact, token, cfg,
    signature: getSetting(db, 'signature', ''),
    threadSubject: prior[0]?.subject ?? null,
    trackOpens: !!campaign.track_opens,
    trackClicks: !!campaign.track_clicks,
    includeUnsubscribe: getSetting(db, 'unsubscribe_line', '1') === '1',
  });

  const msgId = db.prepare(`INSERT INTO messages (token, enrollment_id, campaign_id, step_id, contact_id, to_email, subject, variant)
    VALUES (?,?,?,?,?,?,?,?)`).run(token, e.id, e.campaign_id, step.id, contact.id, contact.email, email.subject, variant).lastInsertRowid;

  try {
    const threaded = email.isThreaded && prior.length;
    const { messageId } = await sendEmail(cfg, {
      to: contact.first_name ? { name: `${contact.first_name} ${contact.last_name || ''}`.trim(), address: contact.email } : contact.email,
      subject: email.subject, text: email.text, html: email.html, token,
      inReplyTo: threaded ? prior.at(-1).message_id : undefined,
      references: threaded ? prior.map((p) => p.message_id).join(' ') : undefined,
      unsubscribeUrl: `${cfg.publicUrl}/u/${token}`,
    });
    const now = new Date();
    const next = steps[e.current_step + 1];
    tx(db, () => {
      db.prepare('UPDATE messages SET message_id = ?, sent_at = ?, sent_day = ? WHERE id = ?')
        .run(messageId, now.toISOString(), dayInTz(now, cfg.timezone), msgId);
      if (next) {
        db.prepare('UPDATE enrollments SET current_step = ?, next_send_at = ?, error = NULL WHERE id = ?')
          .run(e.current_step + 1, new Date(now.getTime() + next.delay_days * DAY_MS).toISOString(), e.id);
      } else {
        db.prepare(`UPDATE enrollments SET current_step = ?, next_send_at = NULL, status = 'completed', error = NULL WHERE id = ?`)
          .run(e.current_step + 1, e.id);
      }
      addEvent(db, { messageId: msgId, contactId: contact.id, type: 'sent', detail: `Step ${e.current_step + 1}: ${email.subject}` });
    });
    return { sent: true, messageId: msgId };
  } catch (err) {
    db.prepare('UPDATE messages SET error = ? WHERE id = ?').run(String(err.message || err), msgId);
    db.prepare(`UPDATE enrollments SET status = 'error', error = ? WHERE id = ?`).run(String(err.message || err), e.id);
    return { error: String(err.message || err) };
  }
}

/** Open pixel / click redirect hit. */
export function recordEngagement(db, { token, type, url = null, ip = null, userAgent = null }) {
  const m = db.prepare('SELECT * FROM messages WHERE token = ?').get(token);
  if (!m || m.is_test) return m;
  const bot = isLikelyBot({ type, userAgent, sentAt: m.sent_at });
  const at = nowIso();
  tx(db, () => {
    addEvent(db, { messageId: m.id, contactId: m.contact_id, type, detail: url, ip, userAgent, isBot: bot, at });
    if (bot) return;
    if (type === 'open') {
      db.prepare('UPDATE messages SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?) WHERE id = ?').run(at, m.id);
    } else if (type === 'click') {
      // A click proves an open even when images were blocked.
      db.prepare(`UPDATE messages SET click_count = click_count + 1, first_clicked_at = COALESCE(first_clicked_at, ?),
        first_opened_at = COALESCE(first_opened_at, ?) WHERE id = ?`).run(at, at, m.id);
    }
  });
  return m;
}

export function unsubscribe(db, token) {
  const m = db.prepare('SELECT * FROM messages WHERE token = ?').get(token);
  if (!m?.contact_id) return null;
  tx(db, () => {
    db.prepare(`UPDATE contacts SET status = 'unsubscribed' WHERE id = ?`).run(m.contact_id);
    stopContact(db, m.contact_id, 'unsubscribed');
    addEvent(db, { messageId: m.id, contactId: m.contact_id, type: 'unsubscribe' });
  });
  return m;
}

/** Find which sent message an incoming email belongs to (by headers, then by sender). */
export function matchMessage(db, { inReplyTo, references = [], fromEmail }) {
  // In-Reply-To first, then References newest to oldest.
  const ids = [inReplyTo, ...[...references].reverse()].filter(Boolean);
  for (const id of ids) {
    const m = db.prepare('SELECT * FROM messages WHERE message_id = ? AND is_test = 0').get(id.trim());
    if (m) return m;
  }
  if (fromEmail) {
    return db.prepare(`SELECT m.* FROM messages m JOIN contacts c ON c.id = m.contact_id
      WHERE c.email = ? AND m.sent_at IS NOT NULL AND m.is_test = 0 ORDER BY m.sent_at DESC LIMIT 1`).get(fromEmail) ?? null;
  }
  return null;
}

export function recordReply(db, { message, fromEmail, subject, snippet, imapMessageId, receivedAt = nowIso(), isAuto = false }) {
  let inserted = false;
  tx(db, () => {
    const r = db.prepare(`INSERT OR IGNORE INTO replies (message_id, contact_id, campaign_id, enrollment_id, from_email, subject, snippet, is_auto, imap_message_id, received_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(message.id, message.contact_id, message.campaign_id, message.enrollment_id,
      fromEmail, subject, snippet, isAuto ? 1 : 0, imapMessageId, receivedAt);
    if (!r.changes) return;
    inserted = true;
    addEvent(db, { messageId: message.id, contactId: message.contact_id, type: isAuto ? 'auto_reply' : 'reply', detail: subject, at: receivedAt });
    if (isAuto) return; // out-of-office: keep the sequence running
    db.prepare('UPDATE messages SET replied_at = COALESCE(replied_at, ?) WHERE id = ?').run(receivedAt, message.id);
    if (message.enrollment_id) {
      db.prepare(`UPDATE enrollments SET status = 'replied', next_send_at = NULL WHERE id = ? AND status IN ('active','completed')`)
        .run(message.enrollment_id);
    }
    stopContact(db, message.contact_id, 'stopped'); // no other sequence keeps emailing someone who replied
  });
  return inserted;
}

export function recordBounce(db, { message, detail = null, at = nowIso() }) {
  if (message.bounced_at) return false;
  tx(db, () => {
    db.prepare('UPDATE messages SET bounced_at = ? WHERE id = ?').run(at, message.id);
    db.prepare(`UPDATE contacts SET status = 'bounced' WHERE id = ?`).run(message.contact_id);
    if (message.enrollment_id) db.prepare(`UPDATE enrollments SET status = 'bounced', next_send_at = NULL WHERE id = ?`).run(message.enrollment_id);
    stopContact(db, message.contact_id, 'bounced');
    addEvent(db, { messageId: message.id, contactId: message.contact_id, type: 'bounce', detail, at });
  });
  return true;
}
