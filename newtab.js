/* Global Case Law Tracker: judgments from the courts you choose, in one page.
   (Built on Front Page.)
   Everything runs in your browser. Feeds are fetched directly from the
   publishers (without your login cookies) and cached in local storage.
   For free sites whose feeds have no pictures, the article page is read once
   (also without your login) to find its share image. */

const CACHE_KEY = 'fp_items_v3';
const LOCK_KEY = 'fp_lock_v1';
const IMG_KEY = 'fp_img_v1';
const CFG_KEY = 'fp_sources_v2';
const GN_MIN_MS = 5 * 60 * 1000;     // Google News feeds: at most every 5 minutes
const STRICT_MIN_MS = 5 * 60 * 1000; // sites with strict rate limits: at most every 5 minutes
const BACKOFF_MS = 60 * 60 * 1000;   // a site that says "too many requests" (429) is left alone for 1 hour
// Picture lookups (for stories whose feed has no picture): one at a time, without
// your login, only for stories on screen, newest first, each story only once.
const IMG_RULES = {
  strict: { gapMs: 20000, perHour: 10 },   // FT, Bloomberg, WSJ and other rate-limited sites
  normal: { gapMs: 5000, perHour: 30 }     // everyone else
};
const IMG_BUDGET_KEY = 'fp_imgbudget_v1';
// Sites known to rate-limit hard. No picture lookups there, and slower feed polling.
const STRICT_SITES = ['ft.com', 'bloomberg.com', 'wsj.com', 'dowjones.io', 'barrons.com', 'economist.com',
  'nytimes.com', 'washingtonpost.com', 'telegraph.co.uk', 'theinformation.com', 'nikkei.com', 'scmp.com', 'livemint.com'];
const NEW_MS = 30 * 60 * 1000;       // "New" label stays for 30 minutes
const FETCH_POOL = 6;                // feeds fetched at the same time
const PER_FEED = 25;
const TIMEOUT_MS = 15000;
const PAGE = 60;
const MAX_IMG_CACHE = 3000;

const state = {
  items: [], at: 0, status: {}, loading: 0,
  view: 'list', paper: 'all', section: 'all', thumbs: 'off', cols: 'auto', listN: 12,
  autoSec: 120, theme: 'auto', courtSrc: 'cl', q: '', shown: PAGE, expanded: {}, lastFetch: {}, paused: {}, imgBudget: {}, paidPics: true, nextAt: 0, newCount: 0, newFlashUntil: 0
};
let cfg = { enabled: [...DEFAULT_ENABLED], custom: [], feedOn: {} };
let SOURCES = [];          // enabled sources, in your order
let PAPER = {};            // id -> source
let imgCache = {};
const $ = id => document.getElementById(id);

/* ---------------- sources ---------------- */
const PALETTE = ['#b8325a', '#6a4de0', '#2b6f9c', '#9a7a22', '#e07a1f', '#c23b2e', '#2f7d55', '#7a5c3e',
  '#3d7f8f', '#a04f8f', '#5f7f2a', '#c2662e', '#4a5fb0', '#8a3b3b', '#2e8a73', '#b0446a'];
function autoColor(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }
function normFeeds(feeds) { return (feeds || []).map(f => Array.isArray(f) ? { url: f[0], section: f[1] } : f); }
function fullSource(s) {
  return { ...s,
    short: s.short || s.name.replace(/^The\s+/i, '').split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 5),
    color: s.color || autoColor(s.id), feeds: normFeeds(s.feeds) };
}
function allSourcesMap() {
  const m = {};
  for (const s of CATALOG) m[s.id] = fullSource(s);
  for (const s of cfg.custom) m[s.id] = fullSource(s);
  return m;
}
function rebuild() {
  const m = allSourcesMap();
  cfg.enabled = cfg.enabled.filter(id => m[id]);
  SOURCES = cfg.enabled.map(id => m[id]);
  PAPER = Object.fromEntries(SOURCES.map(s => [s.id, s]));
  if (state.paper !== 'all' && !PAPER[state.paper]) state.paper = 'all';
}
const feedActive = f => (f.url in cfg.feedOn) ? cfg.feedOn[f.url] : f.enabled !== false;
const isGN = u => /(^|\.)news\.google\.com/.test(hostOf(u));
function hostOf(u) { try { return new URL(u).host.replace(/^www\./, ''); } catch (e) { return ''; } }
// "asia.nikkei.com" -> "nikkei.com", "www.telegraph.co.uk" -> "telegraph.co.uk"
function siteOf(u) {
  const parts = hostOf(u).split('.');
  if (parts.length <= 2) return parts.join('.');
  const take = (parts[parts.length - 1].length === 2 && parts[parts.length - 2].length <= 3) ? 3 : 2;
  return parts.slice(-take).join('.');
}
const isStrict = u => STRICT_SITES.includes(siteOf(u));
const pausedUntil = u => (state.paused[siteOf(u)] || 0) > Date.now() ? state.paused[siteOf(u)] : 0;
function pauseSite(u) { state.paused[siteOf(u)] = Date.now() + BACKOFF_MS; }
async function saveCfg() { await sset(CFG_KEY, cfg); }
function applyCfg(refreshIds) {
  saveCfg(); rebuild(); renderControls(); render(); renderStatus();
  if (refreshIds && refreshIds.length) refresh({ onlyIds: refreshIds });
}

/* ---------------- storage helpers ---------------- */
const hasChromeStorage = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
async function sget(key) {
  try {
    if (hasChromeStorage) return (await chrome.storage.local.get(key))[key];
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch (e) { return null; }
}
async function sset(key, val) {
  try {
    if (hasChromeStorage) await chrome.storage.local.set({ [key]: val });
    else localStorage.setItem(key, JSON.stringify(val));
  } catch (e) { /* storage full or unavailable */ }
}
const PREF_KEYS = ['view', 'paper', 'section', 'thumbs', 'cols', 'listN', 'autoSec', 'paidPics', 'theme', 'courtSrc'];
function loadPrefs() {
  try { const p = JSON.parse(localStorage.getItem('fp_prefs') || '{}'); for (const k of PREF_KEYS) if (p[k] !== undefined) state[k] = p[k]; } catch (e) {}
}
function savePrefs() {
  try { localStorage.setItem('fp_prefs', JSON.stringify(Object.fromEntries(PREF_KEYS.map(k => [k, state[k]])))); } catch (e) {}
}

/* ---------------- fetching & parsing ---------------- */
// Feeds: no login cookies, and 'no-cache' lets the browser ask "has this changed?"
// (ETag / Last-Modified) so an unchanged feed costs a tiny reply.
// Article pages (for pictures): sent with your login, normal caching.
async function fetchText(url, withLogin = false) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, withLogin
      ? { credentials: 'include', signal: ctl.signal }
      : { credentials: 'omit', signal: ctl.signal, cache: 'no-cache' });
    if (!r.ok) {
      // 429 = "too many requests", 403 = "access denied": leave the site alone for an hour
      if (r.status === 429 || r.status === 403) pauseSite(url);
      const err = new Error(r.status === 429 ? 'Site asked to slow down (429). Paused for 1 hour.'
        : r.status === 403 ? 'Site refused access (403). Paused for 1 hour.' : 'HTTP ' + r.status);
      err.status = r.status;
      throw err;
    }
    return await r.text();
  } catch (e) {
    if (e.status) throw e;
    throw new Error(e.name === 'AbortError' ? 'Timed out' : e.message);
  } finally { clearTimeout(t); }
}

