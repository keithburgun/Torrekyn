/** 0.16.518: Crypt Drake, Corn Snail, Devilsaur, Howler, Planner, Bristleback, White Worm */
import { describe, it, expect, vi } from 'vitest';
import { newGame, play, castSpell, startTurn, endTurnEffects, checkTriples } from '../src/engine/game';
import { makeUnit, def } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { deathrattleOf } from '../src/engine/effects';
import type { GameState, Unit } from '../src/engine/types';

function setup(seed = 7) {
  const g = newGame(seed), [p, o] = g.players;
  for (const x of [p, o]) { x.hero = undefined; x.powers = []; x.trinkets = []; x.hand = []; x.board = []; x.discovers = []; x.health = 40; }
  return { g, p, o };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false): Unit => { const u = makeUnit(g, id, golden); if (atk !== undefined) u.atk = atk; if (hp !== undefined) u.hp = hp; return u; };
const fight = ({ g, p, o }: ReturnType<typeof setup>, mine: Unit[], theirs: Unit[]) => {
  p.board = mine;
  return new Combat(g, { p, board: mine, tier: 1, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
};

describe('Crypt Drake', () => {
  it('End of Turn: +1 Attack for each card played this turn, itself and Spells too (Golden +2); a new turn counts from 0', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup(), m = golden ? 2 : 1;
      p.hand = [U(g, 'crypt_drake', 5, 6, golden), U(g, 'skel'), U(g, 'coin')];
      play(g, p, 0, 0); play(g, p, 0, 1); castSpell(g, p, 0);
      const d = p.board[0];
      endTurnEffects(g, p);
      expect([d.atk, d.hp]).toEqual([5 + 3 * m, 6]);
      startTurn(g, p);
      endTurnEffects(g, p);
      expect(d.atk).toBe(5 + 3 * m);
    }
  });
});

describe('Corn Snail', () => {
  const egg = (s: ReturnType<typeof setup>, u: Unit) => { s.p.hand.push(U(s.g, 'crystal_egg')); castSpell(s.g, s.p, s.p.hand.length - 1, u.uid); };
  it('in the Shop: Bubble for good at 6 Health, not before', () => {
    const s = setup(), u = U(s.g, 'corn_snail', 2, 4);
    s.p.board = [u];
    egg(s, u);
    expect([u.hp, u.kw]).toEqual([5, []]);
    egg(s, u);
    expect([u.hp, u.kw]).toEqual([6, ['divineShield']]);
    startTurn(s.g, s.p);
    expect(u.kw).toEqual(['divineShield']);
  });
  it('a Golden one made of three has it if it has 6 Health', () => {
    const s = setup();
    s.p.hand = [0, 1, 2].map(() => U(s.g, 'corn_snail', 2, 4));
    checkTriples(s.g, s.p);
    egg(s, (s.p.board = [s.p.hand.splice(s.p.hand.findIndex((x) => x.golden), 1)[0]])[0]);
    expect(s.p.board[0].hp).toBeGreaterThanOrEqual(6);
    expect(s.p.board[0].kw).toContain('divineShield');
  });
  it('in a battle: the moment it gets there, for good; once it has popped it does not come back', () => {
    const s = setup(), u = U(s.g, 'corn_snail', 2, 5);
    const c = fight(s, [u], [U(s.g, 'skel', 1, 99)]), cu = c.sides[0].units[0];
    cu.hp += 1; c.snap('resolve');
    expect([cu.kw, u.kw, u.hp]).toEqual([['divineShield'], ['divineShield'], 5]);
    c.damage(cu, 1);
    expect(cu.kw).toEqual([]);
    cu.hp += 3; c.snap('resolve');
    expect([cu.kw, u.kw]).toEqual([[], ['divineShield']]);
  });
});

it('Devilsaur always attacks the lowest Attack, past a Taunt', () => {
  const s = setup();
  const wall = U(s.g, 'skel', 9, 50); wall.kw = ['taunt'];
  const c = fight(s, [U(s.g, 'devilsaur', 6, 500), U(s.g, 'skel', 1, 500)], [U(s.g, 'skel', 5, 50), wall, U(s.g, 'skel', 2, 50)]);
  for (let i = 0; i < 20; i++) expect(c.chooseTarget(c.sides[0].units[0])).toBe(c.sides[1].units[2]);
  expect(c.chooseTarget(c.sides[0].units[1])).toBe(c.sides[1].units[1]);
});

it('Planner: another friendly Dragon attacks with +3/+1 (Golden +6/+2), for the battle; not itself, not other units', () => {
  for (const golden of [false, true]) {
    const s = setup(), m = golden ? 2 : 1;
    const c = fight(s, [U(s.g, 'planner', 1, 500, golden), U(s.g, 'pit_dog', 1, 500), U(s.g, 'skel', 1, 500)], [U(s.g, 'skel', 0, 9999)]);
    const [pl, dog, skel] = c.sides[0].units, foe = c.sides[1].units[0];
    c.attackNow(dog);
    expect([dog.atk, dog.hp, foe.hp]).toEqual([1 + 3 * m, 500 + m, 9999 - 1 - 3 * m]);
    c.attackNow(pl); c.attackNow(skel);
    expect([pl.atk, skel.atk, s.p.board[1].atk]).toEqual([1, 1, 1]);
  }
});

it('Bristleback: every 3 friendly deaths, its Attack to two others (Golden: double)', () => {
  for (const golden of [false, true]) {
    const s = setup();
    const c = fight(s, [U(s.g, 'bristleback', 10, 500, golden), ...[1, 2, 3].map(() => U(s.g, 'skel', 1, 1)), ...[1, 2, 3].map(() => U(s.g, 'pit_dog', 1, 500))], [U(s.g, 'skel', 0, 99)]);
    const us = [...c.sides[0].units];
    for (const u of us.slice(1, 3)) c.damage(u, 99);
    c.resolveDeaths();
    expect(us.slice(4).map((u) => u.atk)).toEqual([1, 1, 1]);
    c.damage(us[3], 99); c.resolveDeaths();
    expect(us.slice(4).map((u) => u.atk).sort((a, b) => a - b)).toEqual([1, 1 + 10 * (golden ? 2 : 1), 1 + 10 * (golden ? 2 : 1)]);
    expect(us[0].atk).toBe(10);
  }
});

it('White Worm: a random unit with a Deathrattle, up to your Tier (Golden: 2)', () => {
  for (let seed = 1; seed < 30; seed++) {
    const { g, p } = setup(seed), golden = seed % 2 === 0;
    p.tier = 3; p.hand = [U(g, 'white_worm', 2, 6, golden)];
    play(g, p, 0, 0);
    expect(p.hand.length).toBe(golden ? 2 : 1);
    for (const u of p.hand) { expect(deathrattleOf(u)).toBeTruthy(); expect(def(u.cardId).tier).toBeLessThanOrEqual(3); }
  }
});

it('a saved match forgets what units had counted toward their old goals', async () => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
  const { save, loadSave } = await import('../src/ui/save');
  const { g, p } = setup();
  const a = U(g, 'corn_snail'), b = U(g, 'devilsaur');
  a.mem = { mission: 3, mDone: 1 }; b.mem = { mission: 50, ltDealt: 80 };
  p.board = [a, b];
  save(g);
  expect(loadSave()!.players[0].board.map((u) => u.mem)).toEqual([{}, { ltDealt: 80 }]);
});
