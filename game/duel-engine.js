// BotArena duel engine: pure, deterministic, no DOM, no network.
// Rules: 30 orders (size 1-5, ceiling 8-28), each bot starts each playing
// with 24 capacity, cost is 3 per unit, hidden integer bid or pass, a valid
// bid is above cost, at most the ceiling, and fits the remaining capacity.
// Lowest valid bid wins; equal bids go to Seat A (fixed priority). The
// winner spends capacity and earns bid minus cost. No valid bid: nobody.
// The same order sequence is played twice with seats swapped; higher total
// score wins the duel, equal totals are a draw.

export const ORDERS_PER_PLAYING = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'A'; // fixed: Seat A wins equal bids

// Deterministic PRNG (mulberry32) seeded from any integer or short string.
export function seededRng(seed) {
  let state = hashSeedToInt(seed) >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeedToInt(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// The 30-order sequence for a seed: size 1-5 capacity, ceiling 8-28 points.
export function generateOrderSequence(seed) {
  const rng = seededRng('orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_PLAYING; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return order.size * COST_PER_UNIT;
}

// Why a bid counts or not. Returns { valid, reason } with a plain reason.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer' };
  if (bid <= orderCost(order)) return { valid: false, reason: 'at or below cost ' + orderCost(order) };
  if (bid > order.ceiling) return { valid: false, reason: 'above ceiling ' + order.ceiling };
  if (order.size > capacityLeft) return { valid: false, reason: 'needs ' + order.size + ' capacity, only ' + capacityLeft + ' left' };
  return { valid: true, reason: 'valid' };
}

// Resolve one order from the two hidden bids. seatABid/seatBBid: int or null.
export function resolveOrder(order, seatABid, seatBBid, seatACapacity, seatBCapacity) {
  const a = validateBid(seatABid, order, seatACapacity);
  const b = validateBid(seatBBid, order, seatBCapacity);
  let winnerSeat = null;
  let why;
  if (a.valid && b.valid) {
    if (seatABid < seatBBid) { winnerSeat = 'A'; why = 'Seat A bid lower (' + seatABid + ' < ' + seatBBid + ')'; }
    else if (seatBBid < seatABid) { winnerSeat = 'B'; why = 'Seat B bid lower (' + seatBBid + ' < ' + seatABid + ')'; }
    else { winnerSeat = SEAT_PRIORITY; why = 'equal bids ' + seatABid + ' — Seat A priority decides'; }
  } else if (a.valid) { winnerSeat = 'A'; why = 'only Seat A bid validly (Seat B: ' + b.reason + ')'; }
  else if (b.valid) { winnerSeat = 'B'; why = 'only Seat B bid validly (Seat A: ' + a.reason + ')'; }
  else why = 'no valid bid — order goes to nobody';
  const winningBid = winnerSeat === 'A' ? seatABid : winnerSeat === 'B' ? seatBBid : null;
  return {
    winnerSeat, why,
    seatAValid: a.valid, seatBValid: b.valid,
    seatAReason: a.reason, seatBReason: b.reason,
    profit: winningBid === null ? 0 : winningBid - orderCost(order),
  };
}

// One playing of the sequence. seatABot/seatBBot are bot objects with
// bid(visibleState, rng). Each bot sees only the order and its OWN capacity.
export function playOnePlaying(orders, seatABot, seatBBot, seed, playingNumber) {
  const seats = [
    { seat: 'A', bot: seatABot, capacity: START_CAPACITY, score: 0, rng: seededRng(seed + ':p' + playingNumber + ':A:' + seatABot.id) },
    { seat: 'B', bot: seatBBot, capacity: START_CAPACITY, score: 0, rng: seededRng(seed + ':p' + playingNumber + ':B:' + seatBBot.id) },
  ];
  const entries = [];
  for (const order of orders) {
    const bids = seats.map((s) => {
      const visibleState = {
        playing: playingNumber,
        seat: s.seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_PLAYING - order.index,
        order: { size: order.size, ceiling: order.ceiling },
        cost: orderCost(order),
        ownCapacity: s.capacity,
        ownScore: s.score,
      };
      const raw = s.bot.bid(visibleState, s.rng);
      return raw === undefined ? null : raw;
    });
    const before = seats.map((s) => ({ capacity: s.capacity, score: s.score }));
    const result = resolveOrder(order, bids[0], bids[1], seats[0].capacity, seats[1].capacity);
    if (result.winnerSeat) {
      const winner = seats[result.winnerSeat === 'A' ? 0 : 1];
      winner.capacity -= order.size;
      winner.score += result.profit;
    }
    entries.push({
      playing: playingNumber,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      seatABotId: seatABot.id,
      seatBBotId: seatBBot.id,
      seatABid: bids[0],
      seatBBid: bids[1],
      seatAValid: result.seatAValid,
      seatBValid: result.seatBValid,
      winnerSeat: result.winnerSeat,
      winnerBotId: result.winnerSeat === 'A' ? seatABot.id : result.winnerSeat === 'B' ? seatBBot.id : null,
      profit: result.profit,
      why: result.why,
      seatACapacityBefore: before[0].capacity,
      seatBCapacityBefore: before[1].capacity,
      seatAScoreBefore: before[0].score,
      seatBScoreBefore: before[1].score,
      seatACapacityAfter: seats[0].capacity,
      seatBCapacityAfter: seats[1].capacity,
      seatAScoreAfter: seats[0].score,
      seatBScoreAfter: seats[1].score,
    });
  }
  return {
    playing: playingNumber,
    seatABotId: seatABot.id,
    seatBBotId: seatBBot.id,
    seatAScore: seats[0].score,
    seatBScore: seats[1].score,
    seatACapacityLeft: seats[0].capacity,
    seatBCapacityLeft: seats[1].capacity,
    entries,
  };
}

// Full duel: same sequence twice, seats swapped in playing 2.
// botX starts in Seat A. Returns the complete, hashable duel log.
export function playDuel(botX, botY, seed) {
  const orders = generateOrderSequence(seed);
  const playing1 = playOnePlaying(orders, botX, botY, seed, 1);
  const playing2 = playOnePlaying(orders, botY, botX, seed, 2);
  const totalX = playing1.seatAScore + playing2.seatBScore;
  const totalY = playing1.seatBScore + playing2.seatAScore;
  const log = {
    format: 'botarena-duel-log/1',
    seed: String(seed),
    botXId: botX.id,
    botYId: botY.id,
    seatPriority: SEAT_PRIORITY,
    orders,
    playings: [playing1, playing2],
    totalX,
    totalY,
    winnerBotId: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null,
    result: totalX > totalY ? 'X' : totalY > totalX ? 'Y' : 'draw',
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short FNV-1a hash of the canonical log text: same seed+bots, same hash.
export function hashDuelLog(log) {
  const canonical = canonicalLogText(log);
  let h = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function canonicalLogText(log) {
  const parts = [log.seed, log.botXId, log.botYId];
  for (const playing of log.playings) {
    for (const e of playing.entries) {
      parts.push([e.playing, e.orderIndex, e.size, e.ceiling, e.seatABid, e.seatBBid, e.winnerSeat, e.profit].join(','));
    }
  }
  parts.push(log.totalX, log.totalY);
  return parts.join('|');
}

// Export the full duel log as pretty JSON (download or copy from textarea).
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// Import a duel log JSON and verify it: shape, 60 entries, hash recomputes.
export function importDuelLogJson(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('not valid JSON'); }
  if (!log || log.format !== 'botarena-duel-log/1') throw new Error('missing format "botarena-duel-log/1"');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('log must hold exactly 2 playings');
  for (const playing of log.playings) {
    if (!Array.isArray(playing.entries) || playing.entries.length !== ORDERS_PER_PLAYING) {
      throw new Error('each playing must hold exactly 30 order entries');
    }
  }
  const recomputed = hashDuelLog(log);
  if (log.hash !== recomputed) throw new Error('hash mismatch: log says ' + log.hash + ', recomputed ' + recomputed);
  return log;
}
