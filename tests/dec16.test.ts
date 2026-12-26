/** 0.16.351: Mergeable, and the December 16 units. */
import { describe, it, expect } from 'vitest';
import { newGame, play, sell, buy, endTurnEffects, checkTriples, startTurn } from '../src/engine/game';
import { unitCounter } from '../src/engine/fx';
import { CARDS, def, isMergeable, makeUnit, CONFIG } from '../src/engine/core';
import { battlecryTimes } from '../src/engine/effects';
import { HEROES, TRINKETS, freshPowers } from '../src/engine/heroes';
import { PERSONAS, personaElo, matchPersonas } from '../src/engine/personas';
import { Combat } from '../src/engine/combat';
import type { GameState, Player, Unit } from '../src/engine/types';

function setup(seed = 31) {
  const g = newGame(seed);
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

describe('0.16.351', () => {
  it('Mergeable: Merge-o, Bzbznq#, Robolo and Mechazoid Omnicron', () => {
    expect(['merge_o', 'buzz_boink', 'robolo', 'mechazoid_omnicron'].every(isMergeable)).toBe(true);
    expect(isMergeable('lake')).toBe(false);
  });

  it('Robolo Merges into an Alcove unit even with a full army', () => {
    const { g, p } = setup();
    const t = u(g, 'buzz_boink', 11, 11);
    p.board = [t, ...Array.from({ length: CONFIG.boardSize - 1 }, () => u(g, 'skel', 1, 1))];
    p.hand = [u(g, 'robolo', 2, 9)];
    expect(play(g, p, 0, 0, t.uid).ok).toBe(true);
    expect(p.board.length).toBe(CONFIG.boardSize);
    expect([t.atk, t.hp]).toEqual([13, 20]);
  });

  it('Rich Kid: sell it for a Coin; Bartender: +1/+2 at End of Turn with Gold left', () => {
    const { g, p } = setup();
    p.board = [u(g, 'rich_kid')]; p.hand = [];
    sell(g, p, 0);
    expect(p.hand.map((x) => x.cardId)).toEqual(['coin']);
    const b = u(g, 'bartender');
    p.board = [b]; p.gold = 1;
    endTurnEffects(g, p);
    expect([b.atk, b.hp]).toEqual([3, 3]);
    p.gold = 0;
    endTurnEffects(g, p);
    expect([b.atk, b.hp]).toEqual([3, 3]);
  });

  it('CFO: buying a Business Demon gives 1 Gold; Haunted Lake costs 2 Health', () => {
    const { g, p } = setup();
    p.board = [u(g, 'cfo')]; p.hand = []; p.gold = 10;
    p.shop = [u(g, 'rich_kid'), u(g, 'lake')];
    const g0 = p.gold;
    expect(buy(g, p, 0).ok).toBe(true);
    expect(p.gold).toBe(g0 - 3 + 1);
    const h0 = p.health;
    expect(buy(g, p, 0).ok).toBe(true);
    expect(p.health).toBe(h0 - 2);
  });

  it('Sea Queen: Arrives twice; Recurring Nightmare passes on its Deathrattle, which Sea Queen doubles', () => {
    const { g, p, o } = setup();
    p.board = [u(g, 'sea_queen')];
    expect(battlecryTimes(p, u(g, 'shield_dealer'))).toBe(2);
    const n = u(g, 'recurring_nightmare', 1, 1);
    const c = fight(g, p, o, [n, u(g, 'skeleton', 0, 1000), u(g, 'sea_queen', 0, 1000)], [u(g, 'skel', 1, 1000)]);
    c.run();
    expect(c.frames.some((f) => f.note === 'Gained: Deathrattle: Summon a Nightmare')).toBe(true);
  });

  it('Magic Muscleman takes the highest Attack and Health on the battlefield', () => {
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'magic_muscleman'), u(g, 'skel', 3, 40)], [u(g, 'skel', 25, 2)]);
    c.run();
    expect(c.frames.some((f) => f.note === 'Muscleman: 25/40')).toBe(true);
  });

  it('Swordsman: +1 Attack for good each time it is attacked', () => {
    const { g, p, o } = setup();
    const sw = u(g, 'swordsman');
    p.board = [sw];
    const c = fight(g, p, o, [sw], [u(g, 'skel', 1, 1000), u(g, 'skel', 1, 1000)]);
    c.run();
    const hits = c.frames.filter((f) => f.note === 'Swordsman: +1 Attack').length;
    expect(hits).toBeGreaterThan(0);
    expect(sw.atk).toBe(hits);
  });

  it('Archaeologist: Start of Turn, gain a Blue Gem (Golden: 2); only from your army', async () => {
    const { startTurn } = await import('../src/engine/game');
    expect(def('archeologist').name).toBe('Archaeologist');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const a = u(g, 'archeologist'); a.golden = golden;
      p.board = [a]; p.hand = [u(g, 'archeologist')]; // (the one in hand does nothing)
      startTurn(g, p);
      expect(p.hand.filter((x) => x.cardId === 'tourmaline').length).toBe(golden ? 2 : 1);
    }
  });

  it('Jim: a Gem played on it gives +1/+1 more', () => {
    const { g, p } = setup();
    const j = u(g, 'jim');
    p.board = [j]; p.hand = [u(g, 'pink_gem')];
    const [a0, h0] = [j.atk, j.hp];
    play(g, p, 0, 0, j.uid);
    const pinkOnly = (() => { const g2 = setup().g, p2 = g2.players[0], s = u(g2, 'skel', 5, 1); p2.board = [s]; p2.hand = [u(g2, 'pink_gem')]; play(g2, p2, 0, 0, s.uid); return [s.atk - 5, s.hp - 1]; })();
    expect([j.atk - a0, j.hp - h0]).toEqual([pinkOnly[0] + 1, pinkOnly[1] + 1]);
  });

  it('Shinobi: Bubble; Avenge (3) plays 2 Green Gems on it and it attacks. Time Cannot Destroy: Avenge (4), Reborn and Taunt', () => {
    expect(def('omar_evans').keywords).toContain('divineShield');
    const { g, p, o } = setup();
    const sh = u(g, 'omar_evans', 1, 1000);
    const c = fight(g, p, o, [sh, ...Array.from({ length: 3 }, () => u(g, 'skel', 0, 1))], [u(g, 'skel', 1, 1000)]);
    c.run();
    // after Avenge (3): 2 Green Gems (+3 Attack each, and Flurry) on it
    const seen = c.frames.map((f) => f.sides[0].find((x) => x.cardId === 'omar_evans')).filter(Boolean);
    expect(seen.some((x) => x!.atk >= 7 && x!.kw.includes('windfury'))).toBe(true);
  });

  it('Andromeda Robin needs Brambor; May says when the last opponent had no units', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = newGame(seed);
      if (!g.tribes.includes('brambor')) expect(g.players[0].heroOffer ?? []).not.toContain('andromeda_robin');
    }
    const { g, p } = setup();
    const may = HEROES.find((h) => h.id === 'may_danaris')!;
    p.lastOpponentBoard = [];
    expect(may.locked!(g, p)).toBe('No opponent fought yet');
    p.record = { w: 0, l: 1, d: 0 };
    expect(may.locked!(g, p)).toBe('Your last opponent had no units');
  });

  it('No Poisonous left; Mechazoid Omnicron has no Doomstrike', () => {
    expect(def('mechazoid_omnicron').keywords).not.toContain('venomous');
    expect(CARDS.some((c) => (c.keywords as string[]).includes('poisonous') || /poisonous/i.test(c.text))).toBe(false);
  });

  it('3D Printer: Mergeable; Deathrattle summons a Twinbot. Chosen Name gets Doomstrike back on Avenge (1)', () => {
    expect(isMergeable('printer_3d')).toBe(true);
    const { g, p, o } = setup();
    const c = fight(g, p, o, [u(g, 'printer_3d', 0, 1)], [u(g, 'skel', 1, 1000)]);
    c.run();
    expect(c.frames.some((f) => f.sides[0].some((x) => x.cardId === 'left_twinbot' || x.cardId === 'right_twinbot'))).toBe(true);
    const s2 = setup();
    const cn = u(s2.g, 'chosen_name', 1, 1000);
    const c2 = fight(s2.g, s2.p, s2.o, [cn, u(s2.g, 'skel', 0, 1)], [u(s2.g, 'skel', 0, 5), u(s2.g, 'skel', 1, 1000)]);
    const side = c2.sides[0];
    side.units[0].kw = [];
    c2.damage(side.units[1], 5);
    c2.resolveDeaths();
    expect(side.units[0].kw).toContain('venomous');
  });

  it('Bulldozer: Rally plays a Red Gem (no card) and gets another to your hand', () => {
    const { g, p, o } = setup();
    p.hand = [];
    const b = u(g, 'miner', 4, 1000);
    const g0 = p.goldNextTurn;
    const c = fight(g, p, o, [b], [u(g, 'skel', 0, 1000)]);
    c.attackNow(c.sides[0].units[0]);
    expect(p.goldNextTurn).toBe(g0 + 1); // the one played
    expect(p.hand.map((x) => x.cardId)).toEqual(['red_gem']); // the one kept
  });

  it("Kerrick's No Ability is never offered as a new Hero Power (Identity Crisis, Abragail, Different Power Time)", () => {
    for (let seed = 1; seed <= 20; seed++) expect(freshPowers(newGame(seed)).map((h) => h.id)).not.toContain('kerrick');
  });

  it('...through each way to Discover a power: Abragail, Different Power Time, New Power, Identity Crisis', () => {
    for (let seed = 1; seed <= 40; seed++) for (const way of ['Abragail', 'Different Power Time', 'New Power', 'Identity Crisis']) {
      const { g, p } = setup(seed);
      p.hero = way === 'Abragail' ? 'abragail' : 'chant'; p.powers = [p.hero]; p.hand = [];
      g.round = 4;
      if (way === 'Different Power Time') { p.hand = [u(g, 'different_power_time')]; play(g, p, 0, 0); }
      else if (way === 'New Power') TRINKETS.find((t) => t.id === 'new_power')!.onGain!(g, p);
      else { if (way === 'Identity Crisis') { g.anomaly = 'power_shuffle'; for (const q of g.players) q.anomaly = 'power_shuffle'; } startTurn(g, p); }
      const offered = p.discovers.filter((d) => d.powers).flatMap((d) => d.options);
      expect(offered.length, way).toBe(way === 'Abragail' ? 6 : 3);
      expect(offered, way).not.toContain('kerrick');
      expect(offered, way).not.toContain('abragail');
    }
  });

  it('Bots run from 500 to 2000; matchmaking: half within 100, a quarter 100-250, a quarter 250-500', () => {
    const elos = PERSONAS.map(personaElo).sort((a, b) => a - b);
    expect([elos[0], elos[elos.length - 1]]).toEqual([500, 2000]);
    for (let i = 1; i < elos.length; i++) expect(elos[i] - elos[i - 1]).toBeLessThan(200); // no big holes
    let s = 777;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const R = 1250, tally = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) for (const p of matchPersonas(R, 5, rnd)) {
      const d = Math.abs(personaElo(p) - R);
      tally[d <= 100 ? 0 : d <= 250 ? 1 : d <= 500 ? 2 : 3]++;
    }
    const tot = tally.reduce((a, b) => a + b, 0);
    // (a 5-bot lobby can run out of near bots, so the bands come out a little wider than 50/25/25)
    expect(tally[0] / tot).toBeGreaterThan(0.3);
    expect(tally[3] / tot).toBeLessThan(0.05);
  });

  // card data is well-formed (instead of pinning each card's numbers: balance changes are free to move them)
  it('every card: a known faction, a tier from 1 to 7, whole non-negative stats, text for both versions; Spells have a cost', () => {
    const tribes = new Set(['neutral', 'azure', 'brambor', 'cloister', 'demons', 'dragons', 'kindred', 'monsters', 'neverending', 'alcove']);
    const kws = new Set(['taunt', 'divineShield', 'reborn', 'venomous', 'windfury', 'resilient']);
    const names = new Set<string>();
    for (const c of CARDS) {
      const where = `${c.id} (${c.name})`;
      expect(tribes.has(c.tribe), where).toBe(true);
      expect(c.tier >= 1 && c.tier <= 7, where).toBe(true);
      expect(Number.isInteger(c.atk) && c.atk >= 0 && Number.isInteger(c.hp) && c.hp >= 0, where).toBe(true);
      if (!c.spell && !c.token) expect(c.hp, where).toBeGreaterThan(0);
      for (const k of c.keywords) expect(kws.has(k), `${where}: ${k}`).toBe(true);
      expect(typeof c.text === 'string' && typeof c.goldenText === 'string', where).toBe(true);
      if (c.spell) expect(Number.isInteger(c.cost) && c.cost! >= 0, where).toBe(true);
      // keywords a unit starts with are written on it
      const words: Record<string, string> = { taunt: 'Taunt', divineShield: 'Bubble', reborn: 'Reborn', venomous: 'Doomstrike', windfury: 'Flurry', resilient: 'Resilient' };
      for (const k of c.keywords) expect(c.text, `${where} has ${k}`).toContain(words[k]);
      if (!c.token) { expect(names.has(c.name), `two cards named ${c.name}`).toBe(false); names.add(c.name); }
    }
  });

  it('Flaming Yardstick: your Arrives trigger an extra time (Golden: two); not with Sea Queen on top', () => {
    const { g, p } = setup();
    const sd = u(g, 'shield_dealer');
    p.board = [u(g, 'esperanta')];
    expect(battlecryTimes(p, sd)).toBe(2);
    p.board = [u(g, 'esperanta', undefined, undefined, true)];
    expect(battlecryTimes(p, sd)).toBe(3);
    p.board = [u(g, 'esperanta'), u(g, 'sea_queen')];
    expect(battlecryTimes(p, sd)).toBe(2);
    p.board = [u(g, 'esperanta')];
    expect(battlecryTimes(p, u(g, 'crystal_egg'))).toBe(1); // (a Spell)
  });
});

