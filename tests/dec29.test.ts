/** Jim, Mausoleum and Platinum as reworked on Dec 29. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, activate, reroll, startTurn, destroyUnit, play, toggleFreeze } from '../src/engine/game';
import { ALL_TRIBES, def, isSpell, makeUnit } from '../src/engine/core';
import { buyCost } from '../src/engine/heroes';
import { Combat } from '../src/engine/combat';
import { unitCounter } from '../src/engine/fx';
import type { GameState, Player } from '../src/engine/types';

function setup() {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = []; p.gold = 20;
  return { g, p };
}

describe('Jim: after the Shop is refreshed, its right-most unit gets +2 Attack and Reborn', () => {
  const units = (p: Player) => p.shop.filter((u) => !isSpell(u));
  const check = (p: Player, atk: number) => {
    const us = units(p), last = us[us.length - 1];
    expect(last.atk).toBe(def(last.cardId).atk + atk);
    expect(last.kw).toContain('reborn');
    for (const u of us.slice(0, -1)) { expect(u.atk).toBe(def(u.cardId).atk); expect(u.kw).toEqual(def(u.cardId).keywords); }
  };
  it('on your own Refresh (Golden +4; two Jims add up)', () => {
    for (const [golds, atk] of [[[false], 2], [[true], 4], [[false, false], 4]] as const) {
      const { g, p } = setup();
      p.board = golds.map((x) => makeUnit(g, 'jim', x));
      reroll(g, p);
      check(p, atk);
    }
  });
  it('at the start of a turn too, but not to a frozen Shop', () => {
    const { g, p } = setup();
    p.board = [makeUnit(g, 'jim')];
    g.round++; startTurn(g, p);
    check(p, 2);
    if (!p.frozen) toggleFreeze(p);
    const was = units(p).map((u) => u.uid + ':' + u.atk);
    g.round++; startTurn(g, p);
    expect(units(p).filter((u) => was.some((w) => w.startsWith(u.uid + ':'))).map((u) => u.uid + ':' + u.atk)).toEqual(was);
  });
  it('not from your hand, and Gems on it do nothing special any more', () => {
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'jim')];
    reroll(g, p);
    expect(units(p).every((u) => u.atk === def(u.cardId).atk)).toBe(true);
    const j = makeUnit(g, 'jim');
    p.board = [j]; p.hand = [makeUnit(g, 'purple_gem')];
    play(g, p, 0, 0, j.uid);
    expect([j.atk, j.hp]).toEqual([def('jim').atk + 2, def('jim').hp + 2]);
  });
});

describe('Mausoleum: after 15 friendly units die while it is in your hand, it becomes Golden', () => {
  const die = (g: GameState, p: Player, n: number, persistent = true) => {
    for (let left = n; left > 0; left -= 6) {
      const k = Math.min(6, left);
      const c = new Combat(g, { p, board: Array.from({ length: k }, () => makeUnit(g, 'knight')), tier: 1, persistent }, { p: g.players[1], board: [makeUnit(g, 'knight')], tier: 1, persistent: false });
      for (const u of [...c.sides[0].units]) { u.kw = []; c.damage(u, 999); }
      c.resolveDeaths();
    }
  };
  it('counts deaths in your battles and in the Shop, keeps its extra stats, and pays the Golden reward when played', () => {
    const { g, p } = setup();
    const m = makeUnit(g, 'mausoleum'); m.atk += 3;
    p.hand = [m];
    die(g, p, 13);
    expect(unitCounter(m)).toBe('13/15');
    const s = makeUnit(g, 'knight'); p.board = [s];
    destroyUnit(g, p, s, true);
    expect(m.golden).toBe(false);
    die(g, p, 1);
    expect(m.golden).toBe(true);
    expect([m.atk, m.hp]).toEqual([2 * def('mausoleum').atk + 3, 2 * def('mausoleum').hp]);
    expect(unitCounter(m)).toBeNull();
    play(g, p, 0, 0);
    expect(p.discovers.length).toBe(1);
  });
  it('not on the board, not in a battle that is not yours, not for enemy deaths', () => {
    const { g, p } = setup();
    const m = makeUnit(g, 'mausoleum'), b = makeUnit(g, 'mausoleum');
    p.hand = [m]; p.board = [b];
    die(g, p, 20, false);
    expect(m.mem.deaths ?? 0).toBe(0);
    die(g, g.players[1], 20);
    expect(m.mem.deaths ?? 0).toBe(0);
    die(g, p, 20);
    expect([m.golden, b.golden]).toEqual([true, false]);
  });
});

describe('Platinum: a flat 1 Gold off', () => {
  it('using it again, or a second one, takes no more off; it ends with the turn', () => {
    const { g, p } = setup();
    p.board = [makeUnit(g, 'platinum'), makeUnit(g, 'platinum')];
    const full = buyCost(p, 'knight');
    for (const i of [0, 1]) { expect(activate(g, p, i).ok).toBe(true); expect(buyCost(p, 'knight')).toBe(full - 1); }
    g.round++; startTurn(g, p);
    expect(buyCost(p, 'knight')).toBe(full);
  });
  it('a Golden one: 2 off, and no stacking either', () => {
    const { g, p } = setup();
    p.board = [makeUnit(g, 'platinum'), makeUnit(g, 'platinum', true), makeUnit(g, 'platinum')];
    const full = buyCost(p, 'knight');
    for (const [i, off] of [[0, 1], [1, 2], [2, 2]]) { activate(g, p, i); expect(buyCost(p, 'knight')).toBe(full - off); }
  });
});

describe('Treasure says how your last battle went', () => {
  it('lost: "(You lost your last battle.)"; won or tied: greyed out; before that is known: as printed', async () => {
    const { bigCardHtml } = await import('../src/ui/view');
    const { g, p } = setup();
    const t = makeUnit(g, 'treasure');
    const look = (lost: boolean | undefined) => { p.lostLast = lost; const h = bigCardHtml(t, '', p); return [h.includes('(You lost your last battle.)'), /class="text[^"]*\boff\b/.test(h)]; };
    expect(look(true)).toEqual([true, false]);
    expect(look(false)).toEqual([false, true]);
    expect(look(undefined)).toEqual([false, false]);
    p.lostLast = false;
    expect(bigCardHtml(makeUnit(g, 'knight'), '', p)).not.toMatch(/class="text[^"]*\boff\b/); // only Treasure
  });
});

describe('Party Priest is out of the game', () => {
  it('never in a new match or the Card Viewer, whatever the factions; a match or replay from before still loads', async () => {
    const { newGame, tidyPool } = await import('../src/engine/game') as typeof import('../src/engine/game');
    const { CARDS } = await import('../src/engine/core');
    const d = CARDS.find((c) => c.name === 'Party Priest')!;
    expect(d.token && d.hidden).toBe(true); // (no pool, Discover, "random unit" or Card Viewer takes these)
    for (let s = 0; s < 12; s++) expect(newGame(s, 'Me').pool[d.id]).toBeUndefined();
    const g = newGame(3, 'Me');
    g.pool[d.id] = 9; const knights = g.pool.knight;
    tidyPool(g);
    expect(g.pool[d.id]).toBeUndefined();
    expect(g.pool.knight).toBe(knights);
  });
});

describe('Slime becomes a Golden Tier 5 unit', () => {
  it('that gives the usual Golden reward when you play it, and its change is shown (not counted as a triple of its own kind)', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const s = makeUnit(g, 'larva', golden);
      p.hand = [s];
      p.tripleEvents = [];
      for (let t = 0; t < (golden ? 2 : 3); t++) { expect(p.hand[0]).toBe(s); startTurn(g, p); p.discovers = []; }
      const nu = p.hand[0];
      expect([nu.golden, def(nu.cardId).tier]).toEqual([true, 5]);
      const shown = p.tripleEvents.filter((e) => e.goldenUid === nu.uid);
      expect(shown.length).toBe(1);
      expect(shown[0].slime?.golden).toBe(golden);
      p.board = []; p.tier = 3; p.discovers = [];
      play(g, p, 0, 0);
      const reward = p.discovers.filter((d) => /Tier 4 unit/.test(JSON.stringify(d)));
      expect(reward.length).toBe(1);
    }
  });
});

describe('Ice Golem', () => {
  it('Avenge (3): it and the living units beside it get +10/+10 (Golden: +20/+20), nobody else', async () => {
    const { Combat } = await import('../src/engine/combat');
    const { EFFECTS } = await import('../src/engine/effects');
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const board = ['skel', 'skel', 'time_cannot_destroy', 'skel', 'skel'].map((id) => makeUnit(g, id));
      board[2].golden = golden;
      const c = new Combat(g, { p, board, tier: 1, persistent: false }, { p: g.players[1], board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
      const us = c.sides[0].units, was = us.map((u) => [u.atk, u.hp]);
      EFFECTS.time_cannot_destroy.avengeFn!(c.ctx(us[2]) as never);
      const n = golden ? 20 : 10;
      expect(us.map((u, i) => [u.atk - was[i][0], u.hp - was[i][1]])).toEqual([[0, 0], [n, n], [n, n], [n, n], [0, 0]]);
    }
  });
});

describe('Foxglove', () => {
  it('Deathrattle: a Potato Gem (Golden: 2), in battle and in the Shop; none from a practice battle', async () => {
    const { Combat } = await import('../src/engine/combat');
    const { destroyUnit } = await import('../src/engine/game');
    for (const golden of [false, true]) {
      const gems = Array(golden ? 2 : 1).fill('ancient_name_brambor');
      const { g, p } = setup();
      p.hand = []; p.board = [makeUnit(g, 'honeysuckle_brambor', golden)];
      const foe = () => { const u = makeUnit(g, 'skel'); u.atk = 99; u.hp = 99; return u; };
      const fight = (persistent: boolean) => new Combat(g, { p, board: p.board, tier: 1, persistent }, { p: g.players[1], board: [foe()], tier: 1, persistent: false }).run();
      fight(false);
      expect(p.hand).toEqual([]);
      fight(true);
      expect(p.hand.map((u) => u.cardId)).toEqual(gems);
      p.hand = [];
      destroyUnit(g, p, p.board[0], true);
      expect(p.hand.map((u) => u.cardId)).toEqual(gems);
    }
  });
});
