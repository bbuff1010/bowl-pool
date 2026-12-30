// Scoring engine. No page or network code here, so it can be tested on its own.
const etToMs = s => { // "2026-12-30T11:30" in Eastern Standard Time (bowl season is all EST)
  return Date.parse(s + ':00-05:00');
};
const GAMES = [
  ...PICKEM.map((r, i) => ({id: 'g' + (i + 1), idx: i, kind: 'pickem', round: 0, pts: RULES.pickem, bowl: r[0], away: r[1], home: r[2], t: etToMs(r[3]), espn: r[4], base: r[5] == null ? null : [r[5], r[6]]})),
  ...PLAYOFF.map((r, i) => ({id: r[0], idx: 36 + i, kind: 'playoff', round: r[1], pts: RULES.round[r[1]], bowl: r[2], away: r[3], home: r[4], t: etToMs(r[5]), espn: r[6], base: r[7] == null ? null : [r[7], r[8]], note: r[9]})),
];
const GAME = Object.fromEntries(GAMES.map(g => [g.id, g]));
const PO = PLAYOFF.map(r => r[0]);
const ROUND_NAME = {1: 'First round', 2: 'Quarterfinal', 3: 'Semifinal', 4: 'Championship'};
const ENTRIES = ENTRIES_RAW.trim().split('\n').map((line, i) => {
  const [name, pk, po, tb] = line.split('|');
  const picks = {};
  pk.split(' ').forEach((c, k) => { picks['g' + (k + 1)] = c; });
  po.split(' ').forEach((c, k) => { picks[PO[k]] = c; });
  return {i, name, picks, tb: +tb};
});