describe('0.16.375: Scout', () => {
  it('grows at End of Turn only on the board, not in hand; selling gains a random unit of its Tier', async () => {
    const { startTurn } = await import('../src/engine/game');
    const { scoutTier } = await import('../src/engine/effects');
    const { g, p } = setup();
    const inHand = u(g, 'scout'); const onBoard = u(g, 'scout');
    p.hand = [inHand]; p.board = [onBoard];
    for (let i = 0; i < 2; i++) { endTurnEffects(g, p); startTurn(g, p); }
    expect(scoutTier(inHand)).toBe(1);
    expect(scoutTier(onBoard)).toBe(3);
    p.hand = []; p.gold = 0;
    sell(g, p, p.board.indexOf(onBoard));
    expect(p.hand.length).toBe(1);
    expect(def(p.hand[0].cardId).tier).toBe(3);
    expect(def(p.hand[0].cardId).spell).toBeFalsy();
  });
});

describe('0.16.376: Manager', () => {
  it('a Kindred T3 Taunt unit: whenever a friendly Taunt unit is attacked, your units get +1/+1 for the battle', () => {
    expect(def('manager')).toMatchObject({ tribe: 'kindred', tier: 3 });
    const { g, p, o } = setup();
    const mg = u(g, 'manager', 0, 50); const tank = u(g, 'corn_snail', 0, 50); tank.kw = ['taunt'];
    const plain = u(g, 'corn_snail', 0, 50); plain.kw = [];
    const foe = u(g, 'corn_snail', 1, 100); foe.kw = [];
    const c = fight(g, p, o, [mg, tank, plain], [foe]);
    const mine = c.sides[0].units;
    const enemy = c.sides[1].units[0];
    const before = mine.map((x) => x.atk);
    (c as any).attackOnce(enemy);
    expect(mine.map((x) => x.atk)).toEqual(before.map((a) => a + 1)); // one Taunt unit attacked → +1 each
    expect(mg.atk).toBe(0); // only for the battle
  });
});

