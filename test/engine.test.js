const fs = require('fs'), path = require('path'), assert = require('assert');
const S = path.join(__dirname, '../src/');
const E = new Function(fs.readFileSync(S + 'data.js', 'utf8') + fs.readFileSync(S + 'engine.js', 'utf8') + fs.readFileSync(S + 'odds.js', 'utf8') +
  ';return {TEAMS,GAMES,GAME,ENTRIES,PO,standings,outlook,merge,parseEspn,parseNcaa,projected,tally,candidates,baseRecords,rankLabel,teamsOf,buildBook,gameChance,fitBracket,noVig,implied,phi,SAVED_ODDS}')();
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ' + name); };

ok('26 entries, each with 36 pick\'em picks, 11 playoff picks and a tiebreaker', () => {
  assert.equal(E.ENTRIES.length, 26); assert.equal(new Set(E.ENTRIES.map(e => e.name)).size, 26);
  for (const e of E.ENTRIES) { assert.equal(Object.keys(e.picks).length, 47); assert(e.tb > 0); }
});
ok('every pick is one of the two teams in that game', () => {
  for (const e of E.ENTRIES) for (const g of E.GAMES) assert(E.candidates(g, {}).includes(e.picks[g.id]), e.name + ' ' + g.id + ' ' + e.picks[g.id]);
});
ok('every bracket is self-consistent', () => {
  for (const e of E.ENTRIES) for (const g of E.GAMES.filter(g => g.kind === 'playoff')) assert(E.teamsOf(g, e.picks).includes(e.picks[g.id]), e.name + ' ' + g.id);
});
ok('team ids are unique in both feeds', () => {
  const t = Object.values(E.TEAMS); assert.equal(new Set(t.map(x => x[2])).size, t.length); assert.equal(new Set(t.map(x => x[3])).size, t.length);
});
// PoolHost standings page, Dec 30 2026: pick'em pts, playoff pts, total, "best possible", tiebreaker, champion
const PH = `CaliCrew2025 19 6 25 53 51|MikeM 18 6 24 52 70|Precious62b 16 8 24 52 73|BrianStacyBuffone 18 6 24 52 46|colemichaud 17 6 23 51 53|IronMike89 17 6 23 51 48|EJP80 19 4 23 51 45|HenryP9 19 4 23 51 43|GrandpasJets 18 4 22 50 49|KatieHanscom 16 6 22 50 71|LyndaHanscom 13 8 21 49 42|chanscom45 16 4 20 48 55|Dejohnla 16 4 20 48 55|Brandino38 15 4 19 44 71|tbuff1010 15 4 19 47 49|MattHanscom 12 6 18 46 63|Dbuff1010 12 6 18 46 57|Cara 14 4 18 46 62|Genevieve 12 6 18 43 58|buffone9 13 4 17 45 51|JaneHanscom 11 6 17 45 58|Michael_John 11 6 17 45 40|MEMcGrady 13 2 15 33 67|DougHanscom 13 2 15 43 65|AllieHanscom 10 4 14 42 69|Magdalena 10 2 12 40 64`.split('|').map(s => s.split(' '));
const now = E.merge({}, {});
const asPH = {...now.winners}; ['g24', 'g25', 'g26'].forEach(k => delete asPH[k]); // PoolHost had not posted these three
ok('recalculated standings match PoolHost for all 26 entries', () => {
  const rows = Object.fromEntries(E.standings(asPH).map(r => [r.name, r]));
  for (const [name, pk, po, tot, best, tb] of PH) {
    const r = rows[name];
    assert.deepEqual([r.pick, r.po, r.pts, r.e.tb], [+pk, +po, +tot, +tb], name);
    // PoolHost's "best possible" leaves out the 13 unplayed pick'em games
    assert.equal(r.max - 13, +best, name + ' max');
  }
});
ok('exhaustive outlook runs and is consistent', () => {
  const t0 = Date.now(), o = E.outlook(now.winners); console.log('    combinations', o.total, 'ms', Date.now() - t0);
  assert.equal(o.total, 2 ** 17); assert(Math.abs(o.win.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  for (const id of ['g27', 'q4', 'f']) { const c = Object.values(o.cond[id]); for (const v of c) assert(Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 1e-9); }
  // law of total probability on a pick'em game
  const c = o.cond.g27; o.win.forEach((w, i) => assert(Math.abs((c.AUBU[i] + c.ULOU[i]) / 2 - w) < 1e-9));
});
ok('win and top-3 odds agree with a separate brute-force count, with uneven odds and the tiebreaker', () => {
  const w = {...now.winners}; for (const g of E.GAMES) if (!w[g.id] && !['g36', 'f', 'g35'].includes(g.id)) w[g.id] = g.kind === 'pickem' ? g.home : E.teamsOf(g, w)[1];
  const pr = {g36: .3, g35: .15, f: .62}, book = {chance: g => pr[g.id], total: 55}, o = E.outlook(w, null, book);
  let z = 0; const tot = []; for (let t = 3; t <= 130; t++) { const v = Math.exp(-(((t - 55) / 16) ** 2) / 2); tot.push([t, v]); z += v; }
  const win = new Array(26).fill(0), top = new Array(26).fill(0), best = new Array(26).fill(99), given = new Array(26).fill(0);
  const two = g => E.teamsOf(E.GAME[g], w).map((c, i) => [c, i ? 1 - pr[g] : pr[g]]);
  for (const [a, pa] of two('g36')) for (const [b, pb] of two('g35')) for (const [f, pf] of two('f')) {
    const x = {...w, g36: a, g35: b, f}; E.standings(x).forEach(r => best[r.e.i] = Math.min(best[r.e.i], r.rank));
    for (const [t, v] of tot) { const s = E.standings(x, t), one = s.filter(r => r.rank === 1), p = pa * pb * pf * v / z;
      one.forEach(r => { win[r.e.i] += p / one.length; if (a === 'LSU') given[r.e.i] += p / one.length / .7; }); s.forEach(r => { if (r.rank <= 3) top[r.e.i] += p; }); }
  }
  win.forEach((v, i) => { assert(Math.abs(v - o.win[i]) < 1e-9); assert(Math.abs(top[i] - o.top3[i]) < 1e-9); assert(Math.abs(given[i] - o.cond.g36.LSU[i]) < 1e-9); }); assert.deepEqual(best, o.best);
});
const near = (a, b, e, m) => assert(Math.abs(a - b) < e, `${m || ''} ${a} vs ${b}`);
ok('spreads turn into sensible chances that match the moneylines', () => {
  for (const [sp, fav, dog] of [[14.5, -625, 455], [8.5, -298, 240], [2.5, -135, 114], [1.5, -125, 105]]) near(E.phi(sp / 15.5), E.noVig([E.implied(fav), E.implied(dog)])[0], .025, 'spread ' + sp);
});
const book0 = E.buildBook(now.recs, now.winners, {}, Date.now());
ok('fitted bracket reproduces the title and reach-the-final odds', () => {
  const S = E.SAVED_ODDS, t = Object.keys(S.title), tp = E.noVig(t.map(c => E.implied(S.title[c]))); t.forEach((c, i) => near(book0.fit.title[c], tp[i], .004, c));
  for (const side of [['UGA', 'BYU', 'UTEX', 'WFU'], ['NODA', 'UIA', 'UMIA', 'UU']]) E.noVig(side.map(c => E.implied(S.reach[c]))).forEach((p, i) => near(book0.fit.reach[side[i]], p, .004, side[i]));
  const o = E.outlook(now.winners, null, book0); t.forEach((c, i) => near(o.champ[c], tp[i], .012, 'champion ' + c));
  near(o.win.reduce((a, b) => a + b, 0), 1, 1e-9); assert(o.top3.reduce((a, b) => a + b, 0) >= 3 - 1e-9); o.win.forEach((v, i) => assert(v <= o.top3[i] + 1e-12));
});
ok('favorites are the right side in every saved line', () => { for (const [id, [f]] of Object.entries(E.SAVED_ODDS.lines)) { const l = book0.line[id]; assert((l.a === f ? l.p : 1 - l.p) > .5, id); } });
ok('strengths still work after quarterfinals finish, with old or new futures, and with only title odds', () => {
  const w = {...now.winners, q4: 'UU', q1: 'WFU', q2: 'UGA', q3: 'NODA'}, r = now.recs;
  for (const f of [{}, {title: {UGA: -140, NODA: 200, UU: 900, WFU: 1100}, reach: {UGA: -400, WFU: 310, NODA: -250, UU: 200}}, {title: {UGA: -140, NODA: 200, UU: 900, WFU: 1100}}]) { const b = E.buildBook(r, w, f), o = E.outlook(w, null, b); near(Object.values(o.champ).reduce((a, x) => a + x, 0), 1, 1e-9); assert(o.champ.UGA > .4 && o.champ.UGA < .75, String(o.champ.UGA)); assert(b.chance(E.GAME.s1, 'WFU', 'UGA') < .35); }
});
// --- feed fixtures in the providers' real shape
const T = E.TEAMS;
const esp = (id, a, h, as, hs, name, state, completed, extra = {}) => ({id: String(id), date: extra.date || '2026-12-30T16:30Z', competitions: [{date: extra.date || '2026-12-30T16:30Z', timeValid: true, broadcast: 'ESPN',
  competitors: [{homeAway: 'home', score: String(hs), winner: extra.hw, team: {id: h ? String(T[h][2]) : '-1'}}, {homeAway: 'away', score: String(as), winner: extra.aw, team: {id: a ? String(T[a][2]) : '-2'}}],
  odds: extra.odds,
  status: {displayClock: '5:00', period: extra.p || 4, type: {name, state, completed, shortDetail: extra.d || 'Final'}}}]});
const nc = (a, h, as, hs, st) => ({game: {away: {score: String(as), names: {seo: T[a][3]}, winner: as > hs && st === 'final'}, home: {score: String(hs), names: {seo: T[h][3]}, winner: hs > as && st === 'final'}, gameState: st, finalMessage: st === 'final' ? 'FINAL' : '', startTimeEpoch: '1798648200', currentPeriod: '4th', contestClock: '5:00', network: ''}});
const run = (es, ns) => E.merge(E.parseEspn({events: es}).recs, E.parseNcaa({games: ns}).recs);
ok('live lines: in-game moneyline first, then score and clock', () => {
  const m = E.merge(E.parseEspn({events: [esp(401874427, 'ULOU', 'AUBU', 7, 3, 'STATUS_IN_PROGRESS', 'in', false, {p: 2, odds: [{spread: -14, overUnder: 52.5}]})]}).recs, {}), r = m.recs.g27, t = 1e12;
  assert.deepEqual(r.line, {s: -14, ou: 52.5});
  const L = {fetched: t, lines: {401874427: {spread: -6.5, mlH: -266, mlA: 193}}};
  const a = E.gameChance(E.GAME.g27, r, 'ULOU', 'AUBU', L, t); assert.equal(a.src, 'live'); near(a.p, .32, .02);
  const b = E.gameChance(E.GAME.g27, r, 'ULOU', 'AUBU', L, t + 1e6); assert.equal(b.src, 'score'); assert(b.p > .3 && b.p < .55, String(b.p));
  const late = E.gameChance(E.GAME.g27, {...r, period: 4, clock: '1:00', as: 24, hs: 10}, 'ULOU', 'AUBU', {}, t); assert(late.p > .98);
});
ok('live game is projected, not confirmed', () => {
  const m = run([esp(401874427, 'ULOU', 'AUBU', 10, 7, 'STATUS_IN_PROGRESS', 'in', false)], []);
  assert(!m.winners.g27); assert.equal(E.projected(m.recs, m.winners).winners.g27, 'ULOU');
});
ok('tied live game projects nobody', () => { const m = run([esp(401874427, 'ULOU', 'AUBU', 7, 7, 'STATUS_HALFTIME', 'in', false)], []); assert.equal(E.projected(m.recs, m.winners).n, 0); });
ok('overtime final counts, and is marked checked when both sources agree', () => {
  const m = run([esp(401874427, 'ULOU', 'AUBU', 30, 31, 'STATUS_FINAL', 'post', true, {p: 5, d: 'Final/OT', hw: true, aw: false})], [nc('ULOU', 'AUBU', 30, 31, 'final')]);
  assert.equal(m.winners.g27, 'AUBU'); assert(m.recs.g27.checked); assert.equal(m.recs.g27.detail, 'Final/OT');
});
ok('ESPN final alone counts but is not marked checked', () => { const m = run([esp(401874427, 'ULOU', 'AUBU', 30, 31, 'STATUS_FINAL', 'post', true)], [nc('ULOU', 'AUBU', 30, 31, 'live')]); assert.equal(m.winners.g27, 'AUBU'); assert(!m.recs.g27.checked); });
ok('sources disagreeing on the winner holds the result back', () => { const m = run([esp(401874427, 'ULOU', 'AUBU', 30, 31, 'STATUS_FINAL', 'post', true)], [nc('ULOU', 'AUBU', 32, 31, 'final')]); assert(!m.winners.g27); assert.equal(m.recs.g27.status, 'review'); assert.equal(m.alerts.length, 1); });
ok('"post" without the completed flag is not final', () => { const m = run([esp(401874427, 'ULOU', 'AUBU', 30, 31, 'STATUS_FINAL', 'post', false)], []); assert(!m.winners.g27); });
ok('postponed stays open, cancelled pays nobody', () => {
  let m = run([esp(401874427, 'ULOU', 'AUBU', 0, 0, 'STATUS_POSTPONED', 'post', false)], []); assert(!m.winners.g27);
  const before = E.standings(m.winners)[0].pts; m = run([esp(401874427, 'ULOU', 'AUBU', 0, 0, 'STATUS_CANCELED', 'post', true)], []);
  assert.equal(m.winners.g27, 'NONE'); assert.equal(E.standings(m.winners)[0].pts, before); assert.equal(E.outlook(m.winners).total, 2 ** 16);
});
ok('a correction to an old final flows through', () => { const m = run([esp(401874426, 'UHOU', 'UOR', 39, 38, 'STATUS_FINAL', 'post', true)], []); assert.equal(m.winners.g26, 'UHOU'); });
ok('games with no stored ESPN id are matched by team', () => { for (const g of E.GAMES.filter(g => g.kind === 'pickem' && !g.espn)) { const p = E.parseEspn({events: [esp(999, g.away, g.home, 1, 0, 'STATUS_IN_PROGRESS', 'in', false)]}); assert.deepEqual(Object.keys(p.recs), [g.id]); } });
ok('ESPN outage falls back to NCAA.com', () => {
  const e = E.parseEspn({events: [esp(401874427, 'ULOU', 'AUBU', 3, 0, 'STATUS_IN_PROGRESS', 'in', false)]}).recs; e.g27.stale = true;
  const m = E.merge(e, E.parseNcaa({games: [nc('ULOU', 'AUBU', 24, 20, 'final')]}).recs); assert.equal(m.winners.g27, 'ULOU'); assert.equal(m.recs.g27.src, 'ncaa');
});
ok('playoff advances through to the title and tiebreaker', () => {
  const F = 'STATUS_FINAL', f = (id, a, h, x, y) => esp(id, a, h, x, y, F, 'post', true);
  const m = run([f(401874321, 'UTEX', 'WFU', 30, 20), f(401874342, 'BYU', 'UGA', 10, 20), f(401874320, 'UIA', 'NODA', 10, 20), f(401874299, 'UMIA', 'UU', 10, 20), f(401874300, 'UTEX', 'UGA', 10, 20), f(401874301, 'UU', 'NODA', 10, 20), f(401874322, 'NODA', 'UGA', 21, 28)], []);
  assert.equal(m.winners.f, 'UGA'); assert.equal(m.titleTotal, 49);
  const s = E.standings(m.winners, m.titleTotal), g = s.find(r => r.name === 'BrianStacyBuffone');
  assert.equal(g.po, 6 + 12 + 8 + 8); // three of four first round, all quarterfinals, both semifinals, champion
  for (let i = 1; i < 26; i++) if (s[i].pts === s[i - 1].pts) assert(Math.abs(s[i].e.tb - 49) >= Math.abs(s[i - 1].e.tb - 49));
});
ok('a team in the wrong bracket slot is held back', () => { const m = run([esp(401874300, 'UTEX', 'UGA', 10, 20, 'STATUS_FINAL', 'post', true)], []); assert(!m.winners.s1); assert.equal(m.recs.s1.status, 'review'); });
ok('undecided bracket slots (TBD teams) are accepted by event id', () => { const p = E.parseEspn({events: [esp(401874300, null, null, 0, 0, 'STATUS_SCHEDULED', 'pre', false, {date: '2027-01-15T00:30Z'})]}); assert.equal(p.recs.s1.t, Date.parse('2027-01-15T00:30Z')); });
ok('exact ties share a rank', () => { const s = E.standings(now.winners); for (let i = 1; i < 26; i++) assert.equal(s[i].pts === s[i - 1].pts, s[i].rank === s[i - 1].rank); });
ok('eliminated picks reduce the maximum', () => { const t = E.tally(E.ENTRIES.find(e => e.name === 'MEMcGrady'), now.winners); assert.equal(t.dead, 3); });
console.log('\n' + n + ' checks passed\n');
const T0 = Date.now(), o = E.outlook(now.winners, null, book0); console.log('ms', Date.now() - T0);
console.log(E.standings(now.winners).map(r => [E.rankLabel(r), r.name, r.pts, 'win ' + (o.win[r.e.i] * 100).toFixed(1), 'top3 ' + (o.top3[r.e.i] * 100).toFixed(1), o.alive[r.e.i] ? '' : 'OUT'].join('\t')).join('\n'));
