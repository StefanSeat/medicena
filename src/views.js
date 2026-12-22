import { escapeHtml as h } from './templates.js';

export const fmtPct = (v) => (v == null ? '-' : `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0)}%`);
export const fmtNum = (n) => new Intl.NumberFormat('en-US').format(n || 0);
export const fmtRsd = (n) => `${fmtNum(n)} RSD`;

export function fmtDate(iso, tz) {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function fmtRelative(iso) {
  if (!iso) return '-';
  const s = (new Date(iso) - Date.now()) / 1000;
  const a = Math.abs(s);
  const [v, u] = a < 3600 ? [Math.round(a / 60), 'min'] : a < 86400 ? [Math.round(a / 3600), 'h'] : [Math.round(a / 86400), 'd'];
  return s >= 0 ? `in ${v} ${u}` : `${v} ${u} ago`;
}

const BADGE = {
  active: 'info', draft: 'muted', paused: 'warn', archived: 'muted', completed: 'muted',
  replied: 'good', bounced: 'bad', unsubscribed: 'warn', stopped: 'muted', error: 'bad', do_not_contact: 'warn',
  interested: 'good', meeting: 'good', not_now: 'warn', not_interested: 'muted', wrong_person: 'muted',
  sent: 'muted', open: 'info', click: 'info', reply: 'good', auto_reply: 'muted', bounce: 'bad', unsubscribe: 'warn',
};
export const badge = (s) => (s ? `<span class="badge ${BADGE[s] || 'muted'}">${h(String(s).replace(/_/g, ' '))}</span>` : '');

export const OUTCOMES = [
  ['', 'No outcome yet'], ['interested', 'Interested'], ['meeting', 'Meeting booked'],
  ['not_now', 'Not now'], ['not_interested', 'Not interested'], ['wrong_person', 'Wrong person'],
];

export function outcomeSelect(enrollmentId, current, back) {
  return `<form method="post" action="/enrollments/${enrollmentId}/outcome" class="inline">
    <input type="hidden" name="back" value="${h(back)}">
    <select name="outcome" onchange="this.form.submit()">
      ${OUTCOMES.map(([v, l]) => `<option value="${v}"${(current || '') === v ? ' selected' : ''}>${l}</option>`).join('')}
    </select></form>`;
}

export function statTile(label, value, sub = '', { hero = false } = {}) {
  return `<div class="tile${hero ? ' hero' : ''}"><div class="tile-label">${h(label)}</div>
    <div class="tile-value">${value}</div>${sub ? `<div class="tile-sub">${sub}</div>` : ''}</div>`;
}

export function funnelTiles(f, { tracking = true } = {}) {
  return `<div class="tiles">
    ${statTile('Reply rate', fmtPct(f.replyRate), `${fmtNum(f.replied)} of ${fmtNum(f.contacted)} people contacted`, { hero: true })}
    ${statTile('Emails sent', fmtNum(f.sent), `${fmtNum(f.contacted)} people`)}
    ${tracking ? statTile('Open rate', fmtPct(f.openRate), `${fmtNum(f.opened)} opened`) : ''}
    ${tracking ? statTile('Click rate', fmtPct(f.clickRate), `${fmtNum(f.clicked)} clicked`) : ''}
    ${statTile('Positive replies', fmtNum(f.positive), `${fmtPct(f.positiveRate)} of contacted`)}
    ${statTile('Meetings booked', fmtNum(f.meetings))}
    ${statTile('Revenue (MRR)', fmtRsd(f.mrr), `${fmtNum(f.won)} paying · ${fmtNum(f.pilots)} on pilot${f.pipeline ? ` (+${fmtRsd(f.pipeline)}/mo after pilot)` : ''} · ${fmtRsd(f.mrr * 12)}/yr`)}
    ${statTile('Bounce rate', fmtPct(f.bounceRate), `${fmtNum(f.bounced)} bounced${f.bounceRate > 0.03 ? ' · <b>above 3%, check your list</b>' : ''}`)}
  </div>`;
}

/** A/B test table: one row per version plus the total. rows: [{label, subject, f}] */
export function abSummary(rows, { minPerVersion = 50 } = {}) {
  const versions = rows.filter((r) => r.label !== 'Total');
  const ready = versions.length === 2 && versions.every((r) => r.f.contacted >= minPerVersion);
  const best = ready ? versions.reduce((a, b) => ((b.f.replyRate ?? 0) > (a.f.replyRate ?? 0) ? b : a)).label : null;
  const tie = ready && versions[0].f.replyRate === versions[1].f.replyRate;
  return `<table><tr><th>Version</th><th>Subject</th><th class="num">Sent</th><th class="num">Replies</th><th class="num">Reply rate</th><th class="num">Positive</th><th class="num">Meetings</th><th class="num">Clients</th><th class="num">MRR</th><th class="num">Bounce rate</th></tr>
    ${rows.map(({ label, subject, f }) => `<tr${label === 'Total' ? ' style="font-weight:600;border-top:2px solid var(--line, #ddd)"' : ''}>
      <td>${h(label)}${label === best && !tie ? ' <span class="badge good">leading</span>' : ''}</td><td class="small">${h(subject || '')}</td>
      <td class="num">${fmtNum(f.sent)}</td><td class="num">${fmtNum(f.replied)}</td><td class="num"><b>${fmtPct(f.replyRate)}</b></td>
      <td class="num">${fmtNum(f.positive)}</td><td class="num">${fmtNum(f.meetings)}</td><td class="num">${fmtNum(f.won)}${f.pilots ? ` <span class="muted">+${fmtNum(f.pilots)} pilot</span>` : ''}</td><td class="num">${fmtRsd(f.mrr)}</td><td class="num">${fmtPct(f.bounceRate)}</td></tr>`).join('')}
  </table>
  <p class="small muted">${ready ? 'Both versions have at least ' + minPerVersion + ' people contacted.' : 'Wait for at least ' + minPerVersion + ' people per version before picking a winner.'} Reply rate = people who replied / people contacted. MRR = monthly fees of paying clients; pilots count once they pay.</p>`;
}

/** Single-series bar chart of emails sent per day; tooltip also shows replies. */
export function dailyChart(rows) {
  const W = 720, H = 180, padL = 32, padB = 24, padT = 12;
  const max = Math.max(4, ...rows.map((r) => r.sent));
  const niceMax = Math.ceil(max / 4) * 4;
  const plotW = W - padL - 8, plotH = H - padB - padT;
  const slot = plotW / rows.length;
  const barW = Math.max(4, Math.min(28, slot - 6));
  const y = (v) => padT + plotH - (v / niceMax) * plotH;
  const ticks = [0, niceMax / 2, niceMax];
  let svg = '';
  for (const t of ticks) {
    svg += `<line x1="${padL}" x2="${W - 8}" y1="${y(t)}" y2="${y(t)}" class="grid"/>`;
    svg += `<text x="${padL - 6}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}</text>`;
  }
  rows.forEach((r, i) => {
    const x = padL + i * slot + (slot - barW) / 2;
    const top = y(r.sent);
    const bh = Math.max(0, padT + plotH - top);
    const label = `${r.day}: ${r.sent} sent, ${r.replies} ${r.replies === 1 ? 'reply' : 'replies'}`;
    // Rounded top, square base.
    const rad = Math.min(4, bh, barW / 2);
    const path = bh > 0 ? `M${x},${padT + plotH} V${top + rad} Q${x},${top} ${x + rad},${top} H${x + barW - rad} Q${x + barW},${top} ${x + barW},${top + rad} V${padT + plotH} Z` : '';
    svg += `<g class="bar" data-tip="${h(label)}"><rect x="${padL + i * slot}" y="${padT}" width="${slot}" height="${plotH}" class="hit"/>${path ? `<path d="${path}"/>` : ''}</g>`;
    if (i % 2 === rows.length % 2 || rows.length <= 7) {
      svg += `<text x="${x + barW / 2}" y="${H - 6}" class="tick" text-anchor="middle">${h(r.day.slice(5).replace('-', '/'))}</text>`;
    }
  });
  const table = `<table class="sr-only"><tr><th>Day</th><th>Sent</th><th>Replies</th></tr>${rows.map((r) => `<tr><td>${r.day}</td><td>${r.sent}</td><td>${r.replies}</td></tr>`).join('')}</table>`;
  return `<figure class="chart viz-root"><figcaption>Emails sent per day, last ${rows.length} days</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Emails sent per day">${svg}</svg>
    <div class="tip" hidden></div>${table}
    <details class="tableview"><summary>Show as table</summary>${table.replace(' class="sr-only"', '')}</details></figure>`;
}

const CSS = `
:root{--bg:#f6f9fa;--surface:#fff;--text:#0f172a;--text2:#5b6779;--line:#e3e8ee;--accent:#0f8b7d;--accent-2:#0b80c3;--soft:#e8f6f2;--good:#12a86b;--warn:#b7791f;--bad:#e5484d;--series-1:#0f8b7d;
  --glow:radial-gradient(900px 420px at 0% 0%,#e3f6ef 0%,transparent 60%),radial-gradient(800px 420px at 100% 10%,#e7f1fb 0%,transparent 60%)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0b1220;--surface:#111a2b;--text:#e8eef6;--text2:#97a3b6;--line:#223047;--accent:#2cc5ab;--accent-2:#4fb3ee;--soft:#12302c;--good:#34d399;--warn:#f0b54a;--bad:#f87171;--series-1:#2cc5ab;
  --glow:radial-gradient(900px 420px at 0% 0%,#0f2a26 0%,transparent 60%),radial-gradient(800px 420px at 100% 10%,#0f2236 0%,transparent 60%)}}
:root[data-theme=dark]{--bg:#0b1220;--surface:#111a2b;--text:#e8eef6;--text2:#97a3b6;--line:#223047;--accent:#2cc5ab;--accent-2:#4fb3ee;--soft:#12302c;--good:#34d399;--warn:#f0b54a;--bad:#f87171;--series-1:#2cc5ab;
  --glow:radial-gradient(900px 420px at 0% 0%,#0f2a26 0%,transparent 60%),radial-gradient(800px 420px at 100% 10%,#0f2236 0%,transparent 60%)}
*{box-sizing:border-box;min-width:0}
body{margin:0;font:15px/1.55 "Plus Jakarta Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--glow),var(--bg);background-repeat:no-repeat;color:var(--text);overflow-x:clip}
a{color:var(--accent);text-decoration:none;font-weight:500}a:hover{text-decoration:underline}
header{display:flex;align-items:center;gap:28px;padding:14px max(24px,calc((100vw - 1180px)/2));background:var(--surface);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
header .brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:19px;color:var(--text);letter-spacing:-.01em}
header nav{display:flex;gap:4px;flex-wrap:wrap;margin-left:auto}
header nav a{padding:7px 14px;border-radius:99px;color:var(--text);font-weight:500}header nav a:hover{text-decoration:none;background:var(--soft)}
header nav a.on{background:var(--soft);color:var(--accent);font-weight:600}
header .mode{font-size:12px}
main{max-width:1180px;margin:0 auto;padding:32px 24px 56px}
h1{font-size:34px;line-height:1.1;letter-spacing:-.025em;font-weight:700;margin:0 0 18px}h2{font-size:19px;letter-spacing:-.01em;margin:34px 0 12px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin-bottom:16px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
.tiles{display:grid;grid-template-columns:1.3fr repeat(3,minmax(0,1fr));gap:14px;margin-bottom:18px}
@media (max-width:760px){.tiles{grid-template-columns:1fr 1fr}.tile.hero{grid-column:span 2;grid-row:auto}}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 18px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
.tile.hero{grid-row:span 2;display:flex;flex-direction:column;justify-content:center;background:linear-gradient(135deg,var(--soft),var(--surface) 70%)}
.tile-label{color:var(--text2);font-size:13px;font-weight:500}
.tile-value{font-size:28px;font-weight:700;letter-spacing:-.02em;margin-top:2px}.tile.hero .tile-value{font-size:60px;line-height:1.05;color:var(--accent)}
.tile-sub{color:var(--text2);font-size:12.5px;margin-top:2px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
th{font-size:12.5px;color:var(--text2);font-weight:600}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--surface)}
.badge.good{color:var(--good);border-color:color-mix(in srgb,var(--good) 35%,transparent)}.badge.warn{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 35%,transparent)}
.badge.bad{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,transparent)}.badge.info{color:var(--accent-2);border-color:color-mix(in srgb,var(--accent-2) 35%,transparent)}.badge.muted{color:var(--text2)}
form.inline{display:inline}input,select,textarea,button{font:inherit;color:inherit}
input[type=text],input[type=email],input[type=number],input[type=search],select,textarea{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:9px 12px}
input:focus,select:focus,textarea:focus{outline:2px solid color-mix(in srgb,var(--accent) 40%,transparent);border-color:var(--accent)}
textarea{width:100%;min-height:140px;font-family:ui-monospace,Menlo,monospace;font-size:13px}
button,.btn{background:var(--accent);color:#fff;border:0;border-radius:12px;padding:9px 18px;cursor:pointer;display:inline-block;font-weight:600}
button:hover,.btn:hover{filter:brightness(1.06);text-decoration:none}
button.secondary,.btn.secondary{background:var(--surface);color:var(--text);border:1px solid var(--line);font-weight:500}button.danger{background:var(--bad)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1}
label{display:block;font-size:12.5px;color:var(--text2);margin:10px 0 4px;font-weight:500}
.muted{color:var(--text2)}.small{font-size:12.5px}
.flash{padding:12px 16px;border-radius:12px;background:var(--soft);border:1px solid color-mix(in srgb,var(--accent) 30%,transparent);margin-bottom:16px}
.snippet{white-space:pre-wrap;font-family:inherit;color:var(--text);background:var(--bg);border-radius:12px;padding:10px 12px;margin-top:6px;font-size:13.5px}
.preview{border:1px solid var(--line);border-radius:12px;padding:16px;background:#fff;color:#222}
.chart{margin:0;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 18px;position:relative;box-shadow:0 1px 2px rgba(15,23,42,.04)}
.chart figcaption{font-size:13px;color:var(--text2);margin-bottom:6px;font-weight:500}.chart svg{width:100%;height:auto;display:block}
.chart .grid{stroke:var(--line);stroke-width:1}.chart .tick{fill:var(--text2);font-size:11px}
.chart .bar path{fill:var(--series-1)}.chart .bar .hit{fill:transparent}.chart .bar:hover path{opacity:.8}
.chart .tip{position:absolute;pointer-events:none;background:var(--text);color:var(--surface);font-size:12px;padding:5px 9px;border-radius:8px;white-space:nowrap}
.tableview{margin-top:8px;font-size:12px;color:var(--text2)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.step{border-left:3px solid var(--accent)}
.timeline li{margin-bottom:6px}.kbd{font-family:ui-monospace,monospace;background:var(--soft);padding:1px 6px;border-radius:6px;font-size:12px}
@media (max-width:700px){header{flex-wrap:wrap;gap:8px;padding:10px 14px}header nav{margin-left:0}main{padding:18px 14px}h1{font-size:28px}.card{overflow-x:auto}table{font-size:13px}}
`;

const TIP_JS = `
document.querySelectorAll('.chart').forEach(fig=>{const tip=fig.querySelector('.tip');
fig.querySelectorAll('[data-tip]').forEach(g=>{g.addEventListener('mousemove',e=>{tip.hidden=false;tip.textContent=g.dataset.tip;
const r=fig.getBoundingClientRect();tip.style.left=Math.min(e.clientX-r.left+12,r.width-tip.offsetWidth-4)+'px';tip.style.top=(e.clientY-r.top-30)+'px'});
g.addEventListener('mouseleave',()=>tip.hidden=true)})});
document.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent);b.textContent='Kopirano'}catch{b.textContent='Označi i kopiraj ručno'}setTimeout(()=>b.textContent='Kopiraj',2000)}));
const f=document.querySelector('#csvfile');if(f)f.addEventListener('change',async()=>{document.querySelector('#csvtext').value=await f.files[0].text()});
`;

export const LOGO = `<svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M12 3h8v9h9v8h-9v9h-8v-9H3v-8h9z" stroke="#0f8b7d" stroke-width="2.2" stroke-linejoin="round"/><path d="M14.5 9.5h3v5h5v3h-5v5h-3v-5h-5v-3h5z" stroke="#3fbf8f" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

export function layout({ title, body, active = '', flash = '', dryRun = false }) {
  const nav = [['/', 'Dashboard'], ['/campaigns', 'Sequences'], ['/contacts', 'Contacts'], ['/replies', 'Replies'], ['/sop', 'SOP'], ['/settings', 'Settings']];
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(title)} · Medicena outreach</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>
<header><a href="/" class="brand" style="text-decoration:none">${LOGO}<span>Medicena <span style="font-weight:500;color:var(--text2)">outreach</span></span></a><nav>${nav.map(([href, l]) => `<a href="${href}" class="${active === href ? 'on' : ''}">${l}</a>`).join('')}</nav>
${dryRun ? '<span class="mode badge warn">dry run: nothing is really sent</span>' : '<span class="mode badge good">live sending</span>'}</header>
<main>${flash ? `<div class="flash">${h(flash)}</div>` : ''}${body}</main><script>${TIP_JS}</script></body></html>`;
}

export { h };
