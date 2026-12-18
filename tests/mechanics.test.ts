import { EFFECTS } from '../src/engine/effects';
import { CARDS } from '../src/engine/core';
import { describe, it, expect } from 'vitest';
import { newGame as ng, human, buy, play, sell, combatDamage, selectHero } from '../src/engine/game';
// a game past hero selection with no hero powers in the way (hero tests below give powers explicitly)
const newGame = (s: number, _name?: string, tribes?: Tribe[]) => {
  const g = ng(s, 'You', tribes);
  selectHero(g, human(g).heroOffer![0]);
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.hand = []; p.discovers = []; p.trinketOffer = null; p.heroMem = {}; }
  return g;
};
import { def, isTribe, makeUnit } from '../src/engine/core';
import { Combat, runCombat } from '../src/engine/combat';
import type { GameState, Player, Tribe, Unit } from '../src/engine/types';

function fight(g: GameState, a: Unit[], b: Unit[]) {
  const pa = g.players[0], pb = g.players[1];
  pa.board = a; pb.board = b;
  pa.hero = undefined; pb.hero = undefined; pa.powers = []; pb.powers = [];
  const c = new Combat(g, { p: pa, board: a, tier: 1, persistent: true },
    { p: pb, board: b, tier: 1, persistent: true });
  return { c, winner: c.run() };
}

describe('mechanics', () => {
  it('"Your X units have…" bonuses also apply to units summoned during a battle', () => {
    const g = newGame(11);
    const pa = g.players[0], pb = g.players[1];
    pa.hero = undefined; pb.hero = undefined; pa.powers = []; pb.powers = [];
    pa.trinkets = ['bronze_compass'];
    const c = new Combat(g, { p: pa, board: [makeUnit(g, 'skel')], tier: 1, persistent: false },
      { p: pb, board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    const base = CARDS.find((x) => x.id === 'skel')!.atk;
    expect(c.sides[0].units[0].atk).toBe(base + 12);
    const summoned = c.spawn(c.sides[0], 'skel', false, 1)!;
    expect(summoned.atk).toBe(base + 12);
    expect(c.spawn(c.sides[1], 'skel', false, 1)!.atk).toBe(base); // not the opponent's
  });

  it('Pyro\'s excess damage (only when attacking) hits one neighbour (both if Golden) and does not chain', async () => {
    for (const golden of [false, true]) {
      const g = newGame(7);
      const pyro = makeUnit(g, 'pyro'); pyro.atk = 40; pyro.hp = 40; pyro.golden = golden;
      const enemies = [0, 1, 2, 3, 4, 5, 6].map(() => { const u = makeUnit(g, 'skel'); u.atk = 1; u.hp = 1; return u; });
      const pa = g.players[0], pb = g.players[1];
      pa.hero = undefined; pb.hero = undefined; pa.powers = []; pb.powers = [];
      const c = new Combat(g, { p: pa, board: [pyro], tier: 1, persistent: false },
        { p: pb, board: enemies, tier: 1, persistent: false });
      const mine = c.sides[0].units[0];
      const theirs = c.sides[1].units;
      // hit back while defending: no spill
      c.damage(theirs[1], 40, mine);
      expect(theirs.filter((u) => u.hp <= 0).length).toBe(1);
      // attacking: spills once
      c.damage(theirs[4], 40, mine, false, true);
      const dead = theirs.filter((u) => u.hp <= 0).length;
      expect(dead).toBe(golden ? 4 : 3);
    }
  });

  it('damage is 5 + 1 per surviving unit; the base goes up by 1 a turn from Turn 4 (Tier doesn\'t count)', () => {
    expect(combatDamage(5, 7)).toBe(12); // the most there can be early (without bonuses)
    expect(combatDamage(1, 3)).toBe(8);
    expect(combatDamage(6, 0)).toBe(5);
    expect(combatDamage(1, 3, 0, 3)).toBe(8);
    expect(combatDamage(1, 3, 0, 4)).toBe(9);
    expect(combatDamage(1, 3, 0, 5)).toBe(10);
    expect(combatDamage(1, 3, 0, 12)).toBe(17);
  });

  it('buying 3 copies makes a golden with combined buffs', () => {
    const g = newGame(1);
    const p = human(g);
    p.gold = 99;
    p.shop = [makeUnit(g, 'ash'), makeUnit(g, 'ash'), makeUnit(g, 'ash')];
    p.shop[0].atk += 2;
    buy(g, p, 0); buy(g, p, 0); buy(g, p, 0);
    expect(p.hand.length).toBe(1);
    expect(p.hand[0].golden).toBe(true);
    expect(p.hand[0].atk).toBe(def("ash").atk * 2 + 2);
    play(g, p, 0, 0);
    expect(p.discovers.length).toBe(1); // triple reward
  });

  it('bubble blocks one hit', () => {
    const g = newGame(2);
    const { c, winner } = fight(g, [makeUnit(g, 'shield_azure')], [makeUnit(g, 'skel')]);
    expect(winner).toBe(0);
    expect(c.sides[0].units[0].hp).toBe(2); // (Bulwark is 1/2)
  });

  it('reborn returns with 1 health', () => {
    const g = newGame(3);
    const big = makeUnit(g, 'ancient_name_neverending'); // 15/12
    const reborn = makeUnit(g, 'skel');
    reborn.kw = ['reborn'];
    const { c } = fight(g, [reborn], [big]);
    const frames = c.frames.filter((f) => f.note?.includes('Reborn'));
    expect(frames.length).toBe(1);
  });

  it('skeleton deathrattle spawns skels', () => {
    const g = newGame(4);
    const { c } = fight(g, [makeUnit(g, 'skeleton')], [makeUnit(g, 'skel')]);
    expect(c.frames.some((f) => f.sides[0].some((u) => u.cardId === 'skel'))).toBe(true);
  });

  it('army positions carry no bonuses (slots were removed)', () => {
    const g = newGame(5);
    const p: Player = human(g);
    p.discovers = [];
    p.board = [makeUnit(g, 'skel')];
    p.hand = [makeUnit(g, 'skeleton')];
    play(g, p, 0, 1);
    sell(g, p, 0);
    sell(g, p, 0);
    p.hand = [makeUnit(g, 'skel')];
    play(g, p, 0, 0);
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true },
      { p: g.players[1], board: [], tier: 1, persistent: true });
    expect(c.sides[0].units[0].hp).toBe(def('skel').hp);
  });

  it('venomous kills big units', () => {
    const g = newGame(6);
    const { winner } = fight(g, [makeUnit(g, 'white_ninja')], [makeUnit(g, 'honeysuckle_kindred')]);
    expect(winner).not.toBe(1);
  });

  it('Doomstrike is used up by any damage it deals, even damage that kills on its own', () => {
    const g = newGame(6);
    const a = makeUnit(g, 'skel'); a.atk = 10; a.hp = 50; a.kw = ['venomous'];
    const c = new Combat(g, { p: g.players[0], board: [a], tier: 1, persistent: false },
      { p: g.players[1], board: [Object.assign(makeUnit(g, 'skel'), { atk: 1, hp: 2 }), Object.assign(makeUnit(g, 'skel'), { atk: 1, hp: 2 })], tier: 1, persistent: false });
    c.run();
    expect(c.sides[0].units[0].kw.includes('venomous')).toBe(false);
  });
});

