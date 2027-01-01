import { describe, it, expect } from 'vitest';
import { newGame, play, buy, reroll, activate, castSpell } from '../src/engine/game';
import { makeUnit, def } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { EFFECTS, eggGives } from '../src/engine/effects';
import type { GameState, Player } from '../src/engine/types';

function setup(seed = 3) {
  const g = newGame(seed, 'You', ['dragons', 'azure', 'kindred', 'cloister', 'alcove']);
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.quests = []; }
  const p = g.players[0];
  p.tier = 5; p.gold = 50; p.board = []; p.hand = []; p.shop = [];
  return { g, p, o: g.players[1] };
}
const fight = (g: GameState, p: Player, o: Player, mine = p.board, theirs = o.board) =>
  new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });

describe('Dragons', () => {
  it('Crystal Eggs: +1/+1 plus this game\'s extras; Dweller, Distributor, Miniboss', () => {
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'dweller'), makeUnit(g, 'distributor', true)];
    play(g, p, 0, 0);
    expect(p.hand.filter((u) => u.cardId === 'crystal_egg').length).toBe(1);
    play(g, p, 0, 1);
    expect(p.hand.filter((u) => u.cardId === 'crystal_egg').length).toBe(7);
    p.hand = [makeUnit(g, 'miniboss')];
    play(g, p, 0, 0);
    expect(eggGives(p)).toEqual([3, 1]);
    const t = p.board[1];
    const [a, h] = [t.atk, t.hp];
    p.hand = [makeUnit(g, 'crystal_egg')];
    castSpell(g, p, 0, t.uid);
    expect([t.atk, t.hp]).toEqual([a + 3, h + 1]);
  });

  it('Big Pepper (wyvern) summons a Little Pepper; Resilient halves damage', () => {
    const { g, p, o } = setup();
    p.hand = [makeUnit(g, 'wyvern')];
    play(g, p, 0, 0);
    expect(p.board.map((u) => u.cardId)).toEqual(['wyvern', 'pepper']);
    const dog = makeUnit(g, 'pit_dog');
    const c = fight(g, p, o, [dog], [makeUnit(g, 'skel')]);
    const cu = c.sides[0].units[0];
    c.damage(cu, 3);
    expect(cu.hp).toBe(def('pit_dog').hp - 1);
    c.damage(cu, 1);
    expect(cu.hp).toBe(def('pit_dog').hp - 1);
  });

  it('Planner: 8 Spells on it finish the Mission (once)', () => {
    const { g, p } = setup();
    const pl = makeUnit(g, 'planner');
    p.board = [pl];
    for (let i = 0; i < 9; i++) { p.hand = [makeUnit(g, 'crystal_egg')]; castSpell(g, p, 0, pl.uid); }
    expect(pl.mem.mDone).toBe(1);
    expect(eggGives(p)).toEqual([3, 4]);
  });

  it('Platinum makes the Shop cheaper this turn', () => {
    const { g, p } = setup();
    const pt = makeUnit(g, 'platinum');
    p.board = [pt];
    p.gold = 20;
    for (let i = 0; i < 4; i++) reroll(g, p);
    activate(g, p, 0);
    expect(p.shopDiscount).toBe(1);
    const gold = p.gold;
    const i = p.shop.findIndex((u) => !def(u.cardId).spell);
    buy(g, p, i);
    expect(gold - p.gold).toBe(2);
  });

  it('Ghostmage\'s Deathrattle makes a Sword in hand give more', () => {
    const { g, p, o } = setup();
    const gm = makeUnit(g, 'ghostmage');
    const c = fight(g, p, o, [gm], [makeUnit(g, 'skel')]);
    const cu = c.sides[0].units[0];
    cu.hp = 0;
    c.sides[0].units.splice(0, 1);
    EFFECTS.ghostmage.deathrattle!(c.ctx(cu, 0));
    expect(p.spellAtk).toBe(1);
    const t = makeUnit(g, 'skel');
    p.board = [t];
    p.hand = [makeUnit(g, 'sword')];
    castSpell(g, p, 0, t.uid);
    expect(t.atk).toBe(def('skel').atk + 5);
  });
});

describe('Golden units from a defeated army', () => {
  it('still give the Golden reward when played', async () => {
    const { discoverFromDefeated } = await import('../src/engine/game');
    const { g, p, o } = setup();
    const gold = makeUnit(g, 'skel', true);
    p.board = [gold];
    o.hand = []; o.board = []; o.discovers = [];
    discoverFromDefeated(g, o, p);
    const u = o.hand.find((x) => x.golden)!;
    expect(u.mem.tripleReward).toBe(1);
  });
});

