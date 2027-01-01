/** 0.16.509: Boxing Robot, Aerial Drone, Defense System; Game Designer is out of the game. */
import { describe, it, expect } from 'vitest';
import { newGame, play, endTurnEffects } from '../src/engine/game';
import { CARDS, def, isTribe, makeUnit, ALL_TRIBES } from '../src/engine/core';
import { deathrattleOf } from '../src/engine/effects';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup() {
  const g = newGame(21), p = g.players[0];
  p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.hand = []; p.board = []; p.tier = 6;
  return { g, p };
}
const U = (g: GameState, id: string, atk = 1, hp = 1, golden = false) => { const u = makeUnit(g, id, golden); u.atk = atk; u.hp = hp; return u; };
const merge = (g: GameState, p: Player, m: Unit, t: Unit) => { p.hand = [m]; expect(play(g, p, 0, 0, t.uid).ok).toBe(true); };

describe('Boxing Robot', () => {
  it('gets what is Merged into another unit: stats, keywords, abilities (Golden: twice)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const bot = U(g, 'boxing_robot', 1, 1, golden), t = U(g, 'hack_factory'), other = U(g, 'hack_factory');
      p.board = [bot, t, other];
      const m = U(g, 'printer_3d', 3, 5); m.kw = ['taunt'];
      merge(g, p, m, t);
      const n = golden ? 2 : 1;
      expect([t.atk, t.hp, bot.atk, bot.hp, other.atk]).toEqual([4, 6, 1 + 3 * n, 1 + 5 * n, 1]);
      expect([t.kw, bot.kw]).toEqual([['taunt'], ['taunt']]);
      expect(bot.mem.mg1_printer_3d).toBe(n);
      expect(deathrattleOf(bot)).toBeTruthy();
      expect(p.board).toEqual([bot, t, other]);
      expect(p.mergesGame).toBe(1 + n); // (each one going into it is a Merge too)
    }
  });
  it('a card Merged into it goes in once', () => {
    const { g, p } = setup();
    const bot = U(g, 'boxing_robot');
    p.board = [bot];
    merge(g, p, U(g, 'merge_o', 3, 5), bot);
    expect([bot.atk, bot.hp, p.mergesGame]).toEqual([4, 6, 1]);
  });
});

describe('Aerial Drone', () => {
  it('is every faction, and gives all your units +4/+4 per Merge at End of Turn (Golden +8/+8)', () => {
    for (const t of ALL_TRIBES) expect(isTribe('aerial_drone', t)).toBe(true);
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const drone = U(g, 'aerial_drone', 1, 1, golden), mate = U(g, 'skel');
      p.board = [drone, mate];
      endTurnEffects(g, p);
      expect(mate.atk).toBe(1); // no Merge yet
      merge(g, p, U(g, 'merge_o', 0, 0), drone);
      merge(g, p, U(g, 'merge_o', 0, 0), drone);
      const was = [drone.atk, drone.hp, mate.atk, mate.hp];
      endTurnEffects(g, p);
      const n = golden ? 16 : 8;
      expect([drone.atk, drone.hp, mate.atk, mate.hp]).toEqual(was.map((x) => x + n));
    }
  });
});

it('Defense System: an Alcove unit with Bubble, Mergeable: the unit it goes into gets the Bubble', () => {
  const { g, p } = setup(), t = U(g, 'hack_factory');
  p.board = [t];
  merge(g, p, makeUnit(g, 'defense_system'), t);
  expect([t.atk, t.hp, t.kw, p.board.length]).toEqual([2, 5, ['divineShield'], 1]);
  expect(isTribe('defense_system', 'alcove')).toBe(true);
  expect(makeUnit(newGame(1), 'defense_system').kw).toEqual(['divineShield']);
});

it('Game Designer is never in a new match, but older ones still load', () => {
  const d = CARDS.find((c) => c.name === 'Game Designer')!;
  expect(d.token && d.hidden).toBe(true);
  for (let s = 0; s < 8; s++) expect(newGame(s).pool[d.id]).toBeUndefined();
  expect(def('1000_miles')).toBe(d);
});
