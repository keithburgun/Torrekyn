/** Dwelling, Vacummer (was Enforcer), Quina, Helliga */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, reroll, activate, endTurnEffects, buy, sell } from '../src/engine/game';
import { TRINKETS } from '../src/engine/heroes';
import { ALL_TRIBES, def, effStats, isSpell, isTribe, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { playEggs } from '../src/engine/effects';
import type { GameState, Unit } from '../src/engine/types';

function setup(seed = 9) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.gold = 20;
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number) => {
  const u = makeUnit(g, id);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};

describe('Brambor: Dwelling, Vacummer, Quina', () => {
  it('stats', () => {
    expect(['dwelling', 'enforcer', 'quina'].map((id) => [def(id).tribe, def(id).tier, def(id).atk, def(id).hp]))
      .toEqual([['brambor', 3, 3, 3], ['brambor', 4, 4, 5], ['brambor', 6, 12, 12]]);
  });

  it('Dwelling: while in play, Brambor in the Shop have +6/+6 (Golden +12/+12); a bought one keeps it', () => {
    const { g, p } = setup();
    p.board = []; p.hand = [U(g, 'dwelling')]; p.tier = 4;
    play(g, p, 0, 0);
    let br = -1;
    for (let i = 0; i < 20 && br < 0; i++) { reroll(g, p); br = p.shop.findIndex((x) => !isSpell(x) && isTribe(x, 'brambor')); }
    expect(br).toBeGreaterThanOrEqual(0);
    const u = p.shop[br];
    expect(u.atk).toBe(def(u.cardId).atk); // not baked in while it sits there
    expect(effStats(p, u, 'shop').atk).toBe(u.atk + 6);
    p.board[0].golden = true;
    expect(effStats(p, u, 'shop').hp).toBe(u.hp + 12);
    p.board[0].golden = false;
    const other = p.shop.find((x) => !isSpell(x) && !isTribe(x, 'brambor'));
    if (other) expect(effStats(p, other, 'shop').atk).toBe(other.atk);
    const base = u.hp;
    p.gold = 99; buy(g, p, br);
    expect(u.hp).toBe(base + 6);
    p.board = [];
    expect(effStats(p, u, 'hand').hp).toBe(base + 6); // keeps it once bought
  });

  it('Vacummer: End of Turn, the highest-Health Tavern unit is vacuumed up and its stats gained', () => {
    const { g, p } = setup();
    const e = U(g, 'enforcer');
    p.board = [e];
    const big = U(g, 'skel', 2, 9);
    p.shop = [U(g, 'skel', 5, 1), big, U(g, 'skel', 1, 3)];
    endTurnEffects(g, p);
    expect([e.atk, e.hp]).toEqual([4 + 2, 5 + 9]);
    expect(p.shop).not.toContain(big);
    expect(p.shop.length).toBe(2);
  });

  it('Quina: Activate (2): each Brambor unit gains the stats of a random Tavern unit (which stays)', () => {
    const { g, p } = setup();
    const q = U(g, 'quina'), d = U(g, 'dwelling', 1, 1), other = U(g, 'skel', 1, 1);
    p.board = [q, d, other];
    p.shop = [U(g, 'skel', 4, 6)];
    expect(activate(g, p, 0).ok).toBe(true);
    expect([q.atk, q.hp, d.atk, d.hp, other.atk]).toEqual([16, 18, 5, 7, 1]);
    expect(p.shop.length).toBe(1);
    expect(p.gold).toBe(18);
  });
});

