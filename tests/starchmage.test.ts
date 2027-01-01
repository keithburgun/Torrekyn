/** 0.16.507: in a battle, only units still alive react to a card joining your hand (a dead Starchmage doubled Potato Gems). */
import { describe, it, expect } from 'vitest';
import { newGame, gainNew } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';

/** run a battle of `id` and another unit against an idle enemy; a card is gained at the first moment `when` holds */
function gains(id: string, card: string, when: 'alive' | 'dead') {
  const g = newGame(11), p = g.players[0], o = g.players[1];
  p.hand = []; p.trinkets = []; p.powers = [];
  const s = makeUnit(g, id); s.atk = 1; s.hp = when === 'dead' ? 1 : 500; s.kw = ['taunt'];
  const mate = makeUnit(g, 'skel'); mate.atk = 1; mate.hp = 500;
  p.board = [s, mate];
  const foe = makeUnit(g, 'skel'); foe.atk = 5; foe.hp = 60;
  const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [foe], tier: 1, persistent: false });
  const cu = c.sides[0].units[0], snap = c.snap.bind(c);
  let done = false;
  c.snap = ((...a: Parameters<typeof snap>) => {
    if (!done && (when === 'alive' || !c.sides[0].units.includes(cu))) { done = true; g.phase = 'combat'; gainNew(g, p, card); }
    return snap(...a);
  }) as typeof c.snap;
  c.run();
  expect(done).toBe(true);
  return { hand: p.hand.length, atk: s.atk };
}

describe('gaining a card in a battle', () => {
  it('Starchmage brings another Potato Gem while alive, not once dead', () => {
    expect(gains('starchmage', 'ancient_name_brambor', 'alive').hand).toBe(2);
    expect(gains('starchmage', 'ancient_name_brambor', 'dead').hand).toBe(1);
  });
  it('Patchwork the same with a Kindred unit', () => {
    expect(gains('patchwork', 'patchwork', 'alive').atk).toBe(6);
    expect(gains('patchwork', 'patchwork', 'dead').atk).toBe(1);
  });
});
