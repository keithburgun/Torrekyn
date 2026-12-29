/** "Your Spells give ... more" (Academic, Ghostmage, Seance) counts for the Spells that buff Shop units too: Potato Gem, Favor. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { gemText } from '../src/ui/view';
import { def } from '../src/engine/core';

function setup(a: number, h: number) {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = []; p.shopBuff = [];
  p.spellAtk = a; p.spellHp = h;
  return { g, p };
}
const plain = (s: string) => s.replace(/[\u2045\u2046]/g, '');

describe('the Spell bonus on Shop units', () => {
  it('Potato Gem: +1 Health more makes it 3, and the card says so', () => {
    for (const [a, h, want] of [[0, 0, '+2 Health'], [0, 1, '+3 Health'], [1, 1, '+1/+3']] as const) {
      const { g, p } = setup(a, h);
      const s = makeUnit(g, 'knight'); s.atk = s.hp = 5;
      p.shop = [s];
      p.hand = [makeUnit(g, 'ancient_name_brambor')];
      expect(plain(gemText(p, 'ancient_name_brambor', false, def('ancient_name_brambor').text))).toContain(want);
      play(g, p, 0, 0);
      expect([s.atk, s.hp]).toEqual([5 + a, 7 + h]);
      expect(p.shopBuff![0]).toMatchObject({ key: 'all', a, h: 2 + h }); // (later Shops too)
    }
  });
  it('the same when a unit plays it in battle (Planter)', () => {
    const { g, p } = setup(0, 1);
    const me = [makeUnit(g, 'organizer')], them = [makeUnit(g, 'skel')];
    new Combat(g, { p, board: me, tier: 1, persistent: true }, { p: g.players[1], board: them, tier: 1, persistent: false }).run();
    expect(p.shopBuff![0]).toMatchObject({ key: 'all', a: 0, h: 3 });
  });
  it('Favor: the bonus comes on top, and the card says so', () => {
    const { g, p } = setup(1, 2);
    const mine = makeUnit(g, 'farmer'), s = makeUnit(g, 'farmer'); s.atk = s.hp = 5;
    p.board = [mine]; p.shop = [s];
    p.hand = [makeUnit(g, 'favor')];
    expect(plain(gemText(p, 'favor', false, def('favor').text))).toContain('+4/+5');
    play(g, p, 0, 0, mine.uid);
    expect([s.atk, s.hp]).toEqual([9, 10]);
  });
});