const MRSS = 'http://search.yahoo.com/mrss/';
function firstText(el, names) {
  for (const n of names) {
    const x = el.getElementsByTagName(n)[0];
    if (x && x.textContent.trim()) return x.textContent.trim();
  }
  return '';
}
function htmlToText(s) {
  if (!s) return '';
  if (!/[<&]/.test(s)) return s.replace(/\s+/g, ' ').trim();
  const d = new DOMParser().parseFromString(s, 'text/html');
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
}
function imgFromHtml(s) {
  if (!s || s.indexOf('<img') < 0) return '';
  const d = new DOMParser().parseFromString(s, 'text/html');
  const i = d.querySelector('img[src]');
  return i ? i.getAttribute('src') : '';
}
function absUrl(u, base) {
  try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
}
function normLink(u) {
  try { const x = new URL(u); return (x.host.replace(/^www\./, '') + x.pathname).replace(/\/$/, ''); } catch (e) { return u; }
}
const looksLikeFeed = t => /<(rss|feed|rdf:RDF)[\s>]/i.test(t.slice(0, 3000));

function pickImage(n, link) {
  let best = '', bestW = -1;
  const media = [...n.getElementsByTagNameNS(MRSS, '*')];
  if (!media.length) media.push(...n.getElementsByTagName('media:content'), ...n.getElementsByTagName('media:thumbnail'));
  for (const m of media) {
    const name = m.localName || m.nodeName;
    if (!/content|thumbnail/.test(name)) continue;
    const url = m.getAttribute('url');
    if (!url) continue;
    const type = m.getAttribute('type') || '';
    const medium = m.getAttribute('medium') || '';
    if ((type && !type.startsWith('image')) || (medium && medium !== 'image')) continue;
    const w = parseInt(m.getAttribute('width') || '0', 10) || (/thumbnail/.test(name) ? 1 : 2);
    if (w > bestW) { best = url; bestW = w; }
  }
  if (!best) {
    for (const e of n.getElementsByTagName('enclosure')) {
      if ((e.getAttribute('type') || '').startsWith('image') && e.getAttribute('url')) { best = e.getAttribute('url'); break; }
    }
  }
  if (!best) {
    const enc = n.getElementsByTagName('content:encoded')[0];
    best = imgFromHtml(enc ? enc.textContent : '') || imgFromHtml(firstText(n, ['description', 'summary', 'content']));
  }
  return best ? absUrl(best, link) : '';
}

function parseFeed(xml, sourceId, feed, limit = PER_FEED) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Not a readable feed (login wall or changed address?)');
  let nodes = [...doc.getElementsByTagName('item')];
  const atom = !nodes.length;
  if (atom) nodes = [...doc.getElementsByTagName('entry')];
  if (!nodes.length) throw new Error('Feed is empty');
  const gnews = isGN(feed.url);

  return nodes.slice(0, limit).map(n => {
    let link = '';
    for (const l of n.getElementsByTagName('link')) {
      const rel = l.getAttribute('rel');
      const v = (l.textContent || '').trim() || (!rel || rel === 'alternate' ? l.getAttribute('href') : '');
      if (v) { link = v; break; }
    }
    if (!link) {
      const g = n.getElementsByTagName('guid')[0];
      if (g && /^https?:/.test(g.textContent.trim())) link = g.textContent.trim();
    }
    link = absUrl(link, feed.url);
    let title = htmlToText(firstText(n, ['title']));
    let summary;
    if (gnews) {
      // Google News: title ends in " - Publisher"; show the publisher underneath instead
      const pub = firstText(n, ['source']);
      if (pub && title.endsWith(' - ' + pub)) title = title.slice(0, -(pub.length + 3));
      summary = pub;
    } else {
      summary = htmlToText(firstText(n, ['description', 'summary', 'content']));
    }
    if (summary === title) summary = '';
    if (summary.length > 280) summary = summary.slice(0, 277).replace(/\s+\S*$/, '') + '…';
    const ds = firstText(n, ['pubDate', 'dc:date', 'published', 'updated']);
    const ts = Date.parse(ds) || 0;
    return { link, title, summary, image: gnews ? '' : pickImage(n, link), ts, paper: sourceId, feed: feed.url, section: feed.section, top: feed.section === 'Top' };
  }).filter(it => it.link && it.title);
}

// Run promise-returning jobs a few at a time, so no site gets a burst of requests.
async function pool(tasks, size) {
  const out = new Array(tasks.length);
  let i = 0;
  const worker = async () => { while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); } };
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, worker));
  return out;
}

/* ---------------- courts: choice of source, with automatic fallback ----------------
   A court with several routes (CourtListener, GovInfo ...) tries the chosen
   source first. If that fails, is empty, or has had nothing new for
   QUIET_DAYS, the next source is tried and whichever has the newer
   judgments is shown. The status panel says which source was used. */
function routeOrder(feed) {
  if (feed.fixedOrder) return feed.routes;
  const pick = feed.routes.filter(r => r.key === state.courtSrc);
  return pick.concat(feed.routes.filter(r => r.key !== state.courtSrc));
}
const fmtDay = ts => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
async function fetchRouted(feed, sid) {
  const quietMs = (feed.quietDays || QUIET_DAYS) * 86400000;
  const notes = [];
  let best = null;
  for (const r of routeOrder(feed)) {
    if (pausedUntil(r.url)) { notes.push(r.via + ' paused'); continue; }
    try {
      const items = courtTidy(parseFeed(await fetchText(r.url), sid, { ...feed, url: r.url }), feed);
      items.forEach(i => { i.feed = feed.url; i.via = r.via; });
      const newest = items.reduce((m, i) => Math.max(m, i.ts || 0), 0);
      if (!best || newest > best.newest) best = { r, items, newest };
      if (newest && Date.now() - newest < quietMs) break;   // fresh enough: no need to ask the next source
      notes.push(r.via + (newest ? ' quiet since ' + fmtDay(newest) : ' has no dated items'));
    } catch (e) { notes.push(r.via + ': ' + (e.message === 'Feed is empty' ? 'empty' : e.message)); }
  }
  if (!best) throw new Error(notes.join(' · ') || 'No source available');
  return { items: best.items, via: best.r.via, url: best.r.url, note: notes.filter(n => !n.startsWith(best.r.via)).join(' · ') };
}
// Court name on each item, and the SDNY docket filter.
function courtTidy(items, feed) {
  if (feed.filter === 'ecf') {
    items = items.filter(i => ECF_KEEP.test(i.summary || ''))
      .map(i => { const m = (i.summary || '').match(/\[([^\]]+)\]/); return { ...i, summary: m ? m[1] : i.summary }; });
    items = items.slice(0, PER_FEED);
  }
  if (feed.label) items.forEach(i => { i.court = feed.label; });
  return items;
}

/* refresh(opts)
   opts.onlyIds : refresh just these sources (e.g. one you have just added)
   opts.force   : manual "Refresh now" (ignores the shared schedule, still
                  respects the 5-minute floor for Google News)              */