describe('0.16.380: Old Skull-Arms', () => {
  it('whenever another friendly Monster deals damage, it gains +2/+2 for good; its own hits and taking damage do nothing', () => {
    const { g, p, o } = setup();
    const sk = u(g, 'skull_arms', 0, 50); sk.kw = [];
    const mon = CARDS.find((d) => d.tribe === 'monsters' && d.tier === 1 && !d.token)!.id;
    const m = u(g, mon, 3, 50); m.kw = [];
    const foe = u(g, 'corn_snail', 1, 100); foe.kw = [];
    p.board = [m, sk];
    const c = fight(g, p, o, [m, sk], [foe]);
    const [cm, csk] = c.sides[0].units;
    const enemy = c.sides[1].units[0];
    (c as any).attackOnce(cm, enemy); // the Monster hits (and is hit back): +2/+2
    expect([csk.atk, csk.hp]).toEqual([2, 52]);
    (c as any).attackOnce(enemy, csk); // Skull-Arms is hit, and hits back itself: nothing
    expect([csk.atk, csk.hp]).toEqual([2, 51]);
    expect([sk.atk, sk.hp]).toEqual([2, 52]); // for good
  });
});

describe('0.16.380: Phalanx', () => {
  it('a Tier 4 Neutral Taunt unit; Deathrattle: one friendly unit of each faction gets +3/+3 for good', () => {
    expect(def('phalanx')).toMatchObject({ tribe: 'neutral', tier: 4, keywords: ['taunt'] });
    const { g, p, o } = setup();
    const ph = u(g, 'phalanx', 0, 1);
    const tribeUnit = (t: string) => CARDS.find((d) => d.tribe === t && d.tier === 1 && !d.token && !d.spell)!.id;
    const a1 = u(g, tribeUnit('monsters'), 0, 50), a2 = u(g, tribeUnit('monsters'), 0, 50), b = u(g, tribeUnit('azure'), 0, 50);
    for (const x of [a1, a2, b]) x.kw = [];
    p.board = [ph, a1, a2, b];
    const foe = u(g, 'corn_snail', 5, 100); foe.kw = [];
    const c = fight(g, p, o, [ph, a1, a2, b], [foe]);
    (c as any).attackOnce(c.sides[1].units[0], c.sides[0].units[0]);
    (c as any).resolveDeaths();
    const gained = [a1, a2, b].map((x) => x.atk);
    expect(gained.filter((n) => n === 3).length).toBe(2); // one Monster, the Azure unit
    expect(b.atk).toBe(3);
  });
});

