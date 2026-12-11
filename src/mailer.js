import nodemailer from 'nodemailer';

let transport = null;

export function getTransport(cfg) {
  if (transport) return transport;
  if (cfg.dryRun || !cfg.smtp.host) {
    // Builds the full message but sends nothing. Lets you test sequences safely.
    transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
    transport.isDryRun = true;
  } else {
    transport = nodemailer.createTransport({
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      secure: cfg.smtp.secure,
      auth: { user: cfg.smtp.user, pass: cfg.smtp.pass },
    });
    transport.isDryRun = false;
  }
  return transport;
}

export function resetTransport() { transport = null; }

/**
 * Send one email. `token` becomes the Message-ID local part, which is how replies
 * and bounces are matched back to the exact message.
 */
export async function sendEmail(cfg, { to, subject, text, html, token, inReplyTo, references, unsubscribeUrl }) {
  const t = getTransport(cfg);
  const messageId = `<${token}@${cfg.messageIdDomain}>`;
  const headers = {};
  if (unsubscribeUrl) {
    headers['List-Unsubscribe'] = `<${unsubscribeUrl}>, <mailto:${cfg.fromEmail}?subject=unsubscribe>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  const info = await t.sendMail({
    from: cfg.fromName ? { name: cfg.fromName, address: cfg.fromEmail } : cfg.fromEmail,
    to, subject, text, html, messageId, headers,
    ...(inReplyTo ? { inReplyTo, references } : {}),
  });
  if (t.isDryRun) console.log(`[dry-run] would send "${subject}" to ${to}`);
  return { messageId, dryRun: t.isDryRun, info };
}

export async function verifySmtp(cfg) {
  const t = getTransport(cfg);
  if (t.isDryRun) return 'Dry-run mode: nothing is sent. Set DRY_RUN=false and SMTP_* to send for real.';
  await t.verify();
  return `Connected to ${cfg.smtp.host}:${cfg.smtp.port} as ${cfg.smtp.user}`;
}
