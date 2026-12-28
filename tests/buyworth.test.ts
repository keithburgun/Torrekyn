/**
 * What buying each card is worth: now and then a bot buys a random card it can afford, so how it finishes afterwards
 * is the card's doing (compared with the others it could have bought). Skipped normally.
 * Run:  BUYWORTH=out.json BW_BOT=<profile JSON> BW_RAND=0.3 BW_GAMES=2000 npx vitest run tests/buyworth.test.ts
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import { EXPERT, setBuyNotes, type BuyNote } from '../src/engine/ai';
import type { BotProfile } from '../src/engine/types';

describe.skipIf(!process.env.BUYWORTH)('buy worth', () => {
  it('records random buys and placements', () => {
    const base: BotProfile = process.env.BW_BOT ? JSON.parse(process.env.BW_BOT) : EXPERT;
    const prof = { ...base, x: { ...base.x, buyRand: Number(process.env.BW_RAND ?? 0.3) } };
    const games = Number(process.env.BW_GAMES ?? 500), seed0 = Number(process.env.BW_SEED ?? 5500000);
    const out: [number, number, number, string, string[], string, number][] = []; // [round, tier, army size, main faction, offer, took, place]
    for (let s = 0; s < games; s++) {
      const g = newGame(seed0 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      g.players.forEach((p) => { p.bot = prof; });
      const notes: BuyNote[] = [];
      setBuyNotes(notes);
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 80) endTurn(g);
      for (const n of notes) out.push([n.round, n.tier, n.n, n.tribe, n.offer, n.took, g.players[n.id].placement || 1]);
    }
    setBuyNotes(undefined);
    writeFileSync(process.env.BUYWORTH!, JSON.stringify(out));
  }, 7200000);
});
