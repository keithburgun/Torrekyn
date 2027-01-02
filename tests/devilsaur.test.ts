/** Champion only works while alive. */
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';

function setup() {
  const g = newGame(7), [p, o] = g.players;
  for (const x of [p, o]) { x.hero = undefined; x.powers = []; x.trinkets = []; x.hand = []; x.board = []; x.health = 40; }
  return { g, p, o };
}

describe('Champion', () => {
  it('protects the left-most attacker only while it is alive itself', () => {
    for (const alive of [true, false]) {
      const { g, p, o } = setup();
      const first = makeUnit(g, 'skel'); first.atk = 1; first.hp = 50; first.kw = [];
      const second = makeUnit(g, 'skel'); second.atk = 1; second.hp = 50; second.kw = [];
      const champ = makeUnit(g, 'vulnerability'); champ.hp = alive ? 500 : 1; champ.atk = 0;
      p.board = [first, second, champ];
      const foe = makeUnit(g, 'skel'); foe.atk = 3; foe.hp = 999;
      const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [foe], tier: 1, persistent: false });
      const [a, , ch] = c.sides[0].units;
      if (!alive) { c.kill(ch); c.resolveDeaths(); }
      (c as any).attackOnce(a);
      expect(a.hp).toBe(alive ? 50 : 47);
    }
  });
});
