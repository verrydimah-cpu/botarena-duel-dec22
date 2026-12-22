// BotArena screens: arena live duel, replay, leaderboard, version
// comparison and the developer page — all driven by the real duel engine
// in duel-engine.js, the bot roster in bots.js and league.js. URL params
// preset a screen for screenshots, e.g. ?screen=replay&seed=7&step=41.

import { playDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './duel-engine.js';
import { BOT_ROSTER, botById } from './bots.js';
import { roundRobinLeaderboard, compareBotVersions } from './league.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  arena: {
    aId: params.get('a') || 'marge',
    bId: params.get('b') || 'taktik-v1',
    seed: params.get('seed') || '7',
    step: Number(params.get('step') || 0),
    playing: false,
    timer: null,
  },
  replay: {
    aId: params.get('a') || 'marge',
    bId: params.get('b') || 'taktik-v1',
    seed: params.get('seed') || '7',
    step: Number(params.get('rstep') || params.get('step') || 41),
    importedLog: null,
  },
  leaderboardSeed: params.get('seed') || '4217',
  compare: { xId: 'taktik-v1', yId: 'taktik-v2', seeds: ['4217', '7', '2026'] },
  devStatus: '',
  devStatusKind: '',
};

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const botOptions = (selected) => BOT_ROSTER.map((b) =>
  `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');

function setScreen(screen) {
  state.screen = screen;
  stopArenaPlayback();
  document.querySelectorAll('#tabs .tab').forEach((tab) =>
    tab.classList.toggle('active', tab.dataset.screen === screen));
  ({ arena: renderArenaScreen, replay: renderReplayScreen, leaderboard: renderLeaderboardScreen,
     compare: renderCompareScreen, developer: renderDeveloperScreen })[screen]();
}
document.getElementById('tabs').addEventListener('click', (event) => {
  if (event.target.dataset.screen) setScreen(event.target.dataset.screen);
});

// ---------- shared duel rendering ----------

function allEntries(log) {
  return [...log.playings[0].entries, ...log.playings[1].entries];
}

// Running totals after `step` revealed entries (both playings combined).
function totalsAtStep(log, step) {
  let x = 0, y = 0;
  for (const e of allEntries(log).slice(0, step)) {
    if (e.winnerBotId === log.botXId) x += e.profit;
    else if (e.winnerBotId === log.botYId) y += e.profit;
  }
  return { x, y };
}

function capacityPips(capacity) {
  let pips = '';
  for (let i = 0; i < START_CAPACITY; i++) pips += `<span class="pip${i < capacity ? ' on' : ''}"></span>`;
  return `<span class="pips">${pips}</span>`;
}

function botCardHtml(seat, bot, entry, revealed, totals, log) {
  const isA = seat === 'A';
  const bid = entry ? (isA ? entry.seatABid : entry.seatBBid) : null;
  const valid = entry ? (isA ? entry.seatAValid : entry.seatBValid) : false;
  const capacity = entry ? (isA ? entry.seatACapacityAfter : entry.seatBCapacityAfter) : START_CAPACITY;
  const playingScore = entry ? (isA ? entry.seatAScoreAfter : entry.seatBScoreAfter) : 0;
  const total = bot.id === log.botXId ? totals.x : totals.y;
  const won = revealed && entry && entry.winnerSeat === seat;
  const bidHtml = !entry || !revealed
    ? '<span class="bidvalue hidden">?</span>'
    : bid === null
      ? '<span class="bidvalue pass">PASS</span>'
      : `<span class="bidvalue">${bid}</span>${won ? `<span class="profit">+${entry.profit} profit</span>` : ''}${!valid ? '<span class="profit" style="color:var(--red)">invalid</span>' : ''}`;
  const fill = entry && bid !== null ? Math.min(100, (bid / entry.ceiling) * 100) : 0;
  const costMark = entry ? (entry.cost / entry.ceiling) * 100 : 0;
  return `<section class="botcard seat-${seat.toLowerCase()}${won ? ' winner' : ''}">
    <div class="seatbadge">Seat ${seat}${isA ? ' &middot; priority on ties' : ''}${won ? ' &middot; wins this order' : ''}</div>
    <div class="botname">${esc(bot.name)}</div>
    <p class="tagline">${esc(bot.tagline)}</p>
    <div class="bidrow"><span class="bidlabel">Sealed bid</span>${bidHtml}</div>
    <div class="bidbar"><span class="fill" style="width:${fill}%"></span><span class="costmark" style="left:${costMark}%"></span></div>
    <div class="barscale"><span>0</span><span>cost ${entry ? entry.cost : '—'} (red mark)</span><span>ceiling ${entry ? entry.ceiling : '—'}</span></div>
    <div class="caprow"><span class="caplabel">Capacity</span>${capacityPips(capacity)}<span class="capnum">${capacity}/24</span></div>
    <div class="scorerow">
      <div class="scorebox"><div class="lbl">This playing</div><div class="num">${playingScore}</div></div>
      <div class="scorebox"><div class="lbl">Duel total so far</div><div class="num">${total}</div></div>
    </div>
  </section>`;
}

function orderCardHtml(entry, revealed) {
  if (!entry) return '<section class="ordercard"><div class="where">Duel complete</div><div class="big">60 / 60 orders</div></section>';
  const blocks = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= entry.size ? 'on' : ''}"></i>`).join('');
  const verdict = !revealed
    ? 'Bids are sealed. Step forward to reveal both bids at once.'
    : entry.winnerSeat
      ? `<b class="win-${entry.winnerSeat.toLowerCase()}">${esc(botById(entry.winnerBotId).name)} (Seat ${entry.winnerSeat}) takes it</b> — ${esc(entry.why)}; profit ${entry.profit}.`
      : `<b class="win-none">Nobody takes it</b> — ${esc(entry.why)}.`;
  return `<section class="ordercard">
    <div class="where">Playing ${entry.playing} of 2${entry.playing === 2 ? ' &middot; seats swapped' : ''} &middot; order ${entry.orderIndex + 1} of 30</div>
    <div class="big">Delivery order #${entry.orderIndex + 1}</div>
    <div class="sizeblocks">${blocks}</div>
    <div class="orderfacts">
      <span><span class="lbl">Size</span><span class="num">${entry.size}</span></span>
      <span><span class="lbl">Ceiling</span><span class="num">${entry.ceiling}</span></span>
      <span><span class="lbl">Cost 3/unit</span><span class="num">${entry.cost}</span></span>
    </div>
    <div class="verdict">${verdict}</div>
  </section>`;
}