describe('Egg Full of Eggs', () => {
  it('gives 3 Crystal Eggs; after 2 turns in hand, 6', async () => {
    const { startTurn } = await import('../src/engine/game');
    const { g, p } = setup();
    p.gold = 10;
    p.hand = [makeUnit(g, 'egg_of_eggs')];
    expect(castSpell(g, p, 0).ok).toBe(true);
    expect(p.hand.map((u) => u.cardId)).toEqual(['crystal_egg', 'crystal_egg', 'crystal_egg']);
    p.hand = [makeUnit(g, 'egg_of_eggs')];
    startTurn(g, p);
    startTurn(g, p);
    expect(p.hand.map((u) => u.cardId)).toEqual(['egg_of_eggs']);
    p.gold = 10;
    expect(castSpell(g, p, 0).ok).toBe(true);
    expect(p.hand.filter((u) => u.cardId === 'crystal_egg').length).toBe(6);
  });
});

describe('Incubator', () => {
  it('turns a Crystal Egg in hand into 3 at the end of the turn (Golden: 2 Eggs each do); no Egg, nothing', async () => {
    const { endTurnEffects } = await import('../src/engine/game');
    const eggs = (golden: boolean, n: number) => {
      const { g, p } = setup();
      p.board = [makeUnit(g, 'incubator', golden)];
      p.hand = [makeUnit(g, 'skel'), ...Array.from({ length: n }, () => makeUnit(g, 'crystal_egg'))];
      endTurnEffects(g, p);
      expect(p.hand[0].cardId).toBe('skel');
      return p.hand.length - 1;
    };
    expect([0, 1, 2].map((n) => eggs(false, n))).toEqual([0, 3, 4]);
    expect([0, 1, 2].map((n) => eggs(true, n))).toEqual([0, 3, 6]);
  });
});

describe('Monsters', () => {
  const fightM = (g: GameState, p: Player, o: Player, mine: any[], theirs: any[]) =>
    new Combat(g, { p, board: mine, tier: 5, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
  it('Beetle bonuses apply to every Beetle; Yip Kite / Chalk Digger', () => {
    const { g, p, o } = setup();
    p.hand = [makeUnit(g, 'yip_kite')];
    play(g, p, 0, 0);
    expect([p.beetleAtk, p.beetleHp]).toEqual([2, 1]);
    const c = fightM(g, p, o, [makeUnit(g, 'chalk_digger')], [makeUnit(g, 'skel')]);
    const cu = c.sides[0].units[0];
    c.damage(cu, 99);
    c.resolveDeaths();
    const b = c.sides[0].units.find((u) => u.cardId === 'beetle')!;
    expect([b.atk, b.hp]).toEqual([4, 3]);
  });
  it("White Worm's Mission: 40 damage dealt, 3 White Gems (Golden: 6), once", async () => {
    const { runCombat } = await import('../src/engine/combat');
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const w = makeUnit(g, 'white_worm', golden); w.atk = 30; w.hp = 500;
      const foe = () => { const x = makeUnit(g, 'skel'); x.atk = 0; x.hp = 30; return x; };
      p.board = [w]; p.hand = [];
      const gems = () => p.hand.filter((x) => x.cardId === 'white_gem').length;
      o.board = [foe()]; runCombat(g, p, o, false);
      expect([gems(), w.mem.mission]).toEqual([0, 30]);
      o.board = [foe()]; runCombat(g, p, o, false);
      expect(gems()).toBe(golden ? 6 : 3);
      o.board = [foe(), foe()]; runCombat(g, p, o, false);
      expect(gems()).toBe(golden ? 6 : 3);
    }
  });
  it('Rust Angel: its Bubble takes 3 hits', () => {
    const { g, p, o } = setup();
    const c = fightM(g, p, o, [makeUnit(g, 'rust_angel')], [makeUnit(g, 'skel')]);
    const cu = c.sides[0].units[0], hp = cu.hp;
    c.damage(cu, 5); c.damage(cu, 5);
    expect(cu.kw.includes('divineShield')).toBe(true);
    expect(cu.hp).toBe(hp);
    c.damage(cu, 5);
    expect(cu.kw.includes('divineShield')).toBe(false);
    c.damage(cu, 5);
    expect(cu.hp).toBe(hp - 5);
  });
  it('Rust Angel: a new Bubble takes all its hits again: back from Reborn (wherever the old one was at), or given back in battle', () => {
    for (const golden of [false, true]) for (const before of ['popped', 'one hit', 'given back']) {
      const { g, p, o } = setup();
      const a = makeUnit(g, 'rust_angel', golden); a.kw.push('reborn');
      const c = fightM(g, p, o, [a], [makeUnit(g, 'skel')]);
      const need = golden ? 6 : 3;
      let cu = c.sides[0].units[0];
      for (let i = 0; i < (before === 'one hit' ? 1 : need); i++) c.damage(cu, 5);
      if (before === 'given back') cu.kw.push('divineShield');
      else { c.kill(cu); c.resolveDeaths(); cu = c.sides[0].units[0]; expect(cu.hp).toBe(1); }
      const hp = cu.hp;
      for (let i = 1; i < need; i++) c.damage(cu, 1);
      expect(cu.kw.includes('divineShield')).toBe(true);
      c.damage(cu, 1);
      expect([cu.kw.includes('divineShield'), cu.hp]).toEqual([false, hp]);
    }
  });
  it('T-Rex grows per Monster summoned; Beetle Basket summons in the next battle only, when there is room', async () => {
    const { ownerBonus } = await import('../src/engine/core');
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'spider')];
    play(g, p, 0, 0);
    expect(ownerBonus(p, makeUnit(g, 't_rex')).atk).toBe(4);
    p.board = Array.from({ length: 6 }, () => makeUnit(g, 'skel'));
    p.hand = [makeUnit(g, 'beetle_basket')];
    castSpell(g, p, 0);
    // nothing in the Shop: the Beetles wait for the next battle
    expect(p.board.filter((u) => u.cardId === 'beetle').length).toBe(0);
    expect(p.beetleBasket).toBe(2);
    const o = g.players[1]; o.board = [makeUnit(g, 'skel')];
    const c = fight(g, p, o);
    expect(p.beetleBasket).toBe(0); // used up by this battle
    const me = c.sides[0];
    c.fireBaubles(me);
    const beetles = () => me.units.filter((u) => u.cardId === 'beetle' && u.hp > 0);
    expect(beetles().length).toBe(1); // one free spot
    expect(beetles()[0].kw).toContain('taunt');
    c.damage(me.units[0], 99); c.resolveDeaths();
    c.fireBaubles(me);
    expect(beetles().length).toBe(2); // room again: the second one
    // the next battle has none
    const c2 = fight(g, p, o);
    c2.fireBaubles(c2.sides[0]);
    expect(c2.sides[0].units.some((u) => u.cardId === 'beetle')).toBe(false);
  });
});

