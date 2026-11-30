/** Dwelling, Enforcer, Quina */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, reroll, activate, endTurnEffects, buy, sell } from '../src/engine/game';
import { TRINKETS } from '../src/engine/heroes';
import { ALL_TRIBES, def, effStats, isSpell, isTribe, makeUnit } from '../src/engine/core';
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

  it('Dwelling: while in play, Brambor in the Tavern have +2/+2 (Golden +4/+4); a bought one keeps it', () => {
    const { g, p } = setup();
    p.board = []; p.hand = [U(g, 'dwelling')]; p.tier = 4;
    play(g, p, 0, 0);
    let br = -1;
    for (let i = 0; i < 20 && br < 0; i++) { reroll(g, p); br = p.shop.findIndex((x) => !isSpell(x) && isTribe(x, 'brambor')); }
    expect(br).toBeGreaterThanOrEqual(0);
    const u = p.shop[br];
    expect(u.atk).toBe(def(u.cardId).atk); // not baked in while it sits there
    expect(effStats(p, u, 'shop').atk).toBe(u.atk + 2);
    p.board[0].golden = true;
    expect(effStats(p, u, 'shop').hp).toBe(u.hp + 4);
    p.board[0].golden = false;
    const other = p.shop.find((x) => !isSpell(x) && !isTribe(x, 'brambor'));
    if (other) expect(effStats(p, other, 'shop').atk).toBe(other.atk);
    const base = u.hp;
    p.gold = 99; buy(g, p, br);
    expect(u.hp).toBe(base + 2);
    p.board = [];
    expect(effStats(p, u, 'hand').hp).toBe(base + 2); // keeps it once bought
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

describe('Item Shop, Mining Robot, five factions', () => {
  it('Item Shop: 5 units and 2 Spells in the Tavern (Golden: 6 and 3)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.tier = 1; p.board = [makeUnit(g, 'item_shop', golden)];
      reroll(g, p);
      expect(p.shop.filter((x) => !isSpell(x)).length).toBe(golden ? 6 : 5);
      const sp = p.shop.filter((x) => isSpell(x));
      expect(sp.length).toBe(golden ? 3 : 2);
      expect(new Set(sp.map((x) => x.cardId)).size).toBe(sp.length);
      expect(p.shop.slice(-sp.length).every((x) => isSpell(x))).toBe(true);
    }
  });
  it('Item Shop works at once when played, and its extras go when it is sold', () => {
    const { g, p } = setup();
    p.tier = 4; p.board = []; reroll(g, p);
    const units = () => p.shop.filter((x) => !isSpell(x)).length, spells = () => p.shop.filter((x) => isSpell(x)).length;
    expect([units(), spells()]).toEqual([4, 1]);
    const before = p.shop.map((x) => x.uid);
    p.hand = [makeUnit(g, 'item_shop')];
    play(g, p, 0, 0);
    expect([units(), spells()]).toEqual([5, 2]);
    expect(before.every((uid) => p.shop.some((x) => x.uid === uid))).toBe(true); // nothing else changed
    expect(isSpell(p.shop[p.shop.length - 1]) && isSpell(p.shop[p.shop.length - 2])).toBe(true);
    sell(g, p, 0);
    expect([units(), spells()]).toEqual([4, 1]);
    expect(p.shop.map((x) => x.uid)).toEqual(before);
    // after a refresh with it in play, selling it still takes the extras away
    p.hand = [makeUnit(g, 'item_shop', true)];
    play(g, p, 0, 0);
    expect([units(), spells()]).toEqual([6, 3]);
    reroll(g, p);
    expect([units(), spells()]).toEqual([6, 3]);
    sell(g, p, 0);
    expect([units(), spells()]).toEqual([4, 1]);
  });
  it('Grab Bag: get 3 random Tier 2 units', () => {
    const { g, p } = setup();
    p.hand = [];
    const t = TRINKETS.find((x) => x.id === 'grab_bag')!;
    t.onGain!(g, p);
    expect(p.hand.length).toBe(3);
    expect(p.hand.every((u) => def(u.cardId).tier === 2 && !isSpell(u))).toBe(true);
  });
  it('Mining Robot: Deathrattle: gain a random Gem (Golden: 2)', async () => {
    const { Combat } = await import('../src/engine/combat');
    const { GEMS } = await import('../src/engine/effects');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const o = g.players[1];
      new Combat(g, { p, board: [makeUnit(g, 'mining_robot', golden)], tier: 1, persistent: true }, { p: o, board: [U(g, 'skel', 99, 99)], tier: 1, persistent: false }).run();
      const gems = [...p.hand, ...(p.overflow ?? [])].filter((x) => GEMS.includes(x.cardId));
      expect(gems.length).toBe(golden ? 2 : 1);
    }
  });
  it('five factions are in play, two banned', () => {
    const g = newGame(3, 'You');
    expect(g.tribes.length).toBe(5);
  });
});
