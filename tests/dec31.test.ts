/** 0.16.488: Merging passes on everything the unit has; Vampire; Virus is a Spell. */
import { describe, it, expect } from 'vitest';
import { newGame, play, destroyUnit, endTurnEffects } from '../src/engine/game';
import { cloneUnit, def, effStats, isSpell, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(seed = 31) {
  const g = newGame(seed);
  g.anomaly = undefined;
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; }
  return { g, p: g.players[0], o: g.players[1] };
}
const u = (g: GameState, id: string, atk?: number, hp?: number, golden = false): Unit => {
  const x = makeUnit(g, id, golden);
  if (atk !== undefined) x.atk = atk;
  if (hp !== undefined) x.hp = hp;
  return x;
};
const fight = (g: GameState, p: Player, o: Player, mine: Unit[], theirs: Unit[]) =>
  new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
const merge = (g: GameState, p: Player, m: Unit, t: Unit) => { p.hand = [m]; expect(play(g, p, 0, 0, t.uid).ok).toBe(true); };
const twinbots = (c: Combat) => new Set(c.frames.flatMap((f) => f.sides[0]).filter((x) => /_twinbot$/.test(x.cardId)).map((x) => x.id)).size;

describe('Merging', () => {
  it('passes on all the stats the unit has now, "your Alcove units have +N" included', () => {
    const { g, p } = setup();
    p.alcoveAtkThisTier = 12;
    const mod = u(g, 'mod'), m = u(g, 'printer_3d');
    p.board = [mod];
    const a = effStats(p, mod, 'board'), b = effStats(p, m, 'hand');
    merge(g, p, m, mod);
    const now = effStats(p, mod, 'board');
    expect([now.atk, now.hp]).toEqual([a.atk + b.atk, a.hp + b.hp]);
    expect(p.board).toEqual([mod]);
    expect(mod.ench).toEqual([{ s: '3D Printer', a: b.atk, h: b.hp }]); // (the Enchantments panel says where it came from)
  });

  it('passes on a Deathrattle, which stacks and survives being copied', () => {
    const { g, p, o } = setup();
    const mod = u(g, 'mod', 0, 1);
    p.board = [mod];
    merge(g, p, u(g, 'printer_3d', 0, 0), mod);
    expect(twinbots((() => { const c = fight(g, p, o, p.board, [u(g, 'skel', 1, 2000)]); c.run(); return c; })())).toBe(1);
    merge(g, p, u(g, 'printer_3d', 0, 0), mod);
    const c2 = fight(g, p, o, [cloneUnit(mod)], [u(g, 'skel', 1, 2000)]); c2.run();
    expect(twinbots(c2)).toBe(2);
  });

  it('passes on an End of Turn, and what was already Merged into the unit', () => {
    const { g, p, o } = setup();
    const bz = u(g, 'buzz_boink', 0, 0), mod = u(g, 'mod', 0, 1);
    p.board = [bz];
    merge(g, p, u(g, 'printer_3d', 0, 0), bz);
    p.board = [mod];
    merge(g, p, bz, mod);
    endTurnEffects(g, p);
    expect(p.spellAtk).toBe(1);
    const c = fight(g, p, o, p.board, [u(g, 'skel', 1, 2000)]); c.run();
    expect(twinbots(c)).toBe(1);
  });

  it("a Golden unit's ability stays Golden", () => {
    const { g, p } = setup();
    const mod = u(g, 'mod');
    p.board = [mod];
    merge(g, p, u(g, 'buzz_boink', undefined, undefined, true), mod);
    endTurnEffects(g, p);
    expect(p.spellAtk).toBe(2);
  });

  it('keywords that last until next turn stay temporary', () => {
    const { g, p } = setup();
    const mod = u(g, 'mod'), m = u(g, 'printer_3d');
    m.kw = ['divineShield']; m.mem.tmpShield = 1;
    p.board = [mod];
    merge(g, p, m, mod);
    expect(mod.kw).toContain('divineShield');
    expect(mod.mem.tmpShield).toBe(1);
  });
});

it('Vampire: +2 Health for good whenever another friendly unit dies (any unit; Golden: double), not when an enemy does', () => {
  for (const golden of [false, true]) {
    const { g, p, o } = setup();
    const v = u(g, 'vampire', 0, 500, golden), plain = u(g, 'skel', 1, 1);
    plain.kw = ['taunt'];
    p.board = [plain, v];
    fight(g, p, o, p.board, [u(g, 'skel', 1, 1), u(g, 'skel', 1, 3000)]).run();
    expect(v.hp).toBe(500 + (golden ? 4 : 2));
  }
});

describe('Virus', () => {
  it("is a Spell: next combat, a random enemy unit's Health is set to 1, once", () => {
    const { g, p, o } = setup();
    expect(isSpell('virus')).toBe(true);
    expect([def('virus').tier, def('virus').cost]).toEqual([5, 2]);
    p.board = [u(g, 'skel', 0, 100)];
    p.hand = [u(g, 'virus')];
    expect(play(g, p, 0, 0).ok).toBe(true);
    const c = fight(g, p, o, p.board, [u(g, 'skel', 0, 50)]); c.run();
    expect(c.sides[1].units[0].hp).toBe(1);
    const c2 = fight(g, p, o, p.board, [u(g, 'skel', 0, 50)]); c2.run();
    expect(c2.sides[1].units[0].hp).toBe(50);
  });

  it('two of them pick two different units; setting up a battle in the Shop does not use them up', () => {
    const { g, p, o } = setup();
    p.board = [u(g, 'skel', 0, 100)];
    for (let i = 0; i < 2; i++) { p.hand = [u(g, 'virus')]; play(g, p, 0, 0); }
    p.beetleBasket = 2;
    const m = u(g, 'printer_3d');
    p.board.push(m);
    destroyUnit(g, p, m, true); // (its Deathrattle goes off in the Shop)
    expect([p.beetleBasket, p.virus]).toEqual([2, 2]);
    p.beetleBasket = 0;
    p.board = [u(g, 'skel', 0, 100)];
    const c = fight(g, p, o, p.board, [u(g, 'skel', 0, 50), u(g, 'skel', 0, 50), u(g, 'skel', 0, 50)]); c.run();
    expect(c.sides[1].units.map((x) => x.hp).sort((a, b) => a - b)).toEqual([1, 1, 50]);
  });
});
