/** 0.16.507: Bartender: "Whenever a card is added to your hand, gain +1 Health until next turn." */
import { describe, it, expect } from 'vitest';
import { newGame, startTurn, buy, gainNew, selectHero } from '../src/engine/game';
import { makeUnit, handLimit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';

function setup(golden = false) {
  const g = newGame(11), p = g.players.find((x) => x.human)!;
  selectHero(g, p.heroOffer![0]);
  p.discovers = []; p.powers = []; p.trinkets = []; p.gold = 20;
  const b = makeUnit(g, 'bartender', golden);
  p.board = [b]; p.hand = [];
  return { g, p, b, hp: b.hp, atk: b.atk };
}

describe('Bartender', () => {
  it('a unit or Spell bought, and a card gained: +1 Health each (Golden +2); it wears off next turn', () => {
    for (const golden of [false, true]) {
      const { g, p, b, hp, atk } = setup(golden), n = golden ? 2 : 1;
      p.shop = [makeUnit(g, 'skel'), makeUnit(g, 'coin')];
      expect(buy(g, p, 0).ok).toBe(true);
      expect(b.hp).toBe(hp + n);
      expect(buy(g, p, 0).ok).toBe(true);
      gainNew(g, p, 'coin');
      expect([b.atk, b.hp]).toEqual([atk, hp + 3 * n]);
      expect(b.ench).toEqual([{ s: 'Bartender (until next turn)', a: 0, h: 3 * n }]);
      startTurn(g, p);
      expect([b.atk, b.hp, b.ench]).toEqual([atk, hp, []]);
    }
  });
  it('a full hand adds no card, so no Health', () => {
    const { g, p, b, hp } = setup();
    p.hand = Array.from({ length: handLimit(p) }, () => makeUnit(g, 'coin'));
    gainNew(g, p, 'coin');
    expect(b.hp).toBe(hp);
  });
  it('a card gained at the start of a turn counts for that turn', () => {
    const { g, p, b, hp } = setup();
    p.overflow = [makeUnit(g, 'coin')];
    startTurn(g, p);
    expect(b.hp).toBe(hp + 1);
  });
  it('still wears off once three combine into a Golden one', () => {
    const { g, p, b } = setup();
    gainNew(g, p, 'coin'); // +1
    const clean = makeUnit(g, 'bartender', true).hp;
    gainNew(g, p, 'bartender'); gainNew(g, p, 'bartender');
    const gold = p.hand.find((u) => u.cardId === 'bartender' && u.golden)!;
    expect(p.board).not.toContain(b);
    expect(gold.hp).toBeGreaterThan(clean);
    startTurn(g, p);
    expect([gold.hp, gold.mem.tmpHp]).toEqual([clean, undefined]);
  });
  it('a card gained in a battle: Health for that battle only', () => {
    const { g, p, b, hp } = setup();
    b.atk = 0;
    const giver = makeUnit(g, 'skel'); giver.hp = 1; giver.kw = ['taunt'];
    p.board = [b, giver];
    const foe = makeUnit(g, 'skel'); foe.atk = 0; foe.hp = 500;
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: g.players.find((x) => x !== p)!, board: [foe], tier: 1, persistent: false });
    const cu = c.sides[0].units[0], snap = c.snap.bind(c);
    let once = false;
    c.snap = ((...a: Parameters<typeof snap>) => { if (!once) { once = true; gainNew(g, p, 'coin'); } return snap(...a); }) as typeof c.snap;
    c.run();
    expect([cu.hp, b.hp]).toEqual([hp + 1, hp]);
    gainNew(g, p, 'coin'); // (and the Shop works as usual afterwards)
    expect(b.hp).toBe(hp + 1);
  });
});
