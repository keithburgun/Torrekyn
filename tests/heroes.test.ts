/**
 * Every hero power, checked against what its text says.
 */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, buy, play, sell, chooseDiscover, startTurn } from '../src/engine/game';
import { ALL_TRIBES, CARDS, def, isSpell, isTribe, makeUnit } from '../src/engine/core';
import { EFFECTS } from '../src/engine/effects';
import { HEROES, heroHooks, buyCost, canUseHeroPower, useHeroPower, powerCost, heroDef, trinketDef } from '../src/engine/heroes';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(hero: string, seed = 3) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, hero);
  const p = human(g);
  p.gold = 50;
  p.discovers = [];
  p.trinketOffer = null;
  return { g, p };
}
const firstOf = (f: (id: string) => boolean) => CARDS.find((c) => !c.token && f(c.id))!.id;
const unit = (g: GameState, id: string, atk?: number, hp?: number): Unit => {
  const u = makeUnit(g, id);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};
function combat(g: GameState, p: Player, mine: Unit[], theirs: Unit[], persistent = true) {
  const o = g.players[1];
  o.hero = undefined; o.powers = []; o.trinkets = [];
  return new Combat(g, { p, board: mine, tier: p.tier, persistent }, { p: o, board: theirs, tier: 1, persistent: false });
}

