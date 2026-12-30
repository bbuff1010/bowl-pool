// Betting lines for the odds model. DraftKings prices as published by ESPN: title futures, odds to reach the final,
// and current lines for games in progress (?live=eventId,eventId).
const CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/';
const get = async u => { const r = await fetch(u, {signal: AbortSignal.timeout(7000)}); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const num = v => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? n : null; };
export function futures(j) {
  const out = {title: null, reach: null};
  for (const it of j.items || []) {
    const books = it.futures?.[0]?.books; if (!Array.isArray(books)) continue;
    const label = `${it.name} ${it.displayName}`;
    const key = /reach the championship/i.test(label) ? 'reach' : it.type === 'winLeague' || /championship winner/i.test(label) ? 'title' : null; if (!key) continue;
    out[key] = Object.fromEntries(books.map(b => [String(b.team?.$ref || '').match(/teams\/(\d+)/)?.[1], num(b.value)]).filter(x => x[0] && x[1]));
  }
  return out;
}
export function line(j) {
  const live = (j.items || []).find(i => /live/i.test(i.provider?.name)), pre = (j.items || []).find(i => !/live/i.test(i.provider?.name)), o = {};
  if (pre) { o.pre = num(pre.spread); o.ou = num(pre.overUnder); }
  if (live) { o.spread = num(live.spread); o.mlH = num(live.homeTeamOdds?.current?.moneyLine?.american ?? live.homeTeamOdds?.moneyLine); o.mlA = num(live.awayTeamOdds?.current?.moneyLine?.american ?? live.awayTeamOdds?.moneyLine); }
  return o;
}
export default async req => {
  const ids = (new URL(req.url).searchParams.get('live') || '').split(',').filter(x => /^\d{6,12}$/.test(x)).slice(0, 5);
  const [f, ...l] = await Promise.allSettled([get(CORE + 'seasons/2026/futures?limit=50'), ...ids.map(id => get(`${CORE}events/${id}/competitions/${id}/odds?limit=10`))]);
  if ([f, ...l].every(x => x.status === 'rejected')) return Response.json({error: String(f.reason?.message)}, {status: 502, headers: {'Cache-Control': 'no-store'}});
  const lines = {}; l.forEach((x, i) => { if (x.status === 'fulfilled') lines[ids[i]] = line(x.value); });
  return Response.json({fetched: Date.now(), ...(f.status === 'fulfilled' ? futures(f.value) : {}), lines}, {headers: {'Cache-Control': 'no-cache', 'Netlify-CDN-Cache-Control': `public, max-age=${ids.length ? 45 : 240}`}});
};
export const config = {path: '/api/odds'};
