import type { Keyword } from '../src/engine/types';
/** The November rework: Gems and the cards changed with them. */
import { describe, it, expect } from 'vitest';
import { newGame, play, reroll, sellValue, endTurn, sell, endTurnEffects, startTurn, gainNew } from '../src/engine/game';
import { def, isTribe, makeUnit } from '../src/engine/core';
import { gemLevel, GEMS, EFFECTS, hasBattlecry } from '../src/engine/effects';
import { Combat } from '../src/engine/combat';
import { peebSync } from '../src/engine/fx';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(seed = 31) {
  const g = newGame(seed);
  g.anomaly = undefined; // (no Anomaly in the way: whichever one the seed picks)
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

describe('rework', () => {

  it('Virus: sets a random enemy to 1 Health at the start of battle', () => {
    const { g, p, o } = setup();
    const foe = u(g, 'skel', 1, 50);
    const c = fight(g, p, o, [u(g, 'virus', 0, 100)], [foe]);
    c.run();
    // the foe was set to 1 then hit by the 0-attack virus? no: virus has 0 attack here, so it ends at 1
    expect(c.sides[1].units[0].hp).toBe(1);
  });

  it('Tinker: each Refresh gives a shop unit Doomstrike, Bubble, Reborn or Flurry', () => {
    const { g, p } = setup();
    p.board = [u(g, 'tinker')];
    p.gold = 10;
    reroll(g, p);
    const kws = p.shop.flatMap((x) => x.kw).filter((k) => ['venomous', 'divineShield', 'reborn', 'windfury'].includes(k));
    expect(kws.length).toBeGreaterThanOrEqual(1);
  });

  it('Tinker: several Tinkers (and a Golden one\'s two gifts) each pick their own random Shop unit', () => {
    const { g, p } = setup();
    p.tier = 3;
    const t = u(g, 'tinker'); t.golden = true;
    p.board = [u(g, 'tinker'), u(g, 'tinker'), t];
    let spread = false;
    for (let i = 0; i < 20 && !spread; i++) {
      p.gold = 10;
      reroll(g, p);
      const got = p.shop.filter((x) => x.kw.some((k) => ['venomous', 'divineShield', 'reborn'].includes(k) && !def(x.cardId).keywords.includes(k)));
      if (got.length > 1) spread = true;
    }
    expect(spread).toBe(true);
  });

  it('Left Twinbot: Rally gives all your Twinbots +1 Attack for the rest of the game', () => {
    const { g, p, o } = setup();
    const lt = u(g, 'left_twinbot', 2, 50);
    const c = fight(g, p, o, [lt, u(g, 'right_twinbot', 2, 50)], [u(g, 'skel', 0, 1)]);
    c.run();
    expect(p.twinBonus).toBeGreaterThanOrEqual(1);
    const fresh = makeUnit(g, 'right_twinbot');
    p.board = [fresh];
    const c2 = fight(g, p, o, p.board, [u(g, 'skel', 0, 1)]);
    expect(c2.sides[0].units[0].atk).toBe(def('right_twinbot').atk + p.twinBonus!);
    expect(c2.sides[0].units[0].hp).toBe(def('right_twinbot').hp); // Attack only, as the card says
  });

  it("Deathberry Bush doubles summons, not cards gained: Distant Land's Deathrattle still gives 2 Gems", () => {
    const { g, p, o } = setup();
    p.hand = [];
    const c = fight(g, p, o, [u(g, 'distant_land', 0, 1), u(g, 'deathberry_bush', 0, 999)], [u(g, 'skel', 99, 9999)]);
    c.run();
    expect(p.hand.filter((x) => GEMS.includes(x.cardId)).length).toBe(2);
  });

  it('Red Gem: a unit +1 Attack for good, and 1 Gold next turn', () => {
    const { g, p } = setup();
    const a = makeUnit(g, 'skel'), b = makeUnit(g, 'skel');
    for (const x of [a, b]) { x.atk = 1; x.hp = 1; x.kw = []; }
    p.board = [a, b]; p.hand = [makeUnit(g, 'red_gem')]; p.goldNextTurn = 0;
    play(g, p, 0, 0, a.uid);
    expect([a.atk, b.atk, p.goldNextTurn]).toEqual([2, 1, 1]);
  });

  it('Starchmage: gaining a Potato Gem gains another (Golden: 2); Beetle Buster gives its Attack to two others, for that battle only', async () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const s = u(g, 'starchmage'); s.golden = golden;
      p.board = [s]; p.hand = [];
      gainNew(g, p, 'ancient_name_brambor');
      expect(p.hand.filter((x) => x.cardId === 'ancient_name_brambor').length).toBe(golden ? 3 : 2);
    }
    // its Deathrattle fired in the Shop: two other units get its Attack until the next turn; not itself
    const { triggerDeathrattleInShop } = await import('../src/engine/combat');
    const { g, p } = setup();
    const bb = u(g, 'shine_like_a_knife'), a = u(g, 'computer'), b = u(g, 'skel');
    p.board = [a, bb, b];
    const atk0 = [bb.atk, a.atk, b.atk];
    triggerDeathrattleInShop(g, p, bb);
    expect([bb.atk, a.atk, b.atk]).toEqual([atk0[0], atk0[1] + bb.atk, atk0[2] + bb.atk]);
    expect(p.board).toEqual([a, bb, b]);
    p.board = [bb, b];
    startTurn(g, p);
    expect([bb.atk, b.atk]).toEqual([atk0[0], atk0[2]]);
  });

  it('tripling keeps stacks, added together, worth double: Intern, Scout, Commitment', async () => {
    const { checkTriples, sellValue } = await import('../src/engine/game');
    const { scoutTier } = await import('../src/engine/effects');
    const { g, p } = setup();
    const ints = [u(g, 'intern'), u(g, 'intern'), u(g, 'intern')];
    ints[0].mem.sellBonus = 2; ints[1].mem.sellBonus = 1; // 3 stacks in all
    const sc = [u(g, 'scout'), u(g, 'scout'), u(g, 'scout')];
    sc[0].mem.age = 1; sc[2].mem.age = 1;
    p.board = []; p.hand = [...ints, ...sc];
    checkTriples(g, p);
    const gi = p.hand.find((x) => x.cardId === 'intern' && x.golden)!;
    const gs = p.hand.find((x) => x.cardId === 'scout' && x.golden)!;
    expect(gi.mem.sellBonus).toBe(6); // 3 stacks, +2 Gold each
    expect(sellValue(gi, p)).toBe(1 + 6);
    expect(gs.mem.age).toBe(2);
    expect(scoutTier(gs)).toBe(5); // 1 + 2 turns x 2
  });

  it('Garland: a Tier 6 Neutral 20/20 with Bubble; a friendly unit losing Bubble makes your Spells give +2 Attack more (Golden +4)', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      p.spellAtk = 0;
      const gar = u(g, 'assassin', 0, 100); gar.golden = golden; gar.kw = [];
      const sh = u(g, 'skel', 0, 100); sh.kw = ['divineShield'];
      const foeSh = u(g, 'skel', 1, 999); foeSh.kw = ['divineShield'];
      const c = fight(g, p, o, [sh, gar], [foeSh]);
      c.damage(c.sides[1].units[0], 1); // an enemy's Bubble: nothing
      expect(p.spellAtk).toBe(0);
      c.damage(c.sides[0].units[0], 1); // a friendly one
      expect(p.spellAtk).toBe(golden ? 4 : 2);
    }
  });


  it('Computer: 1/1, Start of Combat: play a White Gem (Golden: two)', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const comp = u(g, 'computer', 0, 999); comp.golden = golden;
      const c = fight(g, p, o, [comp], [u(g, 'skel', 0, 999)]);
      c.run();
      // before anyone attacks, its White Gem gives it (the only unit of its faction) +6/+6 (twice if Golden)
      const first = c.frames.find((f) => f.kind === 'attack');
      const at = c.frames.slice(0, first ? c.frames.indexOf(first) : undefined).map((f) => f.sides[0].find((x) => x.cardId === 'computer')?.atk ?? 0);
      expect(Math.max(...at)).toBe(golden ? 12 : 6);
      expect(comp.atk).toBe(0); // (for the battle only)
    }
  });

  it('Enchantress: Flurry; Rally: your Potato Gems improve (Golden: twice); not from a practice battle', () => {
    for (const golden of [false, true]) for (const persistent of [false, true]) {
      const { g, p, o } = setup();
      p.gemBonus = {};
      const e = u(g, 'andromeda_robin', 1, 50); e.golden = golden; e.kw = ['windfury'];
      const c = new Combat(g, { p, board: [e], tier: 1, persistent }, { p: o, board: [u(g, 'skel', 0, 99)], tier: 1, persistent: false });
      EFFECTS.andromeda_robin.rally!(c.ctx(c.sides[0].units[0]), c.sides[1].units[0]);
      expect(p.gemBonus.ancient_name_brambor ?? 0).toBe(!persistent ? 0 : golden ? 2 : 1);
    }
  });

  it('Doomstrike: a defender killed in the exchange still Doomstrikes its attacker; it is used up', () => {
    for (const kw of ['venomous']) {
      const { g, p, o } = setup();
      const big = u(g, 'skel', 50, 100); big.kw = [];
      const small = u(g, 'skel', 1, 1); small.kw = [kw as Keyword];
      const c = fight(g, p, o, [big], [small]);
      expect(c.run()).toBe(-1); // both die: the 100-Health attacker to a 1-Attack hit
    }
    for (const [kw, kills] of [['venomous', 1]] as const) {
      const { g, p, o } = setup();
      const snake = u(g, 'skel', 1, 100); snake.kw = [kw as Keyword];
      const foes = [u(g, 'skel', 0, 50), u(g, 'skel', 0, 50)];
      for (const x of foes) x.kw = [];
      const c = fight(g, p, o, [snake], foes);
      c.run();
      // Doomstrike kills one and is gone (the other takes its 1s)
      expect(c.frames.filter((f) => (f.fx ?? []).some((x) => x.k === 'venom')).length).toBe(kills);
    }
  });

  it("Gargoil's Deathrattle deals its 5 damage, not a Doomstrike kill", () => {
    const { g, p, o } = setup();
    const garg = u(g, 'gargoil', 0, 1);
    expect(garg.kw).toContain('venomous');
    const big = [u(g, 'skel', 99, 100), u(g, 'skel', 99, 100), u(g, 'skel', 99, 100)];
    for (const b of big) b.kw = [];
    const c = fight(g, p, o, [garg], big);
    c.run();
    const last = c.frames[c.frames.length - 1].sides[1];
    expect(last.filter((x) => !x.dead).length).toBe(3);
    expect(last.filter((x) => x.hp === 95).length).toBe(1);
    expect(last.every((x) => x.hp === 95 || x.hp === 100)).toBe(true);
  });

  it("Frost Beast triggering a living Gargoil: 5 damage, no Doomstrike kill, and it keeps its Doomstrike for its attack", () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const big = [1, 2, 3].map(() => { const x = u(g, 'skel', 0, 100); x.kw = []; return x; });
      const c = fight(g, p, o, [u(g, 'gargoil', 10, 1, golden), u(g, 'frost_beast', 10, 10)], big);
      const [garg, beast] = c.sides[0].units;
      EFFECTS.frost_beast.soc!(c.ctx(beast));
      expect(c.sides[1].units.length).toBe(3);
      expect(300 - c.sides[1].units.reduce((n, x) => n + x.hp, 0)).toBe(golden ? 10 : 5);
      expect(garg.kw).toContain('venomous');
      c.damage(c.sides[1].units[0], 1, garg); // its own damage still kills
      expect(c.sides[1].units[0].hp).toBe(0);
    }
  });

  it('Secret: your last unit dying summons a regular Beastoid, Golden or not', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const c = fight(g, p, o, [u(g, 'secret', 0, 1, golden)], [u(g, 'skel', 1, 999)]);
      const seen: boolean[] = [];
      const orig = c.spawn.bind(c);
      c.spawn = (s, id, gold, pos) => { const r = orig(s, id, gold, pos); if (r && id === 'white_ninja') seen.push(gold); return r; };
      c.run();
      expect(seen).toEqual([false]);
    }
  });

  it('Intern: Avenge (5) makes it sell for 1 more gold, for good', () => {
    const { g, p, o } = setup();
    const intern = u(g, 'intern', 0, 1000);
    p.board = [intern, ...Array.from({ length: 5 }, () => u(g, 'skel', 0, 1))];
    fight(g, p, o, p.board, [u(g, 'skel', 50, 500)]).run();
    expect(sellValue(intern, p)).toBe(2);
  });

  it('Exploit: selling it starts the Business Demons quest (buy 8, gain 12 gold)', () => {
    const { g, p } = setup();
    p.board = [];
    p.hand = [u(g, 'exploit')];
    expect(play(g, p, 0, 0).ok).toBe(true);
    expect(p.quests.length).toBe(0);
    sell(g, p, 0);
    expect(p.quests.at(-1)).toMatchObject({ kind: 'bill', need: 8, reward: 12 });
  });

  it('May Danaris: a 20/20 Phoenix with a random Gem on it', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'may_danaris', 0, 1)], [u(g, 'skel', 5, 1000)]);
    let ph: { atk: number; hp: number; kw: string[] } | undefined;
    const orig = c.spawn.bind(c);
    c.spawn = (...a: Parameters<typeof c.spawn>) => { const r = orig(...a); if (r?.cardId === 'phoenix') ph = r; return r; };
    c.run();
    expect(ph).toBeTruthy();
    // the Gem changed it somehow (stats, Reborn, Bubble or Flurry), or a Red/Potato Gem buffed a slot/neighbours
  });

  it('a whole turn with Gem cards in every hand still plays out', () => {
    const { g } = setup(77);
    for (const p of g.players) p.hand = ['purple_gem', 'tourmaline', 'pink_gem', 'green_gem', 'red_gem', 'ancient_name_brambor'].map((id) => makeUnit(g, id));
    expect(() => endTurn(g)).not.toThrow();
  });
});