function queueHtml(log, step) {
  const playing = step > 30 ? 2 : 1;
  const entries = log.playings[playing - 1].entries;
  const revealedInPlaying = Math.min(30, Math.max(0, step - (playing - 1) * 30));
  const cells = entries.map((e, i) => {
    const cls = i < revealedInPlaying
      ? (e.winnerSeat === 'A' ? 'won-a' : e.winnerSeat === 'B' ? 'won-b' : 'won-none')
      : '';
    const cur = i === revealedInPlaying - 1 || (revealedInPlaying === 0 && i === 0) ? ' current' : '';
    return `<span class="qcell ${cls}${cur}" title="order ${i + 1}: size ${e.size}, ceiling ${e.ceiling}">${e.size}<small>&le;${e.ceiling}</small></span>`;
  }).join('');
  return `<div class="queue"><div class="qlabel"><span>Order queue — playing ${playing} (cell = size / ceiling)</span>
    <span>teal = Seat A won &middot; amber = Seat B won &middot; struck = nobody</span></div>
    <div class="qcells">${cells}</div></div>`;
}

function seedHashChip(log) {
  return `<div class="seedhash"><div class="lbl">Seed &middot; duel log hash</div>
    <div class="val">${esc(log.seed)} &middot; <b>#${log.hash}</b></div></div>`;
}

