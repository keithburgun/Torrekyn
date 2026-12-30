/**
 * Leveling and Refreshing by coin toss: some of the Expert's choices are made at random, and what they were worth is read off
 * where those bots finished. Skipped normally.
 * Run:  CHOICES=file.json CH_GAMES=2000 CH_SEED=1 npx vitest run tests/choices.test.ts    then tools/choice_worth.py
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'fs';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { pick } from '../src/engine/core';
import { EXPERT, setChoiceNotes, type ChoiceNote } from '../src/engine/ai';

describe.skipIf(!process.env.CHOICES)('choices', () => {
  it('records coin-toss choices and placements', () => {
    const rows: (ChoiceNote & { place: number; game: number })[] = [], seed0 = Number(process.env.CH_SEED ?? 1);
    for (let s = 0; s < Number(process.env.CH_GAMES ?? 200); s++) {
      const g = newGame(seed0 + s), notes: ChoiceNote[] = [];
      g.simulateAll = true;
      selectHero(g, pick(g, human(g).heroOffer!)!);
      g.players.forEach((p) => { p.bot = { ...EXPERT, x: { ...EXPERT.x, choiceRand: Number(process.env.CH_RAND ?? 0.25) } }; });
      setChoiceNotes(notes);
      for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
      for (const n of notes) rows.push({ ...n, place: g.players.find((p) => p.id === n.id)!.placement || 1, game: seed0 + s });
    }
    setChoiceNotes(undefined);
    writeFileSync(process.env.CHOICES!, JSON.stringify(rows));
  }, 7200000);
});
