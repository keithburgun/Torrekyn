/** v0.14: Spells (like Battlegrounds' Tavern spells). One in the Tavern each Refresh; played from hand, then gone. */
import { describe, it, expect } from 'vitest';
import { newGame, play, buy, reroll, startTurn, endTurn, maxGoldFor, chooseDiscover, checkTriples } from '../src/engine/game';
import { makeUnit, def, CARDS, isSpell, isTribe } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Unit } from '../src/engine/types';

function setup(seed = 7) {
  const g = newGame(seed, 'You', ['azure', 'kindred', 'brambor', 'cloister']);
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.quests = []; }
  g.phase = 'shop'; g.round = 3;
  const p = g.players[0];
  p.tier = 5; p.gold = 50; p.board = []; p.hand = [];
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number) => { const x = makeUnit(g, id); if (atk !== undefined) x.atk = atk; if (hp !== undefined) x.hp = hp; x.kw = []; return x; };
const cast = (g: GameState, p: ReturnType<typeof setup>['p'], id: string, target?: Unit) => { p.hand.push(makeUnit(g, id)); return play(g, p, p.hand.length - 1, 0, target?.uid); };

describe('Spells', () => {
  it('the Tavern has exactly one Spell after every Refresh, on the right, up to your Tier; Spells are never in the pool', () => {
    const { g, p } = setup();
    for (const tier of [1, 2, 3, 4, 5]) {
      p.tier = tier;
      for (let i = 0; i < 20; i++) {
        reroll(g, p);
        expect(p.shop.filter((u) => isSpell(u)).length).toBe(1);
        expect(isSpell(p.shop[p.shop.length - 1])).toBe(true);
        expect(def(p.shop[p.shop.length - 1].cardId).tier).toBeLessThanOrEqual(tier);
      }
    }
    for (const c of CARDS.filter((x) => x.spell)) expect(g.pool[c.id]).toBeUndefined();
  });

  it('the conversions: Gems are Tier 3 Spells for 2, Banners Tier 2, Shield Tier 1 for 1', () => {
    for (const id of ['tourmaline', 'pink_gem', 'ancient_name_brambor', 'green_gem', 'red_gem', 'purple_gem', 'white_gem']) expect([def(id).spell, def(id).tier, def(id).cost]).toEqual([true, 3, 2]);
    expect([def('silver_banner').spell, def('silver_banner').tier, def('silver_banner').cost]).toEqual([true, 2, 2]);
    expect([def('gold_banner').spell, def('gold_banner').tier, def('gold_banner').cost]).toEqual([true, 4, 4]);
    expect(CARDS.some((c) => c.id === 'red_banner')).toBe(false);
    expect([def('shield_neutral').spell, def('shield_neutral').tier, def('shield_neutral').cost]).toEqual([true, 1, 1]);
    expect([def('omni_gem').spell, def('omni_gem').tier, def('omni_gem').cost]).toEqual([true, 4, 4]);
  });

  it("buying costs the Spell's price (Haste: Health), and it goes to your hand; casting uses it up", () => {
    const { g, p } = setup();
    p.shop = [makeUnit(g, 'coin'), makeUnit(g, 'haste')];
    p.gold = 5;
    expect(buy(g, p, 0).ok).toBe(true);
    expect(p.gold).toBe(4);
    const hp = p.health;
    expect(buy(g, p, 0).ok).toBe(true);
    expect([p.gold, p.health]).toEqual([4, hp - 4]);
    expect(play(g, p, 0, 0).ok).toBe(true); // Coin
    expect(play(g, p, 0, 0).ok).toBe(true); // Haste
    expect([p.gold, p.hand.length, p.board.length]).toEqual([6, 0, 0]);
    p.health = 4; p.shop = [makeUnit(g, 'haste')];
    expect(buy(g, p, 0).ok).toBe(false); // not with your last Health
  });

  it('Spells work with a full army, never triple, and nothing "when you play a unit" happens', () => {
    const { g, p } = setup();
    p.board = ['ash', 'skeleton', 'knight', 'disciple', 'farmer', 'therapist', 'sword'].map((id) => U(g, id, 1, 1));
    p.hand = [makeUnit(g, 'coin'), makeUnit(g, 'coin'), makeUnit(g, 'coin')];
    checkTriples(g, p);
    expect(p.hand.map((u) => [u.cardId, u.golden])).toEqual([['coin', false], ['coin', false], ['coin', false]]);
    const before = p.battlecriesThisTurn;
    expect(play(g, p, 0, 0).ok).toBe(true);
    expect(p.battlecriesThisTurn).toBe(before);
    expect(p.board.length).toBe(7);
  });

  it('a targeted Spell needs a unit; Spells are not "units in your hand"', () => {
    const { g, p } = setup();
    expect(cast(g, p, 'tourmaline').ok).toBe(false);
    p.hand = [];
    const a = U(g, 'ash', 1, 1), h = U(g, 'ash', 1, 1);
    p.board = [a]; p.hand = [h, makeUnit(g, 'coin')];
    expect(cast(g, p, 'pink_gem', a).ok).toBe(true);
    expect([a.hp, h.hp]).toEqual([4, 1]);
  });

  it('Coin, Invest, Soda, Strike Oil, Heal Up! (+10, to at most 20)', () => {
    const { g, p } = setup();
    p.gold = 0; p.goldNextTurn = 0; p.freeRerolls = 0;
    cast(g, p, 'coin'); expect(p.gold).toBe(1);
    cast(g, p, 'invest'); expect(p.goldNextTurn).toBe(2);
    cast(g, p, 'scope'); expect(p.freeRerolls).toBe(2);
    const max = maxGoldFor(g, p);
    cast(g, p, 'strike_oil'); expect(maxGoldFor(g, p)).toBe(max + 1);
    p.health = 3; cast(g, p, 'heal_up'); expect(p.health).toBe(13);
    cast(g, p, 'heal_up'); expect(p.health).toBe(20); // up to 20
    p.health = 24; cast(g, p, 'heal_up'); expect(p.health).toBe(24); // never lowers it
    expect(def('scope').name).toBe('Soda');
  });

  it('Growth Sprout (Tier 1), Potential (your Tier), Last of Our Kind (your most common faction)', () => {
    const { g, p } = setup();
    cast(g, p, 'growth_sprout');
    expect(p.discovers[0].options.every((id) => def(id).tier === 1 && !def(id).spell)).toBe(true);
    chooseDiscover(g, p, 0);
    p.tier = 4;
    cast(g, p, 'potential');
    expect(p.discovers[0].options.every((id) => def(id).tier === 4)).toBe(true);
    chooseDiscover(g, p, 0);
    p.board = [U(g, 'knight'), U(g, 'knight'), U(g, 'disciple')];
    cast(g, p, 'last_of_our_kind');
    expect(p.discovers[0].options.every((id) => isTribe(id, 'azure') && def(id).tier <= 4)).toBe(true);
  });

  it("Blessin': +2/+2 to the chosen unit and every unit sharing a faction with it", () => {
    const { g, p } = setup();
    const k1 = U(g, 'knight', 1, 1), k2 = U(g, 'knight', 1, 1), d = U(g, 'disciple', 1, 1);
    p.board = [k1, k2, d];
    cast(g, p, 'blessin', k1);
    expect([k1.atk, k2.atk, d.atk]).toEqual([3, 3, 1]);
    // a Neutral unit can take it too (+2/+2 for it alone)
    const n = U(g, 'scout', 1, 1);
    p.board = [n, k1];
    cast(g, p, 'blessin', n);
    expect([n.atk, k1.atk]).toEqual([3, 3]);
  });

  it('Gem Siphon (Tier 4, 2 Gold): the Gems played on the units either side move onto the chosen one', () => {
    expect([def('gem_siphon').tier, def('gem_siphon').cost]).toEqual([4, 2]);
    const { g, p } = setup();
    const a = U(g, 'skel', 1, 1), t = U(g, 'skel', 1, 1), b = U(g, 'skel', 1, 1), far = U(g, 'skel', 1, 1);
    p.board = [a, t, b, far];
    cast(g, p, 'pink_gem', a); // +3 Health
    cast(g, p, 'tourmaline', b); // +1/+1 and Bubble until next turn
    cast(g, p, 'tourmaline', far);
    cast(g, p, 'gem_siphon', t);
    expect([a.atk, a.hp, b.atk, b.hp, b.kw.includes('divineShield')]).toEqual([1, 1, 1, 1, false]);
    expect([t.atk, t.hp, t.kw.includes('divineShield'), !!t.mem.tmpShield]).toEqual([2, 5, true, true]);
    expect([far.atk, far.hp]).toEqual([2, 2]); // (not next to it)
  });

  it('Devour!: sells the chosen unit (you get its Gold) and gives its stats to a random friendly unit', () => {
    const { g, p } = setup();
    const a = U(g, 'ash', 5, 7), b = U(g, 'ash', 1, 1);
    p.board = [a, b]; p.gold = 0;
    cast(g, p, 'devour', a);
    expect(p.board).toEqual([b]);
    expect([b.atk, b.hp, p.gold]).toEqual([6, 8, 1]);
  });

  it('Seance (T2, 4 Gold): every unit a Spell gives stats to gets an additional +1/+1, Gems however they are played', () => {
    const { g, p } = setup();
    const o = g.players[1];
    expect([def('seance').spell, def('seance').tier, def('seance').cost]).toEqual([true, 2, 4]);
    const t = U(g, 'skel', 1, 1), other = U(g, 'skel', 1, 1);
    p.board = [t, other];
    cast(g, p, 'seance');
    cast(g, p, 'red_gem', t); // +1 Attack, and +1/+1 more: +2/+1
    expect([t.atk, t.hp, other.atk, other.hp]).toEqual([3, 2, 1, 1]);
    cast(g, p, 'seance');
    cast(g, p, 'green_gem', t); // +3 Attack, +2/+2 more
    expect([t.atk, t.hp]).toEqual([8, 4]);
    // a Spell that gives no stats gets nothing extra
    p.hand = [];
    cast(g, p, 'silver_banner', other);
    expect([other.atk, other.hp]).toEqual([1, 1]);
    // a Gem played by a unit counts too (Soda Truck's Red Gem, in battle: +1 Attack, +2/+2 more)
    p.board = [U(g, 'shopkeep', 1, 50), U(g, 'skel', 1, 50)];
    o.board = [U(g, 'skel', 0, 1000)];
    const c = new Combat(g, { p, board: p.board, tier: 5, persistent: true }, { p: o, board: o.board, tier: 1, persistent: false });
    c.run();
    const f = c.frames[c.frames.findIndex((x) => x.kind === 'attack') - 1];
    expect([f.sides[0][1].atk, f.sides[0][1].hp]).toEqual([4, 52]);
  });

  it('Banners: Silver gets a random unit of the chosen unit\'s faction; Gold gets 2 copies of one', () => {
    const { g, p } = setup();
    p.tier = 3;
    const t = U(g, 'ash', 1, 1); // (Ash: Brambor)
    p.board = [t]; p.hand = [];
    expect(cast(g, p, 'silver_banner', t).ok).toBe(true);
    expect(p.hand.length).toBe(1);
    expect(isTribe(p.hand[0], def('ash').tribe)).toBe(true);
    expect(def(p.hand[0].cardId).tier).toBeLessThanOrEqual(3);
    p.hand = [];
    expect(cast(g, p, 'gold_banner', t).ok).toBe(true);
    expect(p.hand.length).toBe(2);
    expect(p.hand[0].cardId).toBe(p.hand[1].cardId);
    expect(isTribe(p.hand[0], def('ash').tribe)).toBe(true);
  });

  it('Banners never give the chosen unit\'s own card', () => {
    for (let i = 0; i < 40; i++) {
      const { g, p } = setup();
      p.tier = 1;
      const t = U(g, 'ash', 1, 1);
      p.board = [t]; p.hand = [];
      cast(g, p, i % 2 ? 'gold_banner' : 'silver_banner', t);
      for (const u of p.hand) expect(u.cardId).not.toBe('ash');
    }
  });

  it('Green Gem: +3 Attack for good, Flurry only until next turn', () => {
    const { g, p } = setup();
    const t = U(g, 'ash', 1, 1);
    p.board = [t];
    cast(g, p, 'green_gem', t);
    expect([t.atk, t.kw.includes('windfury')]).toEqual([4, true]);
    g.round++; startTurn(g, p);
    expect([t.atk, t.kw.includes('windfury')]).toEqual([4, false]);
  });

  it('Different Power Time: Discover a Hero Power that replaces yours', () => {
    const { g, p } = setup();
    p.hero = 'zara'; p.powers = ['zara'];
    cast(g, p, 'different_power_time');
    expect(p.discovers[0].powers).toBe(true);
    const pick = p.discovers[0].options[0];
    chooseDiscover(g, p, 0);
    expect(p.powers).toEqual([pick]);
  });

  it('Hideout (was Elder): Start of Combat, ONE other Brambor unit gets its Attack', () => {
    const { g, p } = setup();
    const o = g.players[1];
    const e = U(g, 'elder', 5, 50), b1 = U(g, 'farmer', 1, 50), b2 = U(g, 'farmer', 1, 50);
    const c = new Combat(g, { p, board: [e, b1, b2], tier: 5, persistent: false }, { p: o, board: [U(g, 'skel', 0, 99)], tier: 1, persistent: false });
    c.run();
    const f = c.frames[c.frames.findIndex((x) => x.kind === 'attack') - 1];
    expect(f.sides[0].filter((u) => u.cardId === 'farmer').map((u) => u.atk).sort()).toEqual([1, 6]);
  });

  it('bots buy and cast Spells, and finish games with them around', async () => {
    const g = newGame(99);
    let cast = 0;
    const { players } = g;
    g.players[0].heroOffer = undefined;
    g.simulateAll = true;
    for (const pl of players) { pl.hero = pl.hero ?? 'zara'; }
    g.phase = 'shop'; g.round = 0;
    const start = (): void => { g.round++; for (const pl of players) startTurn(g, pl); };
    start();
    for (let r = 0; r < 14 && (g.phase as string) !== 'over'; r++) {
      endTurn(g);
      cast = players.reduce((s, pl) => s + (pl.spellsCast ?? 0), 0);
    }
    expect(cast).toBeGreaterThan(5);
    // (Gems that arrive at End of Turn or after the battle, e.g. Corrivath Harp's or Builder's, wait in hand for the
    // next turn, so a Gem-heavy bot can end holding several: but never more than a hand holds)
    const { CONFIG } = await import('../src/engine/core');
    for (const pl of players) expect(pl.hand.filter((u) => isSpell(u)).length).toBeLessThanOrEqual(CONFIG.handSize);
  });

  it('Corn Snail (Tier 1 Kindred 2/2): after 3 Spells played while it is in your army, +6/+6, only once; Librarian is a Tier 3 2/4', () => {
    expect([def('librarian').tier, def('librarian').atk, def('librarian').hp]).toEqual([3, 2, 4]);
    expect([def('corn_snail').tribe, def('corn_snail').tier, def('corn_snail').atk, def('corn_snail').hp]).toEqual(['kindred', 1, 2, 2]);
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const s = makeUnit(g, 'corn_snail', golden);
      p.board = [s];
      cast(g, p, 'coin'); cast(g, p, 'coin');
      expect(s.atk).toBe(def('corn_snail').atk * (golden ? 2 : 1));
      cast(g, p, 'coin');
      const m = golden ? 2 : 1;
      expect([s.atk, s.hp]).toEqual([(2 + 6) * m, (2 + 6) * m]);
      for (let i = 0; i < 4; i++) cast(g, p, 'coin');
      expect([s.atk, s.hp]).toEqual([(2 + 6) * m, (2 + 6) * m]); // only once
    }
  });

  it('Medic (Tier 4 Kindred 9/9): Arrive: +1 Health per Health your hero is missing (Golden +2), for good', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.maxHealth = 25; p.health = 15; p.board = [];
      const m = makeUnit(g, 'medic', golden);
      p.hand = [m];
      play(g, p, 0, 0);
      expect(m.hp).toBe((golden ? 18 : 9) + 10 * (golden ? 2 : 1));
      p.health = 25; // healing later doesn't take it away
      expect(m.hp).toBe((golden ? 18 : 9) + 10 * (golden ? 2 : 1));
    }
  });

  it('Ballooneer (Tier 2 Azure 2/2): Rally gives another Azure unit +1/+1 and the Rally, which then spreads', () => {
    expect([def('ballooneer').tribe, def('ballooneer').tier, def('ballooneer').atk, def('ballooneer').hp]).toEqual(['azure', 2, 2, 2]);
    const { g, p } = setup();
    const o = g.players[1];
    const b = U(g, 'ballooneer', 1, 100), k1 = U(g, 'knight', 1, 100), k2 = U(g, 'knight', 1, 100);
    k1.atk = 1; k2.atk = 1;
    const c = new Combat(g, { p, board: [b, k1, k2], tier: 2, persistent: false }, { p: o, board: [U(g, 'skel', 0, 999)], tier: 1, persistent: false });
    c.run();
    const notes = c.frames.map((f) => f.note ?? '');
    expect(notes.some((n) => n.startsWith('Ballooneer: Rally'))).toBe(true);
    expect(notes.some((n) => n.startsWith("Knight: Ballooneer's Rally"))).toBe(true); // a Knight was given it and used it
    expect(b.atk).toBe(1); // (battle-only: the army is untouched)
  });

  it('Royal Guard: Deathrattle, summon 2 Bulwarks (Golden: 4); Gelf Lanz is 10/20; Lake says Done! once it has doubled', async () => {
    const { unitCounter } = await import('../src/engine/fx');
    expect([def('gelf_lanz').atk, def('gelf_lanz').hp]).toEqual([10, 20]);
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const o = g.players[1];
      const c = new Combat(g, { p, board: [makeUnit(g, 'royal_guard', golden)], tier: 2, persistent: false }, { p: o, board: [U(g, 'skel', 99, 99)], tier: 1, persistent: false });
      c.run();
      const most = Math.max(...c.frames.map((f) => f.sides[0].filter((u) => u.cardId === 'shield_azure').length));
      expect(most).toBe(golden ? 4 : 2);
    }
    const { g } = setup();
    const lake = makeUnit(g, 'lake');
    expect(unitCounter(lake)).toBe('0/3');
    lake.mem.done = 1;
    expect(unitCounter(lake)).toBeNull(); // the card text says (Done!) instead
  });

  it('the Tavern shows 3 units at Tier 1, 4 at Tiers 2-4 and 5 at Tier 5 (plus the Spell)', async () => {
    const { reroll } = await import('../src/engine/game');
    const { CONFIG } = await import('../src/engine/core');
    expect(CONFIG.shopSize).toEqual([0, 3, 4, 4, 4, 5]);
    const { g, p } = setup();
    for (const t of [1, 2, 5]) { p.tier = t; reroll(g, p); expect(p.shop.filter((u) => !isSpell(u)).length).toBe(t === 1 ? 3 : t === 5 ? 5 : 4); }
  });

  it('Sapling: Arrive: Gain 1 Gold next turn (Golden: 2)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.board = []; p.goldNextTurn = 0; p.hand = [makeUnit(g, 'sapling', golden)];
      play(g, p, 0, 0);
      expect(p.goldNextTurn).toBe(golden ? 2 : 1);
    }
  });

  it('Root: Arrive: from now on, each Refresh gives a random Tavern unit +6/+6 (Golden: twice)', async () => {
    const { reroll } = await import('../src/engine/game');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.tier = 1; p.board = []; p.hand = [makeUnit(g, 'root', golden)];
      play(g, p, 0, 0);
      p.gold = 99;
      reroll(g, p);
      const extra = p.shop.filter((u) => !isSpell(u)).reduce((s, u) => s + u.atk - def(u.cardId).atk, 0);
      expect(extra).toBe(6 * (golden ? 2 : 1));
    }
  });

  it('Root: the start-of-turn refresh counts too (Tinker only on your own Refresh); a frozen Tavern is not refreshed', () => {
    const { g, p } = setup();
    p.tier = 1; p.board = [makeUnit(g, 'tinker')]; p.hand = [];
    p.rootRefresh = 1; p.frozen = false;
    startTurn(g, p);
    const extra = (q: Unit) => q.atk - def(q.cardId).atk;
    const buffed = p.shop.filter((u) => !isSpell(u) && extra(u) > 0);
    expect(buffed.length).toBe(1);
    expect(extra(buffed[0])).toBe(6);
    expect(buffed[0].kw.filter((k) => !def(buffed[0].cardId).keywords.includes(k))).toEqual([]);
    p.frozen = true;
    const before = p.shop.map((u) => [u.uid, u.atk]);
    startTurn(g, p);
    expect(p.shop.map((u) => [u.uid, u.atk])).toEqual(before);
  });

  it('Root: every Root lands on the same Shop unit (each Tinker picks its own), all at once, with no effects played one by one', async () => {
    const { reroll } = await import('../src/engine/game');
    const { g, p } = setup();
    p.tier = 3; p.board = [makeUnit(g, 'tinker')]; p.hand = [];
    p.rootRefresh = 6; // three Golden Roots played
    p.gold = 99; p.fx = [];
    reroll(g, p);
    const buffed = p.shop.filter((u) => !isSpell(u) && u.atk > def(u.cardId).atk);
    expect(buffed.length).toBe(1);
    expect(buffed[0].atk - def(buffed[0].cardId).atk).toBe(36);
    expect(p.shop.some((x) => x.kw.some((k) => ['venomous', 'divineShield', 'reborn'].includes(k) && !def(x.cardId).keywords.includes(k)))).toBe(true);
    expect(p.fx.length).toBe(0);
  });

  it('Sword (T1 Spell, 1): +4 Attack on a unit; Swordfactory (T4, 2): 3 Swords; Favor (T4, 2): that faction +3/+3 in the Tavern for good', async () => {
    const { reroll } = await import('../src/engine/game');
    expect([def('sword').spell, def('sword').tier, def('sword').cost]).toEqual([true, 1, 1]);
    expect([def('swordfactory').tier, def('swordfactory').cost, def('favor').tier, def('favor').cost]).toEqual([4, 2, 4, 2]);
    const { g, p } = setup();
    const k = makeUnit(g, 'knight');
    p.board = [k]; p.hand = [makeUnit(g, 'sword'), makeUnit(g, 'swordfactory'), makeUnit(g, 'favor')];
    play(g, p, 0, 0, k.uid);
    expect(k.atk).toBe(def('knight').atk + 4);
    play(g, p, 0, 0);
    expect(p.hand.filter((u) => u.cardId === 'sword').length).toBe(3);
    play(g, p, 0, 0, k.uid); // Favor on the Azure Knight
    p.tier = 5; p.gold = 99;
    for (let i = 0; i < 6; i++) {
      reroll(g, p);
      for (const u of p.shop.filter((x) => !isSpell(x))) {
        const extra = u.atk - def(u.cardId).atk;
        if (isTribe(u, 'azure')) expect(extra).toBeGreaterThanOrEqual(3); else expect(extra).not.toBe(3);
      }
    }
  });

  it('Omni-Gem: gain 2 random Gems, and every Gem is improved for the rest of the game', async () => {
    const { gemLevel, GEMS } = await import('../src/engine/effects');
    const { g, p } = setup();
    p.board = []; p.hand = [makeUnit(g, 'omni_gem')]; p.discovers = [];
    play(g, p, 0, 0);
    expect(p.discovers.length).toBe(0);
    expect(p.hand.length).toBe(2);
    expect(p.hand.every((u) => GEMS.includes(u.cardId))).toBe(true);
    for (const id of GEMS) expect(gemLevel(p, id)).toBe(1);
  });

  it('defeating an opponent: Discover a unit from their army, kept as it was', async () => {
    const { discoverFromDefeated, chooseDiscover } = await import('../src/engine/game');
    const { g, p } = setup();
    const them = g.players[1];
    const k = makeUnit(g, 'knight'); k.atk = 20; k.hp = 30; k.ench = [{ s: 'Test', a: 15, h: 25 }];
    them.board = [k]; p.hand = []; p.discovers = [];
    discoverFromDefeated(g, p, them);
    expect(p.discovers[0].options).toEqual(['knight']);
    chooseDiscover(g, p, 0);
    const got = p.hand.find((u) => u.cardId === 'knight')!;
    expect([got.atk, got.hp]).toEqual([20, 30]);
    expect(got.ench?.[0].s).toBe('Test');
    expect(got.uid).not.toBe(k.uid);
  });

  it('defeating the last opponent wins the game: no Discover from their army', () => {
    const { g, p } = setup();
    for (const o of g.players.slice(2)) { o.alive = false; o.health = 0; }
    const them = g.players[1];
    them.health = 1; them.board = [U(g, 'knight', 1, 1)];
    p.board = [U(g, 'knight', 200, 200)]; p.discovers = [];
    p.nextOpponent = 1; them.nextOpponent = 0;
    endTurn(g);
    expect(them.alive).toBe(false);
    expect(g.phase).toBe('over');
    expect(p.discovers.length).toBe(0);
  });

  it('Chosen Name is 5/5', () => { expect([def('chosen_name').atk, def('chosen_name').hp]).toEqual([5, 5]); });

  it('Igloo Tank (Tier 3 Azure 1/8 Taunt): each Azure unit appearing in the Tavern: it and the Igloo get +2 Attack', async () => {
    const { reroll } = await import('../src/engine/game');
    expect([def('igloo_tank').tribe, def('igloo_tank').tier, def('igloo_tank').atk, def('igloo_tank').hp, def('igloo_tank').keywords]).toEqual(['azure', 3, 1, 8, ['taunt']]);
    const { g, p } = setup();
    const ig = makeUnit(g, 'igloo_tank');
    p.board = [ig]; p.tier = 5; p.gold = 99;
    let azure = 0;
    for (let i = 0; i < 15; i++) {
      reroll(g, p);
      for (const u of p.shop.filter((x) => isTribe(x, 'azure'))) { azure++; expect(u.atk).toBe(def(u.cardId).atk + 2); }
    }
    expect(azure).toBeGreaterThan(0);
    expect(ig.atk).toBe(1 + 2 * azure);
  });

  it('Hack Factory (Tier 2 Alcove 2/3): End of Turn, the unit to its left becomes a random unit exactly one Tier higher (Golden: two)', async () => {
    const { endTurnEffects } = await import('../src/engine/game');
    expect([def('hack_factory').tribe, def('hack_factory').tier, def('hack_factory').atk, def('hack_factory').hp]).toEqual(['alcove', 2, 2, 3]);
    for (let seed = 1; seed < 40; seed++) {
      const { g, p } = setup(seed);
      const l = makeUnit(g, 'ash'), hf = makeUnit(g, 'hack_factory'), r = makeUnit(g, 'skeleton');
      const t0 = def(l.cardId).tier;
      p.board = [l, hf, r];
      endTurnEffects(g, p);
      expect(def(l.cardId).tier).toBe(t0 + 1);
      expect(def(l.cardId).spell).toBeFalsy();
      expect([l.atk, l.hp]).toEqual([def(l.cardId).atk, def(l.cardId).hp]);
      expect(r.cardId).toBe('skeleton');
      endTurnEffects(g, p); // next turn: one more
      expect(def(l.cardId).tier).toBe(t0 + 2);
    }
    // Golden: two Tiers higher
    for (let seed = 1; seed < 30; seed++) {
      const { g, p } = setup(seed);
      const l = makeUnit(g, 'ash'), hf = makeUnit(g, 'hack_factory', true), r = makeUnit(g, 'skeleton');
      const t0 = def(l.cardId).tier;
      p.board = [l, hf, r];
      endTurnEffects(g, p);
      expect(def(l.cardId).tier).toBe(t0 + 2);
      expect(r.cardId).toBe('skeleton');
    }
  });

  it('Faris (Tier 2 Neutral 6/1): +3 Attack and Bubble whenever a friendly unit is summoned in battle', () => {
    const { g, p } = setup();
    const o = g.players[1];
    const f = U(g, 'faris', 6, 1);
    const c = new Combat(g, { p, board: [makeUnit(g, 'skeleton'), f], tier: 2, persistent: false }, { p: o, board: [U(g, 'skel', 1, 99)], tier: 1, persistent: false });
    c.run();
    const after = c.frames.find((fr) => (fr.note ?? '').startsWith('Summon Skel'));
    const fr = after!.sides[0].find((u) => u.cardId === 'faris')!;
    expect(fr.atk).toBeGreaterThanOrEqual(6 + 3);
    expect(fr.kw).toContain('divineShield');
  });

  it('Deathberry Bush (Tier 4 Neverending 1/8): summons in battle happen twice (Golden: 3 times)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const o = g.players[1];
      const c = new Combat(g, { p, board: [makeUnit(g, 'skeleton'), makeUnit(g, 'deathberry_bush', golden)], tier: 4, persistent: false }, { p: o, board: [U(g, 'skel', 1, 999)], tier: 1, persistent: false });
      c.run();
      const most = Math.max(...c.frames.map((fr) => fr.sides[0].filter((u) => u.cardId === 'skel').length));
      expect(most).toBe(golden ? 6 : 4); // Skeleton's 2 Skels, each summoned 2x (3x)
    }
  });

  it('Reborn counts as a summon: Faris reacts; Deathberry Bush does not double it (not a Deathrattle)', () => {
    const { g, p } = setup();
    const o = g.players[1];
    const rb = U(g, 'ash', 1, 1); rb.kw = ['reborn'];
    const f = U(g, 'faris', 6, 50);
    const c = new Combat(g, { p, board: [rb, f, makeUnit(g, 'deathberry_bush')], tier: 4, persistent: false }, { p: o, board: [U(g, 'skel', 1, 999)], tier: 1, persistent: false });
    c.run();
    const i = c.frames.findIndex((fr) => (fr.note ?? '').includes('Reborn'));
    expect(i).toBeGreaterThan(-1);
    expect(c.frames.slice(i).some((x) => x.sides[0].filter((u) => u.cardId === 'ash').length === 2)).toBe(false);
    const fr = c.frames[i];
    expect(fr.sides[0].find((u) => u.cardId === 'faris')!.kw).toContain('divineShield');
  });

  it("Alabaster doesn't give Reborn again to a unit coming back from Reborn", () => {
    const { g, p } = setup();
    const o = g.players[1];
    const rb = U(g, 'ash', 1, 1); rb.kw = ['reborn'];
    const c = new Combat(g, { p, board: [rb, U(g, 'alabaster', 1, 999)], tier: 4, persistent: false }, { p: o, board: [U(g, 'skel', 5, 999)], tier: 1, persistent: false });
    c.run();
    expect(c.frames.filter((fr) => (fr.note ?? '').startsWith('Ash: Reborn')).length).toBe(1);
  });

  it('Castleabra (Tier 3 Neverending 4/4): Deathrattle: Neverending units +1/+1 for the rest of the game, everywhere they show', async () => {
    const { effStats } = await import('../src/engine/core');
    expect([def('castleabra').tribe, def('castleabra').tier, def('castleabra').atk, def('castleabra').hp]).toEqual(['neverending', 3, 4, 4]);
    expect([def('skeleton').name, def('thicket').name, def('sickle').tribe]).toEqual(['Party Guy', 'Earthen Husk', 'cloister']);
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const o = g.players[1];
      const ne = U(g, 'skeleton', 1, 50), other = U(g, 'knight', 1, 50);
      // a practice battle changes nothing for later
      new Combat(g, { p, board: [makeUnit(g, 'castleabra', golden), ne, other], tier: 3, persistent: false }, { p: o, board: [U(g, 'skel', 99, 999)], tier: 1, persistent: false }).run();
      expect(p.tribeHp?.neverending ?? 0).toBe(0);
      const c = new Combat(g, { p, board: [makeUnit(g, 'castleabra', golden), ne, other], tier: 3, persistent: true }, { p: o, board: [U(g, 'skel', 99, 999)], tier: 1, persistent: false });
      c.run();
      const m = golden ? 2 : 1;
      // in that battle: the living Neverending unit got it right away
      const f = c.frames.find((fr) => (fr.note ?? '').startsWith('Castleabra'))
        ?? c.frames.find((fr) => !fr.sides[0].some((u) => u.cardId === 'castleabra'));
      const pg = f!.sides[0].find((u) => u.cardId === 'skeleton');
      if (pg) expect(pg.atk).toBe(1 + m);
      // and from now on, anywhere: army, hand, Tavern, Discovers
      for (const zone of ['board', 'hand', 'shop'] as const) {
        expect(effStats(p, makeUnit(g, 'skeleton'), zone)).toMatchObject({ atk: def('skeleton').atk + m, hp: def('skeleton').hp + m });
        expect(effStats(p, makeUnit(g, 'knight'), zone)).toMatchObject({ atk: def('knight').atk, hp: def('knight').hp });
      }
    }
  });

  it('"have" bonuses (Ashlie) just become true: no buff animation on the units; given stats (Sword) still animate', () => {
    const { g, p } = setup();
    p.human = true; g.simulateAll = false; p.fx = [];
    const ne = U(g, 'skeleton', 1, 1);
    p.board = [ne]; p.hand = [makeUnit(g, 'ashlie')];
    play(g, p, 0, 1);
    expect((p.fx ?? []).flatMap((e) => e.buffs).filter((b) => b.uid === ne.uid)).toEqual([]);
    p.fx = []; p.hand = [makeUnit(g, 'sword')];
    play(g, p, 0, 0, ne.uid); // the Sword Spell: +4 Attack on the chosen unit: that animates
    expect((p.fx ?? []).flatMap((e) => e.buffs).some((b) => b.uid === ne.uid && b.atk === 4)).toBe(true);
  });
});