function finalBannerHtml(log) {
  if (log.result === 'draw') return `<div class="finalbanner">Draw — ${log.totalX} : ${log.totalY}. Same seed and bots always replay to hash #${log.hash}.</div>`;
  const winner = botById(log.winnerBotId);
  return `<div class="finalbanner">${esc(winner.name)} wins the duel ${Math.max(log.totalX, log.totalY)} : ${Math.min(log.totalX, log.totalY)} &middot; seed ${esc(log.seed)} &middot; log hash #${log.hash}</div>`;
}

// ---------- 1. Arena / live duel ----------

function arenaLog() {
  return playDuel(botById(state.arena.aId), botById(state.arena.bId), state.arena.seed);
}

function renderArenaScreen() {
  const log = arenaLog();
  const step = Math.max(0, Math.min(60, state.arena.step));
  state.arena.step = step;
  const entries = allEntries(log);
  const entry = step > 0 ? entries[step - 1] : entries[0];
  const revealed = step > 0;
  const seatABot = botById(entry.seatABotId);
  const seatBBot = botById(entry.seatBBotId);
  const totals = totalsAtStep(log, step);
  app.innerHTML = `
    <div class="controls">
      <label>Bot X (Seat A first)<select id="arena-a">${botOptions(state.arena.aId)}</select></label>
      <label>Bot Y (Seat B first)<select id="arena-b">${botOptions(state.arena.bId)}</select></label>
      <label>Seed<input class="seed" id="arena-seed" type="text" value="${esc(state.arena.seed)}"></label>
      <button class="action primary" id="arena-new">New duel</button>
      ${seedHashChip(log)}
    </div>
    <div class="duelgrid">
      ${botCardHtml('A', seatABot, entry, revealed, totals, log)}
      ${orderCardHtml(step === 60 ? entry : entry, revealed)}
      ${botCardHtml('B', seatBBot, entry, revealed, totals, log)}
    </div>
    ${queueHtml(log, step)}
    <div class="transport">
      <button class="action" id="arena-restart">Restart</button>
      <button class="action" id="arena-back" ${step === 0 ? 'disabled' : ''}>&larr; Back</button>
      <button class="action primary" id="arena-play">${state.arena.playing ? 'Pause' : 'Play'}</button>
      <button class="action" id="arena-fwd" ${step === 60 ? 'disabled' : ''}>Step &rarr;</button>
      <div class="progress"><i style="width:${(step / 60) * 100}%"></i></div>
      <span class="steplabel">order ${step} / 60</span>
    </div>
    ${step === 60 ? finalBannerHtml(log) : ''}`;
  const restart = () => { state.arena.step = 0; stopArenaPlayback(); renderArenaScreen(); };
  document.getElementById('arena-new').onclick = () => {
    state.arena.aId = document.getElementById('arena-a').value;
    state.arena.bId = document.getElementById('arena-b').value;
    state.arena.seed = document.getElementById('arena-seed').value.trim() || '7';
    restart();
  };
  document.getElementById('arena-restart').onclick = restart;
  document.getElementById('arena-back').onclick = () => { stopArenaPlayback(); state.arena.step--; renderArenaScreen(); };
  document.getElementById('arena-fwd').onclick = () => { stopArenaPlayback(); state.arena.step++; renderArenaScreen(); };
  document.getElementById('arena-play').onclick = () => state.arena.playing ? stopArenaPlayback(true) : startArenaPlayback();
}

function startArenaPlayback() {
  if (state.arena.step >= 60) state.arena.step = 0;
  state.arena.playing = true;
  state.arena.timer = setInterval(() => {
    state.arena.step++;
    if (state.arena.step >= 60) stopArenaPlayback();
    renderArenaScreen();
  }, 750);
  renderArenaScreen();
}
function stopArenaPlayback(rerender = false) {
  state.arena.playing = false;
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
  if (rerender && state.screen === 'arena') renderArenaScreen();
}

// ---------- 2. Replay ----------

function replayLog() {
  return state.replay.importedLog ||
    playDuel(botById(state.replay.aId), botById(state.replay.bId), state.replay.seed);
}

