// Live data: ESPN's scoreboard is primary, NCAA.com is the cross-check and backup.
// NCAA.com does not allow direct reads from a web page, so netlify/functions/ncaa.mjs fetches it for us.
const ESPN_URL = d => `https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=${d}&groups=80&limit=100`;
const NCAA_URL = '/api/ncaa', ODDS_URL = '/api/odds';
const CACHE = 'bowlpool14.v1', MIN = 60e3, HOUR = 60 * MIN;
const etDay = ms => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'}).format(ms); // 2026-12-30
const store = {get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
const Feed = {espn: {}, ncaa: {}, espnOk: 0, ncaaOk: 0, espnErr: 0, ncaaErr: 0, ncaaTry: 0, odds: {}, oddsTry: 0, oddsErr: 0, lastFull: 0, problems: [], busy: false, timer: 0, onchange() {}, matched: {}};
{ const c = store.get(CACHE); if (c && c.espn) { Feed.espn = c.espn; Feed.ncaa = c.ncaa || {}; Feed.espnOk = c.espnOk || 0; Feed.ncaaOk = c.ncaaOk || 0; Feed.odds = c.odds || {}; for (const k in Feed.espn) Feed.espn[k].stale = true; for (const k in Feed.ncaa) Feed.ncaa[k].stale = true; } }
async function getJson(url) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 15000);
  try { const r = await fetch(url, {signal: ac.signal, cache: 'no-store', credentials: 'omit'}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(to); }
}
const kick = g => { const r = State.recs[g.id]; return r && r.t || g.t; };
const undecided = () => GAMES.filter(g => !State.winners[g.id]);
function isActive(now = Date.now()) { return undecided().some(g => { const r = State.recs[g.id], k = kick(g); return r.status === 'live' || (r.status !== 'postponed' && now > k - 10 * MIN && now < k + 8 * HOUR); }); }
async function refresh(full) {
  if (Feed.busy) return; Feed.busy = true;
  const now = Date.now(); full = full || now - Feed.lastFull > 30 * MIN;
  const days = new Set();
  for (const g of GAMES) {
    const k = kick(g), open = !State.winners[g.id], live = State.recs[g.id].status === 'live';
    if (full ? open || now - k < 48 * HOUR && k < now : live || (open && now > k - 10 * MIN && now < k + 8 * HOUR) || (!open && now - k < 6 * HOUR && k < now)) days.add(etDay(k).replaceAll('-', ''));
  }
  if (!days.size) days.add(etDay(now).replaceAll('-', ''));
  const res = await Promise.allSettled([...days].map(d => getJson(ESPN_URL(d))));
  const good = res.filter(r => r.status === 'fulfilled');
  if (full) Feed.problems = [];
  for (const r of good) { const p = parseEspn(r.value); for (const id in p.recs) { const old = Feed.espn[id], r = p.recs[id];
      if (old && !old.stale && r.status === 'pre' && old.status === 'live') continue; // an out-of-date copy from ESPN's cache
      if (!r.line && old && old.line && old.a === r.a && old.h === r.h) r.line = old.line; // ESPN drops the spread at kickoff
      Feed.espn[id] = r; Feed.matched[id] = p.recs[id].eid; } for (const x of p.problems) if (!Feed.problems.includes(x)) Feed.problems.push(x); }
  if (good.length === res.length) { Feed.espnOk = Date.now(); Feed.espnErr = 0; if (full) Feed.lastFull = now; }
  else { Feed.espnErr++; res.forEach((r, i) => { if (r.status === 'rejected') for (const g of GAMES) if (Feed.espn[g.id] && etDay(kick(g)).replaceAll('-', '') === [...days][i]) Feed.espn[g.id].stale = true; }); }
  // the cross-check runs when something needs confirming, when ESPN is down, or every 10 minutes
  const need = Feed.espnErr || GAMES.some(g => { const r = Feed.espn[g.id], n = Feed.ncaa[g.id]; return r && r.status === 'final' && !(n && n.status === 'final') && Date.now() - r.t < 24 * HOUR; });
  if (full || (need && Date.now() - Feed.ncaaTry > 60e3) || Date.now() - Feed.ncaaTry > 10 * MIN) {
    Feed.ncaaTry = Date.now();
    try { const j = await getJson(NCAA_URL), p = parseNcaa(j); Object.assign(Feed.ncaa, p.recs); Feed.ncaaOk = +j.fetched || 0; Feed.ncaaErr = 0; } catch { Feed.ncaaErr++; for (const k in Feed.ncaa) Feed.ncaa[k].stale = true; }
  }
  const live = Object.values(Feed.espn).filter(r => r.status === 'live' && r.eid && !r.stale).map(r => r.eid).sort();
  if (full || Date.now() - Feed.oddsTry > (live.length ? 50e3 : 5 * MIN)) {
    Feed.oddsTry = Date.now();
    try { const j = await getJson(ODDS_URL + (live.length ? '?live=' + live.join(',') : '')); const byTeam = o => o && Object.fromEntries(Object.entries(o).filter(([k]) => BY_ESPN[k]).map(([k, v]) => [BY_ESPN[k], v]));
      Feed.odds = {fetched: +j.fetched || 0, title: byTeam(j.title) || Feed.odds.title, reach: j.title ? byTeam(j.reach) : Feed.odds.reach, lines: {...Feed.odds.lines, ...j.lines}}; Feed.oddsErr = 0; } catch { Feed.oddsErr++; }
  }
  store.set(CACHE, {espn: Feed.espn, ncaa: Feed.ncaa, odds: Feed.odds, espnOk: Feed.espnOk, ncaaOk: Feed.ncaaOk});
  Feed.busy = false; Feed.onchange(); schedule();
}
function nextDelay(now = Date.now()) {
  if (Feed.espnErr) return Math.min(30e3 * 2 ** (Feed.espnErr - 1), 5 * MIN);
  if (isActive(now)) return 30e3;
  const next = Math.min(...undecided().map(kick).filter(k => k > now), Infinity);
  return Math.max(30e3, Math.min(10 * MIN, next - 10 * MIN - now));
}
function schedule() { clearTimeout(Feed.timer); if (document.hidden || !undecided().length && Feed.espnOk) return; Feed.timer = setTimeout(refresh, nextDelay()); }
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(Feed.timer); else if (Date.now() - Feed.espnOk > 25e3) refresh(); else schedule(); });
addEventListener('online', () => refresh(true));
function feedHealth(now = Date.now()) {
  const ok = Math.max(Feed.espnOk, Feed.espnErr ? Feed.ncaaOk : 0);
  if (!ok) return {k: Feed.espnErr ? 'bad' : 'warn', text: Feed.espnErr ? 'Live scores unavailable. Showing results saved Dec 30.' : 'Connecting to live scores…'};
  const limit = isActive(now) ? 3 * MIN : 25 * MIN;
  if (Feed.espnErr) return Feed.ncaaErr || Feed.ncaaOk < now - 25 * MIN ? {k: 'bad', text: 'Score feed interrupted. Showing the last verified results.'} : {k: 'warn', text: 'ESPN interrupted. Using NCAA.com as backup.'};
  if (now - ok > limit) return {k: 'warn', text: 'Scores may be delayed.'};
  return {k: '', text: isActive(now) ? 'Scores current, checking every 30 seconds' : 'Scores current'};
}