describe('hero powers', () => {
  it('covers every hero', () => {
    const tested = ['andromeda_robin', 'gelf_lanz', 'derby_pocket', 'bunny_wizard', 'croh_vosh', 'may_danaris', 'locas_clare', 'venice_gorn',
      'omar_evans', 'eve_williams', 'abragail', 'bill_milton', 'clover', 'trevor_l', 'mazrael_bettencourt',
      'lori_ann_davis', 'robot_boy_hero', 'zara', 'marn_torf', 'oren_bark', 'tom_judith_hero', 'kerrick', 'vesper', 'kayasha', 'chant', 'agneth_sparrow']; // zara..oren_bark: tests/noslots.test.ts
    expect(HEROES.map((h) => h.id).sort()).toEqual([...tested].sort());
  });

  it('Kerrick: 99 Health, no ability', () => {
    const { p } = setup('kerrick');
    expect(p.health).toBe(99);
    expect(heroDef('kerrick')!.passive).toBe(true);
  });

  it('Vesper: from Turn 7, once a battle, with room: a copy of the highest-Attack unit', () => {
    const { g, p } = setup('vesper');
    expect(p.health).toBe(50);
    const mine = () => [unit(g, 'skel', 3, 50), unit(g, 'skel', 9, 50)];
    g.round = 6;
    let c = combat(g, p, mine(), [unit(g, 'skel', 1, 500)]);
    c.run();
    expect(c.frames.some((f) => f.note?.startsWith('Reflection'))).toBe(false);
    g.round = 7;
    c = combat(g, p, mine(), [unit(g, 'skel', 1, 500)]);
    c.run();
    const notes = c.frames.filter((f) => f.note?.startsWith('Reflection'));
    expect(notes.length).toBe(1);
    expect(notes[0].sides[0].filter((u) => u.atk === 9).length).toBe(2);
  });

  it('Kayasha: every 20 Tiers of cards bought, a Triple Reward (Discover from a Tier higher)', () => {
    const { g, p } = setup('kayasha');
    expect(p.health).toBe(60);
    p.tier = 3;
    for (let i = 0; i < 6; i++) { p.shop = [unit(g, firstOf((id) => def(id).tier === 3 && !def(id).spell))]; p.hand = []; buy(g, p, 0); }
    expect(p.discovers.length).toBe(0);
    expect(p.heroMem.kayasha).toBe(18);
    p.shop = [unit(g, firstOf((id) => def(id).tier === 3 && !def(id).spell))]; p.hand = []; buy(g, p, 0);
    expect(p.discovers.length).toBe(1);
    expect(p.discovers[0].options.every((id) => def(id).tier === 4)).toBe(true);
    expect(p.heroMem.kayasha).toBe(1);
  });

  it('Kayasha: The Twenty Pages shows on screen only when it reaches 20, not on every buy', () => {
    const { g, p } = setup('kayasha');
    expect(heroDef('kayasha')!.power).toBe('The Twenty Pages');
    p.human = true; p.tier = 3;
    const heroFx = () => (p.fx ?? []).filter((e) => e.hero).length;
    for (let i = 0; i < 6; i++) { p.shop = [unit(g, firstOf((id) => def(id).tier === 3 && !def(id).spell))]; p.hand = []; buy(g, p, 0); }
    expect(heroFx()).toBe(0);
    p.shop = [unit(g, firstOf((id) => def(id).tier === 3 && !def(id).spell))]; p.hand = []; buy(g, p, 0);
    expect(heroFx()).toBe(1);
  });

  it('Identity Crisis offers only powers that do something the turn you get them', async () => {
    const { freshPowers } = await import('../src/engine/heroes');
    const { g, p } = setup('kerrick');
    g.tribes = [...ALL_TRIBES];
    for (const q of g.players) { q.hero = q === p ? 'kerrick' : undefined; q.powers = []; }
    p.tier = 1; g.round = 2;
    const early = freshPowers(g, p).map((h) => h.id);
    for (const id of ['derby_pocket', 'venice_gorn', 'omar_evans', 'bill_milton', 'lori_ann_davis', 'marn_torf', 'kayasha', 'bunny_wizard', 'vesper']) expect(early).not.toContain(id);
    for (const id of ['oren_bark', 'agneth_sparrow', 'tom_judith_hero', 'zara', 'gelf_lanz']) expect(early).toContain(id);
    p.tier = 6; g.round = 9;
    const late = freshPowers(g, p).map((h) => h.id);
    expect(late).toContain('bunny_wizard'); expect(late).toContain('vesper'); expect(late).not.toContain('zara');
    // (other ways of getting a new power keep the whole list)
    expect(freshPowers(g).map((h) => h.id)).toContain('derby_pocket');
  });

  it('Agneth Sparrow: (1) get a random Spell the Shop could offer', () => {
    const { g, p } = setup('agneth_sparrow');
    expect(heroDef('agneth_sparrow')!.cost).toBe(1);
    p.hand = []; p.gold = 5; p.tier = 2;
    useHeroPower(g, p);
    expect(p.gold).toBe(4);
    expect(p.hand.length).toBe(1);
    expect(isSpell(p.hand[0].cardId)).toBe(true);
    expect(def(p.hand[0].cardId).tier).toBeLessThanOrEqual(2);
  });

  it('Chant: 65 Health; on Turn 8, a Greater Trinket choice (and the usual one on Turn 9)', () => {
    const { g, p } = setup('chant');
    expect(p.health).toBe(65);
    g.round = 7; p.trinketOffer = null; startTurn(g, p);
    expect(p.trinketOffer).toBeNull();
    g.round = 8; startTurn(g, p);
    const offer = p.trinketOffer as string[] | null;
    expect(offer?.length).toBeGreaterThan(0);
    expect(offer!.every((id) => trinketDef(id).greater)).toBe(true);
  });

  it('Tom Judith: the left-most and right-most units gain +2/+1 and attack before Start of Combat', () => {
    const { g, p } = setup('tom_judith_hero');
    const mine = [unit(g, 'skel', 3, 5), unit(g, 'skel', 1, 1), unit(g, 'skel', 4, 6)];
    const foes = [unit(g, 'skel', 1, 50), unit(g, 'mod', 1, 50)];
    const c = combat(g, p, mine, foes);
    c.run();
    const i = c.frames.findIndex((f) => f.note?.startsWith('Omni-Slash'));
    expect(i).toBeGreaterThanOrEqual(0);
    const f0 = c.frames[i].sides[0];
    expect(f0[0]).toMatchObject({ atk: 5, hp: 6 });
    expect(f0[2]).toMatchObject({ atk: 6, hp: 7 });
    expect(f0[1]).toMatchObject({ atk: 1, hp: 1 });
    const attacks = c.frames.slice(i).filter((f) => f.kind === 'attack');
    expect([attacks[0].attacker, attacks[1].attacker]).toEqual([f0[0].id, f0[2].id]);
    // both attacks come before the units' Start of Combat (Mod's)
    const modAt = c.frames.findIndex((f) => f.note === 'Mod: Start of Combat');
    expect(c.frames.indexOf(attacks[1])).toBeLessThan(modAt);
  });

  it('Andromeda Robin: starts with a Pumpkin that takes the Deathrattles of units that die, for that battle only', () => {
    const { g, p } = setup('andromeda_robin');
    const pumpkin = [...p.hand, ...p.board].find((u) => u.cardId === 'pumpkin');
    expect(pumpkin).toBeTruthy();
    const dr = firstOf((id) => !!EFFECTS[id]?.deathrattle && def(id).tier === 1);
    pumpkin!.hp = 500; // it has to be alive when the other unit dies
    p.board = [pumpkin!, unit(g, dr, 1, 1)];
    const c = combat(g, p, p.board, [unit(g, firstOf(() => true), 30, 30)]);
    c.run();
    expect(c.frames.some((f) => f.note?.includes('Pumpkin gained'))).toBe(true);
    expect(Object.keys(pumpkin!.mem).some((k) => k.startsWith('dr_'))).toBe(false); // gone after the battle
  });

  it('Gelf Lanz: 3-gold power gains an Azure unit, and gets 1 cheaper per Azure unit bought', () => {
    const { g, p } = setup('gelf_lanz');
    const h = heroDef('gelf_lanz')!;
    const az = firstOf((id) => isTribe(id, 'azure') && !EFFECTS[id]?.onBuy);
    const other = firstOf((id) => !isTribe(id, 'azure') && def(id).tribe !== 'neutral' && !EFFECTS[id]?.onBuy);
    expect(powerCost(g, p, h)).toBe(3);
    p.gold = 20;
    p.shop = [unit(g, az), unit(g, other)];
    buy(g, p, 0);
    expect(buyCost(p, az)).toBe(3); // units themselves aren't discounted
    expect(powerCost(g, p, h)).toBe(2);
    buy(g, p, 0);
    expect(powerCost(g, p, h)).toBe(2);
    p.hand = [];
    const gold = p.gold;
    useHeroPower(g, p);
    expect(p.gold).toBe(gold - 2);
    expect(p.hand.length).toBe(1);
    expect(isTribe(p.hand[0], 'azure')).toBe(true);
  });

  it('Derby Pocket: after 4 Arrive units, the first Arrive each turn happens an extra time (and it is Ready right away)', () => {
    const { g, p } = setup('derby_pocket');
    expect(heroDef('derby_pocket')!.health).toBe(60);
    const dummy = unit(g, firstOf((id) => !EFFECTS[id]), 1, 1);
    // Sapling's Arrive gives 1 Gold next turn each time it happens
    const playGem = () => { p.board = [dummy]; p.hand = [unit(g, 'sapling')]; expect(play(g, p, 0, 1).ok).toBe(true); };
    p.battlecryUnitsThisTurn = 0; p.arrivesRunThisTurn = 0;
    p.goldNextTurn = 0;
    p.human = true; p.fx = [];
    for (let i = 0; i < 4; i++) playGem();
    expect(p.goldNextTurn).toBe(4);
    expect(p.heroMem.coffee).toBe(4);
    // unlocked by the 4th: it says so, and it's Ready (not Used) for the next Arrive this very turn
    expect((p.fx ?? []).some((e) => e.hero && e.float === 'Power Unlocked!')).toBe(true);
    expect(heroDef('derby_pocket')!.progress!(g, p)).toBe('Ready');
    playGem(); // the first Arrive since it unlocked: twice
    expect(p.goldNextTurn).toBe(6);
    expect(heroDef('derby_pocket')!.progress!(g, p)).toBe('Used');
    playGem(); // then once
    expect(p.goldNextTurn).toBe(7);
    startTurn(g, p); p.battlecryUnitsThisTurn = 0; p.arrivesRunThisTurn = 0; // a new turn
    p.goldNextTurn = 0;
    expect(heroDef('derby_pocket')!.progress!(g, p)).toBe('Ready');
    playGem(); // the first Arrive this turn: twice
    expect(p.goldNextTurn).toBe(2);
    playGem(); // the second: once
    expect(p.goldNextTurn).toBe(3);
  });

  it('Bunny Wizard: locked until Tier 4, then Discovers a Kindred unit', () => {
    const { g, p } = setup('bunny_wizard');
    expect(canUseHeroPower(g, p)).toBe(false);
    p.tier = 4;
    expect(useHeroPower(g, p)).toBe(true);
    expect(p.discovers.length).toBe(1);
    const opts = p.discovers[0].options as string[];
    expect(opts.length).toBeGreaterThan(0);
    for (const id of opts) { expect(isTribe(id, 'kindred')).toBe(true); expect(def(id).tier).toBeLessThanOrEqual(4); }
  });

  it('Croh Vosh: units summoned during combat get +1/+2 (not the opponent\'s)', () => {
    const { g, p } = setup('croh_vosh');
    const c = combat(g, p, [unit(g, 'skel')], [unit(g, 'skel')]);
    const d = def('skel');
    const mine = c.spawn(c.sides[0], 'skel', false, 1)!;
    expect([mine.atk, mine.hp]).toEqual([d.atk + 1, d.hp + 2]);
    const theirs = c.spawn(c.sides[1], 'skel', false, 1)!;
    expect([theirs.atk, theirs.hp]).toEqual([d.atk, d.hp]);
  });

  it('May Danaris: Discovers a unit from your last opponent\'s army', () => {
    const { g, p } = setup('may_danaris');
    p.lastOpponentBoard = [];
    expect(canUseHeroPower(g, p)).toBe(false);
    const ids = CARDS.filter((c) => !c.token).slice(0, 4).map((c) => c.id);
    p.lastOpponentBoard = ids.map((id) => unit(g, id));
    const gold = p.gold;
    expect(useHeroPower(g, p)).toBe(true);
    expect(p.gold).toBe(gold - 2);
    for (const id of p.discovers[0].options as string[]) expect(ids).toContain(id);
  });

  it('Locas Clare: steals every card in the Tavern (the Spell too), then the cost resets to 10 and drops by 1 each turn', () => {
    const { g, p } = setup('locas_clare');
    const h = heroDef('locas_clare')!;
    expect(powerCost(g, p, h)).toBe(10);
    g.round += 3;
    expect(powerCost(g, p, h)).toBe(7);
    p.hand = [];
    const n = p.shop.length;
    expect(p.shop.some((u) => def(u.cardId).spell)).toBe(true);
    expect(useHeroPower(g, p)).toBe(true);
    expect(p.shop).toEqual([]); // every card, the Spell too
    expect(p.hand.length).toBe(n);
    expect(p.hand.some((u) => def(u.cardId).spell)).toBe(true);
    g.round += 1;
    expect(powerCost(g, p, h)).toBe(10);
    g.round += 2;
    expect(powerCost(g, p, h)).toBe(8);
  });

  it('Venice Gorn: a seed sprouts 2 turns later into a unit 1 Tier above your Tavern', () => {
    const { g, p } = setup('venice_gorn');
    p.tier = 2;
    p.hand = [];
    expect(useHeroPower(g, p)).toBe(true);
    heroHooks.startTurn(g, p);
    expect(p.hand.length).toBe(0);
    heroHooks.startTurn(g, p);
    expect(p.hand.length).toBe(1);
    expect(def(p.hand[0].cardId).tier).toBe(3);
  });

  it('Omar Evans: every 4 units sold Discovers a Cloister unit', () => {
    const { g, p } = setup('omar_evans');
    const cl = firstOf((id) => !isTribe(id, 'cloister') && !EFFECTS[id]?.onSell && !EFFECTS[id]?.onSellOther); // any tribe counts
    p.hand = [];
    p.discovers = [];
    p.board = Array.from({ length: 4 }, () => unit(g, cl));
    for (let i = 0; i < 3; i++) sell(g, p, 0);
    expect(p.discovers.length).toBe(0);
    sell(g, p, 0);
    expect(p.discovers.length).toBe(1);
    for (const id of p.discovers[0].options as string[]) expect(isTribe(id, 'cloister')).toBe(true);
    expect(p.heroMem.leaves).toBe(0);
  });

  it('Eve Williams: Doom Bauble loads a Tavern unit and fires it in the next battle with room, then it is gone', () => {
    const { g, p } = setup('eve_williams');
    const shopUnit = unit(g, firstOf((x) => !EFFECTS[x] && def(x).tier === 1), 7, 1);
    p.shop = [shopUnit];
    const gold = p.gold;
    expect(useHeroPower(g, p, shopUnit)).toBe(true);
    expect(p.gold).toBe(gold - 1);
    expect(p.shop.length).toBe(0);
    expect(p.bauble).toEqual([shopUnit]);
    // a full army: it waits
    const plain = firstOf((x) => !EFFECTS[x] && def(x).tier === 1);
    const full = combat(g, p, Array.from({ length: 7 }, () => unit(g, plain, 0, 100)), [unit(g, plain, 0, 50)]);
    full.fireBaubles(full.sides[0]);
    expect(p.bauble?.length).toBe(1);
    // room: summoned, attacks a random enemy at once (ignoring Taunt), and isn't kept
    p.board = [unit(g, plain, 0, 100)];
    const foes = [unit(g, plain, 0, 50), unit(g, plain, 0, 50)];
    foes[0].kw = ['taunt'];
    const hits = new Set<number>();
    for (let k = 0; k < 30; k++) {
      p.bauble = [unit(g, shopUnit.cardId, 7, 1)];
      const c = combat(g, p, p.board, foes.map((f) => ({ ...f, kw: [...f.kw] })));
      c.fireBaubles(c.sides[0]);
      expect(p.bauble.length).toBe(0);
      const enemy = c.sides[1].units;
      enemy.forEach((u, i) => { if (u.hp < 50) hits.add(i); });
      expect(c.sides[0].units.length).toBe(2); // the army's unit plus the fired one
    }
    expect(hits.has(1)).toBe(true); // not only the Taunt
    expect(p.board.length).toBe(1);
  });

  it('Abragail: on turn 4, Discovers two Hero Powers that replace hers', () => {
    const { g, p } = setup('abragail');
    g.round = 3;
    heroHooks.startTurn(g, p);
    expect(p.discovers.length).toBe(0);
    g.round = 4;
    heroHooks.startTurn(g, p);
    expect(p.discovers.length).toBe(2);
    chooseDiscover(g, p, 0);
    chooseDiscover(g, p, 0);
    expect(p.powers).not.toContain('abragail');
    expect(p.powers.length).toBe(2);
    for (const id of p.powers) expect(heroDef(id)).toBeTruthy();
  });

  it("Gelf Lanz: Inspire gets cheaper with each Azure unit bought, and goes back to 3 once used", () => {
    const { g, p } = setup('gelf_lanz', 3);
    const h = heroDef('gelf_lanz')!;
    p.heroMem.azureBought = 2;
    expect(powerCost(g, p, h)).toBe(1);
    p.gold = 10;
    expect(useHeroPower(g, p)).toBe(true);
    expect(p.gold).toBe(9);
    expect(powerCost(g, p, h)).toBe(3);
  });

  it("Abragail and New Power never offer a Hero Power another living player has", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { g, p } = setup('abragail', seed);
      g.players[2].powers = ['clover']; // a power someone gained, not just their hero
      const taken = new Set(g.players.filter((q) => q.alive && q !== p).flatMap((q) => [q.hero!, ...q.powers]));
      g.round = 4;
      heroHooks.startTurn(g, p);
      const offered = p.discovers.flatMap((d) => d.options);
      expect(offered.length).toBe(6);
      for (const id of offered) expect(taken.has(id)).toBe(false);
      p.discovers = [];
      trinketDef('new_power').onGain!(g, p);
      for (const id of p.discovers.flatMap((d) => d.options)) expect(taken.has(id) || id === p.hero).toBe(false);
    }
  });

  it('Bill Milton: buying a Business Demon gives 1 gold next turn (other units give nothing)', () => {
    const { g, p } = setup('bill_milton');
    const demon = firstOf((id) => isTribe(id, 'demons') && !EFFECTS[id]?.target && !EFFECTS[id]?.battlecry && !EFFECTS[id]?.onBuy);
    const other = firstOf((id) => !isTribe(id, 'demons') && !EFFECTS[id]?.target && !EFFECTS[id]?.battlecry && !EFFECTS[id]?.onBuy);
    p.board = [];
    p.hand = [];
    p.gold = 10; p.goldNextTurn = 0;
    p.shop = [unit(g, demon), unit(g, other)];
    buy(g, p, 0);
    expect(p.gold).toBe(10 - buyCost(p));
    expect(p.goldNextTurn).toBe(1);
    buy(g, p, 0);
    expect(p.gold).toBe(10 - 2 * buyCost(p));
    expect(p.goldNextTurn).toBe(1);
    play(g, p, 0, 0);
    expect(p.gold).toBe(10 - 2 * buyCost(p));
    expect(p.goldNextTurn).toBe(1);
  });

  it('Clover: Avenge (4) summons a Dragon, and each one makes future Dragons bigger', () => {
    const { g, p } = setup('clover');
    p.heroMem.brood = 0;
    const c = combat(g, p, Array.from({ length: 5 }, () => unit(g, 'skel')), [unit(g, 'skel')]);
    const s = c.sides[0];
    for (let i = 0; i < 3; i++) heroHooks.onFriendlyDeath(c, s);
    expect(s.units.some((u) => u.cardId === 'dragon')).toBe(false);
    heroHooks.onFriendlyDeath(c, s);
    const d1 = s.units.find((u) => u.cardId === 'dragon')!;
    expect([d1.atk, d1.hp]).toEqual([def('dragon').atk, def('dragon').hp]);
    expect(p.heroMem.brood).toBe(1);
    for (let i = 0; i < 4; i++) heroHooks.onFriendlyDeath(c, s);
    const d2 = s.units.filter((u) => u.cardId === 'dragon')[1];
    expect([d2.atk, d2.hp]).toEqual([def('dragon').atk + 1, def('dragon').hp + 1]);
  });

  it('Trevor L: Avenge (5) gives a random friendly unit Reborn', () => {
    const { g, p } = setup('trevor_l');
    const plain = firstOf((id) => !def(id).keywords.includes('reborn') && !EFFECTS[id]);
    const c = combat(g, p, [unit(g, plain), unit(g, plain)], [unit(g, 'skel')]);
    const s = c.sides[0];
    for (let i = 0; i < 4; i++) heroHooks.onFriendlyDeath(c, s);
    expect(s.units.some((u) => u.kw.includes('reborn'))).toBe(false);
    heroHooks.onFriendlyDeath(c, s);
    expect(s.units.filter((u) => u.kw.includes('reborn')).length).toBe(1);
  });

  it('Mazrael: skips turn 1 and Discovers Tier 2, 4 and 6 units that unlock at those Shop Tiers', () => {
    const g2 = newGame(5, 'You', ALL_TRIBES);
    selectHero(g2, 'mazrael_bettencourt');
    const m = human(g2);
    expect(m.shop.length).toBe(0);
    expect(m.gold).toBe(0);
    expect(m.discovers.map((d) => d.unlockTier)).toEqual([2, 4, 6]);
    for (let i = 0; i < 3; i++) chooseDiscover(g2, m, 0);
    expect(m.hand.map((u) => def(u.cardId).tier)).toEqual([2, 4, 6]);
    expect(play(g2, m, 0, 0)).toEqual({ ok: false, reason: 'Unlocks at Shop Tier 2' });
    m.tier = 2;
    expect(play(g2, m, 0, 0).ok).toBe(true);
    expect(m.board[0].mem.unlockTier).toBeUndefined();
    expect(play(g2, m, 0, 1).ok).toBe(false); // the Tier 4 one still waits
  });

  it('Derby Pocket + Crown of Echoes: an Arrive triggers 3 times (each adds one extra), not 4', () => {
    const { g, p } = setup('derby_pocket');
    p.heroMem.coffee = 99;
    p.arrivesRunThisTurn = 0; // (its first Arrive this turn)
    p.trinkets = ['crown_of_echoes'];
    p.board = [];
    p.hand = [unit(g, 'pickaxe')];
    const before = p.battlecriesThisTurn;
    play(g, p, 0, 0);
    expect(p.battlecriesThisTurn - before).toBe(3);
  });

  it('powers about the start of the game are never offered mid-game (Abragail, New Power, Different Power Time)', async () => {
    const { freshPowers } = await import('../src/engine/heroes');
    for (let seed = 1; seed <= 5; seed++) {
      const g = newGame(seed);
      for (const p of g.players) { p.hero = undefined; p.powers = []; }
      const ids = freshPowers(g).map((h) => h.id);
      for (const id of ['mazrael_bettencourt', 'andromeda_robin', 'robot_boy_hero', 'abragail']) expect(ids).not.toContain(id);
      expect(ids).toContain('oren_bark');
    }
  });
});