// `winners` maps game id -> team code, or 'NONE' for a tie / cancelled game (no points to anyone).
function sideTeam(ref, winners) { // resolves '<q1' to the winner of q1
  if (ref[0] !== '<') return ref;
  const w = winners[ref.slice(1)];
  return w && w !== 'NONE' ? w : null;
}
const teamsOf = (g, winners) => [sideTeam(g.away, winners), sideTeam(g.home, winners)];
function candidates(g, winners) { // every team that can still play in this game
  const from = ref => {
    if (ref[0] !== '<') return [ref];
    const id = ref.slice(1), w = winners[id];
    return w ? (w === 'NONE' ? [] : [w]) : candidates(GAME[id], winners);
  };
  return [...from(g.away), ...from(g.home)];
}
// pick status: 'won' | 'lost' | 'open' | 'dead' (game not played yet but the picked team is out)
function pickState(e, g, winners) {
  const w = winners[g.id], p = e.picks[g.id];
  if (w) return w === p ? 'won' : w === 'NONE' ? 'void' : 'lost';
  return candidates(g, winners).includes(p) ? 'open' : 'dead';
}
function tally(e, winners) {
  const r = {e, name: e.name, pts: 0, pick: 0, po: 0, won: 0, lost: 0, open: 0, dead: 0, avail: 0};
  for (const g of GAMES) {
    const s = pickState(e, g, winners);
    if (s === 'won') { r.pts += g.pts; r.won++; g.kind === 'pickem' ? r.pick += g.pts : r.po += g.pts; }
    else if (s === 'lost') r.lost++;
    else if (s === 'open') { r.open++; r.avail += g.pts; }
    else if (s === 'dead') r.dead++;
  }
  r.max = r.pts + r.avail;
  r.pct = r.won + r.lost ? r.won / (r.won + r.lost) : 0;
  return r;
}
// titleTotal: combined points in the championship game, once known. Closest guess wins a tie.
function standings(winners, titleTotal = null) {
  const rows = ENTRIES.map(e => tally(e, winners));
  const tb = r => titleTotal == null ? 0 : Math.abs(r.e.tb - titleTotal);
  rows.sort((a, b) => b.pts - a.pts || tb(a) - tb(b) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  const same = (a, b) => a.pts === b.pts && tb(a) === tb(b);
  rows.forEach((r, i) => {
    r.rank = i && same(r, rows[i - 1]) ? rows[i - 1].rank : i + 1;
    r.behind = rows[0].pts - r.pts;
  });
  rows.forEach((r, i) => { r.tied = (i > 0 && same(r, rows[i - 1])) || (i < rows.length - 1 && same(r, rows[i + 1])); });
  return rows;
}
const rankLabel = r => (r.tied ? 'T' : '') + r.rank;

// Plays out every possible combination of the undecided games (at most 2^17).
// win[i]: share of combinations in which entry i finishes first, each game a coin flip, ties split evenly.
// alive[i]: entry i can still finish first or tied for first. cond[game][team]: the same shares given that result.
function outlook(winners, titleTotal = null) {
  const n = ENTRIES.length;
  const base = ENTRIES.map(e => tally(e, winners).pts);
  const openPick = GAMES.filter(g => g.kind === 'pickem' && !winners[g.id]);
  const openPo = GAMES.filter(g => g.kind === 'playoff' && !winners[g.id]); // in bracket order
  // pick'em block
  const kp = openPick.length, NP = 1 << kp;
  const P = new Uint8Array(NP * n);
  for (let m = 0; m < NP; m++) for (let k = 0; k < kp; k++) {
    const g = openPick[k], w = m >> k & 1 ? g.home : g.away;
    for (let i = 0; i < n; i++) if (ENTRIES[i].picks[g.id] === w) P[m * n + i] += g.pts;
  }
  // playoff block
  const branches = [];
  (function walk(k, w, add) {
    if (k === openPo.length) { branches.push({w: {...w}, add: add.slice()}); return; }
    const g = openPo[k];
    for (const c of teamsOf(g, w)) {
      const a2 = add.slice();
      for (let i = 0; i < n; i++) if (ENTRIES[i].picks[g.id] === c) a2[i] += g.pts;
      w[g.id] = c; walk(k + 1, w, a2); delete w[g.id];
    }
  })(0, {...winners}, new Array(n).fill(0));
  const total = NP * branches.length;
  const win = new Float64Array(n), best = new Uint8Array(n).fill(99), worst = new Uint8Array(n);
  const cw = {}, cn = {};
  for (const g of [...openPick, ...openPo]) { cw[g.id] = {}; cn[g.id] = {}; }
  const pickAgg = openPick.map(() => [new Float64Array(n), new Float64Array(n)]);
  const pts = new Int16Array(n), hist = new Uint8Array(128);
  const over = titleTotal != null && !openPo.length;
  for (const br of branches) {
    const bw = new Float64Array(n);
    for (let m = 0; m < NP; m++) {
      let top = -1, cnt = 0;
      hist.fill(0);
      for (let i = 0; i < n; i++) {
        const v = base[i] + br.add[i] + P[m * n + i];
        pts[i] = v; hist[v]++;
        if (v > top) { top = v; cnt = 1; } else if (v === top) cnt++;
      }
      let above = 0;
      for (let v = top; v >= 0; v--) if (hist[v]) { const c = hist[v]; hist[v] = above + 1; above += c; }
      let champs = null;
      if (over && cnt > 1) { // title game already played: the tiebreaker is known
        let bd = 1e9; for (let i = 0; i < n; i++) if (pts[i] === top) bd = Math.min(bd, Math.abs(ENTRIES[i].tb - titleTotal));
        champs = new Set(); for (let i = 0; i < n; i++) if (pts[i] === top && Math.abs(ENTRIES[i].tb - titleTotal) === bd) champs.add(i);
        cnt = champs.size;
      }
      for (let i = 0; i < n; i++) {
        const r = hist[pts[i]];
        if (r < best[i]) best[i] = r;
        if (r > worst[i]) worst[i] = r;
        if (pts[i] === top && (!champs || champs.has(i))) {
          const s = 1 / cnt; bw[i] += s;
          for (let k = 0; k < kp; k++) pickAgg[k][m >> k & 1][i] += s;
        }
      }
    }
    for (let i = 0; i < n; i++) win[i] += bw[i];
    for (const g of openPo) {
      const c = br.w[g.id];
      (cw[g.id][c] ||= new Float64Array(n)); cn[g.id][c] = (cn[g.id][c] || 0) + NP;
      for (let i = 0; i < n; i++) cw[g.id][c][i] += bw[i];
    }
  }
  const cond = {};
  openPick.forEach((g, k) => { cond[g.id] = {[g.away]: Array.from(pickAgg[k][0], v => v / (total / 2)), [g.home]: Array.from(pickAgg[k][1], v => v / (total / 2))}; });
  for (const g of openPo) { cond[g.id] = {}; for (const c in cw[g.id]) cond[g.id][c] = Array.from(cw[g.id][c], v => v / cn[g.id][c]); }
  return {total, win: Array.from(win, v => v / total), alive: Array.from(win, v => v > 0), best: [...best], worst: [...worst], cond};
}

// ---- Score feeds: turn each provider's format into one shape ----
const BY_ESPN = Object.fromEntries(Object.entries(TEAMS).map(([c, t]) => [String(t[2]), c]));
const BY_NCAA = Object.fromEntries(Object.entries(TEAMS).map(([c, t]) => [t[3], c]));
function findGame(eventId, a, h, kinds) { // event id first, then the exact pair of teams
  const pair = g => { const s = candidatesAll(g); return s.includes(a) && s.includes(h); };
  const byId = eventId && GAMES.find(g => g.espn && String(g.espn) === String(eventId));
  if (byId) return (!a && !h) || pair(byId) ? byId : null;
  if (!a || !h) return null;
  return GAMES.find(g => g.kind === 'pickem' && pair(g)) || GAMES.find(g => g.kind === 'playoff' && kinds !== 'pickem' && sideSplit(g, a, h)) || null;
}
const candidatesAll = g => candidates(g, {});
function sideSplit(g, a, h) { // the two teams come from opposite sides of the bracket slot
  const side = ref => ref[0] === '<' ? candidatesAll(GAME[ref.slice(1)]) : [ref];
  const A = side(g.away), H = side(g.home);
  return (A.includes(a) && H.includes(h)) || (A.includes(h) && H.includes(a));
}
function parseEspn(json) {
  const out = {recs: {}, problems: []};
  for (const ev of json.events || []) {
    const c = ev.competitions && ev.competitions[0]; if (!c) continue;
    const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away');
    if (!H || !A) continue;
    const tid = x => String((x.team && x.team.id) ?? x.id), tbd = x => +tid(x) < 0;
    const a = BY_ESPN[tid(A)] || null, h = BY_ESPN[tid(H)] || null;
    const g = findGame(ev.id, a, h);
    if (!g) { if (GAMES.some(x => String(x.espn) === String(ev.id)) && !(tbd(A) || tbd(H))) out.problems.push(`ESPN event ${ev.id} does not have the teams the pool expects`); continue; }
    const st = (c.status || ev.status), ty = st.type || {}, nm = ty.name || '';
    let status = 'pre';
    if (/CANCEL/.test(nm)) status = 'canceled';
    else if (/POSTPONE/.test(nm)) status = 'postponed';
    else if (ty.completed === true && ty.state === 'post') status = 'final';
    else if (ty.state === 'in') status = 'live';
    else if (ty.state === 'post') status = 'live'; // ended but not yet marked complete: wait for the official flag
    const r = {src: 'espn', status, a, h, as: +A.score || 0, hs: +H.score || 0, t: Date.parse(c.date || ev.date), detail: ty.shortDetail || '', clock: st.displayClock || '', period: st.period || 0, tv: c.broadcast || '', eid: String(ev.id)};
    if (c.timeValid === false) r.timeTbd = true;
    if (status === 'final') r.w = pickWinner(r, A.winner, H.winner);
    out.recs[g.id] = r;
  }
  return out;
}
function pickWinner(r, aw, hw) {
  const s = r.as > r.hs ? r.a : r.hs > r.as ? r.h : null;
  const f = aw === true && hw !== true ? r.a : hw === true && aw !== true ? r.h : null;
  if (s && f && s !== f) return null;      // score and winner flag disagree: do not trust it
  return s || f || 'NONE';                 // equal scores with no winner is a tie, worth 0 in this pool
}
function parseNcaa(json) {
  const out = {recs: {}, problems: []};
  for (const row of json.games || []) {
    const x = row.game; if (!x) continue;
    const a = BY_NCAA[x.away.names.seo] || null, h = BY_NCAA[x.home.names.seo] || null;
    if (!a || !h) continue;
    const g = findGame(null, a, h); if (!g) continue;
    const st = String(x.gameState).toLowerCase(), msg = String(x.finalMessage || '');
    const status = /cancel/i.test(st + msg) ? 'canceled' : /postpone/i.test(st + msg) ? 'postponed' : st === 'final' ? 'final' : st === 'live' ? 'live' : 'pre';
    const r = {src: 'ncaa', status, a, h, as: +x.away.score || 0, hs: +x.home.score || 0, t: +x.startTimeEpoch * 1000 || GAME[g.id].t, detail: status === 'live' ? `${x.currentPeriod} ${x.contestClock}`.trim() : msg, tv: x.network || ''};
    if (status === 'final') r.w = pickWinner(r, x.away.winner, x.home.winner);
    out.recs[g.id] = r;
  }
  return out;
}
const baseRecords = () => {
  const o = {};
  for (const g of GAMES) if (g.base) {
    const r = {src: 'saved', status: 'final', a: g.away, h: g.home, as: g.base[0], hs: g.base[1], t: g.t, detail: g.note || 'Final', checked: true};
    r.w = pickWinner(r); o[g.id] = r;
  }
  return o;
};
// Combines saved finals, ESPN and NCAA.com. Never counts a result the two sources disagree on.
function merge(espn, ncaa) {
  const base = baseRecords(), out = {}, alerts = [];
  for (const g of GAMES) {
    const E = espn[g.id], N = ncaa[g.id], B = base[g.id];
    let r = E ? {...E} : B ? {...B} : N ? {...N} : {src: 'none', status: 'pre', a: null, h: null, as: 0, hs: 0, t: g.t, detail: ''};
    if (E && B && E.status === 'pre') r = {...B};
    // ESPN copy is stale (outage) while NCAA.com has moved on
    if (E && E.stale && N && !N.stale && ['live', 'final'].includes(N.status) && E.status !== 'final') r = {...N};
    if (r.status === 'final') {
      const o = r.src === 'ncaa' ? (E && !E.stale ? E : null) : N;
      if (r.w == null) { r.status = 'review'; alerts.push(`${g.bowl}: the final score and listed winner do not match, so it is not counted yet.`); }
      else if (o && o.status === 'final') {
        if (o.w !== r.w) { r.status = 'review'; delete r.w; alerts.push(`${g.bowl}: ESPN and NCAA.com disagree on the winner, so it is not counted yet.`); }
        else { r.checked = true; if (sameScore(o, r) === false) r.scoreNote = 'The two sources list different scores with the same winner.'; }
      } else if (B && B.w === r.w && B.as === r.as && B.hs === r.hs) r.checked = true;
    }
    if (r.status === 'postponed' && N && N.t && N.t > Date.now()) r.t = N.t;
    out[g.id] = r;
  }
  // a playoff result only counts if both teams really reached that game
  const winners = {};
  for (const g of GAMES) {
    const r = out[g.id];
    if (r.status === 'canceled') { winners[g.id] = 'NONE'; continue; }
    if (r.status !== 'final') continue;
    if (g.kind === 'playoff' && r.w !== 'NONE') {
      const t = teamsOf(g, winners);
      if (!t.includes(r.a) || !t.includes(r.h)) { r.status = 'review'; alerts.push(`${g.bowl}: the teams do not match the bracket, so it is not counted yet.`); continue; }
    }
    winners[g.id] = r.w;
  }
  const f = out.f, titleTotal = f.status === 'final' ? f.as + f.hs : null;
  return {recs: out, winners, titleTotal, alerts};
}
const sameScore = (x, y) => x.a === y.a ? x.as === y.as && x.hs === y.hs : x.as === y.hs && x.hs === y.as;
// winners if every live game ended with the current score
function projected(recs, winners) {
  const w = {...winners}; let n = 0;
  for (const g of GAMES) { const r = recs[g.id]; if (!w[g.id] && r.status === 'live' && r.as !== r.hs && r.a && r.h) { w[g.id] = r.as > r.hs ? r.a : r.h; n++; } }
  return {winners: w, n};
}
