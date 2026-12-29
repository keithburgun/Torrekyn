/** A triple made by an effect (Gold Banner giving the third and fourth copy): which copies combine, and what the screen is told. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play } from '../src/engine/game';
import { ALL_TRIBES, CARDS, isTribe, makeUnit } from '../src/engine/core';
import type { FxEvent } from '../src/engine/fx';

function setup(board: string[], hand: string[]) {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.gold = 20; p.tier = 4;
  // (Gold Banner on a Kindred unit can only find Medics)
  for (const d of CARDS) if (!d.spell && !d.token && isTribe(d.id, 'kindred') && d.id !== 'medic') g.pool[d.id] = 0;
  g.pool.medic = 8;
  p.board = [makeUnit(g, 'vulnerability', true), ...board.map((id) => makeUnit(g, id))];
  p.hand = [...hand.map((id) => makeUnit(g, id)), makeUnit(g, 'gold_banner')];
  p.fx = []; p.tripleEvents = [];
  g.simulateAll = false;
  return { g, p };
}
const cast = (g: ReturnType<typeof setup>['g'], p: ReturnType<typeof setup>['p']) => expect(play(g, p, p.hand.length - 1, 0, p.board[0].uid).ok).toBe(true);

describe('Gold Banner makes a triple', () => {
  it('the copies in your army combine first; the spare one stays in your hand', () => {
    const { g, p } = setup(['medic', 'knight', 'medic'], []);
    cast(g, p);
    expect(p.board.map((u) => u.cardId)).toEqual(['vulnerability', 'knight']);
    expect(p.hand.map((u) => [u.cardId, u.golden])).toEqual([['medic', true], ['medic', false]]);
  });
  it('one in your army, one in your hand: those two and the first new one combine', () => {
    const { g, p } = setup(['medic'], ['medic']);
    const [inArmy, inHand] = [p.board[1].uid, p.hand[0].uid];
    cast(g, p);
    expect(p.tripleEvents![0].uids.slice(0, 2)).toEqual([inArmy, inHand]);
    expect(p.hand.map((u) => [u.cardId, u.golden])).toEqual([['medic', true], ['medic', false]]);
  });
  it('the screen is told, in order: two Medics drawn (not the Golden one), then the triple with the three that combined', () => {
    const { g, p } = setup(['medic', 'knight', 'medic'], []);
    const army = p.board.filter((u) => u.cardId === 'medic').map((u) => u.uid);
    cast(g, p);
    const gold = p.hand.find((u) => u.golden)!, spare = p.hand.find((u) => !u.golden)!;
    const ev = (p.fx as FxEvent[]).find((e) => e.name === 'Gold Banner')!;
    expect(ev.gains.length).toBe(2);
    expect(ev.gains).not.toContain(gold.uid);
    expect(ev.gains[1]).toBe(spare.uid);
    expect(ev.discards ?? []).toEqual([]);
    const t = p.tripleEvents!;
    expect(t.length).toBe(1);
    expect(t[0].staged).toBe(true);
    expect(t[0].uids).toEqual([...army, ev.gains[0]]);
    expect(t[0].units!.map((s) => [s.zone, s.unit.uid, s.unit.cardId])).toEqual([['board', army[0], 'medic'], ['board', army[1], 'medic'], ['hand', ev.gains[0], 'medic']]);
  });
  it('a copy taken from your hand by the triple is not shown as discarded', () => {
    const { g, p } = setup(['medic'], ['medic']);
    cast(g, p);
    for (const e of p.fx as FxEvent[]) expect(e.discards ?? []).toEqual([]);
  });
});
