/**
 * Self-play data for learned unit values: every bot's army after each turn, with where that bot finished.
 * Skipped normally. Run:  LEARN=1 LEARN_OUT=file.json LEARN_GAMES=300 npx vitest run tests/learn.test.ts
 *   LEARN_BOT: the profile every bot plays (use an Expert one: values learned from the mixed-skill rivals made Expert bots
 *   32 Elo worse). LEARN_EXPLORE=1: each bot leans on the learned values more or less and picks a little randomly, so what
 *   units are worth isn't tangled up with which bots like them.
 * (tools/learn_values.py turns the files into src/data/aiLearned.json)
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import type { BotProfile } from '../src/engine/types';
import { judgeFeatures, fieldOf, VOCAB, N_SCALAR, N_FIELD } from '../src/engine/judge';

describe.skipIf(!process.env.LEARN)('learn', () => {
  it('records armies and placements', () => {
    const prof: BotProfile | undefined = process.env.LEARN_BOT ? JSON.parse(process.env.LEARN_BOT) : undefined;
    const games = Number(process.env.LEARN_GAMES ?? 300), seed0 = Number(process.env.LEARN_SEED ?? 90000);
    const rows: [number, number, string[], number, string[], string[], string[]][] = []; // [round, tier, army, placement, trinkets, powers, Spells cast that turn]
    const VI = new Map(VOCAB.map((id, i) => [id, i]));
    const jrows: [[number, number][], number][] = [];
    for (let s = 0; s < games; s++) {
      const g = newGame(seed0 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      if (prof) g.players.forEach((p) => {
        const r = Math.random;
        p.bot = process.env.LEARN_EXPLORE ? { ...prof, noise: [0, 0.3, 1][Math.floor(r() * 3)], x: { ...prof.x, learnK: [0, 17, 35][Math.floor(r() * 3)], judgeK: [0, 25][Math.floor(r() * 2)] } } : prof;
      });
      const snaps: [number, number, number, string[], string[], string[], string[]][] = [];
      const cast = g.players.map(() => 0);
      const feats: [number, [number, number][]][] = [];
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 80) {
        endTurn(g);
        g.players.forEach((p, i) => {
          const log = p.castLog ?? [], now = log.slice(cast[i]); cast[i] = log.length;
          if (process.env.JUDGE && (!p.placement || g.phase === 'over')) feats.push([i, judgeFeatures(p.board, g.round, p.tier, p.health, VI, fieldOf(g, p)).map(([a, b]) => [a, Math.round(b * 1000) / 1000])]);
          if (!p.placement || g.phase === 'over') snaps.push([i, g.round, p.tier, p.board.map((u) => u.cardId + (u.golden ? '*' : '')), [...(p.trinkets ?? [])], [...(p.powers ?? [])], now]);
        });
      }
      for (const [i, f] of feats) jrows.push([f, g.players[i].placement || 1]);
      for (const [i, r, t, a, tr, pw, sp] of snaps) rows.push([r, t, a, g.players[i].placement || 1, tr, pw, sp]);
    }
    writeFileSync(process.env.LEARN_OUT ?? 'learn.json', JSON.stringify(rows));
    if (process.env.JUDGE) writeFileSync(process.env.JUDGE, JSON.stringify({ vocab: VOCAB, nScalar: N_SCALAR, nField: N_FIELD, rows: jrows }));
  }, 7200000);
});