describe('Enchantments: where a unit\'s gains came from', () => {
  it('a Spell, a Tavern buff and a triple note their source', async () => {
    const { ownerBonusParts } = await import('../src/engine/core');
    const { g, p } = setup();
    const a = U(g, 'skel', 1, 1), b = U(g, 'skel', 1, 1), c = U(g, 'skel', 1, 1);
    p.board = [a];
    p.hand = [makeUnit(g, 'red_gem')];
    play(g, p, 0, 0);
    expect(a.ench).toEqual([{ s: 'Red Gem', a: 1, h: 0 }]);
    p.hand = [makeUnit(g, 'tourmaline')];
    play(g, p, 0, 0, a.uid);
    expect(a.ench?.find((e) => e.s === 'Blue Gem')).toMatchObject({ a: 1, h: 1, k: ['divineShield'] });
    p.board = [a, b]; p.hand = [c];
    checkTriples(g, p);
    const gold = [...p.board, ...p.hand].find((u) => u.golden)!;
    expect(gold.ench?.map((e) => e.s).sort()).toEqual(['Blue Gem', 'Red Gem']);
    // "have" bonuses: shown with their source, everywhere
    p.tribeAtk.neverending = 3;
    (await import('../src/engine/core')).noteHave(p, 'tribe:neverending', 'Ashlie', 1, 0);
    (await import('../src/engine/core')).noteHave(p, 'tribe:neverending', 'Romance', 2, 0);
    const parts = ownerBonusParts(p, makeUnit(g, 'bramble'));
    expect(parts.map((x) => [x.s, x.a, x.everywhere])).toEqual([['Ashlie', 1, true], ['Romance', 2, true]]);
  });
});

