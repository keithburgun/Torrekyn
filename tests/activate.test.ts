/**
 * Activate units: once per turn in the Tavern, pay Gold to use them.
 */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, activate, activateBlocked, activateTargets } from '../src/engine/game';
import { ALL_TRIBES, SPELLS, def, isSpell, makeUnit } from '../src/engine/core';
import type { GameState } from '../src/engine/types';

function setup(seed = 5) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hand = []; p.discovers = []; p.trinketOffer = null; p.gold = 10;
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number) => {
  const u = makeUnit(g, id);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};

describe('Activate', () => {
  it('Wishing Well: pay 2 Gold to give your units +1/+2 (Golden +2/+4), once per turn', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const well = makeUnit(g, 'wishing_well', golden), other = U(g, 'skel', 2, 2);
      p.board = [well, other];
      const [wa, wh] = [well.atk, well.hp];
      expect(activate(g, p, 0).ok).toBe(true);
      const m = golden ? 2 : 1;
      expect([other.atk, other.hp, well.atk - wa, well.hp - wh]).toEqual([2 + m, 2 + 2 * m, m, 2 * m]);
      expect(p.gold).toBe(8);
      expect(activate(g, p, 0).ok).toBe(false); // once per turn
      expect(activateBlocked(g, p, well)).toMatch(/Already/);
      g.round++;
      p.gold = 1;
      expect(activateBlocked(g, p, well)).toMatch(/Gold/);
    }
  });

  it('Mausoleum: destroys another Neverending unit and puts a copy (with its stats) in your hand', () => {
    const { g, p } = setup();
    const m = U(g, 'mausoleum');
    const nev = def('skel').tribe === 'neverending' ? U(g, 'skel', 9, 9) : null;
    expect(nev).not.toBeNull();
    const azure = U(g, 'wishing_well');
    p.board = [m, nev!, azure];
    expect(activateTargets(p, m)).toEqual([nev]); // not itself, not the Azure unit
    expect(activate(g, p, 0, nev!.uid).ok).toBe(true);
    expect(p.board).not.toContain(nev);
    expect(p.hand.map((u) => [u.cardId, u.atk, u.hp])).toEqual([['skel', 9, 9]]);
    expect(p.hand[0].uid).not.toBe(nev!.uid);
    expect(p.gold).toBe(8);
  });

  it('Bunnker gets a random Tier 2 Spell; Conjurer steals the highest-Attack unit in the Tavern', () => {
    const { g, p } = setup();
    p.board = [U(g, 'bunnker'), U(g, 'conjurer')];
    activate(g, p, 0);
    expect(p.hand.length).toBe(1);
    expect(isSpell(p.hand[0])).toBe(true);
    expect(SPELLS.find((d) => d.id === p.hand[0].cardId)!.tier).toBe(2);
    p.shop = [U(g, 'skel', 1, 1), U(g, 'skel', 7, 1), U(g, 'skel', 3, 1)];
    const big = p.shop[1];
    activate(g, p, 1);
    expect(p.hand).toContain(big);
    expect(p.shop).not.toContain(big);
    expect(p.gold).toBe(7);
  });

  it('Keeper triggers another unit\'s Arrive; Slinger its Rally (in the Tavern, without an attack)', () => {
    const { g, p } = setup();
    const keeper = U(g, 'keeper');
    const knight = U(g, 'knight', 2, 2); // Rally: your Azure units +4 Attack
    p.board = [keeper, U(g, 'slinger'), knight];
    expect(activateTargets(p, keeper)).toEqual([]); // nobody here has an Arrive
    expect(activateBlocked(g, p, keeper)).toMatch(/Arrive/);
    activate(g, p, 1, knight.uid);
    expect(knight.atk).toBe(6);
    // a Rally that needs an enemy does nothing, but can still be chosen
    const witch = U(g, 'witch', 3, 3);
    p.board.push(witch);
    g.round++;
    expect(activate(g, p, 1, witch.uid).ok).toBe(true);
    expect([witch.atk, witch.hp]).toEqual([3, 3]);
  });
  it("a Rally triggered in the Shop (Slinger, Ruupart's Blade) counts for Warlock: +3 Health for good (Golden +6)", async () => {
    const { TRINKETS } = await import('../src/engine/heroes');
    const { g, p } = setup();
    const sl = U(g, 'slinger'), miner = U(g, 'miner', 2, 2), w = U(g, 'warlock', 5, 10), w2 = U(g, 'warlock', 5, 10), bully = U(g, 'bully', 4, 40);
    w2.golden = true;
    p.board = [sl, miner, w, w2, bully]; p.hand = [];
    expect(activate(g, p, 0, miner.uid).ok).toBe(true); // Bulldozer: a Red Gem played, and one to your hand
    expect(p.hand.map((u) => u.cardId)).toEqual(['red_gem']);
    expect([w.hp, w2.hp]).toEqual([13, 16]);
    sl.golden = true; g.round++;
    activate(g, p, 0, bully.uid); // twice (and a battle-only Rally counts too)
    expect([w.hp, w2.hp]).toEqual([19, 28]);
    TRINKETS.find((t) => t.id === 'ruuparts_blade')!.endTurn!(g, p); // Bulldozer's and Bully's
    expect([w.hp, w2.hp]).toEqual([25, 40]);
    expect(p.hand.length).toBe(2);
  });
  it('Slinger on a unit whose Rally is battle-only (Bully) runs it in the Shop: Biker, hit, gives another unit +2/+3', () => {
    const { g, p } = setup();
    const sl = U(g, 'slinger'), bully = U(g, 'bully', 4, 4), biker = U(g, 'biker', 2, 5), other = U(g, 'knight', 3, 3);
    p.board = [sl, bully, biker, other];
    const before = [sl, bully, other].map((x) => [x.atk, x.hp]);
    expect(activate(g, p, 0, bully.uid).ok).toBe(true);
    expect([biker.atk, biker.hp]).toEqual([2, 5]); // not itself; damage in the Shop doesn't stay
    const gained = [sl, bully, other].map((x, i) => [x.atk - before[i][0], x.hp - before[i][1]]).filter(([a, h]) => a || h);
    expect(gained).toEqual([[2, 3]]); // one other unit (until the battle is over, like any gain from damage)
    expect(p.board).toHaveLength(4);
  });
});