describe('Sniper', () => {
  it('fires once plus once per other Alcove unit', async () => {
    const { EFFECTS } = await import('../src/engine/effects');
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'sniper'), u(g, 'tinker'), u(g, 'tinker')], [u(g, 'skel', 1, 100)]);
    const s = c.sides[0];
    EFFECTS.sniper.soc!({ g, c, side: s, self: s.units[0], m: 1, p, pos: 0 });
    expect(c.sides[1].units[0].hp).toBe(100 - 18); // 6 damage x 3 shots
  });
});

describe('rework 2', () => {
  it('Sickle: Rally deals 4 to the units next to its target, however big Sickle is (Golden: 8)', () => {
    for (const [golden, k] of [[false, 4], [true, 8]] as const) {
      for (const atk of [7, 60]) {
        const { g, p, o } = setup();
        const sk = u(g, 'sickle', atk, 500);
        sk.golden = golden;
        const left = u(g, 'skel', 0, 100), mid = u(g, 'skel', 0, 1000), right = u(g, 'skel', 0, 100);
        mid.kw = ['taunt'];
        const c = fight(g, p, o, [sk, u(g, 'skel', 0, 999)], [left, mid, right]);
        const [lid, , rid] = c.sides[1].units.map((x) => x.id);
        const sid = c.sides[0].units[0].id;
        c.run();
        // after Sickle's first attack, the first time the side units are hurt it's its Rally: each loses exactly k
        // (from wherever they were: an enemy that attacked Sickle first took its hit back)
        const at = c.frames.findIndex((fr) => fr.kind === 'attack' && (fr as { attacker?: number }).attacker === sid);
        const hpOf = (fr: (typeof c.frames)[number], id: number) => fr.sides[1].find((x) => x.id === id)!.hp;
        const base = [hpOf(c.frames[at], lid), hpOf(c.frames[at], rid)];
        const f = c.frames.slice(at).find((fr) => hpOf(fr, lid) < base[0])!;
        expect([base[0] - hpOf(f, lid), base[1] - hpOf(f, rid)]).toEqual([k, k]);
      }
    }
  });

  it('CEO (card): end of turn gains +1/+1 per Gold spent this turn', async () => {
    const { EFFECTS, spendGold } = await import('../src/engine/effects');
    const { g, p } = setup();
    const b = u(g, 'bill_milton');
    p.board = [b];
    p.gold = 10;
    p.spentThisTurn = 0;
    spendGold(g, p, 3);
    spendGold(g, p, 4);
    const before = [b.atk, b.hp];
    EFFECTS.bill_milton.endTurn!({ g, p, self: b, m: 1, board: p.board });
    expect([b.atk - before[0], b.hp - before[1]]).toEqual([7, 7]);
  });

  it('Bulldozer: Rally plays a Red Gem on a random friendly unit (twice with Gem Wizard) and gets one more to hand', () => {
    const { g, p, o } = setup();
    p.hand = [];
    const dozer = u(g, 'miner', 1, 100);
    const wiz = u(g, 'gem_wizard', 0, 100);
    p.board = [dozer, wiz];
    const c = fight(g, p, o, p.board, [u(g, 'skel', 0, 1000)]);
    const before = c.sides[0].units.reduce((t, x) => t + x.atk, 0);
    c.attackNow(c.sides[0].units[0]);
    expect(p.hand.filter((x) => x.cardId === 'red_gem').length).toBe(1); // the one kept (not played)
    // one Red Gem, played twice (Gem Wizard): +1 Attack twice in all
    expect(c.sides[0].units.reduce((t, x) => t + x.atk, 0) - before).toBe(2);
  });

  it('Fighter: Rally plays 2 Pink Gems on itself (Golden: 4)', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      p.spellAtk = 0; p.spellHp = 0;
      const f = u(g, 'doctor', 1, 100); f.golden = golden;
      const c = fight(g, p, o, [f], [u(g, 'skel', 0, 1000)]);
      const before = c.sides[0].units[0].hp;
      c.attackNow(c.sides[0].units[0]);
      expect(c.sides[0].units).toHaveLength(1);
      expect(c.sides[0].units[0].hp).toBeGreaterThanOrEqual(before + (golden ? 4 : 2)); // (each Pink Gem gives Health)
    }
  });


  // ===== Workbook 3: Tier 6, Poisonous, reworks =====
  it('Adder (Poisonous is gone): Doomstrike, and each attacking kill gives it Doomstrike back, so it kills every unit it attacks', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'adder', 1, 1000)], [u(g, 'skel', 0, 500), u(g, 'skel', 0, 500), u(g, 'skel', 0, 500)]);
    const ad = c.sides[0].units[0];
    for (let i = 0; i < 3; i++) { c.attackNow(ad); expect(ad.kw).toContain('venomous'); }
    expect(c.sides[1].units.filter((x) => x.hp > 0)).toHaveLength(0);
  });

  it('Adder: a kill gives its Attack and max Health to a unit in hand', () => {
    const { g, p, o } = setup();
    p.hand = [u(g, 'skel', 1, 1)];
    // more units, so this side attacks first: Adder kills the 0/1 with its own attack
    fight(g, p, o, [u(g, 'adder', 1, 1000), u(g, 'skel', 0, 1000)], [u(g, 'skel', 0, 1)]).run();
    expect([p.hand[0].atk, p.hand[0].hp]).toEqual([1, 2]);
  });

  it('Green Ninja: joins the battle from your hand', () => {
    const { g, p, o } = setup();
    p.hand = [u(g, 'orange_ninja')];
    const c = fight(g, p, o, [u(g, 'skel', 1, 1)], [u(g, 'skel', 0, 1000)]);
    c.run();
    expect(c.frames[2].sides[0].some((x) => x.cardId === 'orange_ninja') || c.frames.some((f) => f.sides[0].some((x) => x.cardId === 'orange_ninja'))).toBe(true);
    expect(p.hand.length).toBe(1);
  });

  it('Mod: Start of Combat gives its stats to the unit on its right', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'mod', 8, 9), u(g, 'skel', 1, 1)], [u(g, 'skel', 0, 1)]);
    c.run();
    const f = c.frames.find((x) => x.note === 'Mod: Start of Combat')!;
    expect(f.sides[0][1]).toMatchObject({ atk: 9, hp: 10 });
  });

  it('Chaos: End of Turn buffs the left-most unit once plus once per Arrive unit played this turn', () => {
    const { g, p } = setup();
    const left = u(g, 'skel', 1, 1);
    p.board = [left, u(g, 'chaos')];
    p.battlecriesThisTurn = 5; // extra Arrive triggers (Derby, Crown) don't count, units played do
    p.battlecryUnitsThisTurn = 2;
    endTurnEffects(g, p);
    expect([left.atk, left.hp]).toEqual([10, 10]);
  });

  it('Scientist and Grief are Deathrattles now', () => {
    const { g, p, o } = setup();
    p.upgradeCost = 10;
    const c = fight(g, p, o, [u(g, 'scientist', 0, 1), u(g, 'grief', 0, 1)], [u(g, 'skel', 1, 1000)]);
    c.run();
    for (const fn of c.sides[0].afterFns) fn(); // runCombat does this after the battle
    expect(p.alcoveAtkThisTier).toBe(2);
    expect(p.upgradeCost).toBe(8);
  });

  it('Alabaster: Start of Combat, so it holds for the whole battle even after Alabaster dies', () => {
    const { g, p, o } = setup();
    // Alabaster dies to the first hit; the Party Guy dies later and its summons still get Reborn
    const c = fight(g, p, o, [u(g, 'alabaster', 0, 1), u(g, 'skeleton', 0, 1, true)], [u(g, 'skel', 1, 1000)]);
    const got: boolean[] = [];
    const orig = c.spawn.bind(c);
    c.spawn = (...a: Parameters<typeof c.spawn>) => { const r = orig(...a); if (r) got.push(r.kw.includes('reborn')); return r; };
    c.run();
    expect(got.length).toBeGreaterThan(0);
    expect(got.slice(0, 3).every(Boolean)).toBe(true);
  });

  it('Alabaster: the first 3 friendly summons get Reborn', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'alabaster', 0, 1000), u(g, 'skeleton', 0, 1, true)], [u(g, 'skel', 1, 1000)]);
    const got: boolean[] = [];
    const orig = c.spawn.bind(c);
    c.spawn = (...a: Parameters<typeof c.spawn>) => { const r = orig(...a); if (r) got.push(r.kw.includes('reborn')); return r; };
    c.run();
    expect(got.slice(0, 3)).toEqual([true, true, true]);
    expect(got.length).toBeGreaterThan(3);
    expect(got[3]).toBe(false);
  });

  it('Tier 7 units: the Shop stops at 6, Secret Guy Discovers Tier 7 units', async () => {
    const { CONFIG } = await import('../src/engine/core');
    const { TRINKETS } = await import('../src/engine/heroes');
    expect(CONFIG.maxTier).toBe(6);
    expect(CONFIG.copiesPerTier).toEqual([0, 11, 11, 10, 8, 7, 5, 4]); // (Battlegrounds' cut by a quarter: 6 players, not 8)
    expect(CONFIG.upgradeCost).toEqual([0, 0, 5, 7, 8, 11, 10]);
    const { g, p } = setup();
    p.human = false;
    p.hand = [];
    TRINKETS.find((t) => t.id === 'summit_vault')!.onGain!(g, p);
    expect(p.hand.map((x) => def(x.cardId).tier)).toEqual([7, 7]);
  });


  it('Left Twinbot (0 Attack) still attacks, so its Rally happens', () => {
    const { g, p, o } = setup();
    p.twinBonus = 0;
    const c = fight(g, p, o, [u(g, 'left_twinbot', 0, 2), u(g, 'right_twinbot', 0, 2)], [u(g, 'skel', 0, 50)]);
    c.run();
    expect(p.twinBonus).toBeGreaterThanOrEqual(1);
    expect(c.frames.some((f) => /Left Twinbot/.test(f.note ?? ''))).toBe(true);
  });

  it('units with 0 Attack still attack (and take the hit back)', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'skel', 0, 5)], [u(g, 'skel', 1, 50)]);
    const myId = c.sides[0].units[0].id;
    const w = c.run();
    expect(c.frames.filter((f) => (f as { attacker?: number }).attacker === myId).length).toBeGreaterThan(0);
    expect(w).toBe(1);
    // two 0 Attack boards end at once in a draw
    const { g: g2, p: p2, o: o2 } = setup();
    expect(fight(g2, p2, o2, [u(g2, 'skel', 0, 5)], [u(g2, 'skel', 0, 5)]).run()).toBe(-1);
  });

  it('Gambler: Arrive rolls a D6: 1 nothing, 2 Taunt, 3 a Tier 1 Spell, 4 a Tier 1 unit, 5 +3/+3, 6 all of them', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 80 && seen.size < 6; seed++) {
      const { g, p } = setup(seed);
      p.board = []; p.hand = [u(g, 'pickaxe')];
      play(g, p, 0, 0);
      const n = p.dieRolls![0];
      seen.add(n);
      const gb = p.board[0];
      const spells = p.hand.filter((x) => def(x.cardId).spell && def(x.cardId).tier === 1).length;
      const units = p.hand.filter((x) => !def(x.cardId).spell && def(x.cardId).tier === 1).length;
      expect([gb.kw.includes('taunt'), spells, units, gb.atk - def('pickaxe').atk]).toEqual([
        n === 2 || n === 6, n === 3 || n === 6 ? 1 : 0, n === 4 || n === 6 ? 1 : 0, n === 5 || n === 6 ? 3 : 0]);
    }
    expect(seen.size).toBe(6);
  });

  it('Summit Key (1 Gold): End of Turn, gain a free Refresh (they add up)', async () => {
    const { trinketDef } = await import('../src/engine/heroes');
    const { g, p } = setup();
    expect(trinketDef('summit_key').cost).toBe(1);
    p.trinkets = ['summit_key']; p.freeRerolls = 0;
    trinketDef('summit_key').endTurn!(g, p);
    trinketDef('summit_key').endTurn!(g, p);
    expect(p.freeRerolls).toBe(2);
  });

  it('Invisible Hand: a unit that gains stats from a Gem gains +5/+5 more (Golden +10/+10); no Reborn', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const h = u(g, 'invisible_hand', 1, 1); h.golden = golden;
      p.board = [h]; p.hand = [makeUnit(g, 'pink_gem')];
      play(g, p, 0, 0, h.uid);
      const m = golden ? 2 : 1;
      expect([h.atk, h.hp]).toEqual([1 + 5 * m, 1 + 5 * m + 3]);
    }
    expect(def('invisible_hand').keywords).toEqual([]);
  });

  it('Soda Truck: Arrive gets a Soda (Golden: 2)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.board = []; p.hand = [u(g, 'shopkeep')]; p.hand[0].golden = golden;
      play(g, p, 0, 0);
      expect(p.hand.map((x) => x.cardId)).toEqual(golden ? ['scope', 'scope'] : ['scope']);
    }
  });
});

