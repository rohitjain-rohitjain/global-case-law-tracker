/* Global Case Law Tracker: daily archive and HTML export.

   Archive: every story the page sees is kept for the day it was published,
   for the last 7 days, even after it drops out of the publisher's feed.
   Stored in the browser only (key fp_archive_v1).

   Export: saves an HTML file to your Downloads folder, for a chosen day,
   for all publications in one file, each publication in its own file, or
   one publication, with optional section and keyword filters. */

const ARCH_KEY = 'fp_archive_v1';
const ARCH_DAYS = 7;
let archSaveTimer = null;

const pad2 = n => String(n).padStart(2, '0');
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const dayLabel = k => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const shortDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };

// Add stories to the archive. Re-reads storage first, so several open tabs merge rather than overwrite.
async function archiveAdd(items) {
  if (!items || !items.length) return;
  const arch = (await sget(ARCH_KEY)) || { days: {} };
  const now = Date.now(), oldest = now - ARCH_DAYS * 86400000;
  for (const it of items) {
    const when = it.ts || it.firstSeen || now;
    if (when < oldest || when > now + 86400000) continue;
    const p = PAPER[it.paper];
    const day = (arch.days[dayKey(when)] = arch.days[dayKey(when)] || {});
    const key = it.paper + '|' + normLink(it.link);
    if (day[key]) continue;
    day[key] = { t: it.title, l: it.link, s: (it.summary || '').slice(0, 300), p: it.paper,
                 n: p ? p.name : it.paper, c: it.section, ts: when };
  }
  const keep = new Set([...Array(ARCH_DAYS).keys()].map(i => dayKey(now - i * 86400000)));
  for (const k of Object.keys(arch.days)) if (!keep.has(k)) delete arch.days[k];
  clearTimeout(archSaveTimer);
  archSaveTimer = setTimeout(() => sset(ARCH_KEY, arch), 500);
}

/* ---------------- export panel ---------------- */
async function openExport() {
  const arch = (await sget(ARCH_KEY)) || { days: {} };
  const days = Object.keys(arch.days).sort().reverse();
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400000);
  $('exDay').innerHTML = `<option value="now">Stories on screen now</option>` +
    days.map(k => `<option value="${k}" ${k === today ? 'selected' : ''}>${k === today ? 'Today' : k === yest ? 'Yesterday' : esc(shortDay(k))} (${Object.keys(arch.days[k]).length})</option>`).join('');
  fillPubs(arch);
  $('exSec').innerHTML = `<option value="all">All sections</option>` + SECTIONS.map(s => `<option>${s}</option>`).join('');
  $('exportMenu').hidden = false;
}
function storiesFor(arch, day) {
  if (day === 'now') return state.items.filter(i => PAPER[i.paper]).map(i => ({ t: i.title, l: i.link, s: i.summary || '', p: i.paper, n: PAPER[i.paper].name, c: i.section, ts: i.ts }));
  return Object.values((arch.days[day]) || {});
}
async function fillPubs(arch) {
  arch = arch || (await sget(ARCH_KEY)) || { days: {} };
  const list = storiesFor(arch, $('exDay').value);
  const pubs = {};
  for (const x of list) pubs[x.p] = pubs[x.p] || { n: x.n, c: 0 }, pubs[x.p].c++;
  const order = [...SOURCES.map(s => s.id).filter(id => pubs[id]), ...Object.keys(pubs).filter(id => !PAPER[id])];
  $('exPub').innerHTML = `<option value="all">All publications, one file</option><option value="each">Each publication, own file</option>` +
    order.map(id => `<option value="${esc(id)}">${esc(pubs[id].n)} (${pubs[id].c})</option>`).join('');
}