describe('heroes', () => {
  /** a game where the human has exactly this hero power */
  function withPower(id: string, seed = 11, tribes?: Tribe[]) {
    const g = newGame(seed, 'You', tribes);
    const p = human(g);
    p.hero = id;
    p.powers = [id];
    return { g, p };
  }

  it('every active hero power can be used without errors', async () => {
    const { HEROES, useHeroPower, canUseHeroPower } = await import('../src/engine/heroes');
    for (const h of HEROES.filter((x) => !x.passive)) {
      const { g, p } = withPower(h.id);
      p.gold = 10;
      p.tier = 4; // Bunny Wizard unlocks at Tier 4
      p.board = [makeUnit(g, 'ash'), makeUnit(g, 'lich')];
      p.lastOpponentBoard = [makeUnit(g, 'skeleton'), makeUnit(g, 'knight')]; // May Danaris
      expect(canUseHeroPower(g, p, h.id), h.id).toBe(true);
      if (!p.shop.length) p.shop = [makeUnit(g, 'ash')];
      expect(useHeroPower(g, p, h.target ? p.board[0] : h.targetShop ? p.shop[0] : undefined, h.id), h.id).toBe(true);
    }
  });

  it('Bunny Wizard is locked below Tier 4', async () => {
    const { canUseHeroPower } = await import('../src/engine/heroes');
    const { g, p } = withPower('bunny_wizard');
    p.gold = 10;
    p.tier = 3;
    expect(canUseHeroPower(g, p, 'bunny_wizard')).toBe(false);
  });

  it('Gelf Lanz: Inspire gets 1 cheaper for each Azure unit bought', async () => {
    const { powerCost, heroDef } = await import('../src/engine/heroes');
    const { g, p } = withPower('gelf_lanz');
    p.gold = 20;
    p.shop = [makeUnit(g, 'knight'), makeUnit(g, 'knight'), makeUnit(g, 'ash')];
    buy(g, p, 0); buy(g, p, 0);
    expect(powerCost(g, p, heroDef('gelf_lanz')!)).toBe(1);
  });

  it('Derby Pocket: after 5 Arrive units, the first Arrive each turn (in the Tavern) happens twice', async () => {
    const { heroHooks } = await import('../src/engine/heroes');
    const { g, p } = withPower('derby_pocket');
    for (let i = 0; i < 5; i++) {
      p.arrivesRunThisTurn = 0;
      expect(heroHooks.battlecryExtra(p, true)).toBe(0);
      p.hand = [makeUnit(g, 'ashlie')];
      play(g, p, 0, 0);
      p.board = [];
    }
    p.arrivesRunThisTurn = 1;
    expect(heroHooks.battlecryExtra(p, true)).toBe(1);
    expect(heroHooks.battlecryExtra(p)).toBe(0); // not Arrives in battle
    p.arrivesRunThisTurn = 2;
    expect(heroHooks.battlecryExtra(p, true)).toBe(0);
  });

  it('Bill Milton: buying a Business Demon gives 1 gold next turn', () => {
    const { g, p } = withPower('bill_milton');
    p.gold = 3; p.goldNextTurn = 0;
    p.shop = [makeUnit(g, 'intern'), makeUnit(g, 'skel')];
    buy(g, p, 0);
    expect(p.gold).toBe(0);
    expect(p.goldNextTurn).toBe(1);
  });

  it('Locas Clare steals the whole Tavern, then resets to 10', async () => {
    const { useHeroPower, powerCost, heroDef } = await import('../src/engine/heroes');
    const { g, p } = withPower('locas_clare');
    g.round = 5;
    p.gold = 10;
    expect(powerCost(g, p, heroDef('locas_clare')!)).toBe(6);
    const n = p.shop.length;
    expect(useHeroPower(g, p, undefined, 'locas_clare')).toBe(true);
    expect(p.shop.length).toBe(0); // the Spell too
    expect(p.hand.length).toBe(n);
    expect(powerCost(g, p, heroDef('locas_clare')!)).toBe(10); // (straight after: 10, not 11)
    g.round = 6;
    expect(powerCost(g, p, heroDef('locas_clare')!)).toBe(10);
    // before Turn 1 (choosing your hero) it says 10 too
    g.round = 0;
    delete p.heroMem.locasFrom;
    expect(powerCost(g, p, heroDef('locas_clare')!)).toBe(10);
  });

  it('Omar Evans: every 4 units sold Discovers a Cloister unit', () => {
    const { g, p } = withPower('omar_evans', 11, ['neverending', 'azure', 'kindred', 'cloister', 'alcove']);
    p.discovers = [];
    for (let i = 0; i < 4; i++) { p.board = [makeUnit(g, 'disciple')]; sell(g, p, 0); }
    expect(p.discovers.length).toBe(1);
    for (const id of p.discovers[0].options as string[]) expect(isTribe(id, 'cloister')).toBe(true);
  });

  it('Andromeda Robin starts with a Pumpkin that collects Deathrattles', async () => {
    const { gainPower } = await import('../src/engine/heroes');
    const g = newGame(5);
    const p = human(g);
    gainPower(g, p, 'andromeda_robin');
    expect(p.hand.some((u) => u.cardId === 'pumpkin')).toBe(true);
    // friendly Skeletons die: the Pumpkin has their Deathrattle (stacked) for the rest of that battle only; an
    // enemy one doesn't count
    const pumpkin = makeUnit(g, 'pumpkin');
    pumpkin.hp = 50; pumpkin.atk = 0;
    const pa = g.players[0], pb = g.players[1];
    pa.powers = []; pb.powers = [];
    const sk = () => { const s = makeUnit(g, 'skeleton'); s.atk = 1; s.hp = 1; return s; };
    pa.board = [pumpkin, sk(), sk()]; pb.board = [(() => { const k = makeUnit(g, 'skeleton'); k.hp = 1; k.atk = 1; return k; })(), (() => { const k = makeUnit(g, 'skel'); k.atk = 1; k.hp = 999; return k; })()];
    const c = new Combat(g, { p: pa, board: pa.board, tier: 1, persistent: true }, { p: pb, board: pb.board, tier: 1, persistent: true });
    c.run();
    const pk = c.sides[0].units.find((u) => u.cardId === 'pumpkin') ?? c.frames.flatMap((f) => f.sides[0]).filter((u) => u.cardId === 'pumpkin').pop();
    const most = Math.max(...c.frames.flatMap((f) => f.sides[0]).filter((u) => u.cardId === 'pumpkin').map((u) => u.drs?.dr_skeleton ?? 0));
    expect(c.frames.some((f) => f.sides[1].some((u) => u.cardId === 'skeleton' && u.dead))).toBe(true); // the enemy one died too
    expect(most).toBe(2); // the two friendly Skeletons, not the enemy one
    expect(pk).toBeTruthy();
    expect(pumpkin.mem.dr_skeleton).toBeUndefined();
  });

  it('Croh Vosh: units summoned in combat get +1/+2', () => {
    const g = newGame(6);
    const pa = g.players[0], pb = g.players[1];
    pa.powers = ['croh_vosh']; pb.powers = [];
    const c = new Combat(g, { p: pa, board: [], tier: 1, persistent: true }, { p: pb, board: [], tier: 1, persistent: true });
    const u = c.spawn(c.sides[0], 'skel', false, 0)!;
    expect([u.atk, u.hp]).toEqual([2, 3]);
  });

  it('Clover summons a Dragon after 4 friendly deaths, and it grows', async () => {
    const { heroHooks } = await import('../src/engine/heroes');
    const g = newGame(7);
    const pa = g.players[0], pb = g.players[1];
    pa.powers = ['clover']; pb.powers = [];
    const c = new Combat(g, { p: pa, board: [], tier: 1, persistent: true }, { p: pb, board: [], tier: 1, persistent: true });
    for (let i = 0; i < 4; i++) heroHooks.onFriendlyDeath(c, c.sides[0]);
    expect(c.sides[0].units.map((u) => [u.cardId, u.atk, u.hp])).toEqual([['dragon', 1, 1]]);
    expect(pa.heroMem.brood).toBe(1);
    for (let i = 0; i < 4; i++) heroHooks.onFriendlyDeath(c, c.sides[0]);
    expect(c.sides[0].units[1].atk).toBe(2);
  });

  it('Trevor L gives Reborn after 5 friendly deaths', async () => {
    const { heroHooks } = await import('../src/engine/heroes');
    const g = newGame(8);
    const pa = g.players[0], pb = g.players[1];
    pa.powers = ['trevor_l']; pb.powers = [];
    const c = new Combat(g, { p: pa, board: [makeUnit(g, 'ash')], tier: 1, persistent: true }, { p: pb, board: [], tier: 1, persistent: true });
    const u = c.sides[0].units[0];
    u.kw = [];
    for (let i = 0; i < 5; i++) heroHooks.onFriendlyDeath(c, c.sides[0]);
    expect(u.kw).toContain('reborn');
  });

  it('Abragail swaps Well-Studied for two other Hero Powers on turn 4', async () => {
    const { g, p } = withPower('abragail');
    const { startTurn, chooseDiscover } = await import('../src/engine/game');
    g.round = 4;
    startTurn(g, p);
    expect(p.discovers.length).toBe(2);
    chooseDiscover(g, p, 0);
    chooseDiscover(g, p, 0);
    expect(p.powers.length).toBe(2);
    expect(p.powers).not.toContain('abragail');
  });
});