function renderReplayScreen() {
  const log = replayLog();
  const step = Math.max(1, Math.min(60, state.replay.step));
  state.replay.step = step;
  const entries = allEntries(log);
  const entry = entries[step - 1];
  const totals = totalsAtStep(log, step);
  const rows = entries.map((e, i) => {
    const winner = e.winnerSeat
      ? `<span class="w${e.winnerSeat.toLowerCase()}">${esc(botById(e.winnerBotId).name)} +${e.profit}</span>`
      : '<span>nobody</span>';
    return `<div class="row${i === step - 1 ? ' cur' : ''}"><span>P${e.playing} #${e.orderIndex + 1}</span>
      <span>size ${e.size} &le;${e.ceiling}</span>
      <span>A:${e.seatABid ?? 'pass'} B:${e.seatBBid ?? 'pass'}</span>${winner}</div>`;
  }).join('');
  app.innerHTML = `
    <div class="controls inline" style="margin-bottom:8px">
      <label>Bot X<select id="replay-a">${botOptions(state.replay.aId)}</select></label>
      <label>Bot Y<select id="replay-b">${botOptions(state.replay.bId)}</select></label>
      <label>Seed<input class="seed" id="replay-seed" type="text" value="${esc(state.replay.seed)}"></label>
      <button class="action primary" id="replay-open">Open replay</button>
      <span class="steplabel">${state.replay.importedLog ? 'showing imported log (hash verified)' : 'same seed + bots = identical log, every time'}</span>
    </div>
    <div class="bigseed">
      <div class="lbl">Replay &middot; seed &middot; duel log hash</div>
      <div class="val">${esc(log.seed)} &middot; <b>#${log.hash}</b></div>
      <div class="sub">${esc(botById(log.botXId).name)} vs ${esc(botById(log.botYId).name)} &middot;
        final ${log.totalX} : ${log.totalY} &middot; ${log.result === 'draw' ? 'draw' : esc(botById(log.winnerBotId).name) + ' wins'} &middot;
        Seat A priority on equal bids</div>
    </div>
    <div class="replaygrid">
      <div>
        <div class="duelgrid" style="grid-template-columns:1fr 1fr">
          ${botCardHtml('A', botById(entry.seatABotId), entry, true, totals, log)}
          ${botCardHtml('B', botById(entry.seatBBotId), entry, true, totals, log)}
        </div>
        <section class="ordercard replay-order">
          <div><div class="where">Playing ${entry.playing} of 2${entry.playing === 2 ? ' &middot; seats swapped' : ''}</div>
          <div class="big">Delivery order #${entry.orderIndex + 1}</div></div>
          <div class="orderfacts">
            <span><span class="lbl">Size</span><span class="num">${entry.size}</span></span>
            <span><span class="lbl">Ceiling</span><span class="num">${entry.ceiling}</span></span>
            <span><span class="lbl">Cost</span><span class="num">${entry.cost}</span></span>
          </div>
          <div class="verdict">${entry.winnerSeat
            ? `<b class="win-${entry.winnerSeat.toLowerCase()}">${esc(botById(entry.winnerBotId).name)} (Seat ${entry.winnerSeat}) takes it</b> — ${esc(entry.why)}; profit ${entry.profit}.`
            : `<b class="win-none">Nobody takes it</b> — ${esc(entry.why)}.`}</div>
        </section>
        <div class="transport">
          <button class="action" id="replay-first">First</button>
          <button class="action" id="replay-back" ${step === 1 ? 'disabled' : ''}>&larr; Prev order</button>
          <button class="action primary" id="replay-fwd" ${step === 60 ? 'disabled' : ''}>Next order &rarr;</button>
          <button class="action" id="replay-last">Last</button>
          <div class="progress"><i style="width:${(step / 60) * 100}%"></i></div>
          <span class="steplabel">order ${step} / 60</span>
        </div>
      </div>
      <section class="panel"><h3>Full duel log — why each order went as it did</h3>
        <div class="loglist" id="replay-log">${rows}</div>
        <p class="status">Order ${step}: ${esc(entry.why)}.</p>
      </section>
    </div>`;
  const list = document.getElementById('replay-log');
  const cur = list.querySelector('.row.cur');
  if (cur) list.scrollTop = cur.offsetTop - list.clientHeight / 2;
  document.getElementById('replay-open').onclick = () => {
    state.replay.aId = document.getElementById('replay-a').value;
    state.replay.bId = document.getElementById('replay-b').value;
    state.replay.seed = document.getElementById('replay-seed').value.trim() || '7';
    state.replay.importedLog = null;
    state.replay.step = 1;
    renderReplayScreen();
  };
  document.getElementById('replay-first').onclick = () => { state.replay.step = 1; renderReplayScreen(); };
  document.getElementById('replay-last').onclick = () => { state.replay.step = 60; renderReplayScreen(); };
  document.getElementById('replay-back').onclick = () => { state.replay.step--; renderReplayScreen(); };
  document.getElementById('replay-fwd').onclick = () => { state.replay.step++; renderReplayScreen(); };
}