const safeName = s => s.replace(/&/g, 'and').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();
function download(name, html) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = safeName(name) + '.html';
  a.click();   // not attached to the page, so the click doesn't close the export panel
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function buildHtml({ title, subtitle, stories, withSummary }) {
  const groups = {};
  for (const x of stories) (groups[x.p] = groups[x.p] || { n: x.n, items: [] }).items.push(x);
  const order = [...SOURCES.map(s => s.id).filter(id => groups[id]), ...Object.keys(groups).filter(id => !PAPER[id])];
  const time = ts => ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const color = id => (PAPER[id] && PAPER[id].color) || '#555';
  const toc = order.length > 1 ? `<nav>${order.map(id => `<a href="#${esc(id)}" style="--c:${color(id)}">${esc(groups[id].n)} <b>${groups[id].items.length}</b></a>`).join('')}</nav>` : '';
  const body = order.map(id => {
    const g = groups[id];
    g.items.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return `<section id="${esc(id)}" style="--c:${color(id)}"><h2>${esc(g.n)} <span>${g.items.length} ${g.items.length === 1 ? 'story' : 'stories'}</span></h2><ol>` +
      g.items.map(x => `<li><div class="m">${esc(time(x.ts))} · ${esc(x.c || '')}</div><a href="${esc(x.l)}">${esc(x.t)}</a>${withSummary && x.s ? `<p>${esc(x.s)}</p>` : ''}</li>`).join('') +
      `</ol></section>`;
  }).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{margin:0;background:#f7f4ee;color:#1b1b1b;font:15px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:32px 24px 60px}
header{border-bottom:3px double #1b1b1b;margin-bottom:18px;padding-bottom:10px}
h1{font:700 34px Georgia,"Times New Roman",serif;margin:0}
.sub{color:#6b6760;margin-top:4px}
nav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 22px}
nav a{border:1px solid #d9d3c7;border-left:4px solid var(--c);border-radius:6px;padding:3px 9px;text-decoration:none;color:#1b1b1b;font-size:13px;background:#fff}
section{margin-bottom:30px}
h2{font:700 22px Georgia,serif;border-top:3px solid var(--c);padding-top:8px;margin:0 0 6px}
h2 span{font:400 13px Arial,sans-serif;color:#6b6760;margin-left:6px}
ol{list-style:none;margin:0;padding:0}
li{padding:8px 0;border-bottom:1px solid #e2ddd3}
li a{font:600 16px Georgia,serif;color:#1b1b1b;text-decoration:none}
li a:hover{text-decoration:underline}
.m{font-size:11.5px;color:#6b6760;text-transform:uppercase;letter-spacing:.04em}
li p{margin:3px 0 0;color:#55514b;font-size:14px}
footer{margin-top:30px;color:#8a857c;font-size:12px}
@media print{body{background:#fff}nav{display:none}li{break-inside:avoid}}
</style></head><body><div class="wrap">
<header><h1>Global Case Law Tracker</h1><div class="sub">${esc(subtitle)}</div></header>${toc}${body || '<p>No stories match.</p>'}
<footer>Exported from Global Case Law Tracker on ${esc(new Date().toLocaleString('en-GB'))}. Case names and summaries are as published in each court's or service's feed. Links open the judgments at their source.</footer>
</div></body></html>`;
}

async function runExport() {
  const arch = (await sget(ARCH_KEY)) || { days: {} };
  const day = $('exDay').value, pub = $('exPub').value, sec = $('exSec').value;
  const q = $('exQ').value.trim().toLowerCase(), withSummary = $('exSum').checked;
  let stories = storiesFor(arch, day).filter(x =>
    (sec === 'all' || x.c === sec) && (!q || (x.t + ' ' + (x.s || '')).toLowerCase().includes(q)));
  const dayText = day === 'now' ? 'Stories on screen, ' + shortDay(dayKey(Date.now())) : dayLabel(day);
  const fileDay = day === 'now' ? shortDay(dayKey(Date.now())) : shortDay(day);
  const extras = [sec !== 'all' ? sec : '', q ? `keyword "${$('exQ').value.trim()}"` : ''].filter(Boolean).join(' · ');
  const note = $('exNote');
  if (!stories.length) { note.textContent = 'Nothing matches those choices.'; return; }

  const one = (list, label) => download(`Global Case Law Tracker ${fileDay} ${label}${extras ? ' ' + extras : ''}`,
    buildHtml({ title: `Global Case Law Tracker · ${fileDay} · ${label}`, withSummary, stories: list,
      subtitle: `${dayText} · ${label}${extras ? ' · ' + extras : ''} · ${list.length} ${list.length === 1 ? 'story' : 'stories'}` }));

  if (pub === 'all') one(stories, 'All publications');
  else if (pub === 'each') {
    const ids = [...new Set(stories.map(x => x.p))];
    ids.forEach((id, i) => setTimeout(() => one(stories.filter(x => x.p === id), stories.find(x => x.p === id).n), i * 400));
    note.textContent = `Saving ${ids.length} files. If Chrome asks to allow multiple downloads, choose Allow.`;
    return;
  } else {
    stories = stories.filter(x => x.p === pub);
    if (!stories.length) { note.textContent = 'Nothing matches those choices.'; return; }
    one(stories, stories[0].n);
  }
  note.textContent = 'Saved to your Downloads folder.';
}

(function wireExport() {
  $('exportBtn').addEventListener('click', e => { e.stopPropagation(); if ($('exportMenu').hidden) openExport(); else $('exportMenu').hidden = true; });
  document.addEventListener('click', e => { if (!e.target.closest('.export-wrap')) $('exportMenu').hidden = true; });
  $('exDay').addEventListener('change', () => fillPubs());
  $('exGo').addEventListener('click', runExport);
  // Seed the archive with whatever is already on screen.
  setTimeout(() => archiveAdd(state.items), 1500);
})();