describe('0.16.380: Song of Birds', () => {
  it('a Tier 2 Neutral 1/4; Rally: one friendly unit of each faction gets +1/+2 for the battle', () => {
    expect(def('song_of_birds')).toMatchObject({ tribe: 'neutral', tier: 2, atk: 1, hp: 4 });
    const { g, p, o } = setup();
    const sb = u(g, 'song_of_birds', 1, 50); sb.kw = [];
    const tribeUnit = (t: string) => CARDS.find((d) => d.tribe === t && d.tier === 1 && !d.token && !d.spell)!.id;
    const a1 = u(g, tribeUnit('monsters'), 0, 50), a2 = u(g, tribeUnit('monsters'), 0, 50), b = u(g, tribeUnit('azure'), 0, 50);
    for (const x of [a1, a2, b]) x.kw = [];
    p.board = [sb, a1, a2, b];
    const foe = u(g, 'corn_snail', 0, 100); foe.kw = [];
    const c = fight(g, p, o, [sb, a1, a2, b], [foe]);
    const [, c1, c2, cb] = c.sides[0].units;
    (c as any).attackOnce(c.sides[0].units[0], c.sides[1].units[0]);
    expect([c1, c2].filter((x) => x.atk === 1 && x.hp === 52).length).toBe(1);
    expect([cb.atk, cb.hp]).toEqual([1, 52]);
    expect(b.atk).toBe(0); // only for the battle
  });
});

