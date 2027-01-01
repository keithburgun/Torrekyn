/** 0.16.504: Minion comes back from Reborn with the keywords it started the battle with (not Reborn again), other units with their card's own. */
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit, addKw, addTempKw } from '../src/engine/core';
import { Combat } from '../src/engine/combat';

describe('Minion', () => {
  const back = (id: string, golden = false) => {
    const g = newGame(7), p = g.players[0], u = makeUnit(g, id, golden);
    u.atk = 9; u.hp = 12; u.kw = ['reborn'];
    addKw(u, 'taunt'); addKw(u, 'venomous'); addTempKw(u, 'divineShield');
    p.board = [u];
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: g.players[1], board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    const cu = c.sides[0].units[0];
    c.damage(cu, 1); // (the Bubble breaks)
    cu.kw = cu.kw.filter((k) => k !== 'venomous'); // (Doomstrike used up)
    c.kill(cu); c.resolveDeaths();
    const r = c.sides[0].units[0];
    const res = { atk: r.atk, hp: r.hp, kw: [...r.kw].sort() };
    c.kill(r); c.resolveDeaths();
    expect(c.sides[0].units.length).toBe(0); // once only
    return res;
  };
  it('full stats and every keyword, used up or not; Golden: double stats', () => {
    expect(back('horseman')).toEqual({ atk: 9, hp: 12, kw: ['divineShield', 'taunt', 'venomous'] });
    expect(back('horseman', true)).toEqual({ atk: 18, hp: 24, kw: ['divineShield', 'taunt', 'venomous'] });
  });
  it('other units still come back with 1 Health and only their own keywords', () => {
    const r = back('skel');
    expect([r.hp, r.kw]).toEqual([1, []]);
  });
});
