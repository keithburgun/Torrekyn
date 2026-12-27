/** Assassin Bug, Teacher, Trapdoor, The Rumbler, Nosferatu (id peridot) (Cloister units that feed or read your hand) */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play } from '../src/engine/game';
import { ALL_TRIBES, def, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(seed = 7) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  for (const q of g.players) { q.powers = []; q.hand = []; q.trinkets = []; q.hero = undefined; }
  p.discovers = []; p.trinketOffer = null; p.gold = 10;
  return { g, p, o: g.players[1] };
}
const U = (g: GameState, id: string, atk?: number, hp?: number) => {
  const u = makeUnit(g, id);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};
const fight = (g: GameState, p: Player, o: Player, a: Unit[], b: Unit[]) =>
  new Combat(g, { p, board: a, tier: 1, persistent: true }, { p: o, board: b, tier: 1, persistent: false });

describe('Cloister hand units', () => {
  it('stats as given', () => {
    expect(['assassin_bug', 'teacher', 'trapdoor', 'rumbler', 'peridot'].map((id) => [def(id).tier, def(id).atk, def(id).hp]))
      .toEqual([[2, 5, 3], [3, 2, 6], [4, 6, 6], [6, 4, 5], [7, 6, 6]]);
    expect(def('rumbler').keywords).toContain('divineShield');
  });

  it('Assassin Bug: each kill gives a unit in your hand +3/+3', () => {
    const { g, p, o } = setup();
    const h = U(g, 'skel', 1, 1);
    p.hand = [h];
    fight(g, p, o, [U(g, 'assassin_bug', 5, 50)], [U(g, 'skel', 1, 1), U(g, 'skel', 1, 1)]).run();
    expect([h.atk, h.hp]).toEqual([7, 7]);
  });

  it('Teacher: Arrive gives your units +1/+1, and Cloister ones (itself too) +1/+1 more (Golden: double)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const n = golden ? 2 : 1;
      const other = U(g, 'skel', 3, 3), cloister = U(g, 'assassin_bug', 3, 3), t = U(g, 'teacher', 2, 6), inHand = U(g, 'assassin_bug', 3, 3);
      t.golden = golden;
      p.board = [other, cloister]; p.hand = [t, inHand];
      play(g, p, 0, 2);
      expect([other, cloister, t, inHand].map((u) => [u.atk, u.hp])).toEqual([[3 + n, 3 + n], [3 + 2 * n, 3 + 2 * n], [2 + 2 * n, 6 + 2 * n], [3, 3]]);
    }
  });

  it('Sensei: Arrive gives your Cloister units in hand and army (itself too) +3/+3 (Golden +6/+6)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const n = golden ? 6 : 3;
      const other = U(g, 'skel', 3, 3), cloister = U(g, 'assassin_bug', 3, 3), s = U(g, 'sensei', 5, 5), h1 = U(g, 'hunter', 3, 3), h2 = U(g, 'skel', 3, 3);
      s.golden = golden;
      p.board = [other, cloister]; p.hand = [s, h1, h2];
      play(g, p, 0, 2);
      expect([other, cloister, s, h1, h2].map((u) => [u.atk, u.hp])).toEqual([[3, 3], [3 + n, 3 + n], [5 + n, 5 + n], [3 + n, 3 + n], [3, 3]]);
    }
  });

  it('Trapdoor: in your hand, +6/+6 each time you play a Cloister unit', () => {
    const { g, p } = setup();
    const t = U(g, 'trapdoor');
    p.board = [];
    p.hand = [U(g, 'assassin_bug'), U(g, 'skel'), t];
    play(g, p, 0, 0); // Cloister
    play(g, p, 0, 1); // not
    expect([t.atk, t.hp]).toEqual([12, 12]);
  });

  it('The Rumbler and Nosferatu read your hand at Start of Combat', () => {
    const { g, p, o } = setup();
    p.hand = [U(g, 'skel', 7, 2), U(g, 'skel', 3, 9)];
    const c = fight(g, p, o, [U(g, 'rumbler'), U(g, 'peridot')], [U(g, 'skel', 0, 99)]);
    c.run();
    const start = c.frames.find((f) => f.kind !== 'start' && f.sides[0].some((u) => u.cardId === 'peridot' && u.atk > 6))!;
    const r = start.sides[0].find((u) => u.cardId === 'rumbler')!, pe = start.sides[0].find((u) => u.cardId === 'peridot')!;
    expect(r.atk).toBe(4 + 7);
    expect([pe.atk, pe.hp]).toEqual([6 + 10, 6 + 11]);
  });
});