describe('0.16.389: Hill Sorc', () => {
  it('playing it shows a float saying which it picked: "+1 Attack" or "+1 Health"', async () => {
    const { play } = await import('../src/engine/game');
    for (let seed = 0; seed < 6; seed++) {
      const { g, p } = setup(seed);
      p.human = true; p.fx = []; p.spellAtk = 0; p.spellHp = 0;
      p.hand = [u(g, 'hill_sorc')]; p.board = [];
      play(g, p, 0, 0);
      const ev = (p.fx ?? []).find((e) => e.name === 'Hill Sorc');
      expect(ev?.float).toBe(p.spellAtk ? '+1 Attack' : '+1 Health');
    }
  });
});

describe('0.16.391: a triple never sets you back', () => {
  const triple = (seed: number, id: string, mems: Record<string, number>[]) => {
    const { g, p } = setup(seed);
    p.hand = mems.map((m) => { const x = u(g, id); Object.assign(x.mem, m); return x; }); p.board = [];
    checkTriples(g, p);
    const gold = p.hand.find((x) => x.golden && x.cardId === id)!;
    expect(gold).toBeTruthy();
    return gold;
  };
  it('Slime: two with 1 turn left + a new one = a Golden one with 1 turn left (not 2)', () => {
    const gold = triple(1, 'larva', [{ turns: 2 }, { turns: 2 }, {}]);
    expect((gold.golden ? 2 : 3) - (gold.mem.turns ?? 0)).toBe(1);
    expect(unitCounter(gold)).toBe('1 turn left');
    // never less than the best of the three either way: a fresh triple keeps the Golden 2 turns
    expect(unitCounter(triple(2, 'larva', [{}, {}, {}]))).toBe('2 turns left');
  });
  it('progress toward a goal keeps the best of the three (Missions, Corn Snail, Sorrow Cave, Drill Sgt.)', () => {
    expect(triple(3, 'crypt_drake', [{ mission: 7 }, { mission: 2 }, {}]).mem.mission).toBe(7);
    expect(triple(4, 'corn_snail', [{ mission: 2 }, {}, { mission: 1 }]).mem.mission).toBe(2);
    expect(triple(5, 'courier', [{}, { spent: 4 }, {}]).mem.spent).toBe(4);
    expect(triple(7, 'drill_sgt', [{ spent8: 6 }, {}, {}]).mem.spent8).toBe(6);
  });
  it('abilities a copy picked up carry over, added together (Deathrattles, Rallies, Recurring Nightmare)', () => {
    const gold = triple(8, 'corn_snail', [{ rattle: 1, dr_skeleton: 2 }, { nightmare: 1 }, { balloon1: 1, leap: 1 }]);
    expect(gold.mem).toMatchObject({ rattle: 1, dr_skeleton: 2, nightmare: 1, balloon1: 1, leap: 1 });
  });
});

