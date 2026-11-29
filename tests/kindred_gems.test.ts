/** Charlie, Gem Wizard (Kindred), Restore, Stuffie Magic, Crystal Gem, Mod, Specialist */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play } from '../src/engine/game';
import { ALL_TRIBES, def, makeUnit } from '../src/engine/core';
import { gemLevel } from '../src/engine/effects';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(seed = 4) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  for (const q of g.players) { q.powers = []; q.hand = []; q.trinkets = []; q.hero = undefined; }
  p.discovers = []; p.trinketOffer = null; p.gold = 20;
  return { g, p, o: g.players[1] };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false) => {
  const u = makeUnit(g, id, golden);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};
const fight = (g: GameState, p: Player, o: Player, a: Unit[], b: Unit[]) =>
  new Combat(g, { p, board: a, tier: 1, persistent: true }, { p: o, board: b, tier: 1, persistent: false });

describe('Kindred and Gems', () => {
  it('names and stats', () => {
    expect([def('charlie').tier, def('charlie').atk, def('charlie').hp, def('charlie').tribe]).toEqual([2, 5, 3, 'kindred']);
    expect([def('gem_wizard_kindred').name, def('gem_wizard_kindred').tier, def('gem_wizard_kindred').atk, def('gem_wizard_kindred').hp]).toEqual(['Gem Wizard', 3, 1, 10]);
    expect(def('gem_wizard').name).toBe('Specialist');
    expect(def('life').name).toBe('Crystal Gem');
    expect(def('life').text).not.toMatch(/hand/);
    expect([def('mod').atk, def('mod').hp]).toEqual([1, 1]);
  });

  it('Charlie: Arrive and Deathrattle improve your Pink Gems', () => {
    const { g, p, o } = setup();
    p.board = []; p.hand = [U(g, 'charlie')];
    play(g, p, 0, 0);
    expect(gemLevel(p, 'pink_gem')).toBe(1);
    fight(g, p, o, [U(g, 'charlie', 5, 1)], [U(g, 'skel', 5, 99)]).run();
    expect(gemLevel(p, 'pink_gem')).toBe(2);
  });

  it('Gem Wizard (Kindred): +5/+5 whenever you play a Gem', () => {
    const { g, p } = setup();
    const w = U(g, 'gem_wizard_kindred');
    p.board = [w]; p.hand = [U(g, 'pink_gem'), U(g, 'coin')];
    play(g, p, 0, 0, w.uid); // a Gem: +5/+5 (and the Pink Gem's +3 Health, twice: Kindred)
    expect([w.atk, w.hp]).toEqual([6, 10 + 5 + 6]);
    play(g, p, 0, 0); // the Coin isn't a Gem
    expect(w.atk).toBe(6);
  });

  it('Restore: Avenge (2): a Pink Gem and improve your Pink Gems', () => {
    const { g, p, o } = setup();
    fight(g, p, o, [U(g, 'restore', 1, 999), U(g, 'skel', 1, 1), U(g, 'skel', 1, 1)], [U(g, 'skel', 5, 999)]).run();
    expect(p.hand.filter((u) => u.cardId === 'pink_gem').length).toBeGreaterThanOrEqual(1);
    expect(gemLevel(p, 'pink_gem')).toBeGreaterThanOrEqual(1);
  });

  it('Stuffie Magic: Start of Combat, your Kindred units +3/+3', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [U(g, 'hug', 1, 1), U(g, 'charlie', 1, 1), U(g, 'skel', 1, 1)], [U(g, 'skel', 0, 99)]);
    c.run();
    const f = c.frames.find((x) => x.sides[0].some((u) => u.cardId === 'charlie' && u.atk === 4))!;
    expect(f.sides[0].map((u) => u.atk)).toEqual([4, 4, 1]);
  });
});
