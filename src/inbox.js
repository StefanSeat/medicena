// Polls the mailbox over IMAP and turns incoming mail into replies, auto-replies and bounces.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { getSetting, setSetting } from './db.js';
import { matchMessage, recordReply, recordBounce } from './engine.js';

const AUTO_SUBJECT = /out of (the )?office|automatic reply|auto(matic)?[- ]?reply|autoreply|abwesenheit|odsotnost|odsoten|vacation|away from|absence|on leave/i;
const BOUNCE_FROM = /mailer-daemon|postmaster|mail delivery (subsystem|system)/i;

/** Strip quoted history so the snippet shows only what they wrote. */
export function replySnippet(text, max = 400) {
  const lines = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (/^\s*>/.test(line)) break;
    if (/^On .+wrote:\s*$/i.test(line) || /^-{2,}\s*Original Message/i.test(line) || /^(From|Od|Von):\s/i.test(line)) break;
    lines.push(line);
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

export function isAutoReply(headers, subject) {
  const h = (k) => String(headers.get(k) ?? '').toLowerCase();
  const auto = h('auto-submitted');
  if (auto && auto !== 'no') return true;
  if (headers.has('x-autoreply') || headers.has('x-autorespond')) return true;
  if (/auto_reply|auto-reply/.test(h('precedence'))) return true;
  return AUTO_SUBJECT.test(subject || '');
}

/** Process one raw RFC822 message. Exported so it can be tested without a server. */
export async function processRaw(db, cfg, source) {
  const mail = await simpleParser(source);
  const fromEmail = (mail.from?.value?.[0]?.address || '').toLowerCase();
  if (!fromEmail || fromEmail === cfg.fromEmail.toLowerCase()) return { ignored: 'own message' };

  const ct = mail.headers.get('content-type');
  const isDsn = ct?.value === 'multipart/report' && /delivery-status/i.test(ct?.params?.['report-type'] || '');
  const isBounce = isDsn || BOUNCE_FROM.test(mail.from?.text || '');
  if (isBounce) {
    // Look for one of our Message-IDs (or a contact address) in the bounce body.
    const raw = source.toString('utf8');
    const ids = [...raw.matchAll(new RegExp(`<([a-f0-9]{24})@${cfg.messageIdDomain.replace(/\./g, '\\.')}>`, 'gi'))].map((m) => m[1]);
    let message = null;
    for (const t of ids) {
      message = db.prepare('SELECT * FROM messages WHERE token = ? AND is_test = 0').get(t);
      if (message) break;
    }
    if (!message) {
      const recip = raw.match(/Final-Recipient:\s*rfc822;\s*<?([^\s>]+@[^\s>]+)>?/i)?.[1];
      if (recip) {
        message = db.prepare(`SELECT * FROM messages WHERE to_email = ? COLLATE NOCASE AND sent_at IS NOT NULL AND is_test = 0
          ORDER BY sent_at DESC LIMIT 1`).get(recip);
      }
    }
    if (!message) return { ignored: 'bounce for unknown message' };
    const status = raw.match(/Diagnostic-Code:\s*(.+)/i)?.[1]?.trim() ?? mail.subject;
    recordBounce(db, { message, detail: status, at: (mail.date || new Date()).toISOString() });
    return { bounce: message.id };
  }

  const refs = mail.references ? (Array.isArray(mail.references) ? mail.references : [mail.references]) : [];
  const message = matchMessage(db, { inReplyTo: mail.inReplyTo, references: refs, fromEmail });
  if (!message) return { ignored: 'not a reply to a tracked email' };

  const isAuto = isAutoReply(mail.headers, mail.subject);
  const inserted = recordReply(db, {
    message, fromEmail, subject: mail.subject || '',
    snippet: replySnippet(mail.text),
    imapMessageId: mail.messageId || `${fromEmail}-${mail.date?.toISOString()}`,
    receivedAt: (mail.date || new Date()).toISOString(),
    isAuto,
  });
  return inserted ? { [isAuto ? 'autoReply' : 'reply']: message.id } : { ignored: 'already recorded' };
}

export async function pollInbox(db, cfg) {
  if (!cfg.imap.host || !cfg.imap.user) return { skipped: 'IMAP not configured' };
  const client = new ImapFlow({
    host: cfg.imap.host, port: cfg.imap.port, secure: cfg.imap.secure,
    auth: { user: cfg.imap.user, pass: cfg.imap.pass }, logger: false,
  });
  const summary = { checked: 0, replies: 0, autoReplies: 0, bounces: 0 };
  await client.connect();
  try {
    const lock = await client.getMailboxLock(cfg.imap.mailbox);
    try {
      const validity = String(client.mailbox.uidValidity);
      let lastUid = Number(getSetting(db, 'imap_last_uid', '0'));
      if (getSetting(db, 'imap_uid_validity', '') !== validity) lastUid = 0;

      let uids;
      if (lastUid === 0) {
        // First run: look back 14 days.
        uids = await client.search({ since: new Date(Date.now() - 14 * 86400000) }, { uid: true });
      } else {
        uids = await client.search({ uid: `${lastUid + 1}:*` }, { uid: true });
      }
      uids = (uids || []).filter((u) => u > lastUid).sort((a, b) => a - b);

      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (msg?.source) {
          summary.checked++;
          try {
            const r = await processRaw(db, cfg, msg.source);
            if (r.reply) summary.replies++;
            if (r.autoReply) summary.autoReplies++;
            if (r.bounce) summary.bounces++;
          } catch (err) {
            console.error(`[inbox] could not process uid ${uid}:`, err.message);
          }
        }
        lastUid = uid;
        setSetting(db, 'imap_last_uid', lastUid);
      }
      setSetting(db, 'imap_uid_validity', validity);
      setSetting(db, 'imap_last_poll', new Date().toISOString());
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return summary;
}

export function startInboxPoller(db, cfg) {
  if (!cfg.imap.host) {
    console.log('[inbox] IMAP_HOST not set: reply and bounce detection is off.');
    return () => {};
  }
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      const r = await pollInbox(db, cfg);
      if (r.replies || r.bounces || r.autoReplies) console.log('[inbox]', r);
    } catch (err) {
      console.error('[inbox] poll failed:', err.message);
      setSetting(db, 'imap_last_error', `${new Date().toISOString()} ${err.message}`);
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(run, cfg.imap.pollSeconds * 1000);
  run();
  return () => clearInterval(timer);
}
