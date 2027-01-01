import { describe, expect, it } from 'vitest';
import { ALL_TRIBES, CARDS, def, isTribe, mainFaction, makeUnit } from '../src/engine/core';
import { newGame, play, selectHero, human } from '../src/engine/game';
import type { Tribe } from '../src/engine/types';

const setup = () => { const g = newGame(11); selectHero(g, 'chant'); const p = human(g); p.board = []; p.hand = []; p.discovers = []; p.powers = []; p.tier = 4; return { g, p }; };
const oneOf = (t: Tribe) => CARDS.find((c) => c.tribe === t && !c.token && !c.spell && !c.allTribes && c.tier <= 4 && !c.keywords.length)!.id;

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
