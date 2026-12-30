import { expect, it } from 'vitest';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { setPlanning } from '../src/engine/ai';
import { PERSONAS, personaProfile } from '../src/engine/personas';

it('the best bots go to Tier 2 on turn 2, also when they plan their whole turn', () => {
  setPlanning(true);
  try {
    let n = 0, up = 0;
    for (let s = 0; s < 2; s++) {
      const g = newGame(5150 + s);
      g.simulateAll = true;
      selectHero(g, human(g).heroOffer![0]);
      const best = PERSONAS.filter((p) => p.skill >= 0.5);
      g.players.forEach((p, i) => { p.bot = personaProfile(best[i % best.length]); });
      endTurn(g); endTurn(g);
      for (const p of g.players) { n++; if (p.tier >= 2) up++; }
    }
    expect(up / n).toBeGreaterThan(0.8);
  } finally { setPlanning(false); }
}, 60000);
