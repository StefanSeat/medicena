import { escapeHtml as h } from './templates.js';

export const fmtPct = (v) => (v == null ? '-' : `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0)}%`);
export const fmtNum = (n) => new Intl.NumberFormat('en-US').format(n || 0);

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

export function funnelTiles(f) {
  return `<div class="tiles">
    ${statTile('Reply rate', fmtPct(f.replyRate), `${fmtNum(f.replied)} of ${fmtNum(f.contacted)} people contacted`, { hero: true })}
    ${statTile('Emails sent', fmtNum(f.sent), `${fmtNum(f.contacted)} people`)}
    ${statTile('Open rate', fmtPct(f.openRate), `${fmtNum(f.opened)} opened`)}
    ${statTile('Click rate', fmtPct(f.clickRate), `${fmtNum(f.clicked)} clicked`)}
    ${statTile('Positive replies', fmtNum(f.positive), `${fmtPct(f.positiveRate)} of contacted`)}
    ${statTile('Meetings booked', fmtNum(f.meetings))}
    ${statTile('Bounce rate', fmtPct(f.bounceRate), `${fmtNum(f.bounced)} bounced${f.bounceRate > 0.03 ? ' · <b>above 3%, check your list</b>' : ''}`)}
  </div>`;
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
:root{--bg:#f6f6f4;--surface:#fff;--text:#191919;--text2:#666;--line:#e4e4e0;--accent:#257de0;--good:#008a17;--warn:#b26b00;--bad:#d03b3c;--series-1:#257de0}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--surface:#191919;--text:#efefef;--text2:#9c9c9c;--line:#2e2e2e;--accent:#338ced;--good:#0aac23;--warn:#d28e05;--bad:#eb6263;--series-1:#338ced}}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--text)}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
header{display:flex;align-items:center;gap:24px;padding:12px 24px;background:var(--surface);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
header .brand{font-weight:700;letter-spacing:.02em}header nav{display:flex;gap:4px;flex-wrap:wrap}
header nav a{padding:6px 10px;border-radius:6px;color:var(--text2)}header nav a.on{background:var(--bg);color:var(--text);font-weight:600}
header .mode{margin-left:auto;font-size:12px}
main{max-width:1180px;margin:0 auto;padding:24px}
h1{font-size:22px;margin:0 0 16px}h2{font-size:16px;margin:28px 0 10px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
.tiles{display:grid;grid-template-columns:1.3fr repeat(3,1fr);gap:12px;margin-bottom:16px}@media (max-width:760px){.tiles{grid-template-columns:1fr 1fr}.tile.hero{grid-column:span 2;grid-row:auto}}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px}
.tile.hero{grid-row:span 2;display:flex;flex-direction:column;justify-content:center}.tile-label{color:var(--text2);font-size:12px}
.tile-value{font-size:26px;font-weight:600;margin-top:2px}.tile.hero .tile-value{font-size:56px;line-height:1.1}
.tile-sub{color:var(--text2);font-size:12px;margin-top:2px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--text2);font-weight:600}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.badge{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;border:1px solid currentColor}
.badge.good{color:var(--good)}.badge.warn{color:var(--warn)}.badge.bad{color:var(--bad)}.badge.info{color:var(--accent)}.badge.muted{color:var(--text2)}
form.inline{display:inline}input,select,textarea,button{font:inherit;color:inherit}
input[type=text],input[type=email],input[type=number],input[type=search],select,textarea{background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px 8px}
textarea{width:100%;min-height:140px;font-family:ui-monospace,Menlo,monospace;font-size:13px}
button,.btn{background:var(--accent);color:#fff;border:0;border-radius:6px;padding:7px 14px;cursor:pointer;display:inline-block}
button.secondary,.btn.secondary{background:transparent;color:var(--text);border:1px solid var(--line)}button.danger{background:var(--bad)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1}
label{display:block;font-size:12px;color:var(--text2);margin:10px 0 4px}
.muted{color:var(--text2)}.small{font-size:12px}.flash{padding:10px 14px;border-radius:8px;background:var(--surface);border:1px solid var(--accent);margin-bottom:16px}
.snippet{white-space:pre-wrap;color:var(--text);background:var(--bg);border-radius:6px;padding:8px 10px;margin-top:4px;font-size:13px}
.preview{border:1px solid var(--line);border-radius:8px;padding:16px;background:#fff;color:#222}
.chart{margin:0;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px;position:relative}
.chart figcaption{font-size:12px;color:var(--text2);margin-bottom:6px}.chart svg{width:100%;height:auto;display:block}
.chart .grid{stroke:var(--line);stroke-width:1}.chart .tick{fill:var(--text2);font-size:11px}
.chart .bar path{fill:var(--series-1)}.chart .bar .hit{fill:transparent}.chart .bar:hover path{opacity:.8}
.chart .tip{position:absolute;pointer-events:none;background:var(--text);color:var(--surface);font-size:12px;padding:4px 8px;border-radius:6px;white-space:nowrap}
.tableview{margin-top:8px;font-size:12px;color:var(--text2)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.step{border-left:3px solid var(--accent);padding-left:14px}
.timeline li{margin-bottom:6px}.kbd{font-family:ui-monospace,monospace;background:var(--bg);padding:1px 5px;border-radius:4px}
`;

const TIP_JS = `
document.querySelectorAll('.chart').forEach(fig=>{const tip=fig.querySelector('.tip');
fig.querySelectorAll('[data-tip]').forEach(g=>{g.addEventListener('mousemove',e=>{tip.hidden=false;tip.textContent=g.dataset.tip;
const r=fig.getBoundingClientRect();tip.style.left=Math.min(e.clientX-r.left+12,r.width-tip.offsetWidth-4)+'px';tip.style.top=(e.clientY-r.top-30)+'px'});
g.addEventListener('mouseleave',()=>tip.hidden=true)})});
const f=document.querySelector('#csvfile');if(f)f.addEventListener('change',async()=>{document.querySelector('#csvtext').value=await f.files[0].text()});
`;

export function layout({ title, body, active = '', flash = '', dryRun = false }) {
  const nav = [['/', 'Dashboard'], ['/campaigns', 'Sequences'], ['/contacts', 'Contacts'], ['/replies', 'Replies'], ['/settings', 'Settings']];
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(title)} · Medicena outreach</title><style>${CSS}</style></head><body>
<header><span class="brand">Medicena outreach</span><nav>${nav.map(([href, l]) => `<a href="${href}" class="${active === href ? 'on' : ''}">${l}</a>`).join('')}</nav>
${dryRun ? '<span class="mode badge warn">dry run: nothing is really sent</span>' : '<span class="mode badge good">live sending</span>'}</header>
<main>${flash ? `<div class="flash">${h(flash)}</div>` : ''}${body}</main><script>${TIP_JS}</script></body></html>`;
}

export { h };