describe('Deathrattles in the Tavern (Mausoleum)', () => {
  const mk = async () => setup();
  it('Mausoleum on Earthen Husk: its Deathrattle gives another unit Reborn, for good', async () => {
    const { g, p } = await mk();
    const other = makeUnit(g, 'knight'); other.kw = [];
    p.board = [makeUnit(g, 'mausoleum'), makeUnit(g, 'thicket'), other];
    expect(activate(g, p, 0, p.board[1].uid).ok).toBe(true);
    expect(p.board.map((u) => u.cardId)).toEqual(['mausoleum', 'knight']);
    expect(p.board.some((u) => u.kw.includes('reborn'))).toBe(true);
    expect(p.hand.some((u) => u.cardId === 'thicket')).toBe(true);
  });
  it('a summoning Deathrattle in the Tavern adds real units to your army (if there is room)', async () => {
    const { g, p } = await mk();
    p.board = [makeUnit(g, 'mausoleum'), makeUnit(g, 'skeleton')];
    activate(g, p, 0, p.board[1].uid);
    expect(p.board.map((u) => u.cardId)).toEqual(['mausoleum', 'skel', 'skel']);
    expect(new Set(p.board.map((u) => u.uid)).size).toBe(3);
  });
  it('every Deathrattle can go off in the Tavern without breaking anything', async () => {
    const { CARDS } = await import('../src/engine/core');
    const { EFFECTS } = await import('../src/engine/effects');
    const { tavernDeathrattle } = await import('../src/engine/game');
    for (const d of CARDS.filter((x) => EFFECTS[x.id]?.deathrattle)) {
      for (const golden of [false, true]) {
        const { g, p } = await mk();
        p.board = ['knight', 'sapling', 'skel'].map((x) => makeUnit(g, x));
        const dead = makeUnit(g, d.id, golden);
        expect(() => tavernDeathrattle(g, p, dead, 1), d.id).not.toThrow();
        expect(p.board.length).toBeLessThanOrEqual(7);
        expect(p.board.every((u) => u.hp > 0 && Number.isFinite(u.atk)), d.id).toBe(true);
      }
    }
  });
});

describe('Keeper with Flaming Yardstick', () => {
  it("an Arrive Keeper sets off triggers an extra time too", async () => {
    const { g, p } = setup();
    p.arrivesRunThisTurn = 0; p.battlecryUnitsThisTurn = 0;
    const keeper = U(g, 'keeper'), ash = U(g, 'ashlie'), yard = U(g, 'esperanta');
    p.board = [keeper, ash, yard];
    const before = p.battlecriesThisTurn;
    expect(activate(g, p, 0, ash.uid).ok).toBe(true);
    expect(p.battlecriesThisTurn - before).toBe(2);
  });
});
