/** Summoning from hand: Band Leader, Ambush and Caravan bring the card itself (it's locked in hand for the rest of the
 * battle, though it can still be buffed there); Green Ninja brings a copy, so the one in hand stays free. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Unit } from '../src/engine/types';

function setup(seed = 9) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.gold = 20;
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false) => {
  const u = makeUnit(g, id, golden);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};
const fight = (g: GameState, mine: Unit[], foes: Unit[]) => {
  const p = human(g);
  p.board = mine;
  const foe = { ...g.players[1], board: foes, hand: [], powers: [], trinkets: [] } as typeof p;
  const c = new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: foe, board: foes, tier: 1, persistent: false });
  c.run();
  return c;
};
const last = (c: Combat) => c.frames[c.frames.length - 1].hand!;
const count = (c: Combat, id: string) => new Set(c.frames.flatMap((f) => f.sides[0].filter((u) => u.cardId === id).map((u) => u.id))).size;

describe('summoning from hand', () => {
  it('Green Ninja: a copy joins and the one in hand is not locked', () => {
    const { g, p } = setup();
    p.hand = [U(g, 'orange_ninja')];
    const c = fight(g, [U(g, 'skel', 1, 50)], [U(g, 'skel', 1, 20)]);
    expect(count(c, 'orange_ninja')).toBe(1);
    expect(c.frames.every((f) => f.hand!.every((h) => !h.used))).toBe(true);
  });
  it('...so Band Leader or Ambush can still summon it, once: then it is locked', () => {
    for (const id of ['songstress', 'ambush']) {
      const { g, p } = setup();
      p.hand = [U(g, 'orange_ninja')];
      const c = fight(g, [U(g, id, 1, id === 'ambush' ? 1 : 500), U(g, id, 1, id === 'ambush' ? 1 : 500)], [U(g, 'skel', 1, 300)]);
      expect(count(c, 'orange_ninja')).toBe(2); // the copy and the card itself (the second Band Leader finds it locked)
      expect(last(c)[0].used).toBe(true);
    }
  });
  it('a summoned card is locked in hand, but still takes buffs during the battle', () => {
    const { g, p } = setup();
    p.hand = [U(g, 'hunter', 20, 9)];
    // Assassin Bug: its kills give a unit in hand stats
    const c = fight(g, [U(g, 'assassin_bug', 500, 900), U(g, 'songstress', 1, 500)], [1, 2, 3].map(() => U(g, 'skel', 0, 5)));
    expect(last(c)[0].used).toBe(true);
    expect(p.hand[0].atk).toBeGreaterThan(20);
  });
});
