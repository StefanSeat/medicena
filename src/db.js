import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT DEFAULT '', last_name TEXT DEFAULT '',
  company TEXT DEFAULT '', title TEXT DEFAULT '', phone TEXT DEFAULT '', linkedin TEXT DEFAULT '',
  tags TEXT DEFAULT '',             -- comma separated, e.g. "clinics-ljubljana,q1"
  custom TEXT DEFAULT '{}',         -- extra CSV columns, usable as {{vars}}
  status TEXT NOT NULL DEFAULT 'active', -- active | bounced | unsubscribed | do_not_contact
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',  -- draft | active | paused | archived
  track_opens INTEGER NOT NULL DEFAULT 1,
  track_clicks INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  delay_days REAL NOT NULL DEFAULT 3,   -- days after the previous step (step 1: after enrolling)
  subject TEXT NOT NULL DEFAULT '',     -- empty on a follow-up = reply in the same thread
  body TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS enrollments (
  id INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  current_step INTEGER NOT NULL DEFAULT 0,  -- index of the next step to send
  next_send_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',    -- active | completed | replied | bounced | unsubscribed | stopped | error
  outcome TEXT,                             -- interested | meeting | not_now | not_interested | wrong_person
  error TEXT,
  enrolled_at TEXT NOT NULL,
  UNIQUE (campaign_id, contact_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
  campaign_id INTEGER, step_id INTEGER,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  to_email TEXT NOT NULL,
  subject TEXT, message_id TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT, sent_day TEXT, error TEXT,
  open_count INTEGER NOT NULL DEFAULT 0, first_opened_at TEXT,
  click_count INTEGER NOT NULL DEFAULT 0, first_clicked_at TEXT,
  replied_at TEXT, bounced_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_mid ON messages(message_id);
CREATE INDEX IF NOT EXISTS idx_messages_contact ON messages(contact_id);
CREATE INDEX IF NOT EXISTS idx_messages_campaign ON messages(campaign_id);
CREATE INDEX IF NOT EXISTS idx_messages_day ON messages(sent_day);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
  contact_id INTEGER,
  type TEXT NOT NULL,      -- sent | open | click | reply | auto_reply | bounce | unsubscribe
  detail TEXT, ip TEXT, user_agent TEXT,
  is_bot INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_contact ON events(contact_id);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);

CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL UNIQUE REFERENCES contacts(id) ON DELETE CASCADE,
  package TEXT,
  mrr_rsd INTEGER NOT NULL DEFAULT 0,       -- agreed monthly fee in RSD
  status TEXT NOT NULL DEFAULT 'pilot',     -- pilot (free trial, not paying yet) | won (paying) | lost
  started_at TEXT, note TEXT
);

CREATE TABLE IF NOT EXISTS replies (
  id INTEGER PRIMARY KEY,
  message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  campaign_id INTEGER, enrollment_id INTEGER,
  from_email TEXT, subject TEXT, snippet TEXT,
  is_auto INTEGER NOT NULL DEFAULT 0,
  imap_message_id TEXT UNIQUE,
  received_at TEXT NOT NULL
);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

function migrate(db) {
  const has = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
  if (!has('steps', 'subject_b')) db.exec(`ALTER TABLE steps ADD COLUMN subject_b TEXT NOT NULL DEFAULT ''`); // A/B test subject
  if (!has('steps', 'body_b')) db.exec(`ALTER TABLE steps ADD COLUMN body_b TEXT NOT NULL DEFAULT ''`); // A/B test body
  if (!has('messages', 'variant')) db.exec(`ALTER TABLE messages ADD COLUMN variant TEXT`); // 'A' | 'B' when the step has an A/B subject
}

export const nowIso = () => new Date().toISOString();

export function getSetting(db, key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