async function refresh(opts = {}) {
  const { onlyIds, force } = opts;
  if (!onlyIds && state.loading) return;
  const now = Date.now();

  if (!onlyIds) {
    // Several new tabs may be open. They share one refresh cycle through storage:
    // if another tab refreshed recently, or is refreshing now, use its result.
    const c = await sget(CACHE_KEY);
    if (c && c.at > state.at) adoptCache(c);
    const interval = (state.autoSec || 120) * 1000;
    if (!force && c && now - c.at < interval - 5000) { scheduleNext(c.at); render(); renderStatus(); return; }
    const lock = await sget(LOCK_KEY);
    if (!force && lock && now - lock < 45000) { state.nextAt = now + 10000; return; }
    await sset(LOCK_KEY, now);
  }

  state.loading++;
  updateLive();
  const targets = SOURCES.filter(s => !onlyIds || onlyIds.includes(s.id));
  const tasks = [];
  for (const s of targets) {
    for (const feed of s.feeds) {
      if (!feedActive(feed)) continue;
      const hasItems = state.items.some(i => i.feed === feed.url);
      const since = now - (state.lastFetch[feed.url] || 0);
      const p = pausedUntil(feed.url);
      if (p) { state.status[feed.url] = { ok: false, err: 'Paused until ' + fmtClock(p).replace(/:\d\d(?=\D*$)/, '') + ' (site asked to slow down)' }; continue; }
      if (isGN(feed.url) && since < GN_MIN_MS && hasItems) continue;
      if (isStrict(feed.url) && since < STRICT_MIN_MS && hasItems) continue;
      if (s.court && since < COURT_MIN_MS && hasItems) continue;
      const job = () => feed.routes ? fetchRouted(feed, s.id)
        : fetchText(feed.url).then(xml => ({ items: courtTidy(parseFeed(xml, s.id, feed, feed.filter ? 5000 : PER_FEED), feed) }));
      tasks.push(() => job()
        .then(r => { state.status[feed.url] = { ok: true, count: r.items.length, via: r.via, url: r.url, note: r.note }; state.lastFetch[feed.url] = Date.now(); return { url: feed.url, items: r.items }; })
        .catch(err => { state.status[feed.url] = { ok: false, err: err.message }; return { url: feed.url, items: null }; }));
    }
  }
  const results = await pool(tasks, FETCH_POOL);
  const replaced = new Set(results.filter(r => r.items).map(r => r.url));
  const fresh = results.flatMap(r => r.items || []);

  // Keep stories from feeds that were skipped or failed this round,
  // dropping anything from sources or sections you have switched off.
  const activeUrls = new Set(activeFeeds().map(({ f }) => f.url));
  const keep = state.items.filter(i => i.feed && activeUrls.has(i.feed) && !replaced.has(i.feed));

  // Remember when each story was first seen, for the "New" label.
  const prevSeen = new Map(state.items.map(i => [i.paper + '|' + normLink(i.link), i.firstSeen || 0]));
  const hadItems = new Set(state.items.map(i => i.paper));

  // De-duplicate within a source: the same story often sits in Top and a section feed.
  const byKey = new Map();
  for (const it of keep.concat(fresh)) {
    const k = it.paper + '|' + normLink(it.link);
    const prev = byKey.get(k);
    if (!prev) { byKey.set(k, it); continue; }
    if (prev.section === 'Top' && it.section !== 'Top') prev.section = it.section;
    if (!prev.image && it.image) prev.image = it.image;
    if (!prev.summary && it.summary) prev.summary = it.summary;
    prev.top = prev.top || it.top;
  }
  const items = [...byKey.values()];
  let newCount = 0;
  for (const it of items) {
    if (!it.image && imgCache[it.link]) it.image = imgCache[it.link];
    const k = it.paper + '|' + normLink(it.link);
    if (prevSeen.has(k)) it.firstSeen = prevSeen.get(k);
    else if (hadItems.has(it.paper) && (!it.ts || now - it.ts < 6 * 3600 * 1000)) { it.firstSeen = now; newCount++; }
    else it.firstSeen = 0;   // first load of a source: nothing is "new" yet
  }
  items.sort((a, b) => b.ts - a.ts);

  state.items = items;
  if (typeof archiveAdd === 'function') archiveAdd(items);   // daily archive for HTML export (archive.js)
  if (!onlyIds) { state.at = Date.now(); scheduleNext(state.at); }
  if (newCount) { state.newCount = newCount; state.newFlashUntil = Date.now() + 15000; }
  await sset(CACHE_KEY, { at: state.at, items, status: state.status, lastFetch: state.lastFetch, paused: state.paused });
  if (!onlyIds) await sset(LOCK_KEY, 0);
  state.loading--;
  render();
  renderStatus();
  updateLive();
  if (!$('mgr').hidden && mgrTab === 'mine') renderMgr();
}
function adoptCache(c) {
  state.items = c.items || []; state.at = c.at || 0;
  state.status = c.status || {}; state.lastFetch = c.lastFetch || {}; state.paused = c.paused || {};
}
function scheduleNext(from) { state.nextAt = state.autoSec ? from + state.autoSec * 1000 : 0; }

/* ---------------- auto-refresh: the "Live" control ---------------- */
function fmtClock(ts) { return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
function fmtLeft(ms) { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
const INT_LABEL = { 60: '1 min', 120: '2 min', 300: '5 min', 0: 'Off' };
function updateLive() {
  const btn = $('liveBtn'), txt = $('liveText');
  const off = !state.autoSec;
  btn.classList.toggle('off', off);
  btn.classList.toggle('busy', state.loading > 0);
  btn.classList.toggle('paused', !off && document.hidden);
  if (state.loading) txt.textContent = 'Refreshing…';
  else if (Date.now() < state.newFlashUntil) txt.textContent = `+${state.newCount} new ${state.newCount === 1 ? 'story' : 'stories'}`;
  else if (off) txt.textContent = 'Auto-refresh off';
  else txt.textContent = `Live · every ${INT_LABEL[state.autoSec]} · next ${fmtLeft(state.nextAt - Date.now())}`;
  $('updated').textContent = state.at ? 'Updated ' + fmtClock(state.at) : 'Not updated yet';
  document.querySelectorAll('#intSeg button').forEach(b => b.classList.toggle('on', +b.dataset.int === state.autoSec));
}
function tick() {
  if (state.autoSec && !document.hidden && !state.loading && state.nextAt && Date.now() >= state.nextAt) refresh();
  updateLive();
}

/* ---------------- lazy lead images (og:image) ----------------
   Some feeds carry no picture. For those, the article page is read once,
   WITHOUT your login, to find its share image. Strict rules apply:
   - only stories on screen are queued, newest first
   - one lookup at a time across all sites
   - strict sites (FT, Bloomberg, WSJ...): at most one every 20 s and 10 an hour
     other sites: at most one every 5 s and 30 an hour
   - the hourly count is shared by all open tabs and survives reloads
   - a site that replies 429 or 403 gets no requests at all for an hour
   - every picture found (or not found) is remembered, so no story is looked up twice */
let imgQueue = [];          // [{ el, link, ts }]
let imgActive = false, imgTimer = null;
let saveImgTimer = null;
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    const link = e.target.dataset.link;
    if (link in imgCache) { applyImgTo(link, imgCache[link]); continue; }
    if (!imgQueue.some(q => q.link === link)) imgQueue.push({ link, ts: +e.target.dataset.ts || 0 });
  }
  pumpImg();
}, { rootMargin: '100px' });

