// All configuration comes from environment variables (see .env.example).
const env = process.env;

const int = (v, d) => (v === undefined || v === '' ? d : Number.parseInt(v, 10));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

function parseDays(spec) {
  // "1-5" => Mon..Fri, "1,3,5" => Mon/Wed/Fri. 0 = Sunday, 6 = Saturday.
  const days = new Set();
  for (const part of String(spec).split(',')) {
    const [a, b] = part.split('-').map((x) => Number.parseInt(x.trim(), 10));
    if (Number.isNaN(a)) continue;
    for (let d = a; d <= (Number.isNaN(b) ? a : b); d++) days.add(d % 7);
  }
  return days;
}

const fromEmail = env.FROM_EMAIL || env.SMTP_USER || 'you@example.com';

export const config = {
  port: int(env.PORT, 3000),
  publicUrl: (env.PUBLIC_URL || `http://localhost:${int(env.PORT, 3000)}`).replace(/\/+$/, ''),
  dbPath: env.DB_PATH || './data/medicena.db',

  dashboardUser: env.DASHBOARD_USER || 'admin',
  dashboardPassword: env.DASHBOARD_PASSWORD || '',
  trackingSecret: env.TRACKING_SECRET || 'change-me-please',

  fromName: env.FROM_NAME || '',
  fromEmail,
  messageIdDomain: fromEmail.split('@')[1] || 'localhost',

  dryRun: bool(env.DRY_RUN, true),
  smtp: {
    host: env.SMTP_HOST || '',
    port: int(env.SMTP_PORT, 465),
    secure: bool(env.SMTP_SECURE, int(env.SMTP_PORT, 465) === 465),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
  },
  imap: {
    host: env.IMAP_HOST || '',
    port: int(env.IMAP_PORT, 993),
    secure: bool(env.IMAP_SECURE, true),
    user: env.IMAP_USER || env.SMTP_USER || '',
    pass: env.IMAP_PASS || env.SMTP_PASS || '',
    mailbox: env.IMAP_MAILBOX || 'INBOX',
    pollSeconds: int(env.INBOX_POLL_SECONDS, 120),
  },

  dailyLimit: int(env.DAILY_SEND_LIMIT, 40),
  windowStart: int(env.SEND_WINDOW_START, 8),
  windowEnd: int(env.SEND_WINDOW_END, 17),
  sendDays: parseDays(env.SEND_DAYS || '1-5'),
  timezone: env.TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
  minGapSeconds: int(env.MIN_GAP_SECONDS, 90),
  maxGapSeconds: int(env.MAX_GAP_SECONDS, 240),
  schedulerEnabled: bool(env.SCHEDULER_ENABLED, true),
};
