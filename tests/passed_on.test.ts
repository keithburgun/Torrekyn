/** Abilities passed from unit to unit (Airfrog's Deathrattle, Ballooneer's Rally) go to units that don't have them yet first */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { balloonRally } from '../src/engine/effects';

/** a battle with these units on your side */
function battle(seed: number, ids: string[], golden: number[] = []) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.trinkets = []; p.hand = [];
  const U = (id: string, gold = false) => { const u = makeUnit(g, id, gold); u.atk = 1; u.hp = 50; u.kw = []; return u; };
  p.board = ids.map((id, i) => U(id, golden.includes(i)));
  const foe = { ...g.players[1], board: [U('skel')], hand: [], powers: [], trinkets: [] } as typeof p;
  const c = new Combat(g, { p, board: p.board, tier: p.tier, persistent: true }, { p: foe, board: foe.board, tier: 1, persistent: false });
  return { c, us: [...c.sides[0].units] };
}

describe('passed-on abilities prefer units without them', () => {
  it("Airfrog's Deathrattle", () => {
    for (let seed = 1; seed <= 30; seed++) {
      // another Airfrog and a Monster already given it, and one without
      const { c, us } = battle(seed, ['airfrog', 'airfrog', 'beetle', 'beetle']);
      us[2].mem.leap = 1;
      c.damage(us[0], 99); c.resolveDeaths();
      expect(us.slice(1).map((u) => u.mem.leap ?? 0)).toEqual([0, 1, 1]);
      // Golden: its two go to two different Monsters
      const two = battle(seed, ['airfrog', 'beetle', 'beetle', 'airfrog'], [0]);
      two.c.damage(two.us[0], 99); two.c.resolveDeaths();
      expect(two.us.slice(1).map((u) => u.mem.leap ?? 0)).toEqual([1, 1, 0]);
      // everyone has it: still passed on
      const all = battle(seed, ['airfrog', 'airfrog']);
      all.c.damage(all.us[0], 99); all.c.resolveDeaths();
      expect(all.us[1].mem.leap).toBe(1);
    }
  });
  it("Ballooneer's Rally", () => {
    const has = (u: { mem: Record<string, number> }) => (u.mem.balloon1 ?? 0) + (u.mem.balloon2 ?? 0);
    for (let seed = 1; seed <= 30; seed++) {
      const { c, us } = battle(seed, ['ballooneer', 'ballooneer', 'knight', 'knight', 'knight']);
      us[2].mem.balloon2 = 1;
      const ctx = c.ctx(us[0]);
      balloonRally(ctx, 1); balloonRally(ctx, 1);
      expect(us.map(has)).toEqual([0, 0, 1, 1, 1]);
      balloonRally(ctx, 1); // everyone has it: still passed on, never to itself
      expect(us.map(has).reduce((a, b) => a + b, 0)).toBe(4);
      expect(has(us[0])).toBe(0);
    }
  });
});