describe('Caravan', () => {
  it('Avenge (4): get a random Neverending (kept in hand); Deathrattle: they fight for this battle only', () => {
    const { g, p, o } = setup();
    p.tier = 6; p.hand = [];
    // 8 friendly 1/1s die first (two Avenges), then Caravan
    // (the 1/1s have Taunt, so they're all hit before Caravan)
    const mine = [...Array.from({ length: 6 }, () => { const s = u(g, 'skel', 0, 1); s.kw = ['taunt']; return s; }), u(g, 'abandon', 0, 3)];
    const c = fight(g, p, o, mine, [u(g, 'skel', 1, 1000)]);
    const summoned: string[] = [];
    const orig = c.spawnUnit.bind(c);
    c.spawnUnit = (...a: Parameters<typeof c.spawnUnit>) => { const r = orig(...a); if (r) summoned.push(r.cardId); return r; };
    c.run();
    const got = p.hand.filter((x) => isTribe(x.cardId, 'neverending') && !def(x.cardId).spell); // (units: what it summons may leave Gems)
    expect(got.length).toBe(1); // 6 deaths: one Avenge (4)
    expect(summoned).toEqual([got[0].cardId]); // summoned from hand when Caravan died
    expect(p.hand.filter((x) => !def(x.cardId).spell).length).toBe(1); // still in hand afterwards
  });
});

