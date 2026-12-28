/** "(Used!)" after a "first ... each turn" ability once it has gone off this turn. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, play, buy, startTurn } from '../src/engine/game';
import { ALL_TRIBES, makeUnit } from '../src/engine/core';
import { usedNote } from '../src/engine/heroes';
import { bigCardHtml } from '../src/ui/view';

function setup(anomaly?: string) {
  const g = newGame(9, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  if (anomaly) g.anomaly = anomaly; else delete g.anomaly;
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.board = []; p.gold = 20;
  return { g, p };
}
const next = (g: ReturnType<typeof setup>['g'], p: ReturnType<typeof setup>['p']) => { g.round++; startTurn(g, p); };

describe('(Used!)', () => {
  it('Julia: after the first Gem, until next turn', () => {
    const { g, p } = setup();
    const j = makeUnit(g, 'library');
    p.board = [j];
    p.hand = [makeUnit(g, 'pink_gem')];
    const text = () => bigCardHtml(j, '', p);
    expect(text()).not.toContain('(Used!)');
    play(g, p, 0, 0, j.uid);
    expect(text()).toContain('(Used!)');
    expect(bigCardHtml(makeUnit(g, 'knight'), '', p)).not.toContain('(Used!)'); // only hers
    next(g, p);
    expect(text()).not.toContain('(Used!)');
  });
  it('Defensive Shell: after the first unit played, until next turn', () => {
    const { g, p } = setup();
    p.trinkets = ['defensive_shell'];
    expect(usedNote(p, 'defensive_shell')).toBe('');
    p.hand = [makeUnit(g, 'knight')];
    play(g, p, 0, 0);
    expect(p.board[0].kw).toContain('divineShield');
    expect(usedNote(p, 'defensive_shell')).toBe(' (Used!)');
    next(g, p);
    expect(usedNote(p, 'defensive_shell')).toBe('');
  });
  it('Two for One and First One\'s Free: after the first unit bought, until next turn', () => {
    for (const id of ['double_first_buy', 'free_first']) {
      const { g, p } = setup(id);
      p.shop = [makeUnit(g, 'knight')];
      expect(usedNote(p, id)).toBe('');
      expect(buy(g, p, 0).ok).toBe(true);
      expect(usedNote(p, id)).toBe(' (Used!)');
      next(g, p);
      expect(usedNote(p, id)).toBe('');
    }
  });
  it('Another Chance: once it has saved you', () => {
    const { p } = setup();
    p.trinkets = ['another_chance'];
    expect(usedNote(p, 'another_chance')).toBe('');
    (p.heroMem as Record<string, number>).anotherChanceUsed = 1;
    expect(usedNote(p, 'another_chance')).toBe(' (Used!)');
  });
});
