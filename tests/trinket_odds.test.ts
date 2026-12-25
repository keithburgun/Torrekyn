/** Trinkets of the faction most of your army is are offered more often */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { mainFactions, offerTrinkets, trinketDef } from '../src/engine/heroes';

describe('Trinket offers', () => {
  const army = (ids: string[]) => {
    const g = newGame(5, 'You', ALL_TRIBES);
    selectHero(g, human(g).heroOffer![0]);
    const p = human(g);
    p.trinkets = []; p.tier = 4; p.discovers = [];
    p.board = ids.map((id) => makeUnit(g, id));
    return { g, p };
  };
  it('the main faction: at least half of the army, 2 units or more', () => {
    const of = (ids: string[]) => mainFactions(army(ids).p);
    expect(of([])).toEqual([]);
    expect(of(['beetle'])).toEqual([]);
    expect(of(['spider', 'spider', 'knight'])).toEqual(['monsters']);
    expect(of(['spider', 'spider', 'knight', 'knight']).sort()).toEqual(['azure', 'monsters']);
    expect(of(['spider', 'spider', 'knight', 'owl', 'hug'])).toEqual([]);
    expect(of(['keeper', 'keeper', 'knight'])).toEqual(['neutral']);
  });
  it('mostly Monsters: Monster Trinkets come up more often; always 4 different ones', () => {
    const share = (ids: string[], greater: boolean) => {
      const { g, p } = army(ids);
      let n = 0;
      for (let i = 0; i < 3000; i++) {
        p.trinketOffer = null; offerTrinkets(g, p, greater);
        expect(new Set(p.trinketOffer!).size).toBe(4);
        n += p.trinketOffer!.filter((t) => trinketDef(t).needsTribe === 'monsters').length;
      }
      return n / 3000;
    };
    const monsters = ['spider', 'spider', 'spider', 'spider', 'knight'], mixed = ['spider', 'knight', 'owl', 'hug', 'ash'];
    for (const greater of [false, true]) {
      const a = share(monsters, greater), b = share(mixed, greater);
      console.log(greater ? 'Greater' : 'Lesser', 'Monster Trinkets per offer: mostly Monsters', a.toFixed(2), 'mixed', b.toFixed(2));
      expect(a).toBeGreaterThan(b * 1.5);
    }
  });
});
