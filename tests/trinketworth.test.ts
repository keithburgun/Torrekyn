/**
 * What each Trinket is worth: bots take a random one of those they can afford (or none), so how they finish afterwards
 * is the Trinket's doing. Skipped normally.
 * Run:  TRINKWORTH=out.json TW_BOT=<profile JSON> TW_GAMES=2000 npx vitest run tests/trinketworth.test.ts
 * (tools/trinket_worth.py turns the files into the `trinketGain` part of src/data/aiLearned.json)
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import { EXPERT, setTrinketNotes, type TrinketNote } from '../src/engine/ai';
import type { BotProfile } from '../src/engine/types';

describe.skipIf(!process.env.TRINKWORTH)('trinket worth', () => {
  it('records random Trinket picks and placements', () => {
    const base: BotProfile = process.env.TW_BOT ? JSON.parse(process.env.TW_BOT) : EXPERT;
    const prof = { ...base, x: { ...base.x, trinkRand: 1 } };
    const games = Number(process.env.TW_GAMES ?? 500), seed0 = Number(process.env.TW_SEED ?? 4400000);
    const out: (TrinketNote & { place: number })[] = [];
    for (let s = 0; s < games; s++) {
      const g = newGame(seed0 + s);
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      g.players.forEach((p) => { p.bot = prof; });
      const notes: TrinketNote[] = [];
      setTrinketNotes(notes);
      let guard = 0;
      while (g.phase !== 'over' && guard++ < 80) endTurn(g);
      for (const n of notes) out.push({ ...n, place: g.players[n.id].placement || 1 });
    }
    setTrinketNotes(undefined);
    writeFileSync(process.env.TRINKWORTH!, JSON.stringify(out));
  }, 7200000);
});
