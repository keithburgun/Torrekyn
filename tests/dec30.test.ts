import { describe, expect, it } from 'vitest';
import { ALL_TRIBES, CARDS, def, isTribe, mainFaction, makeUnit } from '../src/engine/core';
import { newGame, play, selectHero, human } from '../src/engine/game';
import type { Tribe } from '../src/engine/types';

const setup = () => { const g = newGame(11); selectHero(g, 'chant'); const p = human(g); p.board = []; p.hand = []; p.discovers = []; p.powers = []; p.tier = 4; return { g, p }; };
const oneOf = (t: Tribe) => CARDS.find((c) => c.tribe === t && !c.token && !c.spell && !c.allTribes && c.tier <= 4 && !c.keywords.length)!.id;

describe('Game Designer', () => {
  it('still Discovers with an All Types Amp Cabinet (Orange Cab) in the army', () => {
    const { g, p } = setup();
    const cab = makeUnit(g, 'tom_judith'); cab.mem.allTypes = 1;
    p.board = [cab]; p.hand = [makeUnit(g, '1000_miles')];
    play(g, p, 0, 1);
    expect(p.discovers.length).toBe(1);
  });
  it('with a unit of every faction: one of a faction you have the fewest of', () => {
    const { g, p } = setup();
    const [a, ...rest] = g.tribes;
    p.board = [a, ...rest].map((t) => makeUnit(g, oneOf(t)));
    if (p.board.length < 7) p.board.push(makeUnit(g, oneOf(a)));
    p.board = p.board.slice(-6);
    const have = (t: Tribe) => p.board.filter((u) => isTribe(u, t)).length;
    const fewest = Math.min(...g.tribes.map(have));
    p.hand = [makeUnit(g, '1000_miles')];
    play(g, p, 0, p.board.length);
    expect(p.discovers.length).toBe(1);
    for (const id of p.discovers[0].options) expect(have(def(id).tribe as Tribe)).toBe(fewest);
  });
});

it("This Glow: your units +1/+1, plus your Spells' bonus", () => {
  const { g, p } = setup();
  p.board = [makeUnit(g, 'skel'), makeUnit(g, 'skel')]; p.spellAtk = 1;
  const was = p.board.map((u) => [u.atk, u.hp]);
  p.hand = [makeUnit(g, 'this_glow')];
  expect(play(g, p, 0, 0).ok).toBe(true);
  expect(p.board.map((u) => [u.atk, u.hp])).toEqual(was.map(([a, h]) => [a + 2, h + 1]));
});

it('what an army is mostly made of: more than half of it, or a mix', () => {
  const { g } = setup(), U = (id: string) => makeUnit(g, id), [a, b] = ALL_TRIBES;
  const n = (t: Tribe, k: number) => Array.from({ length: k }, () => U(oneOf(t)));
  expect(mainFaction([])).toBeUndefined();
  expect(mainFaction([...n(a, 4), ...n(b, 3)])).toBe(a);
  expect(mainFaction([...n(a, 3), ...n(b, 3)])).toBeUndefined();
  expect(mainFaction([...n(a, 3), ...n(b, 2), U('vampire'), U('vampire')])).toBeUndefined();
  const all = U('vampire'); all.mem.allTypes = 1;
  expect(mainFaction([...n(b, 2), all, U('vampire')])).toBe(b);
});