const imgRule = link => isStrict(link) ? IMG_RULES.strict : IMG_RULES.normal;
function siteBudget(site) {
  const now = Date.now();
  let b = state.imgBudget[site];
  if (!b || now - b.start > 3600000) b = state.imgBudget[site] = { start: now, n: 0, last: b ? b.last : 0 };
  return b;
}
// When may this site get its next lookup? (0 = now, Infinity = not this hour)
function siteReadyAt(link) {
  if (pausedUntil(link)) return Infinity;
  const r = imgRule(link), b = siteBudget(siteOf(link));
  if (b.n >= r.perHour) return b.start + 3600000;
  return Math.max(0, (b.last || 0) + r.gapMs);
}
async function pumpImg() {
  if (imgActive) return;
  clearTimeout(imgTimer);
  // Pick up the budget other tabs have used.
  const shared = await sget(IMG_BUDGET_KEY);
  if (shared) for (const [k, v] of Object.entries(shared)) if (!state.imgBudget[k] || v.last > (state.imgBudget[k].last || 0)) state.imgBudget[k] = v;

  imgQueue = imgQueue.filter(q => !(q.link in imgCache) && document.querySelector(`[data-needimg][data-link="${CSS.escape(q.link)}"]`));
  if (!imgQueue.length) return;
  imgQueue.sort((a, b) => b.ts - a.ts);       // newest first
  const now = Date.now();
  let pick = null, wait = Infinity;
  for (const q of imgQueue) {
    const at = siteReadyAt(q.link);
    if (at <= now) { pick = q; break; }
    wait = Math.min(wait, at - now);
  }
  if (!pick) { if (wait < Infinity) imgTimer = setTimeout(pumpImg, Math.min(wait + 50, 3600000)); return; }

  imgQueue = imgQueue.filter(q => q !== pick);
  const b = siteBudget(siteOf(pick.link));
  b.n++; b.last = Date.now();
  sset(IMG_BUDGET_KEY, state.imgBudget);
  imgActive = true;
  try { const src = await fetchOgImage(pick.link); rememberImg(pick.link, src); applyImgTo(pick.link, src); }
  catch (e) { if (!e.status || e.status === 404) rememberImg(pick.link, ''); }   // 429/403: not remembered, may retry after the pause
  imgActive = false;
  pumpImg();
}
async function fetchOgImage(link) {
  const html = await fetchText(link, false);
  const head = html.slice(0, 300000);
  const tags = head.match(/<meta[^>]+>/gi) || [];
  for (const want of ['og:image', 'twitter:image', 'twitter:image:src']) {
    for (const t of tags) {
      if (!new RegExp(`(property|name)=["']${want}["']`, 'i').test(t)) continue;
      const m = t.match(/content=["']([^"']+)["']/i);
      if (m) return absUrl(m[1].replace(/&amp;/g, '&'), link);
    }
  }
  return '';
}
function rememberImg(link, src) {
  imgCache[link] = src;
  const it = state.items.find(i => i.link === link);
  if (it && src) it.image = src;
  clearTimeout(saveImgTimer);
  saveImgTimer = setTimeout(() => {
    const keys = Object.keys(imgCache);
    if (keys.length > MAX_IMG_CACHE) for (const k of keys.slice(0, keys.length - MAX_IMG_CACHE)) delete imgCache[k];
    sset(IMG_KEY, imgCache);
    sset(CACHE_KEY, { at: state.at, items: state.items, status: state.status, lastFetch: state.lastFetch, paused: state.paused });
  }, 1500);
}
// Put the picture into every card or row currently showing this story.
function applyImgTo(link, src) {
  if (!src) return;
  document.querySelectorAll(`[data-needimg][data-link="${CSS.escape(link)}"]`).forEach(el => {
    const img = new Image();
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { el.replaceChildren(img); el.removeAttribute('data-needimg'); };
    img.src = src;
  });
}

/* ---------------- rendering ---------------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h ago';
  if (h < 48) return 'Yesterday';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function mediaFor(it, p) {
  if (it.image) return `<img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${esc(p.short)}">`;
  return `<div class="ph">${esc(p.short)}</div>`;
}
// Which stories may get a picture lookup: free, non-strict sites only.
// Which stories may get a picture lookup. Paid and strict sites only when
// "Pictures from paid sites" is On.
const lookupAllowed = it => !it.image && !isGN(it.link) && !(PAPER[it.paper] && PAPER[it.paper].court) &&
  (state.paidPics || (!isStrict(it.link) && !(PAPER[it.paper] && PAPER[it.paper].paid)));
const needImgAttr = it => lookupAllowed(it) ? `data-link="${esc(it.link)}" data-ts="${it.ts || 0}" data-needimg="1"` : '';

const isNew = it => it.firstSeen && Date.now() - it.firstSeen < NEW_MS;

function card(it, kind = '') {
  const p = PAPER[it.paper];
  return `<a class="card ${kind}${p.court ? ' court' : ''}" href="${esc(it.link)}" target="_blank" rel="noopener" style="--c:${p.color}">
    <div class="media" ${needImgAttr(it)}>${mediaFor(it, p)}</div>
    <div class="body">
      <div class="meta">${isNew(it) ? '<span class="new">New</span>' : ''}<span class="tag">${esc(p.short)}</span><span>${esc(it.court || it.section)}</span><span>${ago(it.ts)}</span></div>
      <h3>${esc(it.title)}</h3>
      ${it.summary ? `<p>${esc(it.summary)}</p>` : ''}
    </div>
  </a>`;
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return state.items.filter(it =>
    PAPER[it.paper] &&
    (state.paper === 'all' || it.paper === state.paper) &&
    (state.section === 'all' || it.section === state.section || (state.section === 'Top' && it.top)) &&
    (!q || it.title.toLowerCase().includes(q) || (it.summary || '').toLowerCase().includes(q))
  );
}
const visibleSources = () => SOURCES.filter(p => state.paper === 'all' || p.id === state.paper);

const canDrag = () => state.paper === 'all' && SOURCES.length > 1;
const dragAttrs = p => canDrag() ? `draggable="true" data-drag="${p.id}" title="Drag to move ${esc(p.name)}"` : '';
const grip = () => canDrag() ? '<span class="grip" aria-hidden="true">⠿</span>' : '';

function renderFront(items) {
  let html = '';
  for (const p of visibleSources()) {
    const mine = items.filter(i => i.paper === p.id);
    if (!mine.length) continue;
    const pool = mine.slice(0, 12);
    const lead = pool.find(i => i.top && i.image) || pool.find(i => i.image) || pool[0];
    const sideN = { large: 6, small: 8, off: 7 }[state.thumbs] || 6;
    const rest = mine.filter(i => i !== lead).slice(0, sideN);
    html += `<section class="band" data-id="${p.id}" style="--c:${p.color}">
      <div class="band-head" ${dragAttrs(p)}>${grip()}<h2>${esc(p.name)}</h2><a href="#" class="more" data-more="${p.id}">More from ${esc(p.short)} →</a></div>
      <div class="band-grid">${card(lead, 'lead')}${rest.map(i => card(i, 'compact')).join('')}</div>
    </section>`;
  }
  return html || emptyMsg();
}

function renderLatest(items) {
  if (!items.length) return emptyMsg();
  const slice = items.slice(0, state.shown);
  const kind = state.thumbs === 'large' ? '' : 'compact';
  return `<div class="river ${kind}">${slice.map(i => card(i, kind)).join('')}</div>` +
    (items.length > state.shown ? `<button class="show-more" id="showMore">Show more (${items.length - state.shown})</button>` : '');
}

/* List view: dense headline index, one column per source. */
function row(it) {
  const p = PAPER[it.paper];
  const thumb = state.thumbs === 'off' ? '' : `<div class="t" ${needImgAttr(it)}>${mediaFor(it, p)}</div>`;
  return `<li><a class="row" href="${esc(it.link)}" target="_blank" rel="noopener" style="--c:${p.color}" title="${esc(it.summary || it.title)}">
    ${thumb}<div class="rt"><span class="h">${esc(it.title)}</span><span class="m">${isNew(it) ? '<span class="new">New</span> ' : ''}${esc(it.court || it.section)} · ${ago(it.ts)}</span></div></a></li>`;
}
function listColumns(n) {
  if (state.cols !== 'auto') return Math.min(+state.cols, Math.max(n, 1));
  const cs = getComputedStyle($('main'));
  const w = $('main').clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.max(1, Math.min(n, Math.floor(w / 185)));
}
function renderList(items) {
  const papers = visibleSources().filter(p => items.some(i => i.paper === p.id));
  if (!papers.length) return emptyMsg();
  const single = papers.length === 1;
  const cols = single ? 1 : listColumns(papers.length);
  let html = '';
  for (const p of papers) {
    const mine = items.filter(i => i.paper === p.id);
    const n = state.expanded[p.id] || (single ? 90 : +state.listN);
    const more = mine.length > n ? `<a href="#" class="more" data-expand="${p.id}">${mine.length - n} more ↓</a>` : '';
    html += `<section class="col${single ? ' wide' : ''}" data-id="${p.id}" style="--c:${p.color}">
      <div class="col-head" ${single ? '' : dragAttrs(p)}>${single ? '' : grip()}<h2>${esc(single ? p.name : p.name.replace(/^The\s+/, ''))}</h2><span class="count">${mine.length}</span></div>
      <ol>${mine.slice(0, n).map(row).join('')}</ol>${more}
    </section>`;
  }
  return `<div class="index ${cols >= 6 ? 'dense' : ''}" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${html}</div>`;
}
function emptyMsg() {
  if (!SOURCES.length) return '<p class="empty">No sources switched on. Click <b>⊕ Sources</b> to choose some.</p>';
  return '<p class="empty">Nothing matches.</p>';
}