describe('Doom Bauble respects Taunt', () => {
  it('a fired unit attacks a Taunt unit when there is one', async () => {
    const { newGame } = await import('../src/engine/game');
    const { makeUnit } = await import('../src/engine/core');
    const { Combat } = await import('../src/engine/combat');
    for (let seed = 1; seed <= 12; seed++) {
      const g = newGame(seed); const p = g.players[0], o = g.players[1];
      p.bauble = [makeUnit(g, 'locas')];
      const taunt = makeUnit(g, 'skel'); taunt.kw = ['taunt']; taunt.hp = 99;
      const others = [0, 1, 2].map(() => { const u = makeUnit(g, 'skel'); u.hp = 99; u.kw = []; return u; });
      const c = new Combat(g, { p, board: [], tier: 1, persistent: true }, { p: o, board: [...others, taunt], tier: 1, persistent: false });
      c.fireBaubles(c.sides[0]);
      const hit = c.sides[1].units.filter((u) => u.hp < 99);
      expect(hit.map((u) => u.kw.includes('taunt'))).toEqual([true]);
    }
  });
});

describe('The Owl Trinket', () => {
  it('summons one Owl once there is room in the battle', async () => {
    const { newGame } = await import('../src/engine/game');
    const { makeUnit } = await import('../src/engine/core');
    const { Combat } = await import('../src/engine/combat');
    const g = newGame(3); const p = g.players[0], o = g.players[1];
    p.trinkets = ['owl_trinket'];
    const c = new Combat(g, { p, board: [makeUnit(g, 'skel')], tier: 1, persistent: true }, { p: o, board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    c.fireBaubles(c.sides[0]); c.fireBaubles(c.sides[0]);
    expect(c.sides[0].units.filter((u) => u.cardId === 'owl').length).toBe(1);
  });
});

describe('Battle Horn', () => {
  it('Discovers an Arrive unit; Avenge (2) triggers a friendly Arrive', async () => {
    const { newGame } = await import('../src/engine/game');
    const { makeUnit } = await import('../src/engine/core');
    const { Combat } = await import('../src/engine/combat');
    const { hasBattlecry } = await import('../src/engine/effects');
    const { trinketDef } = await import('../src/engine/heroes');
    const g = newGame(5); const p = g.players[0], o = g.players[1];
    p.discovers = []; p.tier = 3;
    trinketDef('battle_horn').onGain!(g, p);
    const opts = p.discovers[0].options as string[];
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.every((id) => hasBattlecry(id))).toBe(true);
    p.trinkets = ['battle_horn'];
    const c = new Combat(g, { p, board: [makeUnit(g, 'skel'), makeUnit(g, 'skel'), makeUnit(g, 'dweller')], tier: 1, persistent: true }, { p: o, board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    const hand0 = p.hand.length;
    for (const u of c.sides[0].units.slice(0, 2)) c.damage(u, 99);
    c.resolveDeaths();
    expect(p.hand.length).toBe(hand0 + 1); // Dweller's Arrive: a Crystal Egg
  });
});