describe('Bristleback and Beetle Band', () => {
  for (const id of ['bristleback', 'quill']) it(`${id}: every 2 friendly deaths, 2 Crystal Eggs on each Dragon`, () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [makeUnit(g, 'skel'), makeUnit(g, 'skel'), makeUnit(g, id), makeUnit(g, 'pit_dog')], [makeUnit(g, 'skel')]);
    const dog = c.sides[0].units[3]; const [a, h] = [dog.atk, dog.hp];
    for (const u of c.sides[0].units.slice(0, 2)) c.damage(u, 99);
    c.resolveDeaths();
    expect([dog.atk - a, dog.hp - h]).toEqual([2, 2]);
  });
  it('Beetle Band: every 5 friendly deaths, a Beetle', () => {
    const { g, p, o } = setup();
    p.trinkets = ['beetle_band'];
    const c = fight(g, p, o, Array.from({ length: 6 }, () => makeUnit(g, 'skel')), [makeUnit(g, 'skel')]);
    for (const u of c.sides[0].units.slice(0, 5)) c.damage(u, 99);
    c.resolveDeaths();
    expect(c.sides[0].units.filter((u) => u.cardId === 'beetle' && u.hp > 0).length).toBe(1);
  });
});

describe('Crystal Mage', () => {
  it('Deathrattle gets a random Shop Spell that costs 2 or more (in the Shop and in combat)', async () => {
    const { newGame } = await import('../src/engine/game');
    const { makeUnit, SPELLS, def } = await import('../src/engine/core');
    const { triggerDeathrattleInShop } = await import('../src/engine/combat');
    const g = newGame(7); const p = g.players[0];
    p.hand = []; const u = makeUnit(g, 'crystal_mage'); p.board = [u];
    triggerDeathrattleInShop(g, p, u);
    expect(p.hand.length).toBe(1);
    const d = def(p.hand[0].cardId);
    expect(d.spell).toBe(true);
    expect(d.cost ?? 0).toBeGreaterThanOrEqual(2);
    expect(SPELLS.some((s) => s.id === d.id)).toBe(true);
  });
});

