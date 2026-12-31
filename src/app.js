const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const State = {recs: {}, winners: {}, titleTotal: null, alerts: []};
const UI = Object.assign({view: 'overview', me: '', theme: '', wide: false, basis: 'confirmed', mxFilter: 'remaining', mxMode: 'cmp', mxSort: 'rank', scFilter: 'all', q: '', impact: '', guide: '', player: '', wi: {}, wiTotal: ''}, {me: (store.get('bp14.me') || ''), theme: (store.get('bp14.mode') || '')});
let OUT = null, BOOK = null, OUTKEY = '', ROWS = [], PROJ = null, PREV = {};
const VIEWS = [['overview', 'Home', 'M3 11 12 4l9 7v9H3z'], ['leaderboard', 'Standings', 'M4 20V10h4v10zM10 20V4h4v16zM16 20v-7h4v7z'], ['picks', 'Picks', 'M4 4h16v16H4zM4 9.5h16M4 15h16M9.5 4v16M15 4v16'], ['scores', 'Games', 'M3 5h18v14H3zM12 5v14M6.500 10v4M17.500 10v4'], ['impact', 'Root for', 'M3 17l6-6 4 4 8-9M15 6h6v6'], ['whatif', 'What if', 'M12 21V12M12 12 5 5M12 12l7-7M5 10V5h5M14 5h5v5']];
const dark = () => document.documentElement.dataset.theme === 'dark';
const nm = c => c ? TEAMS[c][0] : 'TBD', ab = c => c ? TEAMS[c][1] : 'TBD';
const logo = (c, onDark = dark()) => c ? `<span class="lg" title="${esc(nm(c))}"><img alt="" loading="lazy" width="30" height="30" data-c="${c}" src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/ncaa/500${onDark ? '-dark' : ''}/${TEAMS[c][2]}.png&h=80&w=80"></span>` : '<span class="lg"><b style="background:#8b93a8">?</b></span>';
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.c) { const b = document.createElement('b'); b.style.background = TEAMS[i.dataset.c][4]; b.textContent = ab(i.dataset.c); i.replaceWith(b); } }, true);
const tf = o => new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', ...o});
const F = {time: tf({hour: 'numeric', minute: '2-digit'}), day: tf({weekday: 'short', month: 'short', day: 'numeric'}), clock: tf({hour: 'numeric', minute: '2-digit', second: '2-digit'}), stamp: tf({month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit'})};
const when = g => `${F.day.format(kick(g))}, ${State.recs[g.id].timeTbd ? 'time TBD' : F.time.format(kick(g)) + ' ET'}`;
const whenShort = g => etDay(kick(g)) === etDay(Date.now()) && !State.recs[g.id].timeTbd ? `Today, ${F.time.format(kick(g))} ET` : when(g);
const pc = v => v <= 0 ? '0%' : v < .001 ? '<0.1%' : v < .1 ? (v * 100).toFixed(1) + '%' : v > .995 && v < 1 ? '>99%' : Math.round(v * 100) + '%';
const s_ = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const tms = g => { const r = State.recs[g.id], t = teamsOf(g, State.winners); return [t[0], t[1]]; };
const scoreOf = (r, c) => r.a === c ? r.as : r.h === c ? r.hs : '';
const who = (g, c) => ENTRIES.filter(e => e.picks[g.id] === c);
const isMe = n => n === UI.me ? ' me' : '';
const title = g => g.kind === 'playoff' ? (g.round === 1 ? 'Playoff first round' : g.round === 4 ? g.bowl : `${g.bowl} (${ROUND_NAME[g.round].toLowerCase()})`) : g.bowl;
const en = n => esc(n).replace(/([a-z])([A-Z0-9])|([_])/g, (m, x, y) => x ? x + '<wbr>' + y : '_<wbr>'); // lets long names wrap between words
const pb = (n, cls = 'nmb') => `<button class="${cls}" data-player="${esc(n)}">${en(n)}</button>`;

function recompute() {
  Object.assign(State, merge(Feed.espn, Feed.ncaa));
  PROJ = projected(State.recs, State.winners);
  if (!PROJ.n) UI.basis = 'confirmed';
  ROWS = standings(State.winners, State.titleTotal);
  // movement since before the most recent day with a completed game
  const done = GAMES.filter(g => State.winners[g.id]).sort((a, b) => kick(b) - kick(a));
  const day = done[0] && etDay(kick(done[0])), w0 = {...State.winners};
  done.forEach(g => { if (etDay(kick(g)) === day) delete w0[g.id]; });
  State.moveDay = done[0] ? kick(done[0]) : 0;
  PREV = Object.fromEntries(standings(w0).map(r => [r.name, r.rank]));
  BOOK = buildBook(State.recs, State.winners, Feed.odds);
  const key = JSON.stringify([State.winners, State.titleTotal, BOOK.key]);
  if (key !== OUTKEY) { OUT = outlook(State.winners, State.titleTotal, BOOK); OUTKEY = key; }
}
const curRows = () => UI.basis === 'projected' ? standings(PROJ.winners) : ROWS;
function move(r, base = PREV) { const d = base[r.name] - r.rank; return d > 0 ? `<span class="mv up" aria-label="up ${d}">▲${d}</span>` : d < 0 ? `<span class="mv down" aria-label="down ${-d}">▼${-d}</span>` : '<span class="mv mute" aria-label="no change">–</span>'; }
const topPc = (o, i) => o.top3[i] < 5e-5 ? '<span class="mute">–</span>' : pc(o.top3[i]);
const winPc = (o, i) => undecided().length && !o.alive[i] ? '<span class="mute">Out</span>' : o.win[i] > 0 ? pc(o.win[i]) : '<0.1%'.replace('<', '&lt;');
const fmtLine = n => (n > 0 ? '+' : '−') + Math.abs(n);
function lineText(g) { // "AUB −14 · O/U 52.5"
  const l = BOOK.line[g.id]; if (!l) return '';
  const fav = l.spread == null ? '' : l.spread === 0 ? 'Even' : `${ab(l.spread < 0 ? l.h : l.a)} −${Math.abs(l.spread)}`;
  return [fav && (l.live ? 'Live line ' : '') + fav, l.ou && !l.live ? 'O/U ' + l.ou : '', l.src === 'saved' ? 'saved Dec 30' : ''].filter(Boolean).join(' · ');
}
const oddsNote = () => BOOK.saved ? 'Using betting odds saved Dec 30 because live odds are unavailable.' : `Betting odds from DraftKings, updated ${F.time.format(Feed.odds.fetched)} ET.`;
const fate = r => !undecided().length ? (r.rank === 1 ? '<span class="pill ok">Champion</span>' : '') : OUT.alive[r.e.i] ? '' : '<span class="pill no">Can’t win</span>';
const basisSeg = () => PROJ.n ? `<div class="seg" role="group" aria-label="Standings basis">${[['confirmed', 'Confirmed'], ['projected', 'If live scores hold']].map(([k, l]) => `<button data-set="basis:${k}" aria-pressed="${UI.basis === k}">${l}</button>`).join('')}</div>` : '';
const basisNote = () => UI.basis === 'projected' ? `Projected: treats ${s_(PROJ.n, 'live game')} as if the current leader wins.` : 'Confirmed: completed games only.';

// column sorting: value per row, first-tap direction (1 = low to high); ties keep standings order
const SORTS = {rank: [r => r.rank, 1], name: [r => r.name.toLowerCase(), 1], pts: [r => r.pts, -1], behind: [r => r.behind, 1, 1], won: [r => r.won, -1, 1], pct: [r => r.pct, -1, 1], open: [r => r.open, -1, 1], max: [r => r.max, -1], tb: [r => r.e.tb, 1, 1], win: [(r, o) => o.alive[r.e.i] ? o.win[r.e.i] : -1, -1], top3: [(r, o) => o.top3[r.e.i], -1]};
function lbTable(rows, {wide = false, full = false, limit = 99, base = PREV, win = OUT} = {}) {
  const left = undecided().length, mw = Math.max(...win.win, .01), mt = Math.max(...win.top3, .01), heat = (v, m, k) => v > 0 ? ` style="--a:${(.04 + .3 * v / m).toFixed(2)}"` : '';
  const slot = full ? 'sortFull' : 'sortHome'; let [sk, sd] = (UI[slot] || 'rank:1').split(':'); sd = +sd;
  if (!left && (sk === 'win' || sk === 'top3')) { sk = 'rank'; sd = 1; }
  const val = SORTS[sk][0]; if (sk !== 'rank' || sd < 0) rows = [...rows].sort((a, b) => { const x = val(a, win), y = val(b, win); return x < y ? -sd : x > y ? sd : 0; });
  const th = (k, label, cls = '', tip = '') => { const on = k === sk, nx = on ? -sd : SORTS[k][1], ar = on ? `<i class="ar" aria-hidden="true">${sd > 0 ? '▲' : '▼'}</i>` : ''; return `<th class="${cls}${on ? ' on' : ''}"${tip ? ` title="${tip}"` : ''}${on ? ` aria-sort="${sd > 0 ? 'ascending' : 'descending'}"` : ''}><button class="sh" id="th-${k}" data-sort="${slot}:${k}:${nx}"><span>${/two/.test(cls) ? ar + label : label + ar}</span></button></th>`; };
  return `<table class="lb ${left ? '' : 'one '}${wide ? 'wide' : 'slim'}${full ? ' full' : ''}"><thead><tr>${th('rank', 'Rank', 'l')}${th('name', 'Entry', 'l n')}${th('pts', 'Pts')}${th('behind', 'Behind', 'xl')}${th('won', 'W–L', 'xl')}${th('pct', 'Pct', 'xl')}${th('open', 'Alive', 'xl', "Undecided games where this entry's pick can still win")}${th('max', 'Max')}${th('tb', 'Tiebreak', 'xl', 'Guess at total points in the title game')}${left ? th('win', 'Win<br>Chance', 'two-l') + th('top3', 'Top 3<br>Chance', 'two-l') : ''}</tr></thead><tbody>${rows.slice(0, limit).map(r => `<tr data-k="${esc(r.name)}" data-player="${esc(r.name)}" class="${r.rank <= 3 ? 'top' : ''}${isMe(r.name)}"><td class="l rkc"><span class="rk">${rankLabel(r)}</span>${move(r, base)}</td><td class="l n">${pb(r.name)}</td><td class="pt">${r.pts}</td><td class="xl">${r.behind || '–'}</td><td class="xl">${r.won}–${r.lost}</td><td class="xl">${(r.pct * 100).toFixed(1)}%</td><td class="xl">${r.open}</td><td class="mute">${r.max}</td><td class="xl">${r.e.tb}</td>${left ? `<td class="nw win"${heat(win.win[r.e.i], mw)}>${winPc(win, r.e.i)}</td><td class="nw t3"${heat(win.top3[r.e.i], mt)}>${topPc(win, r.e.i)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}
function gameCard(g) {
  const r = State.recs[g.id], [a, h] = tms(g), w = State.winners[g.id], live = r.status === 'live', fin = !!w || r.status === 'review', L = !w && BOOK.line[g.id];
  const st = live ? `<span class="pill live">${esc(r.detail || 'Live')}</span>` : r.status === 'review' ? '<span class="pill no">Result under review</span>' : r.status === 'canceled' ? '<span class="pill">Canceled</span>' : r.status === 'postponed' ? '<span class="pill no">Postponed</span>' : w ? `<span class="pill">${esc(/OT/.test(r.detail) ? r.detail : 'Final')}</span>` : `<span class="mute">${whenShort(g)}</span>`;
  const row = c => { if (!c) return `<div class="t">${logo(null)}<span class="n mute">To be decided</span><span></span><span></span></div>`; const n = who(g, c).length; return `<div class="t ${w && w !== c ? 'lose' : ''}">${logo(c)}<span class="n">${g.kind === 'playoff' ? `<span class="seed">${SEEDS[c]}</span> ` : ''}${esc(nm(c))}${w === c ? ' <span class="up" aria-label="winner">✓</span>' : ''}</span><span class="score">${live || fin ? scoreOf(r, c) : ''}</span><span class="pc" title="${n} of 26 picked ${esc(nm(c))}">${n}</span></div>`; };
  const na = a ? who(g, a).length : 0, nh = h ? who(g, h).length : 0, lt = L ? lineText(g) : '';
  return `<button class="g ${live ? 'live' : ''}" data-game="${g.id}"><span class="hd"><b>${esc(title(g))}</b>${st}</span>${a && h ? `<span class="ph"><span>${esc(lt)}</span><span class="np"># of picks</span></span>` : ''}${row(a)}${row(h)}${a && h ? `<span class="split" aria-hidden="true"><i style="width:${na / 26 * 100}%;background:var(--bar)"></i><i style="width:${nh / 26 * 100}%;background:var(--bar2)"></i></span>${L ? `<span class="pool"><span>Win chance</span><span>${esc(ab(a))} ${Math.round((L.a === a ? L.p : 1 - L.p) * 100)}%, ${esc(ab(h))} ${Math.round((L.a === a ? 1 - L.p : L.p) * 100)}%</span></span>` : ''}${na + nh < 26 ? `<span class="pool"><span>${26 - na - nh} picked a team that is out</span></span>` : ''}` : '<span class="sub" style="margin-top:6px">Matchup set by earlier playoff games</span>'}</button>`;
}
const byTime = (a, b) => kick(a) - kick(b) || a.idx - b.idx;
const groups = () => { const today = etDay(Date.now()), G = {live: [], today: [], up: [], done: []}; for (const g of [...GAMES].sort(byTime)) { const r = State.recs[g.id]; if (r.status === 'live') G.live.push(g); else if (State.winners[g.id]) G.done.push(g); else if (etDay(kick(g)) === today) G.today.push(g); else G.up.push(g); } G.done.reverse(); return G; };

const V = {};
function strip() { // scoreboard strip: live games, then the next ones up, then the latest finals
  const G = groups(), gs = [...G.live, ...G.today, ...G.up.filter(g => tms(g).every(Boolean)), ...G.done].slice(0, 10);
  return `<div class="strip" tabindex="0" aria-label="Scoreboard, scrolls sideways">${gs.map(g => { const r = State.recs[g.id], live = r.status === 'live', w = State.winners[g.id];
    const row = c => `<span class="tr ${w && w !== c ? 'lose' : ''}">${logo(c, true)}<b>${ab(c)}</b><span class="sc">${live || w ? scoreOf(r, c) : ''}</span><span class="pk">${who(g, c).length}</span></span>`, [a, h] = tms(g);
    return `<button class="tk ${live ? 'live' : ''}" data-game="${g.id}" aria-label="${esc(title(g))}"><span class="tb"><span>${esc(g.round === 1 ? 'CFP 1st round' : g.bowl.replace(/ Bowl$/, ''))}</span><span class="np"># of picks</span></span>${row(a)}${row(h)}<span class="ts ${live ? 'on' : ''}">${live ? esc(r.detail || 'Live') : w ? 'Final' : etDay(kick(g)) === etDay(Date.now()) ? F.time.format(kick(g)) : F.day.format(kick(g)).replace(/, (\w+ \d+)$/, ' $1')}</span></button>`; }).join('')}</div>`;
}
V.overview = () => {
  const rows = curRows(), G = groups(), left = undecided(), me = rows.find(r => r.name === UI.me), proj = UI.basis === 'projected';
  const alive = OUT.alive.filter(Boolean).length;
  const race = [...ENTRIES].filter(e => OUT.top3[e.i] > .0005).sort((a, b) => OUT.win[b.i] - OUT.win[a.i] || OUT.top3[b.i] - OUT.top3[a.i]).slice(0, 10), mx = Math.max(...race.map(e => OUT.top3[e.i]), .01);
  const big = left.filter(g => tms(g).every(Boolean)).map(g => { const [a, h] = tms(g), c = OUT.cond[g.id]; return {g, s: ENTRIES.reduce((n, e) => n + Math.abs(c[a][e.i] - c[h][e.i]), 0)}; }).sort((a, b) => b.s - a.s)[0];
  const you = me ? `<section class="you"><div class="you-top"><h2>${en(me.name)}</h2><button class="lk" data-player="${esc(me.name)}">My picks</button></div><div class="you-n"><div><b>${rankLabel(me)}</b><span>${proj ? 'projected' : 'place'}</span></div><div><b>${me.pts}</b><span>${me.behind ? me.behind + ' back' : 'in the lead'}</span></div>${left.length ? `<div><b class="gold">${winPc(OUT, me.e.i)}</b><span>to win</span></div><div><b>${topPc(OUT, me.e.i)}</b><span>top 3</span></div>` : ''}</div>${rootLine(me)}</section>` : `<section class="you"><h2>Which entry is yours?</h2><p>Pick it once to see your odds and who to root for.</p>${meSelect('me')}</section>`;
  const cards = [...G.live, ...G.today, ...(big ? [big.g] : []), ...G.up].filter((g, i, a) => a.indexOf(g) === i && tms(g).every(Boolean)).slice(0, 3);
  return `${strip()}${you}
  <div class="grid g2"><div><div class="card flush"><div class="head"><h2>${left.length ? 'Standings' : 'Final standings'}</h2>${basisSeg() || '<button class="lk" data-go="leaderboard">Full standings</button>'}</div>${proj ? `<p class="note in">${basisNote()}</p>` : ''}${lbTable(rows, {limit: 15})}<button class="more" data-go="leaderboard">All 26 entries</button></div></div><div>
  ${left.length ? `<div class="card"><div class="head"><h2>Title race</h2><div class="lgd"><span><i class="w"></i>Win chance</span><span><i class="t3"></i>Top 3 chance</span></div></div><div class="race">${race.slice(0, 8).map(e => `<button class="rc${isMe(e.name)}" data-player="${esc(e.name)}"><span class="rn">${en(e.name)}</span><span class="rt" aria-hidden="true"><i class="t3" style="width:${OUT.top3[e.i] / mx * 100}%"></i><i class="w" style="width:${OUT.win[e.i] / mx * 100}%"></i></span><span class="rv"><b>${winPc(OUT, e.i)}</b><span class="sr"> to win, </span><span>${topPc(OUT, e.i)}<span class="sr"> top 3</span></span></span></button>`).join('')}</div><p class="note">${alive} of 26 can still win. ${oddsNote()}</p></div>` : ''}
  ${cards.length ? `<div class="head"><h2>${G.live.length ? 'Live and next' : 'Next up'}</h2><button class="lk" data-go="scores">All games</button></div><div class="games gap">${cards.map(gameCard).join('')}</div>` : ''}
  ${me ? `<div class="card"><h3>Following a different entry?</h3>${meSelect('me')}</div>` : ''}</div></div>`;
};
const meSelect = (k, all) => `<select class="inp" style="width:100%" data-sel="${k}" id="sel-${k}" aria-label="Choose an entry"><option value="">Choose an entry</option>${[...ENTRIES].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).map(e => `<option ${UI[k] === e.name ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`;
function roots(e) { // for each set matchup: which result raises this entry's chance to win, and by how much
  return undecided().filter(g => tms(g).every(Boolean)).sort(byTime).map(g => { const [a, h] = tms(g), c = (OUT.alive[e.i] && OUT.win[e.i] > 1e-4 ? OUT.cond : OUT.condTop)[g.id], d = c[a][e.i] - c[h][e.i]; const p = e.picks[g.id];
    const mine = p === a || p === h ? p : null, best = Math.abs(d) > 1e-9 ? (d > 0 ? a : h) : mine; return {g, a, h, best, d: Math.abs(d), hi: Math.max(c[a][e.i], c[h][e.i]), lo: Math.min(c[a][e.i], c[h][e.i]), mine}; }); }
const rootLine = r => { const x = roots(r.e)[0]; return x && x.best ? `<button class="next" data-go="impact">${logo(x.best)}<span><span class="lbl">${State.recs[x.g.id].status === 'live' ? 'Root for now' : 'Root for next'}</span><b>${esc(nm(x.best))}</b> in the ${esc(x.g.bowl)}</span></button>` : ''; };

V.leaderboard = () => `${PROJ.n ? `<div class="ctrl">${basisSeg()}</div>` : ''}<div class="ctrl"><h2>Standings</h2><input id="q" class="grow" type="search" placeholder="Find an entry" aria-label="Find an entry" value="${esc(UI.q)}"><button class="btn alt only-m" data-set="wide:${UI.wide ? '' : '1'}">${UI.wide ? 'Less' : 'More'}</button></div>
<div class="card flush"><div class="scrollx">${lbTable(curRows(), {wide: !!UI.wide, full: true})}</div></div>
<p class="note">${UI.basis === 'projected' ? basisNote() : `Completed games only. Arrows show movement since the games on ${F.day.format(State.moveDay)}.`} Tap a column title to sort, or tap it again to reverse. Tap a row for that entry’s picks.</p>
<div class="card"><h3>How to read this</h3><p class="sm"><b>Win chance</b> and <b>Top 3 chance</b> weigh all ${OUT.total.toLocaleString('en-US')} ways the remaining games can go. Each game uses its current betting spread, live games use in-game odds, and playoff games without a matchup yet use odds to win the title and reach the final. Ties on points are settled by tiebreaker guesses. <b>Out</b> means that entry can no longer finish first.</p><p class="sm"><b>Max</b> is the most points an entry can still finish with. <b>Alive</b> counts undecided games where the picked team can still win.</p><p class="sm" style="margin:0">${oddsNote()} Ties share a rank until the title game, then the closest guess at its total points wins.</p></div>`;

V.picks = () => {
  const f = UI.mxFilter, W = State.winners, today = etDay(Date.now());
  let gs = [...GAMES].sort(byTime).filter(g => f === 'all' || (f === 'remaining' && !W[g.id]) || (f === 'done' && W[g.id]) || (f === 'today' && (etDay(kick(g)) === today || State.recs[g.id].status === 'live')) || (f === 'playoff' && g.kind === 'playoff') || (f === 'bowls' && g.kind === 'pickem'));
  let rows = [...ROWS]; const sg = GAME[UI.mxSort];
  if (UI.mxSort === 'name') rows.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  else if (sg) rows.sort((a, b) => a.e.picks[sg.id].localeCompare(b.e.picks[sg.id]) || a.rank - b.rank);
  const det = UI.mxMode === 'det';
  const cell = (e, g) => { const p = e.picks[g.id], s = pickState(e, g, W), lv = s === 'open' && State.recs[g.id].status === 'live', word = {won: 'correct', lost: 'wrong', dead: 'team is out', open: lv ? 'live now' : 'not played', void: 'no result'}[s]; const x = s === 'lost' || s === 'dead'; return `<td class="${s}${lv ? ' lv' : ''}" title="${esc(nm(p))}: ${word}">${logo(p)}<span class="ab" ${det ? 'style="display:block"' : ''}>${x ? `<s>${ab(p)}</s>` : s === 'won' ? '✓ ' + ab(p) : ab(p)}</span><span class="sr">${word}</span></td>`; };
  const hd = g => { const r = State.recs[g.id], [a, h] = tms(g), lv = r.status === 'live', on = lv || W[g.id]; const line = c => c ? `${W[g.id] === c ? '<b>' : ''}${ab(c)}${on ? ' ' + scoreOf(r, c) : ''}${det ? ` <span class="mute">${who(g, c).length}</span>` : ''}${W[g.id] === c ? ' ✓</b>' : ''}` : 'TBD'; return `<th scope="col"><button data-game="${g.id}" aria-label="${esc(title(g))} details">${det ? `<span class="mute">${esc(g.round === 1 ? 'CFP 1st' : g.bowl.replace(/ Bowl$/, '').replace('National Championship', 'Title'))}</span><br>` : ''}${line(a)}<br>${line(h)}<br>${lv ? `<span class="live-tag">${esc(r.detail || 'Live')}</span>` : `<span class="mute">${W[g.id] ? 'Final' : F.day.format(kick(g)).replace(/^\w+, /, '')}</span>`}</button></th>`; };
  return `<h2 class="sr">Picks</h2><div class="ctrl"><div class="seg grow" role="group" aria-label="Which games">${[['remaining', 'Remaining'], ['today', 'Today'], ['playoff', 'Playoff'], ['bowls', 'Bowls'], ['done', 'Done'], ['all', 'All']].map(([k, l]) => `<button data-set="mxFilter:${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div></div>
  <div class="ctrl"><input id="q" class="grow" type="search" placeholder="Find an entry" aria-label="Find an entry" value="${esc(UI.q)}"><select class="grow" data-sel="mxSort" id="sel-mxSort" aria-label="Sort entries"><option value="rank">Sort by rank</option><option value="name" ${UI.mxSort === 'name' ? 'selected' : ''}>Sort by name</option>${gs.map(g => `<option value="${g.id}" ${UI.mxSort === g.id ? 'selected' : ''}>By ${esc(title(g))} pick</option>`).join('')}</select><button class="btn alt" data-set="mxMode:${det ? 'cmp' : 'det'}">${det ? 'Compact' : 'Names'}</button></div>${det ? '<p class="note" style="margin:0 0 8px">Small numbers beside each team are how many entries picked it.</p>' : ''}
  ${gs.length ? `<div class="mx ${det ? 'det' : 'cmp'}" id="mx" tabindex="0" aria-label="Picks table, scrolls sideways"><table><thead><tr><th class="nmc">Entry</th>${gs.map(hd).join('')}</tr></thead><tbody>${rows.map(r => `<tr data-k="${esc(r.name)}" class="${isMe(r.name)}"><th scope="row" class="nmc"><span class="mr">${rankLabel(r)}</span>${pb(r.name)}</th>${gs.map(g => cell(r.e, g)).join('')}</tr>`).join('')}</tbody></table></div><div class="key"><span><i class="won"></i>Correct</span><span><i class="lost"></i>Wrong or out</span><span><i class="lv"></i>Live</span><span class="mute">Tap a game for details</span></div>` : '<div class="card">No games match this filter.</div>'}`;
};

V.scores = () => {
  const G = groups(), sec = (t, gs) => gs.length ? `<h2>${t}</h2><div class="games" style="margin-bottom:22px">${gs.map(gameCard).join('')}</div>` : '';
  const days = [...new Set(G.up.map(g => etDay(kick(g))))];
  const bt = (g, c) => `<div class="bt ${State.winners[g.id] && State.winners[g.id] !== c ? 'x' : ''}">${logo(c)}<span>${c ? `${SEEDS[c]} ${esc(nm(c))}` : 'TBD'}</span><span>${c && (State.recs[g.id].status === 'live' || State.winners[g.id]) ? scoreOf(State.recs[g.id], c) : ''}</span></div>`;
  return `${sec('Live now', G.live)}${sec('Today', G.today)}${G.up.length ? '<h2>Upcoming</h2>' : ''}${days.map(d => { const gs = G.up.filter(g => etDay(kick(g)) === d); return `<h3 class="mute">${F.day.format(kick(gs[0]))}</h3><div class="games" style="margin-bottom:18px">${gs.map(gameCard).join('')}</div>`; }).join('')}
  <h2>Playoff bracket</h2><div class="card"><div class="br" tabindex="0" aria-label="Playoff bracket, scrolls sideways">${[['p1', 'p2', 'p3', 'p4'], ['q1', 'q2', 'q3', 'q4'], ['s1', 's2'], ['f']].map((ids, i) => `<div><b>${ROUND_NAME[i + 1]}</b>${ids.map(id => { const g = GAME[id], t = tms(g); return `<div class="bg"><span class="sub">${i ? esc(g.bowl) + ', ' : ''}${F.day.format(kick(g)).replace(/^\w+, /, '')}</span>${bt(g, t[0])}${bt(g, t[1])}</div>`; }).join('')}</div>`).join('')}</div></div>
  ${sec('Completed', G.done)}`;
};

const standAfter = (g, c) => standings({...State.winners, [g.id]: c}, g.id === 'f' ? State.titleTotal : null);
function impactBody(g) {
  const [a, h] = tms(g), c = OUT.cond[g.id], now = Object.fromEntries(ROWS.map(r => [r.name, r.rank]));
  const col = t => { const o = t === a ? h : a, st = standAfter(g, t), gain = ENTRIES.map(e => ({e, d: c[t][e.i] - OUT.win[e.i]})).filter(x => x.d > .0005).sort((x, y) => y.d - x.d).slice(0, 5);
    return `<div><h3 style="display:flex;gap:8px;align-items:center">${logo(t)} If ${esc(nm(t))} ${/s$/.test(nm(t)) && 0 ? 'win' : 'wins'}</h3><p class="sm mute">New top five</p><ul class="names">${st.slice(0, 5).map(r => `<li class="${isMe(r.name)}"><span>${rankLabel(r)} ${en(r.name)}</span><span class="nw">${r.pts} ${move(r, now)}</span></li>`).join('')}</ul><p class="sm mute" style="margin-top:12px">Biggest gains in chance to win</p><ul class="names">${gain.map(x => `<li class="${isMe(x.e.name)}"><span>${en(x.e.name)}</span><span class="nw up">+${pc(x.d)}</span></li>`).join('') || '<li>No change</li>'}</ul><p class="sm mute" style="margin-top:12px">Picked by ${who(g, t).length}, worth ${s_(g.pts, 'point')} each</p><ul class="names">${ROWS.filter(r => r.e.picks[g.id] === t).map(r => `<li class="${isMe(r.name)}"><span>${en(r.name)}</span><span class="nw mute">${rankLabel(r)}</span></li>`).join('') || '<li>Nobody</li>'}</ul></div>`; };
  const none = ENTRIES.filter(e => ![a, h].includes(e.picks[g.id]));
  return `<div class="two">${col(a)}${col(h)}</div>${none.length ? `<p class="sm" style="margin:12px 0 0"><b>No points possible here</b> (their team is out): ${none.map(e => esc(e.name)).join(', ')}</p>` : ''}`;
}
V.impact = () => {
  const gs = undecided().filter(g => tms(g).every(Boolean)).sort(byTime), later = undecided().length - gs.length;
  if (!gs.length) return `<h2>Game impact</h2><div class="card">${undecided().length ? 'The next matchups are not set yet.' : 'Every game is final. Nothing left to swing.'}</div>`;
  const g = gs.find(x => x.id === UI.impact) || gs[0], e = ENTRIES.find(x => x.name === (UI.guide || UI.me)); if (e) UI.guide = e.name;
  return `<div class="grid g2 flip"><div><h2>What each game changes</h2><div class="ctrl"><select data-sel="impact" id="sel-impact" style="width:100%" aria-label="Choose a game">${gs.map(x => `<option value="${x.id}" ${x === g ? 'selected' : ''}>${esc(title(x))}: ${esc(nm(tms(x)[0]))} vs ${esc(nm(tms(x)[1]))}</option>`).join('')}</select></div>
  <div class="card"><div class="head" style="margin-bottom:12px"><b>${esc(title(g))}</b><span class="mute">${State.recs[g.id].status === 'live' ? '<span class="pill live">Live</span>' : when(g)}</span></div>${impactBody(g)}</div>${later ? `<p class="sm mute">${s_(later, 'later playoff game')} will appear once the matchups are set. Try them now in What if.</p>` : ''}</div>
  <div class="first"><h2>Who to root for</h2>${meSelect('guide')}<div class="card" style="margin-top:12px">${e ? guideList(e) : '<p class="mute" style="margin:0">Choose an entry to see the best result in every game.</p>'}</div></div></div>`;
};
function guideList(e) {
  const x = roots(e), win = OUT.alive[e.i] && OUT.win[e.i] > 1e-4, any = win || OUT.top3[e.i] > 1e-4, k = win ? 'winning the pool' : 'a top-3 finish';
  return `<p class="sm mute">${any ? `${win ? '' : OUT.alive[e.i] ? 'Winning is a very long shot, so this guide aims for top 3. ' : 'First place is out of reach, so this guide aims for top 3. '}Chance of ${k} if the team wins, compared with if it loses.` : 'First place and top 3 are out of reach, so these are simply the picks that add points.'}</p><ul class="names">${x.map(r => `<li style="align-items:center;padding:9px 0"><span style="display:flex;gap:10px;align-items:center">${logo(r.best)}<span><b>${r.best ? esc(nm(r.best)) : 'No stake'}</b><span class="sub">${r.best ? 'over ' + esc(nm(r.best === r.a ? r.h : r.a)) + ', ' : ''}${esc(r.g.bowl)}${r.best && r.mine && r.best !== r.mine ? '. Against your pick, but it hurts rivals more' : ''}${r.best && !r.mine ? '. Your team is out' : ''}</span></span></span><span class="nw r">${any && r.d > 5e-4 ? `<b class="up">${pc(r.hi)}</b><span class="sub">vs ${pc(r.lo)}</span>` : r.mine ? `<b>+${r.g.pts}</b>` : '–'}</span></li>`).join('')}</ul>`;
}

function wiWinners() { // hypothetical picks laid over confirmed results; drops choices an earlier change made impossible
  const w = {...State.winners};
  for (const g of GAMES) if (!w[g.id] && UI.wi[g.id]) { if (teamsOf(g, w).includes(UI.wi[g.id])) w[g.id] = UI.wi[g.id]; else delete UI.wi[g.id]; }
  return w;
}
V.whatif = () => {
  const w = wiWinners(), gs = undecided(), set = gs.filter(g => w[g.id]).length, tot = w.f && UI.wiTotal !== '' ? +UI.wiTotal : null;
  if (!gs.length) return '<h2>What if</h2><div class="card">Every game is final, so there is nothing left to simulate.</div>';
  const rows = standings(w, tot), now = Object.fromEntries(ROWS.map(r => [r.name, r.rank])), o = outlook(w, tot, BOOK), me = rows.find(r => r.name === UI.me);
  const block = g => { const [a, h] = teamsOf(g, w); const b = c => `<button data-wi="${g.id}:${c || ''}" aria-pressed="${!!c && w[g.id] === c}" ${c && a && h ? '' : 'disabled'}>${logo(c)}<span>${c ? esc(nm(c)) : 'Pick earlier game'}<span class="sub">${c ? who(g, c).length + ' picked' : ''}</span></span></button>`; return `<div class="sm"><b>${esc(title(g))}</b> <span class="mute">${g.pts > 1 ? g.pts + ' points, ' : ''}${F.day.format(kick(g)).replace(/^\w+, /, '')}</span></div><div class="wi">${b(a)}${b(h)}</div>`; };
  return `<div class="hyp"><b>Hypothetical.</b> Nothing here changes the real standings. ${set} of ${gs.length} remaining games picked.</div>
  <div class="grid wi2"><div><div class="ctrl"><button class="btn alt" data-fill="odds">Betting favorites</button><button class="btn alt" data-fill="pool">Pool favorites</button><button class="btn alt" data-fill="me">${UI.me ? 'My picks' : 'Leader’s picks'}</button><button class="btn alt" data-fill="live" ${PROJ.n ? '' : 'hidden'}>Live leaders</button><button class="btn alt" data-fill="">Clear</button></div>
  <div class="card"><h3>Bowls</h3>${gs.filter(g => g.kind === 'pickem').sort(byTime).map(block).join('') || '<p class="mute">All bowls are final.</p>'}</div><div class="card"><h3>Playoff</h3>${gs.filter(g => g.kind === 'playoff').map(block).join('')}<label class="sm" for="wt"><b>Total points in the title game</b> <span class="mute">(breaks ties)</span></label><br><input class="inp" id="wt" type="number" inputmode="numeric" min="0" max="200" style="width:120px;margin-top:6px" value="${esc(UI.wiTotal)}" ${w.f ? '' : 'disabled'} placeholder="${w.f ? 'e.g. 51' : 'Pick a champion'}"></div></div>
  <div class="stickr"><div class="card"><div class="head"><h2>Projected standings</h2></div>${me ? `<p><b>${esc(me.name)}</b> would be <b>${rankLabel(me)}</b> with ${me.pts} points.</p>` : ''}<p class="sm mute">Arrows compare with the confirmed standings${set === gs.length ? '.' : '. Unpicked games add no points yet, and both chances use betting odds for them.'}</p>${lbTable(rows, {base: now, win: o})}</div></div></div>`;
};

V.player = () => {
  const r = ROWS.find(x => x.name === UI.player); if (!r) { UI.view = 'leaderboard'; return V.leaderboard(); }
  const e = r.e, avg = ROWS.reduce((n, x) => n + x.pts, 0) / 26, W = State.winners, left = undecided().length;
  const ahead = ROWS.filter(x => x.pts > r.pts), list = (t, f, x) => { const gs = [...GAMES].sort(byTime).filter(g => f(pickState(e, g, W))); return gs.length ? `<div class="card"><h3>${t} (${gs.length})</h3><ul class="names">${gs.map(g => { const p = e.picks[g.id], o = tms(g).find(c => c && c !== p), rec = State.recs[g.id]; return `<li style="align-items:center"><span style="display:flex;gap:9px;align-items:center">${logo(p)}<span><b>${esc(nm(p))}</b><span class="sub">${esc(title(g))}${x === 'done' && rec.a && [rec.a, rec.h].includes(p) ? `: ${scoreOf(rec, p)}–${scoreOf(rec, p === rec.a ? rec.h : rec.a)} vs ${esc(nm(p === rec.a ? rec.h : rec.a))}` : x === 'open' ? `, ${when(g)}` : ''}</span></span></span><span class="nw">${x === 'won' || (x === 'done' && W[g.id] === p) ? '+' + g.pts : x === 'open' ? s_(g.pts, 'pt') : '0'}</span></li>`; }).join('')}</ul></div>` : ''; };
  return `<div class="ctrl"><button class="btn alt" data-go="leaderboard">Back</button><div style="flex:1;max-width:340px">${meSelect('player')}</div>${UI.me === r.name ? '' : `<button class="btn" data-claim="${esc(r.name)}">This is me</button>`}</div>
  <div class="card hero"><h1 style="overflow-wrap:anywhere">${esc(r.name)}</h1><div class="stats" style="margin-top:14px">${[[rankLabel(r), 'rank'], [r.pts, 'points'], [(r.pct * 100).toFixed(1) + '%', `accuracy, ${r.won}–${r.lost}`], [r.max, 'most possible']].map(([a, b]) => `<div class="stat"><span class="num">${a}</span><span>${b}</span></div>`).join('')}</div></div>
  <div class="grid g2"><div>${list('Still to play', s => s === 'open', 'open')}${list('Correct', s => s === 'won', 'done')}${list('Wrong', s => s === 'lost', 'done')}${list('Team already out', s => s === 'dead', 'dead')}</div><div>
  <div class="card"><h3>Chances</h3>${left ? `<div class="stats two-up" style="margin-bottom:12px"><div class="stat"><span class="num gold">${winPc(OUT, e.i)}</span><span>to win the pool</span></div><div class="stat"><span class="num">${topPc(OUT, e.i)}</span><span>to finish top 3</span></div></div><p>${OUT.alive[e.i] ? '' : 'No combination of remaining results puts this entry in first, even tied. '}Best possible finish ${OUT.best[e.i]}, worst ${OUT.worst[e.i]}.</p>` : `<p>Finished ${rankLabel(r)}.</p>`}<p class="sm mute" style="margin:0">Tiebreaker guess: ${e.tb} points. Champion pick: ${esc(nm(e.picks.f))}${pickState(e, GAME.f, W) === 'dead' ? ' (out)' : ''}.</p></div>
  <div class="card"><h3>Against the pool</h3><p>${Math.abs(r.pts - avg) < .05 ? 'Right at' : `${Math.abs(r.pts - avg).toFixed(1)} points ${r.pts > avg ? 'above' : 'below'}`} the ${avg.toFixed(1)}-point average. ${r.pick} from bowls, ${r.po} from the playoff.</p>${ahead.length ? `<p class="sm mute">Points needed to catch</p><ul class="names">${ahead.slice(-8).reverse().map(x => `<li><span>${rankLabel(x)} ${esc(x.name)}</span><b>${x.pts - r.pts}</b></li>`).join('')}</ul>` : `<p style="margin:0">Nobody has more points.</p>`}</div>
  ${left ? `<div class="card"><h3>Who to root for</h3>${guideList(e)}</div>` : ''}</div></div>`;
};

function feedBar() {
  const h = feedHealth(), ok = Math.max(Feed.espnOk, Feed.espnErr ? Feed.ncaaOk : 0), html = `<span class="dot ${h.k}"></span>${esc(h.text)}${ok ? `<span class="at">${etDay(ok) === etDay(Date.now()) ? F.clock.format(ok) : F.stamp.format(ok)} ET</span>` : ''}`;
  if ($('#feed').innerHTML !== html) $('#feed').innerHTML = html;
}
function dataCheck() {
  const fin = GAMES.filter(g => State.winners[g.id]), chk = fin.filter(g => State.recs[g.id].checked).length, open = undecided(), m = open.filter(g => Feed.matched[g.id]).length;
  $('#check').innerHTML = `<p>${ENTRIES.length} entries and ${ENTRIES.length * 47} picks imported from PoolHost on December 30, 2026. ${fin.length} results final, ${chk} confirmed by both ESPN and NCAA.com.</p><p id="match">${Feed.espnOk ? `${m} of ${open.length} remaining games matched to a live ESPN game.` : 'Waiting for the live feed to match remaining games.'} NCAA.com cross-check: ${Feed.ncaaOk && !Feed.ncaaErr ? 'last updated ' + F.stamp.format(Feed.ncaaOk) + ' ET' : 'not connected right now'}.</p><p>${undecided().length ? esc(oddsNote()) : ''}</p>${open.length && Feed.lastFull ? open.filter(g => !Feed.matched[g.id]).map(g => `<p>Not matched yet: ${esc(title(g))}</p>`).join('') : ''}${Feed.problems.map(p => `<p>${esc(p)}</p>`).join('')}`;
}
let lastHtml = '', lastView = '';
function render(force) {
  const html = V[UI.view](), host = $('#view');
  $('#alerts').innerHTML = State.alerts.map(a => `<div class="alert">${esc(a)}</div>`).join('');
  document.querySelectorAll('nav button').forEach(b => b.dataset.go === UI.view || (UI.view === 'player' && b.dataset.go === 'leaderboard') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  feedBar(); dataCheck();
  if (html === lastHtml && !force) return; lastHtml = html;
  const moved = lastView === UI.view; lastView = UI.view;
  const pos = Object.fromEntries([...host.querySelectorAll('[data-k]')].filter(x => x.closest('.lb')).map(x => [x.dataset.k, x.getBoundingClientRect().top]));
  const mx = $('#mx'), sc = mx && [mx.scrollLeft, mx.scrollTop], act = document.activeElement && document.activeElement.id, sel = act && document.activeElement.selectionStart;
  const sx = moved && $('#view .scrollx') ? $('#view .scrollx').scrollLeft : 0;
  host.innerHTML = html; if (sx && $('#view .scrollx')) $('#view .scrollx').scrollLeft = sx;
  if (sc && $('#mx') && !force) { $('#mx').scrollLeft = sc[0]; $('#mx').scrollTop = sc[1]; }
  if (act && document.getElementById(act)) { const x = document.getElementById(act); x.focus({preventScroll: true}); try { x.setSelectionRange(sel, sel); } catch {} }
  filterRows();
  if (moved && !matchMedia('(prefers-reduced-motion:reduce)').matches) host.querySelectorAll('.lb [data-k]').forEach(x => { const d = pos[x.dataset.k] - x.getBoundingClientRect().top; if (d && Math.abs(d) < 900) x.animate([{transform: `translateY(${d}px)`}, {transform: 'none'}], {duration: 450, easing: 'ease-out'}); });
}
const filterRows = () => { const q = UI.q.trim().toLowerCase(), on = $('#q'); document.querySelectorAll('#view [data-k]').forEach(x => x.hidden = !!(on && q && !x.dataset.k.toLowerCase().includes(q))); };
function openGame(id) {
  const g = GAME[id], [a, h] = tms(g), w = State.winners[id], r = State.recs[id];
  const list = c => `<div><h3 style="display:flex;gap:8px;align-items:center">${logo(c)} ${esc(nm(c))}</h3><p class="sm mute">${s_(who(g, c).length, 'pick')}</p><ul class="names">${ROWS.filter(x => x.e.picks[id] === c).map(x => `<li class="${isMe(x.name)}"><span>${en(x.name)}</span><span class="mute">${rankLabel(x)}</span></li>`).join('')}</ul></div>`;
  const src = r.status === 'final' ? (r.checked ? 'Result confirmed by ESPN and NCAA.com.' : `Result from ${r.src === 'ncaa' ? 'NCAA.com' : 'ESPN'}. The second source has not posted it yet.`) : '';
  $('#dlg').innerHTML = `<div class="dlg"><button class="x-btn" data-close aria-label="Close">✕</button><h2>${esc(title(g))}</h2><p class="mute">${when(g)}${r.tv && !w ? ', ' + esc(r.tv) : ''}</p>${gameCard(g).replace('<button', '<div').replace(/<\/button>$/, '</div>').replace(`data-game="${id}"`, '')}<div style="height:16px"></div>${!a || !h ? '<p>This matchup depends on earlier playoff games.</p>' + [...new Set(ENTRIES.map(e => e.picks[id]))].map(c => `<div style="margin-bottom:12px">${list(c)}</div>`).join('') : w || r.status === 'review' ? `<div class="two">${list(a)}${list(h)}</div>` : impactBody(g)}<p class="sm mute" style="margin:14px 0 0">${esc(src)} ${esc(r.scoreNote || '')} ${r.eid || g.espn ? `<a href="https://www.espn.com/college-football/game/_/gameId/${encodeURIComponent(r.eid || g.espn)}" target="_blank" rel="noopener">Open on ESPN</a>` : ''}</p></div>`;
  $('#dlg').showModal(); $('#dlg').scrollTop = 0;
}
function go(v, player) { UI.view = v; if (player) UI.player = player; UI.q = ''; const h = v === 'player' ? 'entry-' + ENTRIES.find(e => e.name === UI.player).i : v; try { if (location.hash.slice(1) !== h) history.pushState(null, '', '#' + h); } catch {} render(true); scrollTo(0, 0); }
function route() { const h = location.hash.slice(1), m = h.match(/^entry-(\d+)$/); if (m && ENTRIES[+m[1]]) { UI.view = 'player'; UI.player = ENTRIES[+m[1]].name; } else UI.view = VIEWS.some(v => v[0] === h) ? h : 'overview'; }
addEventListener('popstate', () => { if ($('#dlg').open) $('#dlg').close(); route(); render(true); });
document.addEventListener('click', ev => {
  if (ev.target === $('#dlg')) return $('#dlg').close();
  const b = ev.target.closest('button,tr[data-player]'); if (!b) return; const d = b.dataset;
  if ('close' in d) $('#dlg').close();
  else if (d.go) go(d.go); else if (d.player) { if ($('#dlg').open) $('#dlg').close(); go('player', d.player); }
  else if (d.game) openGame(d.game);
  else if (d.claim) { UI.me = d.claim; store.set('bp14.me', UI.me); render(true); }
  else if (d.sort) { const [slot, k, dir] = d.sort.split(':'), y = scrollY; UI[slot] = k + ':' + dir; render(true); scrollTo(0, y); }
  else if (d.set) { const [k, v] = d.set.split(':'); UI[k] = v; if (k === 'wide' && !v && (SORTS[(UI.sortFull || 'rank').split(':')[0]] || [])[2]) UI.sortFull = ''; const y = scrollY; render(true); scrollTo(0, y); }
  else if (d.wi) { const [g, c] = d.wi.split(':'); if (UI.wi[g] === c) delete UI.wi[g]; else UI.wi[g] = c; render(); }
  else if ('fill' in d) { UI.wi = {}; const e = ENTRIES.find(x => x.name === UI.me) || ROWS[0].e;
    if (d.fill) { const w = {...State.winners}; for (const g of GAMES) if (!w[g.id]) { const [a, h] = teamsOf(g, w); let c = null; if (d.fill === 'odds') c = a && h ? (BOOK.chance(g, a, h) >= .5 ? a : h) : null; else if (d.fill === 'pool') c = a && h ? (who(g, a).length >= who(g, h).length ? a : h) : null; else if (d.fill === 'me') c = [a, h].includes(e.picks[g.id]) ? e.picks[g.id] : null; else c = PROJ.winners[g.id] || null; if (c) { UI.wi[g.id] = c; w[g.id] = c; } } } render(); }
  else if (b.id === 'theme') { UI.theme = dark() ? 'light' : 'dark'; store.set('bp14.mode', UI.theme); setTheme(); render(true); }
});
document.addEventListener('change', ev => { const k = ev.target.dataset.sel; if (k) { UI[k] = ev.target.value; if (k === 'me') store.set('bp14.me', UI.me); if (k === 'player') return UI.player && go('player', UI.player); render(k !== 'mxSort'); } });
document.addEventListener('input', ev => { if (ev.target.id === 'q') { UI.q = ev.target.value; filterRows(); } if (ev.target.id === 'wt') { UI.wiTotal = ev.target.value; render(); } });
function setTheme() { const d = UI.theme || 'dark'; document.documentElement.dataset.theme = d; $('#theme').innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${d === 'dark' ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>' : '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>'}</svg>`; $('#theme').setAttribute('aria-label', `Switch to ${d === 'dark' ? 'light' : 'dark'} mode`); }
$('nav .wrap').innerHTML = VIEWS.map(([k, l, p]) => `<button data-go="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${p}"/></svg>${l}</button>`).join('');
Feed.onchange = () => { recompute(); render(); };
setTheme(); recompute(); route(); render(true); refresh(true);
setInterval(() => { feedBar(); }, 15e3);
