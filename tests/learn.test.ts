/**
 * Self-play data for learned unit values: every bot's army after each turn, with where that bot finished.
 * Skipped normally. Run:  LEARN=1 LEARN_OUT=file.json LEARN_GAMES=300 npx vitest run tests/learn.test.ts
 * (tools/learn_values.py turns the files into src/data/aiLearned.json)
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import type { BotProfile } from '../src/engine/types';

describe.skipIf(!process.env.LEARN)('learn', () => {
  it('records armies and placements', () => {
    const prof: BotProfile | undefined = process.env.LEARN_BOT ? JSON.parse(process.env.LEARN_BOT) : undefined;
    const games = Number(process.env.LEARN_GAMES ?? 300), seed0 = Number(process.env.LEARN_SEED ?? 90000);
    const rows: [number, number, string[], number][] = []; // [round, tier, army, placement]
    for (let s = 0; s < games; s++) {
      const g = newGame(seed0 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      if (prof) g.players.forEach((p) => { p.bot = prof; });
      const snaps: [number, number, number, string[]][] = [];
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 80) {
        endTurn(g);
        g.players.forEach((p, i) => { if (!p.placement || g.phase === 'over') snaps.push([i, g.round, p.tier, p.board.map((u) => u.cardId + (u.golden ? '*' : ''))]); });
      }
      for (const [i, r, t, a] of snaps) rows.push([r, t, a, g.players[i].placement || 1]);
    }
    writeFileSync(process.env.LEARN_OUT ?? 'learn.json', JSON.stringify(rows));
  }, 7200000);
});