// ---------- 3. Leaderboard ----------

function renderLeaderboardScreen() {
  const { table, duels } = roundRobinLeaderboard(BOT_ROSTER, state.leaderboardSeed);
  const rows = table.map((row, i) => `<tr class="${i === 0 ? 'leader' : ''}">
    <td>${i + 1}. <b>${esc(row.name)}</b></td><td>${row.played}</td><td>${row.won}</td>
    <td>${row.drawn}</td><td>${row.lost}</td><td><b>${row.points}</b></td>
    <td>${row.avgScore.toFixed(1)}</td><td>${row.scoreFor}</td><td>${row.scoreAgainst}</td>
    <td>${row.diff > 0 ? '+' : ''}${row.diff}</td></tr>`).join('');
  const duelRows = duels.map((d) => `<tr><td>${esc(botById(d.botXId).name)} vs ${esc(botById(d.botYId).name)}</td>
    <td>${esc(d.seed)}</td><td>${d.totalX} : ${d.totalY}</td>
    <td>${d.result === 'draw' ? 'draw' : esc(botById(d.winnerBotId).name)}</td><td>#${d.hash}</td></tr>`).join('');
  app.innerHTML = `
    <h2 class="screen">Leaderboard — round-robin league</h2>
    <p class="lede">Every pair duels twice, once in each seat order (neighbouring seeds from the base seed).
      League points: win 3, draw 1. Each duel is the full 30-order sequence played twice with seats swapped.</p>
    <div class="controls">
      <label>Base seed<input class="seed" id="lb-seed" type="text" value="${esc(state.leaderboardSeed)}"></label>
      <button class="action primary" id="lb-run">Run league</button>
      <span class="steplabel">${duels.length} duels &middot; ${BOT_ROSTER.length} bots &middot; deterministic</span>
    </div>
    <section class="panel"><table>
      <tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th><th>For</th><th>Against</th><th>Diff</th></tr>
      ${rows}</table></section>
    <section class="panel" style="margin-top:12px"><h3>Every duel behind the table</h3>
      <div class="loglist" style="max-height:150px"><table>
      <tr><th>Pairing (Bot X first)</th><th>Seed</th><th>Score</th><th>Winner</th><th>Log hash</th></tr>
      ${duelRows}</table></div></section>`;
  document.getElementById('lb-run').onclick = () => {
    state.leaderboardSeed = document.getElementById('lb-seed').value.trim() || '4217';
    renderLeaderboardScreen();
  };
}

// ---------- 4. Version comparison ----------

