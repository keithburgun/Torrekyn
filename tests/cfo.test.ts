/** 0.16.505: CFO: "When you gain Gold, give your Business Demons +1/+1." Once per gain, however much; not a turn's own Gold. */
import { describe, it, expect } from 'vitest';
import { newGame, startTurn, sell, castSpell, buy, selectHero } from '../src/engine/game';
import { gainGold } from '../src/engine/effects';
import { makeUnit, isTribe } from '../src/engine/core';
import type { GameState } from '../src/engine/types';

const U = (g: GameState, id: string, golden = false) => makeUnit(g, id, golden);
function setup(golden = false) {
  const g = newGame(11), p = g.players.find((x) => x.human)!;
  selectHero(g, p.heroOffer![0]);
  p.discovers = []; p.powers = []; p.trinkets = []; p.fx = []; p.gold = 5;
  const cfo = U(g, 'cfo', golden), demon = U(g, 'rich_kid'), other = U(g, 'skel');
  p.board = [cfo, demon, other]; p.hand = [];
  expect(isTribe(demon, 'demons')).toBe(true);
  let was = [cfo, demon, other].map((u) => [u.atk, u.hp]);
  /** how much each has grown since last asked */
  const grew = () => {
    const now = [cfo, demon, other].map((u) => [u.atk, u.hp]);
    const d = now.map((x, i) => [x[0] - was[i][0], x[1] - was[i][1]]);
    was = now;
    return d;
  };
  return { g, p, grew, demon };
}
const all = (n: number) => [[n, n], [n, n], [0, 0]];

describe('CFO', () => {
  it('a Coin, a sale, an effect: +1/+1 each time, itself too; Golden +2/+2', () => {
    for (const golden of [false, true]) {
      const { g, p, grew } = setup(golden), n = golden ? 2 : 1;
      p.hand = [U(g, 'coin')];
      castSpell(g, p, 0);
      expect(grew()).toEqual(all(n));
      p.board.push(U(g, 'skel'));
      sell(g, p, 3);
      expect(grew()).toEqual(all(n));
      gainGold(g, p, 8);
      expect(grew()).toEqual(all(n)); // once, not 8 times
    }
  });
  it('spending Gold, or a sale for nothing, gives nothing', () => {
    const { g, p, grew } = setup();
    p.shop = [U(g, 'skel')];
    expect(buy(g, p, 0).ok).toBe(true);
    gainGold(g, p, 0);
    expect(grew()).toEqual(all(0));
  });
  it("a new turn's own Gold doesn't count; Gold gained for next turn does, when it arrives", () => {
    const { g, p, grew } = setup();
    startTurn(g, p);
    expect(grew()).toEqual(all(0));
    p.goldNextTurn = 3;
    expect(grew()).toEqual(all(0));
    startTurn(g, p);
    expect(grew()).toEqual(all(1));
  });
  it("the stats are listed as CFO's, not the Coin's", () => {
    const { g, p, demon } = setup();
    p.hand = [U(g, 'coin')];
    castSpell(g, p, 0);
    expect(demon.ench?.map((e) => e.s)).toEqual(['CFO']);
  });
});
