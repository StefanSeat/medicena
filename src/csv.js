/** Minimal RFC4180 CSV parser (quotes, escaped quotes, newlines in quotes, ; or , or tab). */
export function parseCsv(text) {
  text = String(text).replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

const ALIASES = {
  email: ['email', 'e_mail', 'email_address', 'work_email', 'mail'],
  first_name: ['first_name', 'firstname', 'first', 'given_name', 'name'],
  last_name: ['last_name', 'lastname', 'last', 'surname', 'family_name'],
  company: ['company', 'company_name', 'organization', 'organisation', 'account', 'clinic', 'practice'],
  title: ['title', 'job_title', 'position', 'role'],
  phone: ['phone', 'phone_number', 'mobile', 'telephone', 'work_phone'],
  linkedin: ['linkedin', 'linkedin_url', 'person_linkedin_url'],
  tags: ['tags', 'tag', 'labels'],
};

const norm = (h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Map CSV rows (with header) to contact objects. Unknown columns go to `custom`. */
export function rowsToContacts(rows) {
  if (rows.length < 2) return { contacts: [], skipped: 0 };
  const headers = rows[0].map(norm);
  const map = headers.map((h) => Object.entries(ALIASES).find(([, al]) => al.includes(h))?.[0] ?? null);
  // Avoid "name" grabbing first_name when a real first_name column exists.
  if (map.filter((x) => x === 'first_name').length > 1) map[headers.indexOf('name')] = null;

  const contacts = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const c = { custom: {} };
    r.forEach((v, i) => {
      v = (v ?? '').trim();
      if (map[i]) { if (!c[map[i]]) c[map[i]] = v; } else if (headers[i] && v) c.custom[headers[i]] = v;
    });
    c.email = (c.email || '').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) { skipped++; continue; }
    if (c.first_name && !c.last_name && map.includes('first_name') && headers[map.indexOf('first_name')] === 'name' && c.first_name.includes(' ')) {
      const [f, ...rest] = c.first_name.split(/\s+/);
      c.first_name = f; c.last_name = rest.join(' ');
    }
    contacts.push(c);
  }
  return { contacts, skipped };
}
