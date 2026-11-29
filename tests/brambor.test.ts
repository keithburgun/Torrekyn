/** Dwelling, Enforcer, Quina */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, reroll, activate, endTurnEffects } from '../src/engine/game';
import { ALL_TRIBES, def, isSpell, isTribe, makeUnit } from '../src/engine/core';
import type { GameState } from '../src/engine/types';

function setup(seed = 9) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.gold = 20;
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number) => {
  const u = makeUnit(g, id);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};

describe('Brambor: Dwelling, Enforcer, Quina', () => {
  it('stats', () => {
    expect(['dwelling', 'enforcer', 'quina'].map((id) => [def(id).tribe, def(id).tier, def(id).atk, def(id).hp]))
      .toEqual([['brambor', 1, 3, 3], ['brambor', 4, 4, 5], ['brambor', 4, 3, 5]]);
  });

  it('Dwelling: Brambor units in the Tavern have +1/+1 for the rest of the game', () => {
    const { g, p } = setup();
    p.board = []; p.hand = [U(g, 'dwelling')]; p.tier = 4;
    play(g, p, 0, 0);
    let seen = 0;
    for (let i = 0; i < 8; i++) {
      reroll(g, p);
      for (const u of p.shop.filter((x) => !isSpell(x))) {
        if (isTribe(u, 'brambor')) { seen++; expect(u.atk).toBeGreaterThanOrEqual(def(u.cardId).atk + 1); }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('Enforcer: End of Turn, the highest-Health Tavern unit is consumed and its stats gained', () => {
    const { g, p } = setup();
    const e = U(g, 'enforcer');
    p.board = [e];
    const big = U(g, 'skel', 2, 9);
    p.shop = [U(g, 'skel', 5, 1), big, U(g, 'skel', 1, 3)];
    endTurnEffects(g, p);
    expect([e.atk, e.hp]).toEqual([4 + 2, 5 + 9]);
    expect(p.shop).not.toContain(big);
    expect(p.shop.length).toBe(2);
  });

  it('Quina: Activate (2): each Brambor unit gains the stats of a random Tavern unit (which stays)', () => {
    const { g, p } = setup();
    const q = U(g, 'quina'), d = U(g, 'dwelling', 1, 1), other = U(g, 'skel', 1, 1);
    p.board = [q, d, other];
    p.shop = [U(g, 'skel', 4, 6)];
    expect(activate(g, p, 0).ok).toBe(true);
    expect([q.atk, q.hp, d.atk, d.hp, other.atk]).toEqual([7, 11, 5, 7, 1]);
    expect(p.shop.length).toBe(1);
    expect(p.gold).toBe(18);
  });
});