function renderCompareScreen() {
  const opponents = ['sprint', 'marge', 'sniper'].map(botById);
  const cmp = compareBotVersions(botById(state.compare.xId), botById(state.compare.yId), opponents, state.compare.seeds);
  const xName = botById(state.compare.xId).name;
  const yName = botById(state.compare.yId).name;
  const rows = cmp.matches.map((m) => `<tr class="${m.resultChanged ? 'changed' : ''}">
    <td>${esc(m.opponentName)}</td><td>${esc(m.seed)}</td>
    <td>${m.xScore} : ${m.xAgainst}</td><td>${m.yScore} : ${m.yAgainst}</td>
    <td>${m.scoreDiff > 0 ? '+' : ''}${m.scoreDiff}</td>
    <td>${m.resultChanged ? 'result flipped' : 'same result'}</td>
    <td>${m.changedOrders.length}</td></tr>`).join('');
  const changedList = cmp.matches.flatMap((m) => m.changedOrders.slice(0, 2).map((c) =>
    `<div class="changedrow"><b>P${c.playing} #${c.orderIndex + 1}</b> size ${c.size} &le;${c.ceiling} vs ${esc(m.opponentName)} (seed ${esc(m.seed)}):
     ${esc(xName)} &rarr; ${c.xWinner}, ${esc(yName)} &rarr; ${c.yWinner} &middot; ${c.xProfit} &rarr; ${c.yProfit} pts</div>`)).slice(0, 7).join('');
  app.innerHTML = `
    <h2 class="screen">Version comparison — ${esc(xName)} vs ${esc(yName)}</h2>
    <p class="lede">Two parameter variants of one Taktik brain duel the <b>same three opponents on the same seeds</b> — every difference is the version change.</p>
    <div class="controls inline" style="margin-bottom:9px">
      <label>Variant X<select id="cmp-x">${botOptions(state.compare.xId)}</select></label>
      <label>Variant Y<select id="cmp-y">${botOptions(state.compare.yId)}</select></label>
      <label>Seeds (comma list)<input class="seed" style="width:170px" id="cmp-seeds" type="text" value="${esc(state.compare.seeds.join(', '))}"></label>
      <button class="action primary" id="cmp-run">Compare</button>
    </div>
    <div class="summarycards">
      <div class="panel"><div class="num">${cmp.xTotalScore}</div><div class="lbl">${esc(xName)} total score</div></div>
      <div class="panel"><div class="num">${cmp.yTotalScore}</div><div class="lbl">${esc(yName)} total score</div></div>
      <div class="panel"><div class="num" style="color:${cmp.scoreDiff >= 0 ? 'var(--green)' : 'var(--red)'}">${cmp.scoreDiff > 0 ? '+' : ''}${cmp.scoreDiff}</div><div class="lbl">Score diff (Y &minus; X)</div></div>
      <div class="panel"><div class="num">${cmp.resultsChanged} / ${cmp.matches.length}</div><div class="lbl">Results flipped &middot; ${cmp.ordersChanged} orders changed hands</div></div>
    </div>
    <div class="replaygrid">
      <section class="panel"><table>
        <tr><th>Opponent</th><th>Seed</th><th>${esc(xName)}</th><th>${esc(yName)}</th><th>Diff</th><th>Outcome</th><th>Orders changed</th></tr>
        ${rows}</table></section>
      <section class="panel"><h3>Orders where the result changed hands</h3>
        <div class="loglist" style="max-height:262px">${changedList || '<div class="row"><span>none</span></div>'}</div></section>
    </div>
    <div class="devstrip">
      <span><b>Developer:</b> a bot is one function —</span>
      <code>bid(visibleState, rng) &rarr; integer bid | null (pass)</code>
      <span class="muted">Interface docs, log export/import and add-a-bot guide: Developer tab.</span>
    </div>`;
  document.getElementById('cmp-run').onclick = () => {
    state.compare.xId = document.getElementById('cmp-x').value;
    state.compare.yId = document.getElementById('cmp-y').value;
    state.compare.seeds = document.getElementById('cmp-seeds').value.split(',').map((s) => s.trim()).filter(Boolean);
    if (!state.compare.seeds.length) state.compare.seeds = ['4217'];
    renderCompareScreen();
  };
}

// ---------- 5. Developer page ----------