describe('Crystal Mage in combat', () => {
  it('dying in a battle puts a 2+ cost Spell in your hand', () => {
    const { g, p, o } = setup();
    const cm = makeUnit(g, 'crystal_mage'); cm.atk = 1; cm.hp = 1;
    p.board = [cm];
    const big = makeUnit(g, 'crystal_mage'); big.atk = 50; big.hp = 50; big.kw = [];
    o.board = [big];
    fight(g, p, o).run();
    const spells = p.hand.filter((h) => def(h.cardId).spell);
    expect(spells.length).toBeGreaterThanOrEqual(1);
    expect(def(spells[0].cardId).cost ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe('"Get a random ..." stays at or below your Tier', () => {
  it('Headhunter, Pal Finder, Robot Boy and Crystal Mage never give a card above your Tier', async () => {
    const { triggerDeathrattleInShop } = await import('../src/engine/combat');
    let got = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = newGame(seed); g.tribes = ['dragons', 'kindred', 'monsters', 'azure', 'demons'];
      const p = g.players[0]; p.tier = 2; p.hand = [];
      EFFECTS.headhunter.rallyShop!({ g, p, self: makeUnit(g, 'headhunter'), m: 1, board: p.board } as never);
      EFFECTS.robot_boy.endTurn!({ g, p, self: makeUnit(g, 'robot_boy'), m: 1, board: p.board } as never);
      for (const id of ['honeysuckle_kindred', 'crystal_mage']) { const u = makeUnit(g, id); p.board = [u]; triggerDeathrattleInShop(g, p, u); }
      for (const h of p.hand) expect(def(h.cardId).tier, h.cardId).toBeLessThanOrEqual(2);
      got += p.hand.length;
    }
    expect(got).toBeGreaterThan(80); // (they did give cards)
  });
});

describe('Bonker', () => {
  it('Rally: its Crystal Eggs land on your other units at once, not on itself (one step of the battle)', () => {
    const { g, p, o } = setup();
    const b = makeUnit(g, 'bonker'); b.atk = 1; b.hp = 99;
    const mates = [makeUnit(g, 'skel'), makeUnit(g, 'skel'), makeUnit(g, 'skel')];
    for (const m of mates) { m.atk = 0; m.hp = 50; }
    const c = fight(g, p, o, [b, ...mates], [Object.assign(makeUnit(g, 'skel'), { atk: 0, hp: 999, kw: [] })]);
    const before = c.frames.length;
    c.attackNow(c.sides[0].units[0]);
    const eggFrames = c.frames.slice(before).filter((f) => (f.fx ?? []).some((x: { k: string }) => x.k === 'gem'));
    expect(eggFrames).toHaveLength(1);
    expect(eggFrames[0].fx!.filter((x: { k: string }) => x.k === 'gem')).toHaveLength(3);
  });
  it('all at once even with units that react to Eggs (Growl, Corn Snail): the reactions come after', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const mk = (id: string, gold = false) => { const u = makeUnit(g, id, gold); u.atk = 1; u.hp = 99; return u; };
      const army = [mk('growl'), mk('corn_snail'), mk('bonker', golden), mk('skel'), mk('skel'), mk('skel')];
      const c = fight(g, p, o, army, [Object.assign(makeUnit(g, 'skel'), { atk: 0, hp: 9999, kw: [] })]);
      const before = c.frames.length;
      const n = golden ? 2 : 1;
      const us = c.sides[0].units;
      EFFECTS.bonker.rally!(c.ctx(us[2]), c.sides[1].units[0]);
      const frames = c.frames.slice(before);
      expect(frames[0].note).toMatch(/^Bonker/);
      expect(frames[0].fx!.filter((x) => x.k === 'gem')).toHaveLength(5 * n);
      // the first step: each unit has its Eggs and nothing else yet
      expect(frames[0].sides[0].map((u) => u.atk)).toEqual([1, 1, 0, 1, 1, 1].map((x) => 1 + x * n));
      const notes = frames.map((f) => f.note!);
      expect(notes.filter((x) => x.startsWith('Bonker'))).toHaveLength(1);
      expect(notes.some((x) => x.startsWith('Growl'))).toBe(true);
      expect(notes.some((x) => x.startsWith('Corn Snail: Mission done'))).toBe(true);
    }
  });
});

describe('Sorrow Cave', () => {
  it('every 5 cards played (units and Spells, not itself) gives all your units +2/+2; Golden +4/+4', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.hand = [makeUnit(g, 'courier', golden)];
      play(g, p, 0, 0);
      const cave = p.board[0], stats = () => [cave.atk, cave.hp];
      const start = stats();
      const other = makeUnit(g, 'skel'); p.board.push(other); // (any faction)
      const o0 = other.hp;
      p.hand = [makeUnit(g, 'skel'), makeUnit(g, 'skel'), ...Array.from({ length: 3 }, () => makeUnit(g, 'crystal_egg'))];
      const target = makeUnit(g, 'skel'); p.board.push(target);
      play(g, p, 0, 0); play(g, p, 0, 0);
      castSpell(g, p, 0, target.uid); castSpell(g, p, 0, target.uid);
      expect(stats()).toEqual(start); // four so far
      castSpell(g, p, 0, target.uid);
      const n = golden ? 4 : 2;
      expect(stats()).toEqual([start[0] + n, start[1] + n]);
      expect(other.hp).toBe(o0 + n);
    }
  });
});