function render() {
  const main = $('main');
  if (!state.items.some(i => PAPER[i.paper])) {
    main.innerHTML = SOURCES.length
      ? `<p class="empty">${state.loading ? 'Loading your papers…' : 'No stories loaded yet. Check the feed status button at the top right.'}</p>`
      : emptyMsg();
    setUpdated();
    return;
  }
  const items = filtered();
  main.innerHTML = state.view === 'front' ? renderFront(items) : state.view === 'list' ? renderList(items) : renderLatest(items);

  main.querySelectorAll('[data-needimg]').forEach(el => io.observe(el));
  main.querySelectorAll('img[data-ph]').forEach(img => {
    img.addEventListener('error', () => { img.parentElement.innerHTML = `<div class="ph">${esc(img.dataset.ph)}</div>`; }, { once: true });
  });
  setUpdated();
}

function hasCourtSwitch() { return SOURCES.some(s => s.feeds.some(f => feedActive(f) && f.routes && !f.fixedOrder && f.routes.some(r => r.key === 'gi'))); }
function renderControls() {
  const cc = $('courtCtl');
  if (cc) { cc.hidden = !hasCourtSwitch(); document.querySelectorAll('#courtSeg button').forEach(b => b.classList.toggle('on', b.dataset.src === state.courtSrc)); }
  if (window.fpApplyTheme) window.fpApplyTheme(state.theme);
  const ts = $('themeSel'); if (ts) ts.value = state.theme;
  document.body.className = 'thumbs-' + state.thumbs + ' view-' + state.view;
  const on = (sel, attr, val) => document.querySelectorAll(sel).forEach(b => b.classList.toggle('on', b.dataset[attr] === String(val)));
  on('#viewSeg button', 'view', state.view);
  on('#thumbSeg button', 'thumbs', state.thumbs);
  on('#colSeg button', 'cols', state.cols);
  on('#nSeg button', 'n', state.listN);
  on('#paidSeg button', 'paid', state.paidPics ? '1' : '0');
  $('paperChips').innerHTML = `<button class="chip ${state.paper === 'all' ? 'on' : ''}" data-paper="all">All</button>` +
    SOURCES.map(p => `<button class="chip ${state.paper === p.id ? 'on' : ''}" data-paper="${p.id}" title="${esc(p.name)}"><span class="dot" style="background:${p.color}"></span>${esc(p.short)}</button>`).join('');
  $('sectionChips').innerHTML = `<button class="chip ${state.section === 'all' ? 'on' : ''}" data-section="all">All sections</button>` +
    SECTIONS.map(s => `<button class="chip ${state.section === s ? 'on' : ''}" data-section="${s}">${s}</button>`).join('');
}