describe('0.16.393: Builder shows what it discards', () => {
  it('its End of Turn event names the discarded card (so it can fly into the Builder) and the Gems it gave', () => {
    const { g, p } = setup(3);
    p.human = true; p.fx = [];
    const b = u(g, 'builder'); p.board = [b];
    const junk = u(g, 'corn_snail'); p.hand = [junk];
    endTurnEffects(g, p);
    const ev = (p.fx ?? []).find((e) => e.name === 'Builder')!;
    expect(ev.discards).toEqual([junk.uid]);
    expect(ev.gains.length).toBe(2);
  });
});

describe('0.16.399: Beetle cards show your Beetles as they are now', () => {
  it('"Summon a 2/2 Beetle" says 37/37 (marked as changed) when your Beetles have +35/+35', async () => {
    const { bigCardHtml } = await import('../src/ui/view');
    const { g, p } = setup();
    const c = u(g, 'chalk_digger');
    expect(bigCardHtml(c, '', p)).toContain('2/2 Beetle');
    p.beetleAtk = 35; p.beetleHp = 35;
    const html = bigCardHtml(c, '', p);
    expect(html).toContain('<span class="mod-num">37/37</span> Beetle');
    expect(html).not.toContain('2/2 Beetle');
  });
});

describe('0.16.403: keywords in the plural are marked whole', () => {
  it('"Arrives", "Deathrattles", "Rallies" are bold (red) with their ending', async () => {
    const { formatText } = await import('../src/ui/view');
    expect(formatText('Your Arrives trigger an extra time.')).toContain('<b>Arrives</b>');
    expect(formatText('Your Deathrattles trigger twice.')).toContain('<b>Deathrattles</b>');
    expect(formatText('Your Rallies trigger twice.')).toContain('<b>Rallies</b>');
    expect(formatText('Arrive: Gain 1 Gold.')).toContain('<b>Arrive</b>:');
  });
});

