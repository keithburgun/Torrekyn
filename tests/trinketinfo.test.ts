/** What the Trinket screen explains beside each trinket. */
import { describe, it, expect } from 'vitest';
import { newGame, human } from '../src/engine/game';
import { ALL_TRIBES, def, makeUnit } from '../src/engine/core';
import { TRINKETS } from '../src/engine/heroes';
import { infoPanelHtml, trinketInfo } from '../src/ui/view';

const g = newGame(9, 'You', ALL_TRIBES), p = human(g);
const names = (id: string) => trinketInfo(id, p).cards.map((c) => def(c).name);

describe('Trinket explanations', () => {
  it('the cards a trinket names, and no others', () => {
    expect(names('orange_cab')).toEqual(['Amp Cabinet']);
    expect(names('beetle_band')).toEqual(['Beetle']);
    expect(names('creature_of_egg')).toEqual(['Egg Monster', 'Crystal Egg']);
    expect(names('arcade_fire')).toEqual([]); // ("a plain copy")
  });
  it('keywords, plural too; what the Gems are; who in your army it works with', () => {
    p.board = ['ash', 'lich', 'lich', 'knight'].map((id) => makeUnit(g, id));
    const bell = trinketInfo('gravebell', p);
    expect(bell.kws).toContain('Deathrattle');
    expect(bell.notes).toEqual([['Your Deathrattle units', 'Ash, Lich x2.']]);
    expect(trinketInfo('gem_time', p).notes.length).toBe(7);
    expect(trinketInfo('incense', p).notes).toEqual([['Your Neverending units', 'Ash, Lich x2.']]);
    expect(trinketInfo('bronze_compass', p).notes).toEqual([['Your Neverending units', 'Ash, Lich x2.']]);
  });
  it("improved Gems: the changed numbers are green, with no stray brackets round them", () => {
    p.spellAtk = 1; p.spellHp = 1;
    const html = trinketInfo('gem_time', p).notes.map(([t, x]) => infoPanelHtml(t, x)).join('');
    p.spellAtk = 0; p.spellHp = 0;
    expect(html).not.toMatch(/[\u2045\u2046]/);
    expect(html).toContain('<span class="mod-num">+3/+3</span>');
  });
  it('every trinket can be explained', () => { for (const t of TRINKETS) expect(() => trinketInfo(t.id, p)).not.toThrow(); });
});
