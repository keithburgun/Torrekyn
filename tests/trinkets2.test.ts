/** The Trinkets added in December 2026 */
import { describe, it, expect } from 'vitest';
import { buy, castSpell, newGame, play, selectHero, startTurn, endTurnEffects } from '../src/engine/game';
import { makeUnit, def, isTribe, ownerBonus, onePerFaction } from '../src/engine/core';
import { eggGives } from '../src/engine/effects';
import { pickTrinket, trinketDef, TRINKETS } from '../src/engine/heroes';
import { Combat } from '../src/engine/combat';
import type { GameState, Player } from '../src/engine/types';

function setup(trinket: string, seed = 3) {
  const g = newGame(seed, 'You', ['monsters', 'dragons', 'brambor', 'azure', 'neverending']);
  selectHero(g, g.players[0].heroOffer![0]);
  const p = g.players[0];
  p.hero = undefined; p.powers = []; p.heroMem = {}; // (no hero power in the way: whichever hero the seed offers first)
  p.hand = []; p.board = []; p.discovers = [];
  p.trinketOffer = [trinket];
  p.gold = 20;
  p.tier = 4;
  expect(pickTrinket(g, p, trinket)).toBe(true);
  return { g, p, o: g.players[1] };
}
const fight = (g: GameState, p: Player, o: Player, mine: ReturnType<typeof makeUnit>[], theirs: ReturnType<typeof makeUnit>[]) => {
  p.board = mine;
  const c = new Combat(g, { p, board: p.board, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
  c.run();
  return c;
};

describe('new Trinkets', () => {
  it('all exist, with the right costs and kinds', () => {
    const want: [string, number, boolean][] = [['blood_heart', 2, false], ['dragon_tear', 3, false], ['monster_magic', 0, false], ['defensive_shell', 1, false],
      ['pumpkin_kind', 0, false], ['monster_kibble', 4, true], ['eggstravaganza', 0, true], ['creature_of_egg', 7, true], ['casio_timewatch', 5, true],
      ['sack_of_potatoes', 2, true], ['arcade_fire', 3, true], ['gold_compass', 0, true], ['iron_anvil', 1, true], ['ruuparts_blade', 2, true]];
    for (const [id, cost, greater] of want) {
      const t = TRINKETS.find((x) => x.id === id)!;
      expect([id, t.cost, !!t.greater]).toEqual([id, cost, greater]);
    }
  });

  it('"each faction" effects never hit an All Types unit more than once', () => {
    // Life of Egg: alone on the board, Amalgam gets one Crystal Egg, not once per faction
    {
      const { g, p } = setup('eggstravaganza');
      const am = makeUnit(g, 'amalgam');
      p.board = [am];
      const a0 = am.atk;
      const [ea] = eggGives(p);
      endTurnEffects(g, p);
      expect(am.atk - a0).toBe(ea);
    }
    // White Gem: Amalgam beside a Monster gets +6/+6 once (the Monster gets its own)
    {
      const { g, p } = setup('eggstravaganza');
      const am = makeUnit(g, 'amalgam');
      const mo = makeUnit(g, 'skull_arms');
      p.board = [am, mo];
      p.hand = [makeUnit(g, 'white_gem')];
      const [a0, m0] = [am.atk, mo.atk];
      play(g, p, 0, 0);
      expect([am.atk - a0, mo.atk - m0]).toEqual([6, 6]);
    }
    // one unit per faction: units of the faction first, All Types ones only for factions nothing else covers, once each
    {
      const { g } = setup('eggstravaganza');
      const am = makeUnit(g, 'amalgam'), mo = makeUnit(g, 'skull_arms');
      expect(onePerFaction(g, [am, mo]).sort((x, y) => x.uid - y.uid)).toEqual([am, mo].sort((x, y) => x.uid - y.uid));
      expect(onePerFaction(g, [am])).toEqual([am]);
    }
  });

  it('Dragon Tear: a Dragon now, another each End of Turn', () => {
    const { g, p } = setup('dragon_tear');
    expect(p.hand.length).toBe(1);
    expect(isTribe(p.hand[0], 'dragons')).toBe(true);
    endTurnEffects(g, p);
    expect(p.hand.filter((u) => isTribe(u, 'dragons')).length).toBe(2);
  });

  it('Sack of Potatoes: 2 Brambor now, 2 more each turn', () => {
    const { g, p } = setup('sack_of_potatoes');
    expect(p.hand.filter((u) => isTribe(u, 'brambor')).length).toBe(2);
    p.hand = []; // (so the new ones can't make a triple with these)
    startTurn(g, p);
    expect(p.hand.filter((u) => isTribe(u, 'brambor')).length).toBe(2);
  });

  it('Pumpkin (trinket): a Pumpkin', () => {
    const { p } = setup('pumpkin_kind');
    expect(p.hand.map((u) => u.cardId)).toEqual(['pumpkin']);
  });

  it('Stalagmite: each Spell cast gives Monsters +1 Attack, wherever they are', () => {
    const { g, p } = setup('monster_magic');
    p.hand = [makeUnit(g, 'coin'), makeUnit(g, 'coin')];
    const m = makeUnit(g, 'beetle');
    expect(castSpell(g, p, 0).ok).toBe(true);
    expect(castSpell(g, p, 0).ok).toBe(true);
    expect(ownerBonus(p, m).atk).toBe(2);
  });

  it('Defensive Shell: the first unit played each turn gains Bubble', () => {
    const { g, p } = setup('defensive_shell');
    p.hand = [makeUnit(g, 'beetle'), makeUnit(g, 'beetle')];
    p.hand.forEach((u) => { u.kw = []; });
    play(g, p, 0, 0);
    play(g, p, 0, 1);
    expect(p.board.map((u) => u.kw.includes('divineShield'))).toEqual([true, false]);
  });

  it('Gold Compass: 5 free Refreshes, and the next Azure unit bought is Golden', () => {
    const { g, p } = setup('gold_compass');
    expect(p.freeRerolls).toBeGreaterThanOrEqual(5);
    p.shop = [makeUnit(g, 'beetle'), makeUnit(g, 'shield_azure'), makeUnit(g, 'shield_azure')];
    buy(g, p, 0);
    expect(p.hand[0].golden).toBe(false);
    buy(g, p, 0);
    expect(p.hand[1].golden).toBe(true);
    expect(p.hand[1].atk).toBe(def('shield_azure').atk * 2);
    // (played, it gives a Golden unit's usual reward: a Discover)
    const gold = structuredClone(g), q = gold.players[g.players.indexOf(p)];
    q.discovers = []; q.board = [];
    play(gold, q, 1, 0);
    expect(q.discovers.length + q.hand.filter((u) => u.cardId.includes('triple')).length).toBeGreaterThan(0);
    buy(g, p, 0);
    expect(p.hand[2].golden).toBe(false);
  });

  it('Casio Timewatch: Start of Combat, Health + half Attack', () => {
    const { g, p, o } = setup('casio_timewatch');
    const u = makeUnit(g, 'beetle'); u.atk = 10; u.hp = 5;
    const c = fight(g, p, o, [u], [makeUnit(g, 'beetle')]);
    expect(c.frames[1].sides[0][0].hp).toBe(10);
  });

  it('Iron Anvil: triples Neutral units (not every-faction ones)', () => {
    const { g, p, o } = setup('iron_anvil');
    const n = makeUnit(g, 'scout'); n.atk = 2; n.hp = 3;
    const all = makeUnit(g, 'amalgam'); all.atk = 2; all.hp = 3;
    const c = fight(g, p, o, [n, all], [makeUnit(g, 'beetle')]);
    expect(c.frames[1].sides[0].map((u) => [u.atk, u.hp])).toEqual([[6, 9], [2, 3]]);
  });

  it('Monster Kibble: +4 Attack when a Monster attacks, one more each time, for good', () => {
    const { g, p, o } = setup('monster_kibble');
    const m = makeUnit(g, 'beetle'); m.atk = 1; m.hp = 100; m.kw = [];
    fight(g, p, o, [m], [Object.assign(makeUnit(g, 'scout'), { atk: 0, hp: 1000, kw: [] })]);
    expect(p.heroMem.kibble).toBeGreaterThan(5);
  });

  it('Arcade Fire: a plain copy of a unit that comes back with Reborn', () => {
    const { g, p, o } = setup('arcade_fire');
    const m = makeUnit(g, 'memory'); m.atk = 0; m.hp = 1;
    fight(g, p, o, [m], [Object.assign(makeUnit(g, 'scout'), { atk: 50, hp: 1000, kw: [] })]);
    expect(p.hand.map((u) => [u.cardId, u.golden])).toEqual([['memory', false]]);
  });

  it('Blood Heart: every 8th friendly death, a Monster', () => {
    const { g, p, o } = setup('blood_heart');
    const mine = Array.from({ length: 7 }, () => Object.assign(makeUnit(g, 'scout'), { atk: 0, hp: 1, kw: [] }));
    fight(g, p, o, mine, [Object.assign(makeUnit(g, 'scout'), { atk: 50, hp: 1000, kw: [] })]);
    expect(p.hand.length).toBe(0);
    expect(p.heroMem.blood_heart).toBe(7);
    fight(g, p, o, [Object.assign(makeUnit(g, 'scout'), { atk: 0, hp: 1, kw: [] })], [Object.assign(makeUnit(g, 'scout'), { atk: 50, hp: 1000, kw: [] })]);
    expect(p.hand.length).toBe(1);
    expect(isTribe(p.hand[0], 'monsters')).toBe(true);
  });

  it('Life of Egg and Creature of Egg: eggs on a unit of each faction; a Dragon dying hatches an Egg Monster', () => {
    const { g, p, o } = setup('eggstravaganza');
    p.trinkets.push('creature_of_egg');
    const dr = makeUnit(g, 'pepper'); dr.kw = [];
    const mo = makeUnit(g, 'beetle'); mo.kw = [];
    const n = makeUnit(g, 'scout');
    p.board = [dr, mo, n];
    const before = [dr.atk, mo.atk, n.atk];
    endTurnEffects(g, p);
    expect(dr.atk - before[0]).toBe(1);
    expect(mo.atk - before[1]).toBe(1);
    expect(n.atk - before[2]).toBe(0); // (Neutral isn't a faction)
    expect(dr.mem.eggA).toBe(1);
    dr.hp = 1; dr.atk = 0; dr.kw = ['taunt'];
    const c = fight(g, p, o, [dr], [Object.assign(makeUnit(g, 'scout'), { atk: 50, hp: 1000, kw: [] })]);
    const eggs = c.frames.flatMap((f) => f.sides[0]).filter((u) => u.cardId === 'egg_monster');
    expect(eggs.length).toBeGreaterThan(0);
    expect(eggs[0].atk).toBe(1);
  });

  it("Ruupart's Blade: End of Turn, every friendly Rally (Bonker's eggs)", () => {
    const { g, p } = setup('ruuparts_blade');
    const b = makeUnit(g, 'bonker');
    const m = makeUnit(g, 'beetle');
    p.board = [b, m];
    const before = m.atk, own = b.atk;
    endTurnEffects(g, p);
    expect(m.atk).toBeGreaterThan(before);
    expect(b.atk).toBe(own); // (your other units only)
  });

  it('every new Trinket names a real hook', () => {
    for (const id of ['blood_heart', 'monster_kibble', 'arcade_fire']) expect(trinketDef(id)).toBeTruthy();
  });
});

describe('Platinum', () => {
  it('Activate: Spells in the Shop cost 1 less this turn (a 1-cost Spell is free)', async () => {
    const { activate, buy } = await import('../src/engine/game');
    const { buyCost } = await import('../src/engine/heroes');
    const g = newGame(5);
    selectHero(g, g.players[0].heroOffer![0]);
    const p = g.players[0];
    p.discovers = []; p.trinketOffer = null; p.hand = [];
    p.board = [makeUnit(g, 'platinum')];
    p.gold = 5;
    p.shop = [makeUnit(g, 'coin')];
    expect(activate(g, p, 0).ok).toBe(true);
    expect(p.gold).toBe(4);
    expect(buyCost(p, 'coin')).toBe(Math.max(0, (def('coin').cost ?? 0) - 1));
    expect(buy(g, p, 0).ok).toBe(true);
    expect(p.gold).toBe(4 - Math.max(0, (def('coin').cost ?? 0) - 1));
  });
});

describe('Strike from the Dark', () => {
  it('Start of Combat: Cloister units gain the Attack of the highest-Attack unit in your hand', () => {
    const { g, p, o } = setup('strike_from_the_dark');
    const big = makeUnit(g, 'beetle'); big.atk = 12;
    p.hand = [big, makeUnit(g, 'coin')];
    const ninja = makeUnit(g, 'orange_ninja'); ninja.atk = 1; ninja.hp = 100; ninja.kw = [];
    const other = makeUnit(g, 'beetle'); other.atk = 1; other.hp = 100; other.kw = [];
    p.board = [ninja, other];
    const c = new Combat(g, { p, board: p.board, tier: 4, persistent: true }, { p: o, board: [makeUnit(g, 'beetle')], tier: 1, persistent: false });
    c.run();
    const f = c.frames.find((x) => x.note?.startsWith('Strike from the Dark'))!;
    expect(f.sides[0].map((u) => u.atk)).toEqual([1 + 12 + ownerBonus(p, big).atk * 0, 1]);
  });
});

describe('Remember keeps a Blue Gem Bubble for good', () => {
  it('Lancer, Blue Gem, Bubble Charm and Remember: the Bubble lasts, and Gem Siphon on a neighbour leaves it', async () => {
    const { castSpell } = await import('../src/engine/game');
    const { g, p, o } = setup('aegis_charm');
    const lancer = makeUnit(g, 'gelf_lanz'); lancer.kw = [];
    const rem = makeUnit(g, 'remember');
    p.board = [lancer, rem, makeUnit(g, 'beetle')];
    p.hand = [makeUnit(g, 'tourmaline')];
    p.gold = 20;
    castSpell(g, p, 0, lancer.uid);
    expect(lancer.mem.tmpShield).toBe(1); // (the Gem's Bubble: until next turn)
    new Combat(g, { p, board: p.board, tier: 6, persistent: true }, { p: o, board: [Object.assign(makeUnit(g, 'beetle'), { atk: 0, hp: 1 })], tier: 1, persistent: false }).run();
    expect(lancer.mem.tmpShield).toBeUndefined(); // Remember kept it for good
    p.hand = [makeUnit(g, 'gem_siphon')];
    castSpell(g, p, 0, rem.uid);
    expect(lancer.kw).toContain('divineShield');
    expect(rem.kw).toContain('divineShield');
  });
});

describe('v0.16.342 trinkets', () => {
  it('Offering: End of Turn, the left-most unit +4/+3, once more per friendly Golden unit', () => {
    const { g, p } = setup('offering');
    const a = makeUnit(g, 'skel'), b = makeUnit(g, 'skel', true), c = makeUnit(g, 'skel', true);
    p.board = [a, b, c];
    const [a0, h0] = [a.atk, a.hp];
    endTurnEffects(g, p);
    expect([a.atk - a0, a.hp - h0]).toEqual([12, 9]);
  });

  it('Orange Cab: gets an Amp Cabinet, and your Amp Cabinets are All Types', () => {
    const { g, p } = setup('orange_cab');
    const cab = p.hand.find((u) => u.cardId === 'tom_judith')!;
    expect(cab).toBeTruthy();
    expect(isTribe(cab, 'dragons') && isTribe(cab, 'kindred')).toBe(true);
    expect(isTribe(makeUnit(g, 'tom_judith'), 'dragons')).toBe(false); // (someone else's, or one in the Shop)
  });

  it('a quarter of games have no Lesser Trinket, a quarter no Greater (for everyone), decided by the seed', async () => {
    const { newGame } = await import('../src/engine/game');
    let noL = 0, noG = 0;
    for (let s = 1; s <= 400; s++) { const g = newGame(s); if (g.noLesser) noL++; if (g.noGreater) noG++; }
    expect(noL).toBeGreaterThan(60); expect(noL).toBeLessThan(140);
    expect(noG).toBeGreaterThan(60); expect(noG).toBeLessThan(140);
  });
});
