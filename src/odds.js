// Turns betting lines into the chance each team wins each game.
// Order of preference: in-game moneyline, spread adjusted for score and clock, pre-game spread, saved spread.
// Playoff games with no matchup yet use team strengths fitted to the title and reach-the-final odds.
const SPREAD_SD = 15.5; // typical gap between a college football spread and the final margin
const SAVED_ODDS = { // Dec 30, 2026. Used only when the live odds feed cannot be reached.
  t: Date.parse('2026-12-30T12:20:00-05:00'),
  lines: {g27: ['AUBU', 14], g28: ['UKEN', 1.5], g29: ['UFLA', 2.5], g30: ['UCLA', 8.5], g31: ['OLEM', 3.5], g32: ['MIZZ', 3], g33: ['UOK', 2.5], g34: ['MEMU', 10.5], g35: ['NDST', 10], g36: ['LSU', 6.5], q1: ['UTEX', 3.5], q2: ['UGA', 17.5], q3: ['NODA', 10], q4: ['UMIA', 1.5]},
  title: {UGA: -105, NODA: 330, UMIA: 920, UTEX: 940, WFU: 1850, UU: 2200, UIA: 2200, BYU: 4500},
  reach: {UGA: -230, NODA: -102, UMIA: 260, UTEX: 405, UU: 520, UIA: 530, WFU: 690, BYU: 1225},
};
const implied = a => a < 0 ? -a / (100 - a) : 100 / (100 + a);
const clampP = p => Math.min(.995, Math.max(.005, p));
function phi(z) { // normal distribution, area below z
  const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989422804 * Math.exp(-z * z / 2);
  const q = d * t * (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - q : q;
}
function noVig(ps, target = 1) { // removes the bookmaker's margin; long shots carry more of it
  let lo = .2, hi = 6; for (let i = 0; i < 60; i++) { const k = (lo + hi) / 2; ps.reduce((s, p) => s + p ** k, 0) > target ? lo = k : hi = k; }
  return ps.map(p => p ** ((lo + hi) / 2));
}
const secondsLeft = r => { if (!r.period) return null; if (r.period > 4) return 120; const m = /^(\d+):(\d+)/.exec(r.clock || ''); return m ? (4 - r.period) * 900 + +m[1] * 60 + +m[2] : null; };
// {p: chance the away side wins, spread: current home spread, live, src}
function gameChance(g, r, a, h, feed, now) {
  const same = r.a === a && r.h === h, flip = r.a === h && r.h === a, live = r.status === 'live' && (same || flip);
  const L = r.eid && feed.lines && feed.lines[r.eid], fresh = feed.fetched && now - feed.fetched < 4 * 60e3;
  let spread = null, src = '', ou = null; // spread is from the feed's home side
  if (same || flip) { if (r.line && r.line.s != null) { spread = r.line.s; src = 'spread'; ou = r.line.ou; } else if (L && L.pre != null) { spread = L.pre; src = 'spread'; ou = L.ou; } }
  if (spread != null && flip) spread = -spread;
  const S = SAVED_ODDS.lines[g.id];
  if (spread == null && S && (S[0] === a || S[0] === h)) { spread = S[0] === h ? -S[1] : S[1]; src = 'saved'; }
  if (live && L && fresh && L.mlH && L.mlA) {
    const [ph, pa] = noVig([implied(L.mlH), implied(L.mlA)]);
    return {p: clampP(same ? pa : ph), spread: L.spread == null ? null : same ? L.spread : -L.spread, live: true, src: 'live', ou};
  }
  if (spread == null) return null;
  if (live) {
    const left = secondsLeft(r), lead = same ? r.hs - r.as : r.as - r.hs; // home lead
    if (left != null) { const f = Math.max(left, 20) / 3600; return {p: clampP(phi(-(lead - spread * f) / (SPREAD_SD * Math.sqrt(f)))), spread: null, live: true, src: 'score', ou}; }
  }
  return {p: clampP(phi(spread / SPREAD_SD)), spread, live: false, src, ou};
}
const logit = x => 1 / (1 + Math.exp(-x));
// Finds strengths so the bracket reproduces the market's reach-the-final and title chances.
function fitBracket(title, reach, winners, chance) {
  const inSemi = {}, side = {s1: [], s2: []}, listed = c => title[c] != null;
  for (const [s, qs] of [['s1', ['q1', 'q2']], ['s2', ['q3', 'q4']]]) for (const q of qs) {
    const [a, h] = teamsOf(GAME[q], winners); if (!a || !h) return null;
    const w = winners[q], out = w === a ? h : w === h ? a : null;
    // right after a game ends the futures can still price both teams; read them as they were priced
    const pa = w && !(out && listed(out)) ? (w === a ? 1 : 0) : chance(GAME[q], a, h);
    inSemi[a] = pa; inSemi[h] = 1 - pa; side[s].push([a, h]);
  }
  const teams = Object.keys(inSemi).filter(c => inSemi[c] > 0), T = {}, sideOf = {}, foes = {};
  for (const s in side) side[s].forEach((q, k) => q.forEach(c => { sideOf[c] = s; foes[c] = side[s][1 - k].filter(x => inSemi[x] > 0); }));
  noVig(teams.map(c => listed(c) ? implied(title[c]) : .002)).forEach((p, i) => T[teams[i]] = p);
  const S = Object.fromEntries(teams.map(c => [c, 0])), Fs = {...S};
  const reachNow = () => Object.fromEntries(teams.map(c => [c, inSemi[c] * foes[c].reduce((n, x) => n + inSemi[x] * logit(S[c] - S[x]), 0)]));
  const winNow = (R, X) => Object.fromEntries(teams.map(c => [c, R[c] * teams.filter(x => sideOf[x] !== sideOf[c]).reduce((n, x) => n + R[x] * logit(X[c] - X[x]), 0)]));
  const step = (X, want, got) => { let m = 0; for (const c of teams) { X[c] = Math.max(-7, Math.min(7, X[c] + .7 * Math.log(want[c] / got[c]))); } const xs = Object.values(X); m = xs.reduce((a, b) => a + b, 0) / xs.length; for (const c of teams) X[c] -= m; };
  const semisOver = ['s1', 's2'].some(s => winners[s]);
  const haveReach = reach && !semisOver && teams.every(c => reach[c] != null);
  let R;
  if (haveReach) {
    const Q = {}; for (const s in side) { const cs = teams.filter(c => sideOf[c] === s); noVig(cs.map(c => implied(reach[c]))).forEach((p, i) => Q[cs[i]] = p); }
    for (let i = 0; i < 400; i++) step(S, Q, reachNow());
    R = reachNow(); for (let i = 0; i < 400; i++) step(Fs, T, winNow(R, Fs));
  } else {
    for (let i = 0; i < 400; i++) step(S, T, winNow(reachNow(), S));
    Object.assign(Fs, S); R = reachNow();
  }
  return {S, F: Fs, reach: R, title: winNow(R, Fs), want: T};
}
// Everything the outlook needs, for the current feed.
function buildBook(recs, winners, feed, now = Date.now()) {
  const line = {};
  for (const g of GAMES) { if (winners[g.id]) continue; const [a, h] = teamsOf(g, winners); if (!a || !h) continue; const c = gameChance(g, recs[g.id], a, h, feed, now); if (c) line[g.id] = {...c, a, h}; }
  const direct = (g, a, h) => { const l = line[g.id]; return l && l.a === a && l.h === h ? l.p : l && l.a === h && l.h === a ? 1 - l.p : null; };
  const liveF = feed.title && Object.keys(feed.title).length > 0, title = liveF ? feed.title : SAVED_ODDS.title, reach = liveF ? feed.reach : SAVED_ODDS.reach;
  const fit = undecidedPo(winners) ? fitBracket(title, reach, winners, (g, a, h) => { const p = direct(g, a, h); if (p != null) return p; const s = gameChance(g, {}, a, h, {}, now); return s ? s.p : .5; }) : null;
  const X = {3: fit && fit.S, 4: fit && fit.F};
  const chance = (g, a, h) => { const p = direct(g, a, h); if (p != null) return p; const s = X[g.round]; return s && s[a] != null && s[h] != null ? clampP(logit(s[a] - s[h])) : .5; };
  const ous = GAMES.filter(g => g.kind === 'playoff' && recs[g.id].line && recs[g.id].line.ou).map(g => recs[g.id].line.ou);
  const total = recs.f.line && recs.f.line.ou || (ous.length ? ous.reduce((a, b) => a + b, 0) / ous.length : 52);
  const r3 = o => Object.entries(o || {}).map(([k, v]) => k + (+v).toFixed(2)).join();
  return {line, fit, chance, total, saved: !liveF, key: JSON.stringify([Object.entries(line).map(([k, v]) => k + v.p.toFixed(3)), fit && r3(fit.S), fit && r3(fit.F), Math.round(total)])};
}
const undecidedPo = w => ['s1', 's2', 'f'].some(k => !w[k]);
