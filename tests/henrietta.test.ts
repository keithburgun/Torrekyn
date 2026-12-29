/** Henrietta (Tier 5 Neverending 4/5): Avenge (1): Gain +1/+2 permanently (Golden +2/+4). */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human } from '../src/engine/game';
import { ALL_TRIBES, def, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';

function fight(golden: boolean, persistent: boolean, friends: number, alone = false) {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = [];
  const hen = makeUnit(g, 'henrietta', golden);
  p.board = [hen, ...Array.from({ length: friends }, () => { const u = makeUnit(g, 'knight'); u.atk = 0; u.hp = 1; u.kw = []; return u; })];
  const was = [hen.atk, hen.hp];
  const foe = makeUnit(g, 'knight'); foe.atk = 0; foe.hp = 99999; foe.kw = [];
  const c = new Combat(g, { p, board: p.board, tier: 1, persistent }, { p: g.players[1], board: [foe], tier: 1, persistent: false });
  const me = c.sides[0].units[0];
  const start = [me.atk, me.hp];
  if (alone) { c.damage(me, 9999); c.resolveDeaths(); }
  else for (const f of c.sides[0].units.slice(1)) { c.damage(f, 99); c.resolveDeaths(); }
  return { battle: [me.atk - start[0], me.hp - start[1]], kept: [hen.atk - was[0], hen.hp - was[1]] };
}

describe('Henrietta', () => {
  it('is a Tier 5 Neverending 4/5', () => {
    expect(def('henrietta')).toMatchObject({ name: 'Henrietta', tribe: 'neverending', tier: 5, atk: 4, hp: 5 });
  });
  it('+1/+2 for each other friendly unit that dies, in the battle and for good (Golden +2/+4)', () => {
    expect(fight(false, true, 3)).toEqual({ battle: [3, 6], kept: [3, 6] });
    expect(fight(true, true, 3)).toEqual({ battle: [6, 12], kept: [6, 12] });
  });
  it('nothing kept from a battle that is not your own', () => {
    expect(fight(false, false, 2)).toEqual({ battle: [2, 4], kept: [0, 0] });
  });
  it('her own death does not count', () => {
    expect(fight(false, true, 2, true).kept).toEqual([0, 0]);
  });
});
