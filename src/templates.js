import crypto from 'node:crypto';

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const newToken = () => crypto.randomBytes(12).toString('hex');

export function signUrl(secret, token, url) {
  return crypto.createHmac('sha256', secret).update(`${token}|${url}`).digest('hex').slice(0, 20);
}

export function verifyUrl(secret, token, url, sig) {
  const expected = signUrl(secret, token, url);
  return typeof sig === 'string' && sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// Male first names that end in -a (Serbian), so they are not read as female.
const MALE_A = new Set(['nikola', 'luka', 'sasa', 'saša', 'sava', 'ilija', 'kosta', 'andrija', 'nemanja', 'mitja', 'toma', 'jovica', 'mica', 'mića', 'pera', 'djura', 'đura', 'bora', 'joca', 'aca', 'vanja']);

/** "Poštovani Marko" / "Poštovana Ana" for a named person, "Poštovani tim ustanove X" otherwise. */
export function greeting(contact) {
  const first = String(contact.first_name || '').trim();
  if (first) {
    const n = first.toLowerCase();
    const female = n.endsWith('a') && !MALE_A.has(n);
    return `${female ? 'Poštovana' : 'Poštovani'} ${first}`;
  }
  return contact.company ? `Poštovani tim ustanove ${contact.company}` : 'Poštovani';
}

/** Variables available to {{...}} placeholders for one contact. */
export function contactVars(contact, extra = {}) {
  let custom = {};
  try { custom = JSON.parse(contact.custom || '{}'); } catch { /* ignore */ }
  const vars = { ...custom };
  for (const k of ['email', 'first_name', 'last_name', 'company', 'title', 'phone', 'linkedin']) vars[k] = contact[k] ?? '';
  vars.full_name = [contact.first_name, contact.last_name].filter(Boolean).join(' ');
  // Clinic name as it reads after "za" (Poliklinika -> Polikliniku). Falls back to the plain name.
  if (!String(vars.company_za ?? '').trim()) vars.company_za = vars.company;
  // Greeting target: the person's name, or "tim klinike <name>" when there is no first name.
  vars.ime_ili_tim = String(contact.first_name || '').trim() || (contact.company ? `tim klinike ${contact.company}` : '');
  // Full greeting: "Poštovani Marko" / "Poštovana Ana" for a person, "Poštovani tim ustanove X" for a team.
  vars.pozdrav = greeting(contact);
  return { ...vars, ...extra };
}

const VAR_RE = /\{\{\s*([\w.]+)\s*(?:\|\s*([^}]*?))?\s*\}\}/g;

/** {{first_name}} or {{first_name|there}} (fallback after the pipe). */
export function renderVars(text, vars) {
  return String(text ?? '').replace(VAR_RE, (_, key, fallback) => {
    const v = vars[key.toLowerCase()];
    return v != null && String(v).trim() !== '' ? String(v) : (fallback ?? '');
  });
}

/** Placeholders that would render empty for this contact (no value and no fallback). */
export function missingVars(text, vars) {
  const missing = new Set();
  for (const [, key, fallback] of String(text ?? '').matchAll(VAR_RE)) {
    const v = vars[key.toLowerCase()];
    if ((v == null || String(v).trim() === '') && fallback === undefined) missing.add(key);
  }
  return [...missing];
}

// [link text](https://...) or a bare https://... URL
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>()"]+[^\s<>()".,!?;:'])/g;

/**
 * Turn a plain-text body into { text, html }. Links become tracked redirects
 * when trackClick is given; the open pixel and unsubscribe line are added to HTML.
 */
export function formatBody(body, { trackClick, pixelUrl, unsubscribeUrl } = {}) {
  let html = '';
  let text = '';
  let last = 0;
  for (const m of body.matchAll(LINK_RE)) {
    const before = body.slice(last, m.index);
    html += escapeHtml(before);
    text += before;
    const label = m[1] ?? m[3];
    const url = m[2] ?? m[3];
    const href = trackClick ? trackClick(url) : url;
    html += `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    text += m[1] ? `${m[1]} (${url})` : url;
    last = m.index + m[0].length;
  }
  html += escapeHtml(body.slice(last));
  text += body.slice(last);

  html = html.replace(/\r?\n/g, '<br>\n');
  if (unsubscribeUrl) {
    html += `<br>\n<br>\n<span style="font-size:11px;color:#8a8a8a">Ako niste prava osoba ili Vas ovo ne zanima, <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8a8a8a">javite mi</a> i neću Vam više pisati.</span>`;
    text += `\n\n--\nNe zanima Vas? Odgovorite "ne, hvala" ili otvorite ${unsubscribeUrl}`;
  }
  if (pixelUrl) {
    html += `<img src="${escapeHtml(pixelUrl)}" width="1" height="1" alt="" style="width:1px;height:1px;border:0">`;
  }
  html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${html}</div>`;
  return { text, html };
}

/** Build the outgoing email for one contact and step. */
export function buildEmail({ step, contact, token, cfg, signature = '', threadSubject = null, trackOpens = true, trackClicks = true, includeUnsubscribe = true }) {
  const vars = contactVars(contact, { sender_name: cfg.fromName, sender_email: cfg.fromEmail });
  const ownSubject = renderVars(step.subject, vars).trim();
  const subject = ownSubject || (threadSubject ? `Re: ${threadSubject.replace(/^re:\s*/i, '')}` : '(no subject)');
  let body = renderVars(step.body, vars).replace(/\s+$/, '');
  if (signature.trim()) body += `\n\n${renderVars(signature, vars)}`;

  const base = cfg.publicUrl;
  const { text, html } = formatBody(body, {
    trackClick: trackClicks ? (url) => `${base}/c/${token}?u=${encodeURIComponent(url)}&s=${signUrl(cfg.trackingSecret, token, url)}` : null,
    pixelUrl: trackOpens ? `${base}/o/${token}.gif` : null,
    unsubscribeUrl: includeUnsubscribe ? `${base}/u/${token}` : null,
  });
  return { subject, text, html, isThreaded: !ownSubject && !!threadSubject };
}

// Security scanners (Outlook Safe Links, Proofpoint, Mimecast...) and image prefetchers
// fire opens/clicks seconds after delivery. Those are flagged and left out of the rates.
const BOT_UA = /bot|crawler|spider|scanner|preview|proofpoint|barracuda|mimecast|safelinks|python|curl|wget|go-http|java\/|headless|phantom|okhttp|libwww|symantec|trendmicro|forcepoint|sophos/i;

export function isLikelyBot({ type, userAgent, sentAt, now = new Date() }) {
  if (!userAgent || BOT_UA.test(userAgent)) return true;
  if (!sentAt) return false;
  const seconds = (now - new Date(sentAt)) / 1000;
  return type === 'click' ? seconds < 60 : seconds < 10;
}
