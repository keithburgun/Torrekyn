/** The Tier 6 Shop and the secret Tier 7 (December rework), and the units changed with it */
import { describe, it, expect } from 'vitest';
import { newGame, play, rollShop } from '../src/engine/game';
import { CARDS, CONFIG, def, makeUnit } from '../src/engine/core';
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

describe('Tier 6 Shop, secret Tier 7', () => {
  it('a Tier 6 Shop offers Tier 6 units but never Tier 7 ones', () => {
    const { g, p } = setup();
    p.tier = 6;
    let six = 0;
    for (let r = 0; r < 40; r++) {
      rollShop(g, p);
      for (const x of p.shop) { expect(def(x.cardId).tier).toBeLessThanOrEqual(6); if (def(x.cardId).tier === 6) six++; }
    }
    expect(six).toBeGreaterThan(0);
    expect(CARDS.filter((c) => c.tier === 7 && !c.token).length).toBeGreaterThanOrEqual(13);
  });

  it('the pool holds 15/15/13/11/9/7/5 copies of each unit by Tier', () => {
    const { g } = setup();
    for (const [id, n] of Object.entries(g.pool)) expect(n).toBe(CONFIG.copiesPerTier[def(id).tier]);
  });

  it('Disciple: Deathrattle removes Reborn from up to 2 enemy units (Golden: 4)', () => {
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const foes = Array.from({ length: 5 }, () => { const f = u(g, 'skel', 0, 99); f.kw = ['reborn']; return f; });
      const d = u(g, 'disciple', 0, 1, golden);
      const c = fight(g, p, o, [d], foes);
      c.damage(c.sides[0].units[0], 5); c.resolveDeaths();
      expect(c.sides[1].units.filter((x) => x.kw.includes('reborn')).length).toBe(5 - (golden ? 4 : 2));
    }
  });

  it('Growl: a Crystal Egg played on it plays Crystal Eggs on 3 other friendly units', () => {
    const { g, p } = setup();
    p.gold = 10;
    const gr = u(g, 'growl');
    const others = [0, 1, 2, 3].map(() => u(g, 'skel'));
    p.board = [gr, ...others]; p.hand = [u(g, 'crystal_egg')];
    const before = others.map((x) => x.atk);
    const g0 = gr.atk;
    play(g, p, 0, 0, gr.uid);
    expect(gr.atk - g0).toBe(1);
    expect(others.filter((x, i) => x.atk > before[i]).length).toBe(3);
    expect(gr.kw).not.toContain('reborn');
    // two Growls don't pass Eggs back and forth
    const { g: g2, p: p2 } = setup();
    p2.gold = 10;
    const [a, b] = [u(g2, 'growl'), u(g2, 'growl')];
    p2.board = [a, b]; p2.hand = [u(g2, 'crystal_egg')];
    const b0 = b.atk;
    play(g2, p2, 0, 0, a.uid);
    expect(b.atk - b0).toBe(1);
  });

  it('Oddity: a Tier 6 Monsters 0/60; when it takes damage, all your units +12 Attack (Golden +24)', () => {
    expect([def('oddity').tier, def('oddity').tribe, def('oddity').atk, def('oddity').hp, !!def('oddity').allTribes]).toEqual([6, 'monsters', 0, 60, false]);
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const c = fight(g, p, o, [u(g, 'oddity', 0, 60, golden), u(g, 'skel', 1, 10)], [u(g, 'skel', 1, 99)]);
      c.damage(c.sides[0].units[0], 1);
      expect(c.sides[0].units.map((x) => x.atk)).toEqual(golden ? [24, 25] : [12, 13]);
    }
  });

  it('Shinobi: Bubble; Avenge (3): 2 Green Gems on itself and it attacks at once (Golden: 4 Gems)', async () => {
    const { EFFECTS } = await import('../src/engine/effects');
    expect(EFFECTS.omar_evans.avenge).toEqual([3, 3]);
    expect([def('omar_evans').tier, def('omar_evans').atk, def('omar_evans').hp]).toEqual([6, 25, 25]);
    const { g, p, o } = setup();
    const sh = u(g, 'omar_evans', 0, 99);
    const mates = Array.from({ length: 3 }, () => u(g, 'skel', 0, 1));
    const c = fight(g, p, o, [...mates, sh], [u(g, 'skel', 0, 999)]);
    for (const m of c.sides[0].units.slice(0, 3)) c.damage(m, 5);
    c.resolveDeaths();
    const s = c.sides[0].units.find((x) => x.cardId === 'omar_evans')!;
    expect(s.kw).toContain('windfury'); // (Green Gem: Flurry)
    expect(s.kw).not.toContain('venomous');
  });

  it('Hunter: Start of Combat deals 10 damage to an enemy unit without Taunt and gives it Taunt (Golden: 2 units)', async () => {
    const { EFFECTS } = await import('../src/engine/effects');
    expect([def('hunter').tier, def('hunter').atk, def('hunter').hp]).toEqual([5, 10, 1]);
    for (const golden of [false, true]) {
      const { g, p, o } = setup();
      const foes = [u(g, 'skel', 1, 50), u(g, 'skel', 1, 50), u(g, 'skel', 1, 50), u(g, 'skel', 1, 50)];
      foes.forEach((f, i) => { f.kw = i === 0 ? ['taunt'] : []; });
      const c = fight(g, p, o, [u(g, 'hunter', 1, 50, golden)], foes);
      const s = c.sides[0];
      EFFECTS.hunter.soc!({ g, c, side: s, self: s.units[0], m: golden ? 2 : 1, p, pos: 0 });
      const hit = c.sides[1].units.filter((x) => x.hp === 40);
      expect(hit).toHaveLength(golden ? 2 : 1);
      expect(hit.every((x) => x.kw.includes('taunt'))).toBe(true);
      expect(c.sides[1].units[0].hp).toBe(50); // (the one that already had Taunt is never picked)
    }
  });

  it('Potato Lord: when you buy a unit, its Health is added to its Attack (Golden: twice)', async () => {
    const { buy } = await import('../src/engine/game');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.gold = 20; p.hand = [];
      p.board = [u(g, 'potato_lord', undefined, undefined, golden)];
      p.shop = [u(g, 'skel', 2, 5)];
      expect(buy(g, p, 0).ok).toBe(true);
      expect([p.hand[0].atk, p.hand[0].hp]).toEqual([2 + 5 * (golden ? 2 : 1), 5]);
    }
  });

  it('Authorant Venn: a Tier 7 Neutral 19/19; Arrive, Deathrattle and Rally each gain a random Tier 6 unit (Golden: 2)', async () => {
    const { triggerDeathrattleInShop, triggerRallyInShop } = await import('../src/engine/combat');
    expect([def('authorant_venn').tier, def('authorant_venn').tribe, def('authorant_venn').atk, def('authorant_venn').hp]).toEqual([7, 'neutral', 19, 19]);
    for (const golden of [false, true]) {
      const n = golden ? 2 : 1;
      const { g, p } = setup();
      p.gold = 20; p.board = []; p.hand = [u(g, 'authorant_venn', undefined, undefined, golden)];
      play(g, p, 0, 0);
      const t6 = () => p.hand.filter((x) => def(x.cardId).tier === 6).reduce((n, x) => n + (x.golden && x.mem.tripleReward ? 3 : 1), 0); // (three the same triple into a Golden)
      expect(t6()).toBe(n); // Arrive
      triggerDeathrattleInShop(g, p, p.board[0]);
      expect(t6()).toBe(2 * n); // Deathrattle
      triggerRallyInShop(g, p, p.board[0]);
      expect(t6()).toBe(3 * n); // Rally
    }
  });

  it('Returner: whenever you summon a Neverending unit, +3/+3 for good; +9/+9 if it didn\'t fit (Golden doubles)', () => {
    expect(def('returner').keywords).toEqual([]);
    for (const golden of [false, true]) {
      const m = golden ? 2 : 1;
      const { g, p, o } = setup();
      const ret = u(g, 'returner', 1, 50, golden);
      p.board = [ret];
      const c = fight(g, p, o, [ret], [u(g, 'skel', 0, 999)]);
      const s = c.sides[0];
      const cr = s.units[0];
      c.spawn(s, 'skel', false, 1); // a Neverending token
      expect([cr.atk, cr.hp]).toEqual([1 + 3 * m, 50 + 3 * m]);
      expect([ret.atk, ret.hp]).toEqual([1 + 3 * m, 50 + 3 * m]); // for good
      c.spawn(s, 'beetle', false, 1); // not Neverending: nothing
      expect(cr.atk).toBe(1 + 3 * m);
      while (s.units.filter((x) => x.hp > 0).length < 7) c.spawn(s, 'beetle', false, 1);
      c.spawn(s, 'skel', false, 1); // no room
      expect([cr.atk, cr.hp]).toEqual([1 + 12 * m, 50 + 12 * m]);
      expect([ret.atk, ret.hp]).toEqual([1 + 12 * m, 50 + 12 * m]);
    }
  });
});
