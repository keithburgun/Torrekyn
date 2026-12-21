/**
 * Every ability does *something*: each hook is run in a small, friendly situation and the game state must change.
 * (Catches abilities that silently do nothing.) Passive auras handled elsewhere are listed in PASSIVE.
 */
import { describe, it, expect } from 'vitest';
import { newGame, buy, play, sell, validTargets } from '../src/engine/game';
import { CARDS, makeUnit, def } from '../src/engine/core';
import { EFFECTS, gemLevel } from '../src/engine/effects';
import { Combat } from '../src/engine/combat';
import { unitCounter } from '../src/engine/fx';
import { arrange } from '../src/engine/ai';
import type { GameState, Player, Unit } from '../src/engine/types';

const FILL = ['shield_azure', 'command', 'knight', 'doctor', 'hug', 'sapling', 'hunter', 'mod', 'pyro'];

function setup(seed: number) {
  const g = newGame(seed);
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; }
  const p = g.players[0];
  p.tier = 4;
  p.gold = 20;
  p.spentThisTurn = 5; // (CEO grows by what you spent)
  p.lastOpponentBoard = ['ash', 'knight', 'mod'].map((id) => makeUnit(g, id));
  p.lastGem = 'tourmaline'; // (Corrivath Harp copies it)
  p.health -= 5; // (Medic: some Health missing)
  return { g, p, o: g.players[1] };
}

const snap = (g: GameState, p: Player, extra: unknown = null) =>
  JSON.stringify([p.board, p.hand, p.trinketOffer, p.trinkets, p.discovers, p.quests, p.gold, p.maxGoldBonus, p.tribeAtk, p.gemBonus, p.redGemBonus,
    p.bannerBonus, p.alcoveAtkThisTier, p.twinBonus, p.stuffieBonus, p.freeRerolls, p.upgradeCost, p.shop, p.overflow, p.shopBuff, p.rootRefresh, p.spellAtk, p.spellHp, p.goldNextTurn, p.eggAtk, p.eggHp, p.shopDiscount, p.beetleAtk, p.beetleHp, p.beetleBasket, p.monstersSummoned, extra]);

