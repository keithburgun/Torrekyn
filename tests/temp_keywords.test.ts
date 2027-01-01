/** 0.16.504: on a zoomed card, keywords it has for good are in the text's color; ones that wear off (a Gem's) in blue. */
import { describe, it, expect } from 'vitest';
import { newGame } from '../src/engine/game';
import { makeUnit, addKw, addTempKw } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { bigCardHtml, frameUnitView } from '../src/ui/view';

const split = (html: string) => {
  const line = html.match(/<i class="kw-extra">(.*?)<\/i>/)?.[1] ?? '';
  const temp = [...line.matchAll(/<span class="kw-temp">(.*?)<\/span>/g)].map((m) => m[1]);
  return { temp, lasting: line.replace(/<span class="kw-temp">.*?<\/span>/g, '').split(', ').filter(Boolean) };
};

describe('keywords added to a card', () => {
  it('in the Shop: lasting ones plain, temporary ones marked; a lasting one given on top makes it plain', () => {
    const g = newGame(5), u = makeUnit(g, 'skel'); u.kw = [];
    addTempKw(u, 'divineShield'); addKw(u, 'taunt');
    expect(split(bigCardHtml(u))).toEqual({ temp: ['Bubble'], lasting: ['Taunt'] });
    addKw(u, 'divineShield');
    expect(split(bigCardHtml(u))).toEqual({ temp: [], lasting: ['Bubble', 'Taunt'] });
  });
  it('in a battle: what it came in with the same way; what it gains there is temporary, unless it keeps it', () => {
    const g = newGame(5), p = g.players[0], u = makeUnit(g, 'skel'); u.kw = [];
    addTempKw(u, 'divineShield'); addKw(u, 'taunt');
    p.board = [u];
    const c = new Combat(g, { p, board: p.board, tier: 1, persistent: true }, { p: g.players[1], board: [makeUnit(g, 'skel')], tier: 1, persistent: false });
    const cu = c.sides[0].units[0];
    const now = () => { c.snap('trigger'); return split(bigCardHtml(frameUnitView(c.frames[c.frames.length - 1].sides[0][0]))); };
    expect(now()).toEqual({ temp: ['Bubble'], lasting: ['Taunt'] });
    addTempKw(cu, 'windfury', true);
    expect(now().temp).toEqual(['Bubble', 'Flurry']);
    c.perm(cu, (x) => addKw(x, 'windfury'));
    expect(now()).toEqual({ temp: ['Bubble'], lasting: ['Taunt', 'Flurry'] });
  });
});
