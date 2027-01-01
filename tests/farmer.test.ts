/** Farmer: every 3 turns, gain a random Brambor (Golden: 2). */
import { describe, it, expect } from 'vitest';
import { checkTriples, endTurnEffects, newGame } from '../src/engine/game';
import { def, isSpell, isTribe, makeUnit } from '../src/engine/core';
import { unitCounter } from '../src/engine/fx';

function setup(golden = false) {
  const g = newGame(12);
  g.anomaly = undefined; g.phase = 'shop';
  if (!g.tribes.includes('brambor')) g.tribes[0] = 'brambor';
  const p = g.players[0];
  p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.hand = []; p.tier = 3;
  const f = makeUnit(g, 'farmer', golden);
  p.board = [f];
  const turn = () => { endTurnEffects(g, p); g.round++; };
  return { g, p, f, turn };
}

describe('Farmer', () => {
  it.each([[false, 1], [true, 2]])('golden %s: %i Brambor after every third turn', (golden, n) => {
    const { p, f, turn } = setup(golden);
    expect(unitCounter(f)).toBe('3 turns left');
    turn(); turn();
    expect(p.hand).toHaveLength(0);
    expect(unitCounter(f)).toBe('1 turn left');
    turn();
    expect(p.hand).toHaveLength(n);
    for (const u of p.hand) { expect(isTribe(u.cardId, 'brambor')).toBe(true); expect(isSpell(u)).toBe(false); expect(def(u.cardId).tier).toBeLessThanOrEqual(3); }
    expect(unitCounter(f)).toBe('3 turns left');
    turn(); turn();
    expect(p.hand).toHaveLength(n);
    p.hand = []; // (so three alike don't combine)
    turn();
    expect(p.hand).toHaveLength(n);
  });

  it('End of Turn effects going off twice: still three turns, then one Brambor more', () => {
    const { g, p, turn } = setup();
    p.board.push(makeUnit(g, 'sarinee'));
    turn(); turn();
    expect(p.hand).toHaveLength(0);
    turn();
    expect(p.hand).toHaveLength(2);
    turn(); turn();
    expect(p.hand).toHaveLength(2);
  });

  it('does not count in your hand', () => {
    const { p, f, turn } = setup();
    p.board = []; p.hand = [f];
    for (let i = 0; i < 4; i++) turn();
    expect(p.hand).toEqual([f]);
  });

  it('a triple keeps the turns already waited; one that just gave its Brambor does not set it back', () => {
    const { g, p, f } = setup();
    const b = makeUnit(g, 'farmer'), c = makeUnit(g, 'farmer');
    f.mem = { turns: 0, paid: g.round }; b.mem = { turns: 2 }; c.mem = {};
    p.board = [f, b, c];
    checkTriples(g, p);
    const gold = [...p.hand, ...p.board].find((u) => u.cardId === 'farmer')!;
    expect(gold.golden).toBe(true);
    expect(unitCounter(gold)).toBe('1 turn left');
  });
});