describe('Shotgun', () => {
  it('whenever you play a Spell, your other units get +1 Attack (Golden +2)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const s = makeUnit(g, 'shotgun', golden), a = U(g, 'skel', 1, 1), b = U(g, 'skel', 1, 1);
      p.board = [s, a, b];
      p.hand = [makeUnit(g, 'red_gem')];
      play(g, p, 0, 0, a.uid); // (the Red Gem: +1 Attack to a)
      const m = golden ? 2 : 1;
      expect([a.atk, b.atk]).toEqual([1 + 1 + m, 1 + m]);
      expect(s.atk).toBe(def('shotgun').atk * m);
      expect(a.ench?.find((e) => e.s === 'Shotgun')).toMatchObject({ a: m });
    }
  });
});

describe('End of Turn runs once', () => {
  it('Hack Factory transforms the unit on its left once per End of Turn', async () => {
    const { EFFECTS } = await import('../src/engine/effects');
    const { endTurn } = await import('../src/engine/game');
    const { g, p } = setup(11);
    for (const q of g.players) { q.board = []; q.hand = []; }
    const rg = makeUnit(g, 'roll_guard');
    p.board = [rg, makeUnit(g, 'hack_factory')];
    let calls = 0;
    const orig = EFFECTS.hack_factory.endTurn!;
    EFFECTS.hack_factory.endTurn = (c) => { calls++; orig(c); };
    try { endTurn(g); } finally { EFFECTS.hack_factory.endTurn = orig; }
    expect(calls).toBe(1);
    expect(def(rg.cardId).tier).toBeGreaterThan(def('roll_guard').tier);
  });
});

describe('Tripplyxth', () => {
  it('Tier 5 Spell (6): with 2 copies of a unit, get the third (and it goes Golden)', async () => {
    const { validTargets } = await import('../src/engine/game');
    const { g, p } = setup();
    p.gold = 50;
    const a = makeUnit(g, 'knight'), b = makeUnit(g, 'knight'), lone = makeUnit(g, 'pyro');
    p.board = [a, lone]; p.hand = [b, makeUnit(g, 'tripplyxth')];
    expect(def('tripplyxth')).toMatchObject({ tier: 5, cost: 6, spell: true });
    expect(validTargets(p, 'tripplyxth')).toEqual([a]); // only a unit you have exactly 2 of
    play(g, p, 1, 0, a.uid);
    expect([...p.board, ...p.hand].some((u) => u.cardId === 'knight' && u.golden)).toBe(true);
  });
});