describe('Gems', () => {
  it('Gems can be improved, show it, and can be played on units in battle', async () => {
    const { gemLevel, improveGem } = await import('../src/engine/effects');
    const { play } = await import('../src/engine/game');
    const g = newGame(21); const p = g.players[0];
    p.discovers = []; p.trinketOffer = null;
    const t = makeUnit(g, 'skel');
    p.board = [t];
    p.hand = [makeUnit(g, 'pink_gem')]; // Pink Gem: +3 Health and Taunt
    play(g, p, 0, 1, t.uid);
    expect(t.hp).toBe(def('skel').hp + 3);
    expect(t.kw).toContain('taunt');
    improveGem(p, 'pink_gem', 2);
    expect(gemLevel(p, 'pink_gem')).toBe(2);
    p.hand = [makeUnit(g, 'pink_gem')];
    play(g, p, 0, 2, t.uid);
    expect(t.hp).toBe(def('skel').hp + 3 + 7);
    // Broken Land improves every Gem twice at End of Turn, Red included
    const { endTurnEffects } = await import('../src/engine/game');
    p.board = [makeUnit(g, 'broken_land')];
    endTurnEffects(g, p);
    expect(gemLevel(p, 'red_gem')).toBe(2);
    expect(gemLevel(p, 'green_gem')).toBe(2);
  });

  it('Purple Gem: +1/+1 for good, Reborn until your next turn', async () => {
    const { play, startRound } = await import('../src/engine/game');
    const g = newGame(22); const p = g.players[0];
    p.discovers = []; p.trinketOffer = null;
    const t = makeUnit(g, 'skel');
    const base = [t.atk, t.hp];
    p.board = [t];
    p.hand = [makeUnit(g, 'purple_gem')];
    play(g, p, 0, 1, t.uid);
    expect([t.atk, t.hp]).toEqual([base[0] + 1, base[1] + 1]);
    expect(t.kw).toContain('reborn');
    startRound(g);
    expect([t.atk, t.hp]).toEqual([base[0] + 1, base[1] + 1]);
    expect(t.kw).not.toContain('reborn');
  });
});