const BOT_INTERFACE_DOC = `// A BotArena bot is a plain object with one function.
// bid() sees ONLY the visible state and returns an integer bid or null.
const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  tagline: 'What it does, in one line.',
  bid(visibleState, rng) {
    // visibleState = {
    //   playing: 1 | 2,          // seats swap in playing 2
    //   seat: 'A' | 'B',         // Seat A wins equal bids
    //   orderIndex: 0..29, ordersLeft: 30..1,
    //   order: { size: 1..5, ceiling: 8..28 },
    //   cost: size * 3,          // valid bid: cost < bid <= ceiling
    //   ownCapacity: 24..0,      // own capacity left (opponent's is hidden)
    //   ownScore: points so far in this playing,
    // }
    // rng() is seeded per seed+seat+bot: deterministic, replay-safe.
    const { order, cost, ownCapacity } = visibleState;
    if (order.size > ownCapacity) return null;      // pass
    return Math.min(order.ceiling, cost + 2);       // bid
  },
};
registerBot(myBot); // in bots.js — then it appears in every screen`;

function renderDeveloperScreen() {
  const log = arenaLog();
  const roster = BOT_ROSTER.map((b) => `<div class="panel"><h3>${esc(b.name)} <span class="steplabel">${b.id}</span></h3><p>${esc(b.tagline)}</p></div>`).join('');
  app.innerHTML = `
    <h2 class="screen">Developer — bot interface, log export &amp; import</h2>
    <p class="lede">Write a bot as one function, register it in <b>bots.js</b>, and it plays in the arena,
      replay, leaderboard and version comparison. Duel logs export as JSON and re-import with hash verification.</p>
    <div class="devgrid">
      <section class="panel"><h3>Bot interface (bots.js)</h3><pre class="code">${esc(BOT_INTERFACE_DOC)}</pre></section>
      <section class="panel"><h3>Duel log export / import (duel-engine.js)</h3>
        <p class="lede" style="margin-bottom:8px">Current arena duel: ${esc(botById(log.botXId).name)} vs
          ${esc(botById(log.botYId).name)}, seed ${esc(log.seed)}, hash #${log.hash}.</p>
        <textarea class="logbox" id="dev-log" spellcheck="false">${esc(exportDuelLogJson(log))}</textarea>
        <div class="transport">
          <button class="action primary" id="dev-download">Download log JSON</button>
          <button class="action" id="dev-copy">Copy</button>
          <label class="action" style="cursor:pointer">Import file<input type="file" id="dev-file" accept=".json,application/json" hidden></label>
          <button class="action" id="dev-import">Import from box &amp; open replay</button>
        </div>
        <div class="status ${state.devStatusKind}">${esc(state.devStatus)}</div>
        <h3 style="margin-top:10px">Add a bot in three steps</h3>
        <p class="lede" style="margin:0">1. Copy the object above into <b>game/bots.js</b> and tune <b>bid()</b>.
          2. Call <b>registerBot(myBot)</b>. 3. Reload — no build step, no network, plain static files.</p>
      </section>
    </div>
    <div class="roster">${roster}</div>`;
  const box = document.getElementById('dev-log');
  const setStatus = (msg, kind) => { state.devStatus = msg; state.devStatusKind = kind; renderDeveloperScreen(); };
  document.getElementById('dev-download').onclick = () => {
    const blob = new Blob([box.value], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  document.getElementById('dev-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(box.value); setStatus('Log JSON copied to clipboard.', 'ok'); }
    catch { box.select(); setStatus('Clipboard unavailable — log selected, copy it manually.', 'err'); }
  };
  const importText = (text) => {
    try {
      const imported = importDuelLogJson(text);
      state.replay.importedLog = imported;
      state.replay.step = 1;
      state.devStatus = `Imported seed ${imported.seed}, hash #${imported.hash} verified — opening replay.`;
      state.devStatusKind = 'ok';
      setScreen('replay');
    } catch (err) {
      setStatus('Import failed: ' + err.message, 'err');
    }
  };
  document.getElementById('dev-import').onclick = () => importText(box.value);
  document.getElementById('dev-file').onchange = async (event) => {
    const file = event.target.files[0];
    if (file) importText(await file.text());
  };
}

setScreen(state.screen in { arena: 1, replay: 1, leaderboard: 1, compare: 1, developer: 1 } ? state.screen : 'arena');