function activeFeeds() {
  const out = [];
  for (const s of SOURCES) for (const f of s.feeds) if (feedActive(f)) out.push({ s, f });
  return out;
}
function renderStatus() {
  const rows = activeFeeds().filter(({ f }) => state.status[f.url]);
  const bad = rows.filter(({ f }) => !state.status[f.url].ok);
  const btn = $('statusBtn');
  btn.textContent = rows.length ? `${rows.length - bad.length}/${rows.length} feeds` : '…';
  btn.classList.toggle('warn', bad.length > 0);
  $('statusPanel').innerHTML = '<table>' + rows.map(({ s, f }) => {
    const st = state.status[f.url];
    const u = st.url || f.url;
    const ok = st.count + (s.court ? ' judgments' : ' stories') + (st.via ? ' · via ' + st.via : '') + (st.note ? ' (' + st.note + ')' : '');
    return `<tr><td>${esc(s.name)}</td><td>${esc(f.label || f.section)}</td><td class="${st.ok ? '' : 'bad'}">${st.ok ? esc(ok) : esc(st.err)}</td><td>${/^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>` : ''}</td></tr>`;
  }).join('') + '</table>';
}

function setUpdated() { updateLive(); }

/* ---------------- Sources manager ---------------- */
let mgrTab = 'mine', catQ = '', catCat = 'all', addType = 'url', found = null;

function openMgr(tab) { if (tab) mgrTab = tab; $('mgr').hidden = false; renderMgr(); }
function closeMgr() { $('mgr').hidden = true; }

function secSelect(sel, attrs = '') {
  return `<select ${attrs}>${SECTIONS.map(s => `<option ${s === sel ? 'selected' : ''}>${s}</option>`).join('')}</select>`;
}
// Court level for a feed added under "Add new", guessed from its name.
function guessSection(t) {
  t = (t || '').toLowerCase();
  if (/international|human rights|justice of the|arbitra|tribunal of the|icj|icc\b/.test(t)) return 'International';
  if (/supreme|final appeal|constitutional|highest|apex/.test(t)) return 'Supreme courts';
  if (/appeal|appellate/.test(t)) return 'Appeal courts';
  if (/district|high court|chancery|commercial|trial|division|magistrat|tribunal|bankruptcy/.test(t)) return 'Trial courts';
  return 'Appeal courts';
}
function guessNewsSection(t) {
  t = (t || '').toLowerCase();
  if (/market|stock|invest/.test(t)) return 'Markets';
  if (/opinion|comment|column|edit|view|idea/.test(t)) return 'Opinion';
  if (/econom/.test(t)) return 'Economy';
  if (/business|compan|industr|corporate/.test(t)) return 'Business';
  if (/world|international|global/.test(t)) return 'World';
  if (/india|nation/.test(t)) return 'India';
  if (/tech|digital|startup/.test(t)) return 'Tech';
  if (/law|legal|court/.test(t)) return 'Law';
  if (/policy|politic|regulat/.test(t)) return 'Policy';
  return 'Top';
}

function renderMgr() {
  document.querySelectorAll('#mgrTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === mgrTab));
  const body = $('mgrBody');
  if (mgrTab === 'mine') body.innerHTML = renderMine();
  else if (mgrTab === 'catalog') { body.innerHTML = renderCatalogShell(); renderCatGrid(); }
  else body.innerHTML = renderAdd();
}

function renderMine() {
  if (!SOURCES.length) return '<p class="empty">No sources yet. Open the Catalogue or Add new.</p>';
  const rows = SOURCES.map((s, i) => {
    const feeds = s.feeds.map(f => {
      const st = state.status[f.url];
      const health = !feedActive(f) ? '' : !st ? '<span class="h-wait">not loaded yet</span>'
        : st.ok ? `<span class="h-ok">${st.count} ${s.court ? 'judgments' : 'stories'}${st.via ? ' via ' + esc(st.via) : ''}</span>` : `<span class="h-bad">${esc(st.err)}</span>`;
      const name = f.label || f.section;
      const label = f.note ? `${name} (${f.note})` : name;
      const where = f.routes ? f.routes.map(r => r.via).join(' / ') : isGN(f.url) ? 'Google News' : hostOf(f.url);
      return `<label class="feed"><input type="checkbox" data-feed="${esc(f.url)}" ${feedActive(f) ? 'checked' : ''}> ${esc(label)} <span class="muted">${esc(where)}</span> ${health}</label>`;
    }).join('');
    return `<div class="src-row" data-id="${s.id}">
      <span class="dot big" style="background:${s.color}"></span>
      <div class="src-main">
        <div class="src-name"><b>${esc(s.name)}</b> <span class="muted">${esc(s.short)} · ${esc(s.cat || 'Custom')}</span>${s.paid ? ' <span class="badge">Paid</span>' : ''}</div>
        <div class="feeds">${feeds}</div>
      </div>
      <div class="src-act">
        <button data-act="up" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
        <button data-act="down" ${i === SOURCES.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
        <button data-act="remove">Remove</button>
      </div>
    </div>`;
  }).join('');
  return `<p class="hint">These appear on your page in this order. Untick a section to hide it. Pick more from the Catalogue, or add any site under Add new.</p>
    <div class="mine">${rows}</div>
    <div class="mgr-foot">
      <button data-act="export">Export my sources</button>
      <button data-act="import">Import</button>
      <button data-act="reset">Reset to the default courts</button>
    </div>`;
}

function renderCatalogShell() {
  return `<div class="cat-bar">
      <input id="catSearch" type="search" placeholder="Search ${CATALOG.length} sources" value="${esc(catQ)}" autocomplete="off">
      <div class="chips">
        <button class="chip ${catCat === 'all' ? 'on' : ''}" data-cat="all">All</button>
        ${CATEGORIES.map(c => `<button class="chip ${catCat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        <button class="chip ${catCat === 'free' ? 'on' : ''}" data-cat="free">Free only</button>
      </div>
    </div>
    <div id="catGrid" class="cat-grid"></div>
    <p class="hint">"Google News" means the publisher has no public feed of its own, so headlines come through a Google News search of that site, without pictures.</p>`;
}
function renderCatGrid() {
  const q = catQ.trim().toLowerCase();
  const list = CATALOG.map(fullSource).filter(s =>
    (catCat === 'all' || (catCat === 'free' ? !s.paid : s.cat === catCat)) &&
    (!q || s.name.toLowerCase().includes(q) || s.cat.toLowerCase().includes(q)));
  $('catGrid').innerHTML = list.map(s => {
    const added = cfg.enabled.includes(s.id);
    const secs = [...new Set(s.feeds.filter(f => f.enabled !== false).map(f => f.section))].join(' · ');
    const viaGN = s.feeds.every(f => isGN(f.url));
    return `<div class="cat-card ${added ? 'added' : ''}" style="--c:${s.color}">
      <div class="cat-top"><span class="dot" style="background:${s.color}"></span><b>${esc(s.name)}</b></div>
      <div class="muted small">${esc(s.cat)} ${s.paid ? '<span class="badge">Paid</span>' : '<span class="badge free">Free</span>'} ${viaGN ? '<span class="badge gn">Google News</span>' : ''}</div>
      <div class="small">${esc(secs)}</div>
      <button data-toggle="${s.id}" class="${added ? 'on' : ''}">${added ? '✓ Added' : '+ Add'}</button>
    </div>`;
  }).join('') || '<p class="empty">No match.</p>';
}

function renderAdd() {
  const tabs = `<div class="seg" id="addTypes">
    <button data-type="url" class="${addType === 'url' ? 'on' : ''}">Website or RSS feed</button>
    <button data-type="gsite" class="${addType === 'gsite' ? 'on' : ''}">Google News: a website</button>
    <button data-type="gtopic" class="${addType === 'gtopic' ? 'on' : ''}">Google News: topic or keyword</button>
  </div>`;
  let form = '';
  if (addType === 'url') {
    form = `<p class="hint">Paste a site's address (e.g. <i>thehindubusinessline.com</i>) or a feed address. The page looks for the site's RSS or Atom feeds and lets you pick which to add. This is the best option, because feeds usually include pictures.</p>
      <div class="add-line"><input id="addUrl" placeholder="Website or feed address" autocomplete="off"><button id="findBtn" class="primary">Find feeds</button></div>
      <div id="found">${found ? renderFound() : ''}</div>`;
  } else if (addType === 'gsite') {
    form = `<p class="hint">For sites with no RSS feed. Headlines come from a Google News search of that site over the last three days. No pictures. You can narrow to a section, e.g. <i>reuters.com/markets</i>.</p>
      <div class="add-grid">
        <label>Site<input id="gSite" placeholder="e.g. reuters.com or reuters.com/markets" autocomplete="off"></label>
        <label>Name<input id="gName" placeholder="e.g. Reuters Markets"></label>
        <label>Short label<input id="gShort" placeholder="e.g. RTRS" maxlength="6"></label>
        <label>Section${secSelect('Appeal courts', 'id="gSec"')}</label>
      </div>
      <button id="saveGSite" class="primary">Add source</button>`;
  } else {
    form = `<p class="hint">Track any company, person or subject across all news sites, e.g. a client name. Use quotes for exact phrases and OR between alternatives: <i>"Tata Steel" OR "APL Apollo"</i>. You can limit to a site by adding <i>site:livemint.com</i>.</p>
      <div class="add-grid">
        <label class="wide">Topic or keywords<input id="tQuery" placeholder='e.g. "Tata Steel" OR "APL Apollo"' autocomplete="off"></label>
        <label>Name<input id="tName" placeholder="e.g. Tata Steel watch"></label>
        <label>Short label<input id="tShort" placeholder="e.g. TSTL" maxlength="6"></label>
        <label>Section${secSelect('Appeal courts', 'id="tSec"')}</label>
      </div>
      <button id="saveTopic" class="primary">Add topic</button>`;
  }
  return tabs + `<div class="add-form">${form}<div id="addMsg" class="add-msg"></div></div>`;
}
function renderFound() {
  if (!found.feeds.length) return `<p class="add-msg bad">No feed found on ${esc(found.site)}. Try "Google News: a website" instead.</p>`;
  return `<div class="add-grid">
      <label>Name<input id="fName" value="${esc(found.title)}"></label>
      <label>Short label<input id="fShort" maxlength="6" placeholder="auto"></label>
    </div>
    <div class="found-list">${found.feeds.map((f, i) => `
      <div class="found-row">
        <label><input type="checkbox" data-fi="${i}" ${i < 6 ? 'checked' : ''}> <b>${esc(f.title || 'Feed')}</b> <span class="muted small">${esc(f.url)}</span></label>
        ${secSelect(guessSection(f.title + ' ' + f.url), `data-fs="${i}"`)}
      </div>`).join('')}</div>
    <button id="saveFound" class="primary">Add selected</button>`;
}

async function discover(input) {
  let url = input.trim();
  if (!url) throw new Error('Enter an address');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const text = await fetchText(url);
  const feedTitleOf = t => {
    const d = new DOMParser().parseFromString(t, 'text/xml');
    const ch = d.getElementsByTagName('channel')[0] || d.documentElement;
    const tt = ch && [...ch.children].find(c => c.localName === 'title');
    return tt ? htmlToText(tt.textContent) : '';
  };
  if (looksLikeFeed(text)) return { site: hostOf(url), title: feedTitleOf(text) || hostOf(url), feeds: [{ url, title: feedTitleOf(text) }] };

  const doc = new DOMParser().parseFromString(text, 'text/html');
  const title = (doc.querySelector('meta[property="og:site_name"]')?.content || doc.title || hostOf(url)).split(/\s[|\-–:]\s/)[0].trim();
  let feeds = [...doc.querySelectorAll('link[rel~="alternate"][href]')]
    .filter(l => /rss|atom|xml/i.test(l.getAttribute('type') || ''))
    .map(l => ({ url: absUrl(l.getAttribute('href'), url), title: l.getAttribute('title') || '' }));
  if (!feeds.length) {
    for (const p of ['/feed', '/feed/', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml', '/stories.rss', '/feeds/posts/default']) {
      const u = new URL(p, url).href;
      try { const t = await fetchText(u); if (looksLikeFeed(t)) { feeds.push({ url: u, title: feedTitleOf(t) }); break; } } catch (e) {}
    }
  }
  const seen = new Set();
  feeds = feeds.filter(f => f.url && !seen.has(f.url) && seen.add(f.url) && !/comments/i.test(f.url + f.title));
  return { site: hostOf(url), title, feeds };
}

function addCustom(name, short, feeds) {
  const id = 'c_' + Date.now().toString(36);
  // Treated like the built-in courts: checked at most every 30 minutes, no picture lookups,
  // and the court's name shown on each judgment.
  feeds = feeds.map(f => ({ label: name, ...f }));
  cfg.custom.push({ id, name, short: short || undefined, cat: 'Custom', court: true, feeds });
  cfg.enabled.push(id);
  applyCfg([id]);
  return id;
}
function addMsg(t, bad) { const m = $('addMsg'); if (m) { m.textContent = t; m.className = 'add-msg' + (bad ? ' bad' : ' good'); } }

function wireMgr() {
  $('sourcesBtn').addEventListener('click', () => openMgr());
  $('mgrClose').addEventListener('click', closeMgr);
  $('mgr').addEventListener('click', e => { if (e.target.id === 'mgr') closeMgr(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('mgr').hidden) closeMgr(); });
  $('mgrTabs').addEventListener('click', e => { const t = e.target.closest('button')?.dataset.tab; if (t) { mgrTab = t; renderMgr(); } });

  const body = $('mgrBody');
  body.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const row = b.closest('.src-row');
    const act = b.dataset.act;
    if (row && act) {
      const id = row.dataset.id, i = cfg.enabled.indexOf(id);
      if (act === 'up' && i > 0) [cfg.enabled[i - 1], cfg.enabled[i]] = [cfg.enabled[i], cfg.enabled[i - 1]];
      if (act === 'down' && i < cfg.enabled.length - 1) [cfg.enabled[i + 1], cfg.enabled[i]] = [cfg.enabled[i], cfg.enabled[i + 1]];
      if (act === 'remove') {
        cfg.enabled.splice(i, 1);
        cfg.custom = cfg.custom.filter(c => c.id !== id);   // custom sources are deleted; catalogue ones go back to the catalogue
      }
      applyCfg(); renderMgr(); return;
    }
    if (act === 'export') {
      const blob = new Blob([JSON.stringify({ app: 'front-page', version: 2, ...cfg }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'front-page-sources.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000); return;
    }
    if (act === 'import') { $('importFile').click(); return; }
    if (act === 'reset') {
      if (!confirmInline(b, 'Click again to reset')) return;
      cfg = { enabled: [...DEFAULT_ENABLED], custom: [], feedOn: {} };
      applyCfg(DEFAULT_ENABLED); renderMgr(); return;
    }
    if (b.dataset.cat) { catCat = b.dataset.cat; body.querySelectorAll('[data-cat]').forEach(c => c.classList.toggle('on', c === b)); renderCatGrid(); return; }
    if (b.dataset.toggle) {
      const id = b.dataset.toggle;
      if (cfg.enabled.includes(id)) { cfg.enabled = cfg.enabled.filter(x => x !== id); applyCfg(); }
      else { cfg.enabled.push(id); applyCfg([id]); }
      renderCatGrid(); return;
    }
    if (b.dataset.type) { addType = b.dataset.type; found = null; renderMgr(); return; }
    if (b.id === 'findBtn') {
      const v = $('addUrl').value;
      addMsg('Looking for feeds…');
      try { found = await discover(v); $('found').innerHTML = renderFound(); addMsg(found.feeds.length ? `Found ${found.feeds.length} feed(s).` : '', !found.feeds.length); }
      catch (err) { found = null; $('found').innerHTML = ''; addMsg('Could not open that address: ' + err.message, true); }
      return;
    }
    if (b.id === 'saveFound' && found) {
      const feeds = found.feeds.map((f, i) => ({ url: f.url, section: body.querySelector(`[data-fs="${i}"]`).value, on: body.querySelector(`[data-fi="${i}"]`).checked }))
        .filter(f => f.on).map(({ url, section }) => ({ url, section }));
      if (!feeds.length) return addMsg('Tick at least one feed.', true);
      addCustom($('fName').value.trim() || found.title, $('fShort').value.trim(), feeds);
      found = null; $('found').innerHTML = ''; $('addUrl').value = '';
      addMsg('Added. It is now on your page and under My sources.');
      return;
    }
    if (b.id === 'saveGSite') {
      const site = $('gSite').value.trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
      if (!site) return addMsg('Enter a site.', true);
      addCustom($('gName').value.trim() || site, $('gShort').value.trim(), [{ url: gn('site:' + site), section: $('gSec').value }]);
      addMsg('Added ' + site + '.'); $('gSite').value = ''; $('gName').value = ''; $('gShort').value = '';
      return;
    }
    if (b.id === 'saveTopic') {
      const q = $('tQuery').value.trim();
      if (!q) return addMsg('Enter a topic or keywords.', true);
      const name = $('tName').value.trim() || q.replace(/["()]/g, '').split(/\s+OR\s+/i)[0].trim();
      addCustom(name, $('tShort').value.trim(), [{ url: gn(q), section: $('tSec').value }]);
      addMsg('Added "' + name + '".'); $('tQuery').value = ''; $('tName').value = ''; $('tShort').value = '';
    }
  });
  body.addEventListener('change', e => {
    const f = e.target.dataset.feed;
    if (f) {
      cfg.feedOn[f] = e.target.checked;
      const src = e.target.closest('.src-row').dataset.id;
      applyCfg(e.target.checked ? [src] : null);
    }
  });
  body.addEventListener('input', e => { if (e.target.id === 'catSearch') { catQ = e.target.value; renderCatGrid(); } });
  body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'addUrl') $('findBtn').click(); });

  $('importFile').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.enabled) || !Array.isArray(data.custom)) throw new Error('not a Front Page sources file');
      cfg = { enabled: data.enabled, custom: data.custom, feedOn: data.feedOn || {} };
      applyCfg(); refresh({ force: true }); renderMgr();
    } catch (err) { alertInline('Import failed: ' + err.message); }
  });
}
function confirmInline(btn, text) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 3000);
  return false;
}
function alertInline(t) { const f = document.querySelector('.mgr-foot'); if (f) { const p = document.createElement('p'); p.className = 'add-msg bad'; p.textContent = t; f.append(p); } }

