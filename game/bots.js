// BotArena bot interface and the built-in bot roster.
//
// A bot is a plain object: { id, name, tagline, bid(visibleState, rng) }.
// bid() receives ONLY what a bot may see and returns an integer bid or
// null to pass:
//   visibleState = {
//     playing,      // 1 or 2 (seats swap in playing 2)
//     seat,         // 'A' or 'B' — Seat A wins equal bids
//     orderIndex,   // 0..29
//     ordersLeft,   // orders remaining including this one
//     order,        // { size: 1..5, ceiling: 8..28 }
//     cost,         // size * 3 — a valid bid is above cost, at most ceiling
//     ownCapacity,  // own remaining capacity (starts at 24 each playing)
//     ownScore,     // own score so far in this playing
//   }
//   rng()         // seeded random in [0,1): deterministic per seed+seat+bot
// To add a bot: write such an object and call registerBot(myBot) below.
// Every built-in bot is deterministic: same seed and pairing, same bids.

function clampBid(state, wanted) {
  const { order, cost, ownCapacity } = state;
  if (order.size > ownCapacity) return null;
  const bid = Math.min(order.ceiling, Math.max(cost + 1, Math.round(wanted)));
  return bid > cost && bid <= order.ceiling ? bid : null;
}

// Sprint: bids cost+1 on everything it can carry — wins by volume.
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  tagline: 'Low bids, maximum volume: cost+1 on every order it can carry.',
  bid(state) {
    return clampBid(state, state.cost + 1);
  },
};

// Marge: only bids when the margin per capacity unit is healthy, near ceiling.
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  tagline: 'Margin first: bids high, only when profit per capacity unit pays.',
  bid(state) {
    const { order, cost } = state;
    const bestMarginPerUnit = (order.ceiling - cost) / order.size;
    if (bestMarginPerUnit < 2.0) return null;
    return clampBid(state, cost + Math.ceil(3.0 * order.size));
  },
};

// Sniper: ignores big or thin orders; strikes small orders with fat ceilings.
export const sniperBot = {
  id: 'sniper',
  name: 'Sniper',
  tagline: 'Waits for small orders with fat ceilings, then bids mid-margin.',
  bid(state) {
    const { order, cost } = state;
    if (order.size > 2 || order.ceiling - cost < 9) return null;
    return clampBid(state, cost + Math.ceil((order.ceiling - cost) / 2));
  },
};

// Taktik: adapts its margin demand to capacity versus orders left.
// aggression 0 = patient (Taktik v1), 1 = hungry (Taktik v2).
export function makeTaktikBot(id, name, aggression, tagline) {
  return {
    id,
    name,
    tagline,
    bid(state) {
      const { order, cost, ownCapacity, ordersLeft } = state;
      if (order.size > ownCapacity) return null;
      const capacityPerOrder = ownCapacity / ordersLeft; // ~0.8 at the start
      const scarcity = Math.max(0, 1.1 - capacityPerOrder); // rises as capacity drains
      const marginPerUnit = 1.6 + scarcity * 2.0 - aggression * 0.7;
      const wanted = cost + Math.max(1, Math.round(marginPerUnit * order.size));
      if (wanted > order.ceiling) {
        // Ceiling too low for the margin it wants: late in the playing,
        // unused capacity is worthless, so take anything above cost.
        if (ordersLeft <= 6 && ownCapacity >= order.size) return clampBid(state, cost + 1);
        return null;
      }
      return clampBid(state, wanted);
    },
  };
}

export const taktikV1Bot = makeTaktikBot('taktik-v1', 'Taktik v1', 0,
  'Patient tactician: demands margin while capacity is scarce, spends late.');
export const taktikV2Bot = makeTaktikBot('taktik-v2', 'Taktik v2', 1,
  'Hungry tactician: same brain, lower margin demand, capacity spent early.');

// Zufall-fix: seeded pseudo-random bids — wild, but perfectly replayable.
export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  tagline: 'Seeded random bids: chaotic per order, identical on every replay.',
  bid(state, rng) {
    const { order, cost } = state;
    if (order.size > state.ownCapacity || order.ceiling <= cost) return null;
    if (rng() < 0.18) return null;
    return cost + 1 + Math.floor(rng() * (order.ceiling - cost));
  },
};

export const BOT_ROSTER = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, sniperBot, zufallFixBot];

// Register a custom bot (same interface) so it appears in every screen.
export function registerBot(bot) {
  if (!bot || typeof bot.bid !== 'function' || !bot.id || !bot.name) {
    throw new Error('a bot needs { id, name, bid(visibleState, rng) }');
  }
  if (BOT_ROSTER.some((b) => b.id === bot.id)) throw new Error('duplicate bot id: ' + bot.id);
  BOT_ROSTER.push(bot);
  return bot;
}

export function botById(id) {
  return BOT_ROSTER.find((b) => b.id === id) || BOT_ROSTER[0];
}
