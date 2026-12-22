// BotArena league math: round-robin leaderboard and version comparison.
// Both run the real duel engine; nothing here is precomputed or hard-coded.

import { playDuel } from './duel-engine.js';

// Round-robin: every pair duels twice (both seat orders, neighbouring
// seeds). League points: win 3, draw 1. Sorted by points, then avg score.
export function roundRobinLeaderboard(bots, baseSeed) {
  const rows = new Map(bots.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, won: 0, drawn: 0, lost: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (let leg = 0; leg < 2; leg++) {
        const x = leg === 0 ? bots[i] : bots[j];
        const y = leg === 0 ? bots[j] : bots[i];
        const log = playDuel(x, y, String(baseSeed) + '-' + i + j + leg);
        duels.push(log);
        const rowX = rows.get(x.id);
        const rowY = rows.get(y.id);
        rowX.played++; rowY.played++;
        rowX.scoreFor += log.totalX; rowX.scoreAgainst += log.totalY;
        rowY.scoreFor += log.totalY; rowY.scoreAgainst += log.totalX;
        if (log.result === 'X') { rowX.won++; rowX.points += 3; rowY.lost++; }
        else if (log.result === 'Y') { rowY.won++; rowY.points += 3; rowX.lost++; }
        else { rowX.drawn++; rowY.drawn++; rowX.points += 1; rowY.points += 1; }
      }
    }
  }
  const table = [...rows.values()].map((row) => ({
    ...row,
    avgScore: row.played ? row.scoreFor / row.played : 0,
    diff: row.scoreFor - row.scoreAgainst,
  }));
  table.sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || b.diff - a.diff);
  return { table, duels };
}

// Version comparison: variant X and variant Y each duel the SAME opponents
// on the SAME seeds, so every score difference is the variant's doing.
export function compareBotVersions(botX, botY, opponents, seeds) {
  const matches = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = playDuel(botX, opponent, seed);
      const duelY = playDuel(botY, opponent, seed);
      matches.push({
        opponentId: opponent.id,
        opponentName: opponent.name,
        seed: String(seed),
        xScore: duelX.totalX, xAgainst: duelX.totalY, xResult: duelX.result,
        yScore: duelY.totalX, yAgainst: duelY.totalY, yResult: duelY.result,
        scoreDiff: duelY.totalX - duelX.totalX,
        resultChanged: duelX.result !== duelY.result,
        changedOrders: changedOrderOutcomes(duelX, duelY),
        duelX, duelY,
      });
    }
  }
  const total = (key) => matches.reduce((sum, m) => sum + m[key], 0);
  return {
    botXId: botX.id, botYId: botY.id,
    matches,
    xTotalScore: total('xScore'),
    yTotalScore: total('yScore'),
    scoreDiff: total('yScore') - total('xScore'),
    resultsChanged: matches.filter((m) => m.resultChanged).length,
    ordersChanged: matches.reduce((sum, m) => sum + m.changedOrders.length, 0),
  };
}

// Orders whose winner (variant / opponent / nobody) differs between the two
// duels of the same seed — where the version change actually bit.
export function changedOrderOutcomes(duelX, duelY) {
  const changed = [];
  const role = (log, entry) => entry.winnerBotId === null ? 'nobody'
    : entry.winnerBotId === log.botXId ? 'variant' : 'opponent';
  for (let p = 0; p < 2; p++) {
    for (let i = 0; i < duelX.playings[p].entries.length; i++) {
      const ex = duelX.playings[p].entries[i];
      const ey = duelY.playings[p].entries[i];
      if (role(duelX, ex) !== role(duelY, ey)) {
        changed.push({
          playing: p + 1, orderIndex: i, size: ex.size, ceiling: ex.ceiling,
          xWinner: role(duelX, ex), yWinner: role(duelY, ey),
          xProfit: ex.winnerBotId === duelX.botXId ? ex.profit : 0,
          yProfit: ey.winnerBotId === duelY.botXId ? ey.profit : 0,
        });
      }
    }
  }
  return changed;
}