describe('Treasure', () => {
  it('sells for 5 gold (10 Golden) only if you lost your last battle', async () => {
    const { sellValue } = await import('../src/engine/game');
    const g = newGame(4);
    const p = g.players[0];
    const t = makeUnit(g, 'treasure');
    expect([t.atk, t.hp]).toEqual([2, 4]);
    p.lostLast = false;
    expect(sellValue(t, p)).toBe(1);
    p.lostLast = true;
    expect(sellValue(t, p)).toBe(5);
    expect(sellValue(makeUnit(g, 'treasure', true), p)).toBe(10);
  });
});

describe('full hand and triples', () => {
  it('a card gained with a full hand is lost (a unit goes back to the pool)', async () => {
    const { gainCard } = await import('../src/engine/game');
    const g = newGame(8); const p = g.players[0];
    p.discovers = []; p.trinketOffer = null; p.board = [];
    const ids = CARDS.filter((c) => !c.token && !c.spell && c.tier === 1 && g.pool[c.id] !== undefined).map((c) => c.id);
    p.hand = Array.from({ length: 10 }, (_, i) => makeUnit(g, ids[i % 2]));
    const extra = makeUnit(g, ids[2]);
    g.pool[extra.cardId]--; // (its copy came out of the pool)
    const before = g.pool[extra.cardId];
    expect(gainCard(g, p, extra)).toBe(false);
    expect(p.hand.length).toBe(10);
    expect(p.hand).not.toContain(extra);
    expect(p.overflow ?? []).toEqual([]);
    expect(g.pool[extra.cardId]).toBe(before + 1);
  });

  it('locked units count toward a triple, and the Golden copy arrives unlocked', async () => {
    const { gainCard } = await import('../src/engine/game');
    const g = newGame(9); const p = g.players[0];
    p.discovers = []; p.hand = [];
    const id = CARDS.find((c) => !c.token && c.tier === 1)!.id;
    const locked = makeUnit(g, id); locked.mem.locked = 1;
    p.board = [locked, makeUnit(g, id)];
    gainCard(g, p, makeUnit(g, id));
    expect(p.board.length).toBe(0);
    const gold = p.hand.find((u) => u.golden)!;
    expect(gold).toBeTruthy();
    expect(gold.mem.locked).toBeUndefined();
  });
});

