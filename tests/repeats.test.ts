/** 0.16.508: how many Arrives / Deathrattles / End of Turn effects each "trigger twice" unit repeated; Virus is a Spell in every way. */
import { describe, it, expect } from 'vitest';
import { newGame, play, endTurnEffects, tidyPool, rollShop, tavernDeathrattle } from '../src/engine/game';
import { makeUnit, isSpell, isTribe, ALL_TRIBES } from '../src/engine/core';
import { runCombat } from '../src/engine/combat';

function setup() {
  const g = newGame(21), p = g.players[0];
  p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.hand = []; p.board = []; p.tier = 6;
  return { g, p };
}

describe('lifetime counts of repeated effects', () => {
  it('Flaming Yardstick: each Arrive once, however many times it goes off; only the one that counts', () => {
    const { g, p } = setup();
    const a = makeUnit(g, 'esperanta'), b = makeUnit(g, 'esperanta', true);
    p.board = [a, b];
    p.hand = [makeUnit(g, 'shopkeep'), makeUnit(g, 'skel'), makeUnit(g, 'shopkeep')];
    for (let i = 0; i < 3; i++) play(g, p, 0, p.board.length);
    expect([a.mem.ltArrX, b.mem.ltArrX]).toEqual([undefined, 2]);
  });
  it('Sarinee: each End of Turn effect', () => {
    const { g, p } = setup();
    const s = makeUnit(g, 'sarinee');
    p.board = [s, makeUnit(g, 'bill_milton'), makeUnit(g, 'bill_milton'), makeUnit(g, 'skel')];
    endTurnEffects(g, p);
    expect(s.mem.ltEndX).toBe(2);
  });
  it('Amp Cabinet: Deathrattles in a battle and in the Shop', () => {
    const { g, p } = setup();
    const amp = makeUnit(g, 'tom_judith'); amp.atk = 0; amp.hp = 5000;
    const dr = () => { const u = makeUnit(g, 'yip_kite'); u.hp = 1; u.kw = ['taunt']; return u; };
    p.board = [amp, dr()];
    tavernDeathrattle(g, p, dr(), 1);
    expect(amp.mem.ltDrX).toBe(1);
    const foe = makeUnit(g, 'skel'); foe.atk = 5; foe.hp = 900; g.players[1].board = [foe];
    runCombat(g, p, g.players[1], false);
    expect(amp.mem.ltDrX).toBe(2);
  });
});

describe('Virus', () => {
  it('is a Spell of no faction', () => {
    expect(isSpell('virus')).toBe(true);
    for (const t of ALL_TRIBES) expect(isTribe('virus', t)).toBe(false);
  });
  it('a match saved when it was a unit: no more among the units, and the one in the Shop moves to the Spells', () => {
    const { g, p } = setup();
    g.pool.virus = 200;
    p.shop = [makeUnit(g, 'virus'), makeUnit(g, 'skel'), makeUnit(g, 'coin')];
    tidyPool(g);
    expect(p.shop.map((u) => u.cardId)).toEqual(['skel', 'virus', 'coin']);
    for (let i = 0; i < 200; i++) { rollShop(g, p); expect(p.shop.slice(0, -1).some((u) => isSpell(u))).toBe(false); }
  });
});
