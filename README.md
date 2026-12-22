# BotArena — a replayable sealed-bid duel arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/verrydimah-cpu/botarena-duel-dec22/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/verrydimah-cpu/botarena-duel-dec22/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Autonomous bots duel over delivery orders in a sealed-bid auction. Every duel is
deterministic: the same seed and the same two bots always produce the identical
duel log, identified by a short hash shown on the arena and replay screens.

## How to open

No build step, no network, no dependencies — plain static files. Serve the
`game/` folder with any static HTTP server and open it in a desktop browser:

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

(ES modules need HTTP; opening `game/index.html` by double-click will not load
them in Chrome.)

## Rules

- A duel is a sequence of exactly **30 orders**. Each order has a size of
  1–5 capacity units and a price ceiling of 8–28 points.
- Each bot starts each playing with **24 capacity**. Fulfilling an order costs
  **3 points per unit**.
- On every order both bots see the order size, its ceiling and their **own**
  remaining capacity, then submit a hidden integer bid or pass.
- A bid is valid when it is **above cost**, **at most the ceiling**, and the
  order **fits the bot's remaining capacity**. The **lowest valid bid wins**;
  on equal bids **Seat A has priority** (fixed, and shown in the app). The
  winner spends the capacity and earns *bid − cost*. If no valid bid is made,
  the order goes to nobody.
- The same 30-order sequence is played **twice, with seats swapped**. The
  higher combined score wins the duel; equal totals are a draw.

## Screens

1. **Arena** — pick two bots and a seed, play the duel order by order
   (play/pause/step forward/back) with both sealed bids revealed, bid bars,
   capacity pips, running scores and the order queue.
2. **Replay** — reopen any finished duel from its seed, step through every
   order with a plain-language reason it was won or lost; seed and log hash
   in large type.
3. **Leaderboard** — round-robin league: every pair duels in both seat
   orders; W/D/L, league points (3/1) and average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 (two parameter variants of
   the same brain) against the same three opponents on the same seeds: score
   diff, flipped results, and the orders that changed hands.
5. **Developer** — bot interface docs, duel-log JSON export (download/copy)
   and import (file or paste, hash-verified, opens in replay).

## Built-in bots

| Bot | Strategy |
| --- | --- |
| Sprint | Bids cost+1 on everything it can carry — wins by volume, thin profit. |
| Marge | Margin first: bids high, only when profit per capacity unit pays. |
| Taktik v1 | Patient tactician: adapts margin demand to capacity vs orders left. |
| Taktik v2 | Same brain, hungrier: lower margin demand, capacity spent early. |
| Sniper | Waits for small orders with fat ceilings, bids mid-margin. |
| Zufall-fix | Seeded random bids: chaotic per order, identical on every replay. |

## Bot interface

A bot is a plain object with one function. `bid()` receives only what a bot may
see and returns an integer bid, or `null` to pass:

```js
const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  tagline: 'What it does, in one line.',
  bid(visibleState, rng) {
    // visibleState = {
    //   playing: 1 | 2,        // seats swap in playing 2
    //   seat: 'A' | 'B',       // Seat A wins equal bids
    //   orderIndex: 0..29, ordersLeft: 30..1,
    //   order: { size: 1..5, ceiling: 8..28 },
    //   cost: size * 3,        // valid bid: cost < bid <= ceiling
    //   ownCapacity: 24..0,    // own capacity left (opponent's is hidden)
    //   ownScore: points so far in this playing,
    // }
    // rng() is seeded per seed+seat+bot: deterministic, replay-safe.
    const { order, cost, ownCapacity } = visibleState;
    if (order.size > ownCapacity) return null;   // pass
    return Math.min(order.ceiling, cost + 2);    // bid
  },
};
```

## How to add a bot

1. Copy the object above into `game/bots.js` and tune `bid()`.
2. Call `registerBot(myBot)` at the end of `game/bots.js`.
3. Reload the page — the bot appears in the arena, replay, leaderboard and
   version comparison. No build step.

## Code layout

- `game/duel-engine.js` — pure deterministic engine: seeded RNG, order
  generation, bid validation, order resolution, full duel log + FNV-1a hash,
  log JSON export/import with hash verification.
- `game/bots.js` — the bot interface and the built-in roster.
- `game/league.js` — round-robin leaderboard and version comparison math.
- `game/app.js` + `game/arena.css` + `game/index.html` — the five screens.
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `dossier.json` via the vendored make.fun library (`vendor/makefun-game.ts`).

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 verrydimah-cpu.