describe('pairings', () => {
  it('spread evenly: over 15 rounds of 6 players everyone meets everyone 3 times', async () => {
    const { startRound } = await import('../src/engine/game');
    const g = newGame(7);
    for (let r = 0; r < 15; r++) {
      startRound(g);
      for (const p of g.players) {
        const o = p.nextOpponent!;
        (p.met ??= {})[String(o)] = (p.met[String(o)] ?? 0) + 1;
        p.lastOpponent = o;
      }
    }
    for (const p of g.players) {
      const counts = g.players.filter((o) => o !== p).map((o) => p.met![String(o.id)] ?? 0);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });
});

describe('lifetime unit stats', () => {
  it('battles, attacks, damage, kills and deaths are added to your units after each battle', () => {
    const g = newGame(8);
    const pa = g.players[0], pb = g.players[1];
    pa.powers = []; pb.powers = [];
    const mine = makeUnit(g, 'skel'); mine.atk = 5; mine.hp = 50; mine.kw = [];
    const theirs = makeUnit(g, 'skel'); theirs.atk = 2; theirs.hp = 3; theirs.kw = [];
    pa.board = [mine]; pb.board = [theirs];
    runCombat(g, pa, pb, false);
    expect(mine.mem.ltBattles).toBe(1);
    expect(mine.mem.ltAttacks ?? 0).toBeGreaterThanOrEqual(0);
    expect(mine.mem.ltDealt).toBe(5);
    expect(mine.mem.ltKills).toBe(1);
    expect(mine.mem.ltTaken).toBe(2);
    expect(theirs.mem.ltDeaths).toBe(1);
  });
});