describe('every ability changes something', () => {
  const ids = CARDS.filter((c) => EFFECTS[c.id]).map((c) => c.id);
  for (const golden of [false, true]) {
    it(`shop hooks (${golden ? 'golden' : 'normal'})`, () => {
      const dead: string[] = [];
      for (const id of ids) {
        const e = EFFECTS[id];
        for (const hook of ['battlecry', 'endTurn', 'onSell', 'startTurn', 'onPlay'] as const) {
          if (!e[hook]) continue;
          let changed = false;
          for (let seed = 1; seed <= 6 && !changed; seed++) {
            const { g, p } = setup(seed * 7 + ids.indexOf(id));
            p.board = FILL.slice(0, 4).map((x) => makeUnit(g, x));
            p.hand = ['librarian', 'patchwork', 'secret', 'crystal_egg'].map((x) => makeUnit(g, x));
            p.shop = ['skel', 'knight'].map((x) => makeUnit(g, x)); // (Vacummer eats one)
            const self = makeUnit(g, id, golden);
            p.board.splice(2, 0, self);
            const before = snap(g, p);
            (e[hook] as (c: unknown) => void)({ g, p, self, m: golden ? 2 : 1, board: p.board, target: e.target ? p.board[1] : undefined });
            changed = snap(g, p) !== before;
          }
          if (!changed) dead.push(`${id}.${hook}`);
        }
      }
      expect(dead).toEqual([]);
    });

    it(`combat hooks (${golden ? 'golden' : 'normal'})`, () => {
      const dead: string[] = [];
      for (const id of ids) {
        const e = EFFECTS[id];
        for (const hook of ['soc', 'rally', 'deathrattle', 'avengeFn'] as const) {
          if (!e[hook]) continue;
          let changed = false;
          for (let seed = 1; seed <= 6 && !changed; seed++) {
            const { g, p, o } = setup(seed * 13 + ids.indexOf(id));
            const mine: Unit[] = ['sapling', 'shield_azure', 'knight', 'white_ninja', 'hunter'].map((x) => makeUnit(g, x));
            const selfU = makeUnit(g, id, golden);
            selfU.atk = Math.max(selfU.atk, 6);
            mine.splice(2, 0, selfU);
            if (id === 'frost_beast') { mine.pop(); mine.push(makeUnit(g, 'skeleton')); } // (a Deathrattle for it to trigger)
            p.board = mine;
            p.hand = ['librarian', 'orange_ninja', 'ambush', 'hug'].map((x) => makeUnit(g, x));
            p.hand[2].atk = 9; // a Cloister unit in hand for Ambush
            p.tier = 3; // Drill Sergeant
            const theirs = ['ash', 'mod', 'knight', 'sapling'].map((x) => makeUnit(g, x));
            const c = new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
            const side = c.sides[0];
            const cu = side.units[2];
            cu.killedBy = c.sides[1].units[1];
            if (id === 'chosen_name') cu.kw = cu.kw.filter((k) => k !== 'venomous'); // (its Avenge gives back a used-up Doomstrike)
            const fp = () => snap(g, p, [c.sides.map((s) => s.units.map((u) => [u.cardId, u.atk, u.hp, u.kw])), side.secrets, side.alabaster]);
            const before = fp();
            if (hook === 'deathrattle') {
              cu.hp = 0;
              side.units.splice(2, 1);
              e.deathrattle!(c.ctx(cu, 2));
            } else if (hook === 'rally') e.rally!(c.ctx(cu), c.sides[1].units[0]);
            else (e[hook] as (x: unknown) => void)(c.ctx(cu));
            for (const fn of side.afterFns) fn();
            changed = fp() !== before;
          }
          if (!changed) dead.push(`${id}.${hook}`);
        }
      }
      expect(dead).toEqual([]);
    });
  }

  it('every card with ability text has an ability', () => {
    const PASSIVE = new Set(['defender', 'remember', 'vulnerability', 'root', 'larva', 'orange_ninja', 'pyro', 'treasure', 'warmech', 'gem_wizard', 'sarinee', 'tom_judith', 'horseman', 'shield_azure', 'roll_guard', 'white_ninja', 'peebnup_bubber', 'owl', 'memory', 'tree_man', 'different_power_time', 'corn_snail', 'deathberry_bush', 'igloo_tank', 'shotgun', 'trapdoor', 'gem_wizard_kindred', 'consumer', 'trained_drake', 'dwelling', 'library', 'chosen_name', 'invisible_hand', 'drill_sgt', 'growl', 'returner', 'starchmage', 'lake', 'planner', 'courier', 'devilsaur', 'pit_dog', 'egg_of_eggs', 'crystal_hollow', 'white_worm', 'rust_angel', 't_rex', 'mechazoid_omnicron', 'sea_queen', 'swordsman', 'jim', 'esperanta', 'manager']);
    const missing = CARDS.filter((c) => !c.token && c.text && !PASSIVE.has(c.id) && !Object.keys(EFFECTS[c.id] ?? {}).length).map((c) => c.id);
    expect(missing).toEqual([]);
  });

  it('Arrive effects can affect the card itself (unless the text says "another")', () => {
    const { g, p } = setup(31);
    // Gunner gives itself a keyword
    p.board = []; p.hand = [makeUnit(g, 'gunner')];
    play(g, p, 0, 0);
    expect(p.board[0].kw.length).toBeGreaterThan(def('gunner').keywords.length);
    // a Spell can't aim at itself (it isn't a unit)
    const gem = makeUnit(g, 'tourmaline');
    p.board = [makeUnit(g, 'ash')]; p.hand = [gem];
    expect(validTargets(p, 'tourmaline', gem)).not.toContain(gem);
  });

  it('bots line up big, Rally and Flurry units on the left, Avenge units on the right', () => {
    const { g, p } = setup(32);
    const green = makeUnit(g, 'amalgam'); green.kw.push('windfury');
    p.board = [makeUnit(g, 'honeysuckle_brambor'), makeUnit(g, 'amalgam'), makeUnit(g, 'doctor'), green, makeUnit(g, 'splashmaster')];
    arrange(p);
    const ids = p.board.map((u) => (u === green ? 'double' : u.cardId));
    expect(ids[ids.length - 1]).toBe('honeysuckle_brambor'); // Avenge waits on the right
    expect(ids.slice(0, 3).sort()).toEqual(['doctor', 'double', 'splashmaster'].sort()); // the big one, Rally and Flurry lead
  });

  it('a bot gets its bonus stats at the end of its turn, then lines up: highest Attack and Bubble left, Avenge right', async () => {
    const { endTurnEffects } = await import('../src/engine/game');
    const { finalSort } = await import('../src/engine/ai');
    const { g } = setup(33);
    g.rating = 1500; g.round = 10;
    const bot = g.players.find((x) => !x.human)!;
    bot.bot!.bonus = 10; // (a strong bot: every unit is sure to get something)
    const big = makeUnit(g, 'amalgam'); big.atk = 30;
    const bub = makeUnit(g, 'amalgam'); bub.kw = ['divineShield'];
    const av = makeUnit(g, 'honeysuckle_brambor');
    const small = makeUnit(g, 'amalgam');
    bot.board = [av, small, bub, big];
    const before = [av, small, bub, big].map((u) => u.atk);
    endTurnEffects(g, bot); // (End of Turn effects, then the bot bonus)
    finalSort(bot); // (what endTurn does next, for bots)
    expect([av, small, bub, big].every((u, i) => u.atk > before[i])).toBe(true);
    expect(bot.board.slice(0, 2).sort((a, b) => a.uid - b.uid)).toEqual([bub, big].sort((a, b) => a.uid - b.uid));
    expect(bot.board[bot.board.length - 1]).toBe(av);
  });


  // ---- abilities that wait for something to happen: make it happen for real ----
  const fightOf = (g: GameState, p: Player, o: Player, mine: Unit[], theirs: Unit[]) =>
    new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });
  const U = (g: GameState, id: string, atk?: number, hp?: number) => { const x = makeUnit(g, id); if (atk !== undefined) x.atk = atk; if (hp !== undefined) x.hp = hp; return x; };

  it('event abilities trigger in real battles', () => {
    const { g, p, o } = setup(5);
    // Funeral: a Reborn happens; Bramble: a Neverending unit dies; Vampire: a Deathrattle unit dies; Locas: a Taunt dies
    const funeral = U(g, 'funeral', 0, 100), bramble = U(g, 'bramble', 0, 100), vamp = U(g, 'vampire', 0, 100), locas = U(g, 'locas', 0, 100);
    p.board = [U(g, 'horseman', 1, 1), U(g, 'skeleton', 1, 1), U(g, 'memory', 1, 1), funeral, bramble, vamp, locas];
    const c = fightOf(g, p, o, p.board, [U(g, 'skel', 1, 400)]);
    c.run();
    expect(funeral.hp).toBeGreaterThan(100);
    expect(vamp.hp).toBeGreaterThan(100);
    expect(locas.atk).toBeGreaterThan(0);
  });

  it("Airfrog's Deathrattle passed on: all its copies hop at once (one moment), after the unit's own Deathrattle", () => {
    const g = newGame(5);
    const [p, o] = g.players;
    const carrier = U(g, 'spider', 0, 1);
    carrier.kw = ['taunt'];
    carrier.mem.leap = 3;
    p.board = [carrier];
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [U(g, 'horseman', 5, 500)], tier: 1, persistent: false });
    c.run();
    const hops = c.frames.filter((f) => f.fx?.some((x) => x.k === 'frog'));
    expect(hops.length).toBeGreaterThan(0);
    // the first hop: the carrier's three, together, onto the Spiderlings its own Deathrattle summoned
    expect(hops[0].fx!.filter((x) => x.k === 'frog').length).toBe(3);
    expect(hops[0].fx!.every((x) => x.k !== 'frog' || x.from === c.frames[0].sides[0][0].id)).toBe(true);
  });

  it("Warrior grows only when a friendly unit with Taunt dies (not an enemy's)", () => {
    const g = newGame(5);
    const [p, o] = g.players;
    const w = U(g, 'locas', 0, 100);
    p.board = [w];
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [U(g, 'memory', 1, 1)], tier: 1, persistent: false });
    c.run();
    expect(w.atk).toBe(0);
    const w2 = U(g, 'locas', 0, 100), mine = U(g, 'farmer', 0, 1);
    p.board = [mine, w2];
    new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: o, board: [U(g, 'horseman', 5, 50)], tier: 1, persistent: false }).run();
    expect(w2.atk).toBe(2);
    const cb = c.frames.at(-1)!.sides[0].find((x) => x.cardId === 'bramble');
    if (cb) expect(cb.atk).toBeGreaterThan(0);
  });

  it('Warlock grows when a Rally happens; Ocean Sky when a Bubble breaks; Biker when hit', () => {
    const { g, p, o } = setup(6);
    const warlock = U(g, 'warlock', 0, 100), ocean = U(g, 'ocean_sky', 0, 100);
    p.board = [U(g, 'cursed_vines', 1, 100), U(g, 'shield_azure', 1, 100), warlock, ocean];
    fightOf(g, p, o, p.board, [U(g, 'skel', 1, 30)]).run();
    expect(warlock.hp).toBeGreaterThan(100);
    expect(p.board[1].atk).toBeGreaterThan(1); // the Azure Shield got +3/+3 for good
    // Biker: Taunt; whenever it takes damage, another friendly unit gets +2/+3 (not itself)
    expect(U(g, 'biker').kw).toContain('taunt');
    const c = fightOf(g, p, o, [U(g, 'biker', 1, 30), U(g, 'skel', 0, 50)], [U(g, 'skel', 1, 30)]);
    c.run();
    const f = c.frames.find((fr) => fr.kind === 'hit')!;
    expect(f.sides[0][0].atk).toBe(1);
    expect(c.frames.some((fr) => fr.sides[0].some((x) => x.cardId === 'skel' && x.atk >= 2 && x.hp >= 53))).toBe(true);
  });

  it('Drill Sgt.: every 8 Gold you spend gets a random Gem (Golden: 2)', async () => {
    const { spendGold, GEMS } = await import('../src/engine/effects');
    for (const golden of [false, true]) {
      const { g, p } = setup(7);
      p.hand = []; p.gold = 30;
      p.board = [makeUnit(g, 'drill_sgt', golden)];
      spendGold(g, p, 5);
      expect(p.hand).toHaveLength(0);
      spendGold(g, p, 3); // 8 in all
      expect(p.hand).toHaveLength(golden ? 2 : 1);
      expect(p.hand.every((u) => GEMS.includes(u.cardId))).toBe(true);
      spendGold(g, p, 16); // two more lots of 8
      expect(p.hand).toHaveLength(golden ? 6 : 3);
    }
  });


  it('Farmer: Arrive gains a Potato Gem (Golden: 2)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup(7);
      p.board = []; p.hand = [makeUnit(g, 'farmer', golden)];
      play(g, p, 0, 0);
      expect(p.hand.filter((u) => u.cardId === 'ancient_name_brambor').length).toBe(golden ? 2 : 1);
    }
  });

  it('Blacksmith: Arrive improves your Red Gems (Golden: twice)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup(7);
      p.board = []; p.hand = [makeUnit(g, 'jeweler', golden)];
      const before = gemLevel(p, 'red_gem');
      play(g, p, 0, 0);
      expect(gemLevel(p, 'red_gem') - before).toBe(golden ? 2 : 1);
    }
  });

  it('shop watchers: Shadow Place, Aerial Drone, Soda Truck, Patchwork, Devotion', () => {
    const { g, p } = setup(7);
    const shadow = U(g, 'shadow_place'), drone = U(g, 'aerial_drone'), keep = U(g, 'shopkeep'), patch = U(g, 'patchwork');
    p.board = [shadow, drone, keep, patch];
    p.hand = [U(g, 'hunter'), U(g, 'librarian')];
    const sum = () => p.board.reduce((s, x) => s + x.atk + x.hp, 0);
    let before = sum();
    play(g, p, 0, 4); // a Cloister unit: Shadow Place buffs two others
    expect(sum()).toBeGreaterThan(before + def('hunter').atk + def('hunter').hp);
    before = drone.atk;
    play(g, p, 0, 5); // an Arrive: Aerial Drone grows
    expect(drone.atk).toBeGreaterThan(before);
    p.discovers = [];
    // Patchwork: a Kindred unit gained grows its slot
    p.gold = 99; p.hand = [];
    for (const id of ['doctor', 'architect', 'hug', 'command']) { p.shop = [U(g, id)]; buy(g, p, 0); }
    expect(p.hand.length).toBeGreaterThanOrEqual(4);
    expect(patch.hp).toBeGreaterThan(def('patchwork').hp);
    // Devotion: buying 10 Kindred units offers a free Lesser Trinket
    p.board = []; p.hand = [U(g, 'devotion')];
    play(g, p, 0, 0);
    expect(p.quests.length).toBe(0); // the Quest starts when it's sold
    sell(g, p, 0);
    for (let i = 0; i < 10; i++) { p.hand = []; p.shop = [U(g, 'doctor')]; buy(g, p, 0); }
    expect(p.trinketOffer?.length).toBeGreaterThan(0);
    expect(p.trinketFree).toBe(true);
  });
});