/* ---------------- drag to reposition sources ----------------
   Drag a source's name (band heading on Front page, column heading in List)
   onto another source to put it before or after that one. */
let dragId = null;
function wireDrag() {
  const main = $('main');
  const clear = () => main.querySelectorAll('.drop-before,.drop-after,.dragging').forEach(el => el.classList.remove('drop-before', 'drop-after', 'dragging'));
  main.addEventListener('dragstart', e => {
    const h = e.target.closest && e.target.closest('[data-drag]');
    if (!h) return;
    dragId = h.dataset.drag;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    h.closest('[data-id]').classList.add('dragging');
  });
  main.addEventListener('dragover', e => {
    if (!dragId) return;
    const t = e.target.closest('[data-id]');
    if (!t || t.dataset.id === dragId) return;
    e.preventDefault();
    const r = t.getBoundingClientRect();
    const horizontal = t.classList.contains('col');
    const before = horizontal ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
    main.querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
    t.classList.add(before ? 'drop-before' : 'drop-after');
  });
  main.addEventListener('drop', e => {
    if (!dragId) return;
    e.preventDefault();
    const t = main.querySelector('.drop-before,.drop-after');
    if (t) {
      const before = t.classList.contains('drop-before');
      const order = cfg.enabled.filter(id => id !== dragId);
      const idx = order.indexOf(t.dataset.id);
      order.splice(before ? idx : idx + 1, 0, dragId);
      cfg.enabled = order;
      applyCfg();
    }
    dragId = null; clear();
  });
  main.addEventListener('dragend', () => { dragId = null; clear(); });
}

