// NCAA.com does not allow direct reads from a web page, so the site asks this function instead.
const URL_ = 'https://ncaa-api.henrygd.me/scoreboard/football/fbs/2026/P/all-conf';
export default async () => {
  try {
    const r = await fetch(URL_, {signal: AbortSignal.timeout(8000)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j.games) || j.games.length < 20) throw new Error('unexpected data');
    return Response.json({fetched: Date.now(), games: j.games}, {headers: {'Cache-Control': 'no-cache', 'Netlify-CDN-Cache-Control': 'public, max-age=60'}});
  } catch (e) {
    return Response.json({error: String(e.message)}, {status: 502, headers: {'Cache-Control': 'no-store'}});
  }
};
export const config = {path: '/api/ncaa'};