describe('Item Shop, Mining Robot, five factions', () => {
  it('Item Shop (Tier 3): an extra Spell in the Tavern (Golden: 2), at once, and gone again when sold', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.tier = 3; p.board = []; reroll(g, p);
      const units = () => p.shop.filter((x) => !isSpell(x)).length, spells = () => p.shop.filter((x) => isSpell(x)).length;
      expect([units(), spells()]).toEqual([4, 1]);
      const before = p.shop.map((x) => x.uid);
      p.hand = [makeUnit(g, 'item_shop', golden)];
      const arrives = p.battlecryUnitsThisTurn ?? 0;
      play(g, p, 0, 0);
      expect(p.battlecryUnitsThisTurn ?? 0).toBe(arrives); // not an Arrive (doesn't count for Derby)
      expect([units(), spells()]).toEqual([4, golden ? 3 : 2]);
      expect(before.every((uid) => p.shop.some((x) => x.uid === uid))).toBe(true);
      const sp = p.shop.filter((x) => isSpell(x));
      expect(new Set(sp.map((x) => x.cardId)).size).toBe(sp.length);
      reroll(g, p);
      expect([units(), spells()]).toEqual([4, golden ? 3 : 2]);
      sell(g, p, 0);
      expect([units(), spells()]).toEqual([4, 1]);
    }
  });
  it('Julia: the first Gem you play each turn goes off an extra time (Golden: two); Specialist: Red Gems an extra time', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const t = U(g, 'skel', 1, 1);
      p.board = [makeUnit(g, 'library', golden), t];
      p.hand = [U(g, 'pink_gem'), U(g, 'pink_gem')];
      const hp0 = t.hp;
      play(g, p, 0, 2, t.uid);
      expect(t.hp - hp0).toBe(3 * (golden ? 3 : 2));
      const hp1 = t.hp;
      play(g, p, 0, 2, t.uid);
      expect(t.hp - hp1).toBe(3); // the second Gem this turn: once
    }
  });
  it('Golden Devotion offers a Greater Trinket', () => {
    const { g, p } = setup();
    p.board = []; p.hand = [makeUnit(g, 'devotion', true)];
    play(g, p, 0, 0);
    expect(p.quests.length).toBe(0); // the Quest starts when it's sold
    sell(g, p, 0);
    expect(p.quests[0].reward).toBe(1);
  });
  it('Grab Bag: get 3 random Tier 2 units', () => {
    const { g, p } = setup();
    p.hand = [];
    const t = TRINKETS.find((x) => x.id === 'grab_bag')!;
    t.onGain!(g, p);
    expect(p.hand.length).toBe(3);
    expect(p.hand.every((u) => def(u.cardId).tier === 2 && !isSpell(u))).toBe(true);
  });
  it('Mining Robot: selling it gives a random Gem (Golden: 2)', async () => {
    const { GEMS } = await import('../src/engine/effects');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.board = [makeUnit(g, 'mining_robot', golden)]; p.hand = [];
      sell(g, p, 0);
      expect(p.hand.length).toBe(golden ? 2 : 1);
      expect(p.hand.every((u) => GEMS.includes(u.cardId))).toBe(true);
    }
  });
  it('Gem Digger (Tier 4 Cloister 5/2): Rally plays a random Gem and gives you the same one (Golden: 2 of each)', async () => {
    const { EFFECTS } = await import('../src/engine/effects');
    const d = def('gem_digger');
    expect([d.tribe, d.tier, d.atk, d.hp]).toEqual(['cloister', 4, 5, 2]);
    for (let seed = 1; seed <= 30; seed++) for (const golden of [false, true]) for (const real of [true, false]) {
      const { g, p } = setup(seed);
      const o = g.players[1];
      p.board = [makeUnit(g, 'gem_digger', golden), U(g, 'skel', 1, 50)];
      const c = new Combat(g, { p, board: p.board, tier: 4, persistent: real }, { p: o, board: [U(g, 'skel', 0, 99)], tier: 1, persistent: false });
      EFFECTS.gem_digger.rally!(c.ctx(c.sides[0].units[0]), c.sides[1].units[0]);
      const played = c.frames.filter((f) => f.note?.startsWith('Gem Digger: ')).map((f) => f.note!.slice(12));
      expect(played.length).toBe(golden ? 2 : 1);
      expect(p.hand.map((u) => def(u.cardId).name)).toEqual(real ? played : []); // (none from a practice battle)
      // in the Shop (Slinger, Ruupart's Blade)
      p.hand = [];
      EFFECTS.gem_digger.rallyShop!({ g, p, self: p.board[0], m: golden ? 2 : 1, board: p.board });
      expect(p.hand.length).toBe(golden ? 2 : 1);
    }
  });
  it('five factions are in play, two banned', () => {
    const g = newGame(3, 'You');
    expect(g.tribes.length).toBe(5);
  });
});

