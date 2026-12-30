/** What an effect gives you that no card shows (boons.ts) is told to the screen, in the Shop and in battle. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, activate } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { FxEvent } from '../src/engine/fx';

function setup() {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = []; p.gold = 20; p.fx = [];
  g.simulateAll = false;
  return { g, p };
}
const boons = (fx: unknown) => ((fx ?? []) as FxEvent[]).flatMap((e) => e.boons ?? []);

describe('beats', () => {
  it('Oracle: at the Refresh button, "+2 Free Refreshes"', () => {
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'oracle')];
    play(g, p, 0, 0);
    expect(boons(p.fx)).toEqual([{ at: 'refresh', text: '+2 Free Refreshes' }]);
  });
  it('Root, a Potato Gem and Platinum: the whole Shop', () => {
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'root')];
    play(g, p, 0, 0);
    p.hand = [makeUnit(g, 'ancient_name_brambor')];
    play(g, p, 0, 0);
    p.board = [makeUnit(g, 'platinum')];
    activate(g, p, 0);
    const got = boons(p.fx);
    expect(got.map((b) => b.at)).toEqual(['shop', 'shop', 'shop']);
    expect(got[1].text).toBe('Shop units: +2 Health');
  });
  it('Omni-Gem: "All Gems improved!" once, not each Gem in turn', () => {
    const { g, p } = setup();
    p.hand = [makeUnit(g, 'omni_gem')];
    play(g, p, 0, 0);
    expect(boons(p.fx)).toEqual([{ at: 'src', text: 'All Gems improved!' }]);
  });
  it('in battle: Enchantress improving your Potato Gems, Sapling\'s Gold, once each', () => {
    const { g, p } = setup();
    const e = makeUnit(g, 'andromeda_robin'); e.atk = 0; e.hp = 999; e.kw = [];
    const foe = makeUnit(g, 'skel'); foe.atk = 99; foe.hp = 5;
    p.board = [makeUnit(g, 'sapling')];
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: g.players[1], board: [foe], tier: 1, persistent: false });
    c.run();
    expect(c.frames.flatMap((f) => f.boons ?? [])).toEqual(['+1 Gold next turn']);
    const c2 = new Combat(g, { p, board: [e], tier: 1, persistent: true }, { p: g.players[1], board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    c2.snap('start');
    p.gemBonus = { ancient_name_brambor: 1 };
    c2.snap('trigger'); c2.snap('trigger');
    expect(c2.frames.flatMap((f) => f.boons ?? [])).toEqual(['Potato Gem improved']);
  });
});
