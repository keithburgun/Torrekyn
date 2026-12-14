import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

const setup = () => { const g = newGame(7); const p = g.players[0], o = g.players[1]; return { g, p, o }; };
const U = (g: GameState, id: string, atk: number, hp: number, golden = false): Unit => Object.assign(makeUnit(g, id, golden), { atk, hp, kw: [] });
const fight = (g: GameState, p: Player, o: Player, mine: Unit[], theirs: Unit[]) =>
  new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });

describe('Coconut Crab', () => {
  it('doubles the Attack of each unit you summon in combat (Golden: quadruple)', () => {
    for (const [golden, k] of [[false, 2], [true, 4]] as const) {
      const { g, p, o } = setup();
      // the Skeleton's Deathrattle summons two 1/1s
      const c = fight(g, p, o, [U(g, 'coconut_crab', 0, 999, golden), U(g, 'skeleton', 0, 1)], [U(g, 'skel', 1, 999)]);
      c.run();
      const summons = c.frames.flatMap((f) => f.sides[0]).filter((u) => u.cardId !== 'coconut_crab' && u.cardId !== 'skeleton');
      expect(summons.length).toBeGreaterThan(0);
      const base = makeUnit(g, summons[0].cardId).atk;
      expect(Math.max(...summons.map((u) => u.atk))).toBe(base * k);
      expect(c.frames.some((f) => /Coconut Crab/.test(f.note ?? ''))).toBe(true);
    }
  });
});
