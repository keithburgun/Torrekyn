/** 0.16.516: damage Missions (Devilsaur, White Worm) go on from what the card shows, live in battle; Champion only works while alive. */
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';
import { Combat, runCombat } from '../src/engine/combat';
import { unitCounter } from '../src/engine/fx';

function setup() {
  const g = newGame(7), [p, o] = g.players;
  for (const x of [p, o]) { x.hero = undefined; x.powers = []; x.trinkets = []; x.hand = []; x.board = []; x.health = 40; }
  return { g, p, o };
}

describe.each([['devilsaur', 60], ['white_worm', 40]])('%s', (id, need) => {
  it('counts the damage it deals on top of what it had, Bubble or not (a Golden one starts from its copies\' count, not its own damage)', () => {
    for (const bubble of [false, true]) {
      const { g, p, o } = setup();
      const u = makeUnit(g, id); u.atk = 4; u.hp = 500; u.kw = bubble ? ['taunt', 'divineShield'] : ['taunt'];
      u.mem.mission = need - 20;
      p.board = [u];
      const foe = makeUnit(g, 'skel'); foe.atk = 1; foe.hp = 8;
      o.board = [foe];
      const r = runCombat(g, p, o, false);
      expect(unitCounter(u)).toBe(`${need - 12}/${need}`);
      // and on the card while the battle plays
      const notes = r.frames.map((f) => f.sides[0][0]?.note);
      expect(notes[0]).toBe(`${need - 20}/${need}`);
      expect(notes[notes.length - 1]).toBe(`${need - 12}/${need}`);
    }
  });
  it('a hit a Bubble takes is no damage; once it has enough, the reward, once', () => {
    const { g, p, o } = setup();
    const u = makeUnit(g, id); u.atk = 30; u.hp = 500; u.mem.mission = need - 30;
    p.board = [u];
    const foe = makeUnit(g, 'skel'); foe.hp = 30; foe.kw = ['divineShield'];
    o.board = [foe];
    runCombat(g, p, o, false);
    expect(u.mem.mDone).toBe(1);
    const n = p.hand.length;
    expect(n).toBeGreaterThan(0);
    o.board = [makeUnit(g, 'skel')]; p.hand = [];
    runCombat(g, p, o, false);
    expect(p.hand).toHaveLength(0);
  });
});

describe('Champion', () => {
  it('protects the left-most attacker only while it is alive itself', () => {
    for (const alive of [true, false]) {
      const { g, p, o } = setup();
      const first = makeUnit(g, 'skel'); first.atk = 1; first.hp = 50; first.kw = [];
      const second = makeUnit(g, 'skel'); second.atk = 1; second.hp = 50; second.kw = [];
      const champ = makeUnit(g, 'vulnerability'); champ.hp = alive ? 500 : 1; champ.atk = 0;
      p.board = [first, second, champ];
      const foe = makeUnit(g, 'skel'); foe.atk = 3; foe.hp = 999;
      const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [foe], tier: 1, persistent: false });
      const [a, , ch] = c.sides[0].units;
      if (!alive) { c.kill(ch); c.resolveDeaths(); }
      (c as any).attackOnce(a);
      expect(a.hp).toBe(alive ? 50 : 47);
    }
  });
});