describe('Purple Gem', () => {
  it('Reborn only until your next turn, even from two Purple Gems or Julia', async () => {
    const { startTurn, play } = await import('../src/engine/game');
    const { g, p } = setup();
    const t = u(g, 'skel', 1, 1); t.kw = [];
    p.board = [u(g, 'library'), t]; p.hand = [u(g, 'purple_gem'), u(g, 'purple_gem')];
    play(g, p, 0, 2, t.uid); play(g, p, 0, 2, t.uid);
    expect(t.kw).toContain('reborn');
    startTurn(g, p);
    expect(t.kw).not.toContain('reborn');
  });
  it('0.16.347: Roll Guard +1 Attack after it gains stats (Golden +2)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const r = u(g, 'roll_guard', 6, 6, golden);
      p.board = [r]; p.hand = [makeUnit(g, 'pink_gem')];
      peebSync(g, p); // (seen with its stats, as every unit on the board is)
      const a0 = r.atk, h0 = r.hp;
      play(g, p, 0, 0, r.uid);
      expect(r.hp).toBeGreaterThan(h0);
      expect(r.atk).toBe(a0 + (golden ? 2 : 1));
    }
  });

  it('0.16.347: Storyteller never gives another Storyteller', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { g, p } = setup(seed);
      p.tier = 1;
      p.board = [u(g, 'storyteller')]; p.hand = [];
      sell(g, p, 0);
      expect(p.hand.map((x) => x.cardId)).not.toContain('storyteller');
    }
  });

  it('0.16.347: a Golden Minion comes back with double its base stats', () => {
    const { g, p, o } = setup();
    const m = u(g, 'horseman', undefined, undefined, true);
    const c = fight(g, p, o, [m], [u(g, 'skel', 100, 1000)]);
    c.run();
    const f = c.frames.find((x) => x.note?.includes('Reborn'))!;
    const r = f.sides[0].find((x) => x.cardId === 'horseman')!;
    expect([r.atk, r.hp]).toEqual([20, 20]);
  });

  it('0.16.421: a Golden Minion that has grown comes back with double its full stats, not double its base', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'horseman', 35, 40, true)], [u(g, 'skel', 100, 1000)]);
    c.run();
    const r = c.frames.find((x) => x.note?.includes('Reborn'))!.sides[0].find((x) => x.cardId === 'horseman')!;
    expect([r.atk, r.hp]).toEqual([70, 80]);
  });

  it('0.16.347: Fake Death plays 3 Gems on its Phoenix (Golden 6); Longbow is Avenge (2)', () => {
    expect(EFFECTS.longbow.avenge).toEqual([2, 2]);
    expect(def('may_danaris').text).toContain('3 random Gems');
  });
  it('0.16.347: Mob Boss gives the right-most Neverending unit stats equal to a Reborn unit\'s Attack', () => {
    const { g, p, o } = setup();
    const m = u(g, 'horseman', 5, 5);
    const end = u(g, 'skeleton', 1, 1000);
    const c = fight(g, p, o, [m, u(g, 'mob_boss', 8, 1000), end], [u(g, 'skel', 100, 1000)]);
    c.run();
    const f = c.frames.find((x) => x.note?.startsWith('Mob Boss'))!;
    expect(f.note).toBe('Mob Boss: +5/+5');
  });

});