/* ---------------- open on new tab: Yes / No ----------------
   The setting lives in extension storage (key fp_newtab). background.js reads
   it each time you open a new tab: Yes shows this page, No leaves Chrome's
   normal new tab page alone. */
const NTP_KEY = 'fp_newtab';
async function initNtp() {
  const v = await sget(NTP_KEY);
  showNtp(v === true);   // default: No
  $('ntpSeg').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const on = b.dataset.ntp === '1';
    await sset(NTP_KEY, on);
    showNtp(on);
  });
}
function showNtp(on) { document.querySelectorAll('#ntpSeg button').forEach(b => b.classList.toggle('on', (b.dataset.ntp === '1') === on)); }

/* ---------------- wiring ---------------- */
function wire() {
  $('dateline').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const seg = (id, attr, key, cast = v => v) => $(id).addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset[attr]; if (v === undefined) return;
    state[key] = cast(v); state.shown = PAGE; state.expanded = {}; savePrefs(); renderControls(); render(); window.scrollTo(0, 0);
  });
  seg('viewSeg', 'view', 'view');
  seg('thumbSeg', 'thumbs', 'thumbs');
  seg('colSeg', 'cols', 'cols');
  seg('nSeg', 'n', 'listN', v => +v);
  seg('paidSeg', 'paid', 'paidPics', v => v === '1');
  seg('paperChips', 'paper', 'paper');
  seg('sectionChips', 'section', 'section');

  $('main').addEventListener('click', e => {
    const more = e.target.closest('[data-more]');
    if (more) {
      e.preventDefault();
      state.view = 'latest'; state.paper = more.dataset.more; state.shown = PAGE;
      savePrefs(); renderControls(); render(); window.scrollTo(0, 0); return;
    }
    const exp = e.target.closest('[data-expand]');
    if (exp) { e.preventDefault(); const id = exp.dataset.expand; state.expanded[id] = (state.expanded[id] || +state.listN) + 20; render(); return; }
    if (e.target.id === 'showMore') { state.shown += PAGE; render(); }
  });

  let t;
  $('search').addEventListener('input', e => {
    clearTimeout(t); t = setTimeout(() => { state.q = e.target.value; state.shown = PAGE; render(); }, 150);
  });
  $('liveBtn').addEventListener('click', e => { e.stopPropagation(); $('liveMenu').hidden = !$('liveMenu').hidden; });
  document.addEventListener('click', e => { if (!e.target.closest('.live-wrap')) $('liveMenu').hidden = true; });
  $('intSeg').addEventListener('click', e => {
    const v = e.target.closest('button')?.dataset.int; if (v === undefined) return;
    state.autoSec = +v; savePrefs(); scheduleNext(state.at || Date.now()); updateLive();
  });
  $('refreshNow').addEventListener('click', () => { $('liveMenu').hidden = true; refresh({ force: true }); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.autoSec && Date.now() >= state.nextAt) refresh();
    updateLive();
  });
  setInterval(tick, 1000);
  wireDrag();
  initNtp();
  $('courtSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.src === state.courtSrc) return;
    state.courtSrc = b.dataset.src; savePrefs(); renderControls();
    const ids = [];
    for (const s of SOURCES) for (const f of s.feeds) if (f.routes) { delete state.lastFetch[f.url]; if (!ids.includes(s.id)) ids.push(s.id); }
    if (ids.length) refresh({ onlyIds: ids });
  });
  $('themeSel').addEventListener('change', e => { state.theme = e.target.value; savePrefs(); renderControls(); });
  $('statusBtn').addEventListener('click', () => { $('statusPanel').hidden = !$('statusPanel').hidden; });
  let rt;
  window.addEventListener('resize', () => { if (state.view === 'list' && state.cols === 'auto') { clearTimeout(rt); rt = setTimeout(render, 150); } });
  wireMgr();
}

(async function init() {
  loadPrefs();
  if (![0, 60, 120, 300].includes(state.autoSec)) state.autoSec = 120;
  const saved = await sget(CFG_KEY);
  if (saved && Array.isArray(saved.enabled)) cfg = { enabled: saved.enabled, custom: saved.custom || [], feedOn: saved.feedOn || {} };
  rebuild();
  wire();
  renderControls();
  imgCache = (await sget(IMG_KEY)) || {};
  const cached = await sget(CACHE_KEY);
  if (cached && cached.items && cached.items.length) {
    adoptCache(cached);
    render(); renderStatus();
  }
  // Refresh now if the shared cache is older than the interval (or empty).
  scheduleNext(state.at);
  if (!state.at || !state.autoSec || Date.now() >= state.nextAt) refresh({ force: !state.at });
  updateLive();
})();
