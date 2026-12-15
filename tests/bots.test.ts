import { describe, it, expect } from 'vitest';
import { newGame, endTurn, human, selectHero } from '../src/engine/game';
import { aiTakeTurn } from '../src/engine/ai';
import { isSpell } from '../src/engine/core';

describe('bot habits', () => {
  it('every bot buys a unit on turn 1, and they level at different speeds', () => {
    const tiersAt6: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const g = newGame(seed, 'You', undefined, { anomalies: false });
      selectHero(g, human(g).heroOffer![0]);
      for (let r = 1; r <= 6; r++) {
        aiTakeTurn(g, human(g));
        endTurn(g);
        if (r === 1) for (const p of g.players.slice(1)) expect(p.board.length + p.hand.filter((u) => !isSpell(u)).length, `${p.name} bought nothing on turn 1`).toBeGreaterThan(0);
      }
      for (const p of g.players.slice(1)) tiersAt6.push(p.tier);
    }
    expect(new Set(tiersAt6).size).toBeGreaterThan(1);
    console.log('tiers after 6 turns:', [1, 2, 3, 4, 5, 6].map((t) => `T${t}:${tiersAt6.filter((x) => x === t).length}`).join(' '));
  }, 120000);
});
