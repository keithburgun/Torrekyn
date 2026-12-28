/** Resurrector (was Ancient Name): End of Turn, destroys the Neverending unit to its left and summons an exact copy of it. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, endTurnEffects, endTurn } from '../src/engine/game';
import { ALL_TRIBES, CONFIG, def, makeUnit } from '../src/engine/core';
import type { GameState } from '../src/engine/types';

const ID = 'ancient_name_neverending';
function setup() {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = [];
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false) => {
  const u = makeUnit(g, id, golden);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};

describe('Resurrector', () => {
  it('is a Tier 5 Neverending 10/8', () => {
    expect(def(ID)).toMatchObject({ name: 'Resurrector', tribe: 'neverending', tier: 5, atk: 10, hp: 8 });
  });
  it('the Neverending unit to its left dies (Deathrattle and all) and an exact copy comes back (Golden: twice)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const ash = U(g, 'ash', 50, 60); ash.kw = ['reborn', 'taunt']; ash.mem.gems = 3;
      const r = U(g, ID, 10, 8, golden), other = U(g, 'lich', 6, 3), knight = U(g, 'knight', 1, 1);
      p.board = [knight, ash, r, other];
      endTurnEffects(g, p);
      expect(p.board.map((u) => u.cardId)).toEqual(['knight', 'ash', ID, 'lich']);
      const copy = p.board[1];
      expect(copy.uid).not.toBe(ash.uid);
      expect([copy.atk, copy.hp]).toEqual([50, 60]);
      expect([...copy.kw].sort()).toEqual(['reborn', 'taunt']);
      expect(copy.mem.gems).toBe(3);
      const n = golden ? 2 : 1; // Ash's Deathrattle: Neverending units +2/+4, for good here
      expect([other.atk, other.hp]).toEqual([6 + 2 * n, 3 + 4 * n]);
      expect([knight.atk, knight.hp]).toEqual([1, 1]);
    }
  });
  it('nothing to its left, or not a Neverending unit: nothing happens', () => {
    for (const left of [[], ['knight']]) {
      const { g, p } = setup();
      p.board = [...left.map((id) => U(g, id)), U(g, ID), U(g, 'ash')];
      const was = p.board.map((u) => [u.uid, u.atk, u.hp]);
      endTurnEffects(g, p);
      expect(p.board.map((u) => [u.uid, u.atk, u.hp])).toEqual(was);
    }
  });
  it('a full army: the copy always gets its place back, whatever the Deathrattle summons', () => {
    const { g, p } = setup();
    const nec = U(g, 'necromancer', 30, 40);
    p.board = [nec, U(g, ID), ...[1, 2, 3, 4, 5].map(() => U(g, 'knight', 1, 1))];
    endTurnEffects(g, p);
    expect(p.board.length).toBe(CONFIG.boardSize);
    expect(p.board.map((u) => u.cardId)).toEqual(['necromancer', ID, ...Array(5).fill('knight')]);
    expect([p.board[0].atk, p.board[0].hp]).toEqual([30, 40]);
    // with room: both Party Guys stay too
    p.board = p.board.slice(0, 2);
    endTurnEffects(g, p);
    expect(p.board.map((u) => u.cardId).sort()).toEqual([ID, 'necromancer', 'skeleton', 'skeleton'].sort());
    expect(p.board[p.board.findIndex((u) => u.cardId === ID) - 1].cardId).toBe('necromancer');
  });
  it('the pool is not refilled by it, and Returner sees the summon', () => {
    const { g, p } = setup();
    const ret = U(g, 'returner', 9, 10);
    p.board = [ret, U(g, 'funeral', 5, 5), U(g, ID)];
    const pool = g.pool.funeral;
    endTurnEffects(g, p);
    expect(g.pool.funeral).toBe(pool);
    expect([ret.atk, ret.hp]).toEqual([12, 13]);
  });
  it('is shown happening even when nothing else changes (Golden: both times)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const f = U(g, 'funeral', 5, 5);
      p.board = [f, U(g, ID, 10, 8, golden)];
      p.fx = [];
      endTurnEffects(g, p);
      const e = p.fx!.find((x) => x.name === 'Resurrector')!;
      expect(e.raised!.length).toBe(golden ? 2 : 1);
      expect(e.raised![0].from).toBe(f.uid);
      expect(e.raised![e.raised!.length - 1].to).toBe(p.board[0].uid);
      expect(e.summons).toEqual([]);
    }
  });
  it('a bot puts its best Deathrattle beside it before the turn ends', () => {
    const { g } = setup();
    const b = g.players[1];
    b.powers = []; b.trinkets = []; b.hand = []; b.trinketOffer = null; b.bot = { ...b.bot!, bonus: 0 };
    const lich = U(g, 'lich', 6, 300);
    b.board = [U(g, ID, 10, 300), lich, U(g, 'ash', 8, 300)];
    endTurn(g, new Set([b.id]));
    expect(lich.hp).toBeGreaterThanOrEqual(304); // (Ash's Deathrattle went off)
  });
});