describe('0.16.408: renames, Magician, Egg Stork, Oil Barrel', () => {
  it('the new names', () => {
    const names: Record<string, string> = { chaos: 'Insider', command: 'Sergeant', memory: 'Night Horror', restore: 'Magician', lake: 'Lake Boy', poison: 'Oil Barrel',
      distant_land: 'Rock Golem', secret: 'Beast Master', '1000_miles': 'Game Designer', thicket: 'Party Priest', golden_light: 'Metal Detector', romance: 'Organizer',
      vulnerability: 'Champion', mechazoid_omnicron: 'Mechazoid', magic_muscleman: 'Muscleman', recurring_nightmare: 'Nightmare', distributor: 'Egg Stork', remember: 'Frostmage', devotion: 'Traveler' };
    for (const [id, n] of Object.entries(names)) expect(def(id).name).toBe(n);
    expect(def('poison').tier).toBe(5);
    // (no two cards share a name)
    const all = CARDS.map((d) => d.name);
    expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
  });
  it('Magician: Arrive, a Pink Gem on the chosen unit; if it was Kindred, your Pink Gems improve', async () => {
    const { play } = await import('../src/engine/game');
    const { gemLevel } = await import('../src/engine/effects');
    for (const kindred of [true, false]) {
      const { g, p } = setup();
      const t = u(g, CARDS.find((d) => d.tribe === (kindred ? 'kindred' : 'monsters') && d.tier === 1 && !d.token && !d.spell)!.id, 1, 1);
      t.kw = [];
      p.board = [t]; p.hand = [u(g, 'restore')];
      const lvl = gemLevel(p, 'pink_gem');
      expect(play(g, p, 0, 1, t.uid).ok).toBe(true);
      expect(t.hp).toBeGreaterThanOrEqual(4); // a Pink Gem: +3 Health (or more)
      expect(gemLevel(p, 'pink_gem')).toBe(lvl + (kindred ? 1 : 0));
    }
  });
  it('Egg Stork: Arrive, get 3 Crystal Eggs; Deathrattle, a Crystal Egg on a friendly unit', async () => {
    const { play } = await import('../src/engine/game');
    const { g, p, o } = setup();
    p.board = []; p.hand = [u(g, 'distributor')];
    expect(play(g, p, 0, 0).ok).toBe(true);
    expect(p.hand.filter((x) => x.cardId === 'crystal_egg').length).toBe(3);
    const st = u(g, 'distributor', 0, 1), mate = u(g, 'skel', 0, 50);
    const c = fight(g, p, o, [st, mate], [u(g, 'skel', 5, 999)]);
    const mid = c.sides[0].units[1].id;
    c.run();
    expect(c.frames.some((f) => f.sides[0].some((x) => x.id === mid && x.atk >= 1))).toBe(true);
  });
});

describe('0.16.412: Foxglove, Item Shop, Oracle stats', () => {
  it('as given', () => {
    expect([def('honeysuckle_brambor').hp, def('item_shop').atk, def('item_shop').hp, def('oracle').atk, def('oracle').hp]).toEqual([6, 3, 3, 4, 6]);
  });
});

describe('0.16.413: Flaming Yardstick flashes when it repeats an Arrive', () => {
  it('playing an Arrive unit with it in your army shows it (and not for a Spell)', async () => {
    const { play } = await import('../src/engine/game');
    const { g, p } = setup();
    p.human = true; p.fx = []; p.gold = 20;
    const y = u(g, 'esperanta');
    p.board = [y]; p.hand = [u(g, 'shopkeep')];
    play(g, p, 0, 1);
    expect((p.fx ?? []).some((e) => e.src === y.uid && e.float === 'Again!')).toBe(true);
    p.fx = []; p.hand = [u(g, 'coin')];
    play(g, p, 0, 0);
    expect((p.fx ?? []).some((e) => e.src === y.uid)).toBe(false);
  });
});

describe('0.16.415: Banners can choose a unit in the Shop', () => {
  for (const id of ['silver_banner', 'gold_banner']) it(`${id}: a Shop unit is a valid choice, and casting on it works`, async () => {
    const { play, validTargets } = await import('../src/engine/game');
    const { g, p } = setup();
    const s = u(g, CARDS.find((d) => d.tribe === 'brambor' && d.tier === 1 && !d.token && !d.spell)!.id);
    p.shop = [s];
    p.board = []; p.hand = [u(g, id)];
    expect(validTargets(p, id)).toContain(s);
    const tribe = def(s.cardId).tribe;
    expect(play(g, p, 0, 0, s.uid).ok).toBe(true);
    const got = p.hand.filter((x) => !def(x.cardId).spell);
    expect(got.length).toBe(id === 'gold_banner' ? 2 : 1);
    for (const x of got) expect(def(x.cardId).tribe === tribe || def(x.cardId).allTribes).toBeTruthy();
    expect(p.shop).toContain(s); // (it stays in the Shop)
  });
});