describe('Wanderer and Oracle', () => {
  it('Oracle: Arrive: 2 free Refreshes (Golden: 4)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.board = []; p.freeRerolls = 0; p.hand = [makeUnit(g, 'oracle', golden)];
      play(g, p, 0, 0);
      expect(p.freeRerolls).toBe(golden ? 4 : 2);
      const gold = p.gold; reroll(g, p);
      expect(p.gold).toBe(gold);
    }
  });
  it('Wanderer: a free Refresh for each unit it kills (Golden: 2)', async () => {
    const { Combat } = await import('../src/engine/combat');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const o = g.players[1];
      p.freeRerolls = 0;
      const w = makeUnit(g, 'wanderer', golden); w.atk = 5; w.hp = 99;
      new Combat(g, { p, board: [w], tier: 2, persistent: true }, { p: o, board: [U(g, 'skel', 1, 2), U(g, 'skel', 1, 2)], tier: 1, persistent: false }).run();
      expect(p.freeRerolls).toBe(2 * (golden ? 2 : 1));
    }
  });
});

describe('Helliga', () => {
  const fight = (g: GameState, mine: Unit[], foes: Unit[]) => {
    const p = human(g);
    p.board = mine;
    const foe = { ...g.players[1], board: foes, powers: [], trinkets: [] } as typeof p;
    return new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: foe, board: foes, tier: 1, persistent: false });
  };
  const run = (golden: boolean, potatoes: number, buff: number) => {
    const { g, p } = setup();
    const h = U(g, 'helliga'); h.golden = golden;
    // two units die at once: Avenge (2) once
    const c = fight(g, [U(g, 'skel', 1, 1), U(g, 'skel', 1, 1), h, U(g, 'splashmaster', 5, 500)], [U(g, 'splashmaster', 1, 9999)]);
    const [a, b, hel, other] = c.sides[0].units;
    const was = [hel.atk, hel.hp, other.atk, other.hp];
    c.damage(a, 99); c.damage(b, 99); c.resolveDeaths();
    const by = potatoes * buff;
    expect([hel.atk, hel.hp, other.atk, other.hp]).toEqual(was.map((x) => x + by));
    expect((p.shopBuff ?? []).filter((x) => x.key === 'all').map((x) => x.h)).toEqual([2 * potatoes]); // the Potato Gems count for good
    expect([p.board[2].atk, p.board[3].atk]).toEqual([h.atk, 5]); // the +2/+2s are for the battle
  };
  it('Avenge (2): 2 Potato Gems, and each gives your units +2/+2 (Golden: 4 Gems, +4/+4)', () => { run(false, 2, 2); run(true, 4, 4); });

  it('Crystal Eggs played in combat count; Spells cast in the Shop do not', () => {
    const { g, p } = setup();
    const c = fight(g, [U(g, 'helliga'), U(g, 'splashmaster', 5, 5)], [U(g, 'splashmaster', 1, 9999)]);
    const [hel, o] = c.sides[0].units;
    playEggs({ g, p, self: hel, m: 1, board: c.sides[0].units, combat: c, side: c.sides[0] }, hel, 3);
    expect([o.atk, o.hp]).toEqual([5 + 6, 5 + 6]);
    p.board = [U(g, 'helliga'), U(g, 'splashmaster', 5, 5)];
    p.hand = [U(g, 'ancient_name_brambor')];
    play(g, p, 0, 0);
    expect([p.board[1].atk, p.board[1].hp]).toEqual([5, 5]);
  });

  it("Golden Lich's two Purple Gems each set her off, each shown as her own step; the Gems pick their units separately", () => {
    let same = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { g } = setup(seed);
      const lich = makeUnit(g, 'lich', true); lich.hp = 1;
      const c = fight(g, [lich, U(g, 'helliga'), ...[1, 2, 3, 4].map(() => U(g, 'splashmaster', 5, 500))], [U(g, 'splashmaster', 0, 9999)]);
      const units = [...c.sides[0].units], was = units.map((x) => [x.atk, x.hp]);
      c.damage(units[0], 99); c.resolveDeaths();
      const up = units.slice(1).map((x, i) => [x.atk - was[i + 1][0], x.hp - was[i + 1][1]]);
      for (const [a, h] of up) { expect(a).toBeGreaterThanOrEqual(4); expect(h).toBe(a); } // +2/+2 twice
      expect(up.reduce((n, [a]) => n + a, 0)).toBe(4 * 5 + 2); // and the Gems' own +1/+1 each
      expect(c.frames.filter((f) => f.note?.startsWith('Helliga')).length).toBe(2);
      if (up.some(([a]) => a === 6)) same++;
    }
    expect(same).toBeGreaterThan(0); expect(same).toBeLessThan(30); // (1 in 5 by chance)
  });
});
