/** Band Leader (was Songstress), Shadow Place */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, human, endTurn, endTurnEffects } from '../src/engine/game';
import { ALL_TRIBES, def, makeUnit } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import type { GameState, Unit } from '../src/engine/types';

function setup(seed = 9) {
  const g = newGame(seed, 'You', ALL_TRIBES);
  selectHero(g, human(g).heroOffer![0]);
  const p = human(g);
  p.powers = []; p.hero = undefined; p.hand = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.gold = 20;
  return { g, p };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false) => {
  const u = makeUnit(g, id, golden);
  if (atk !== undefined) u.atk = atk;
  if (hp !== undefined) u.hp = hp;
  return u;
};
const fight = (g: GameState, mine: Unit[], foes: Unit[]) => {
  const p = human(g);
  p.board = mine;
  const foe = { ...g.players[1], board: foes, hand: [], powers: [], trinkets: [] } as typeof p;
  const c = new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: foe, board: foes, tier: 1, persistent: false });
  c.run();
  return c;
};
const summoned = (c: Combat) => c.frames.filter((f) => f.note?.startsWith('Band Leader')).map((f) => f.note!.replace('Band Leader: Summon ', ''));

describe('Band Leader', () => {
  it('with room: the highest-Attack Cloister unit in hand joins, once (Golden: the top 2); it stays in your hand', () => {
    for (const golden of [false, true]) {
      const { g, p } = setup();
      p.hand = [U(g, 'owl', 3, 9), U(g, 'hunter', 20, 9), U(g, 'sickle', 10, 9), U(g, 'knight', 99, 9)]; // (Knight isn't Cloister)
      const c = fight(g, [U(g, 'songstress', 1, 500, golden)], [U(g, 'skel', 1, 300)]);
      expect(summoned(c)).toEqual(golden ? ['Hunter', 'Sickle'] : ['Hunter']);
      expect(p.hand.length).toBe(4);
    }
  });
  it('a full army: waits until something dies', () => {
    const { g, p } = setup();
    p.hand = [U(g, 'hunter', 20, 9)];
    const c = fight(g, [U(g, 'skel', 1, 1), U(g, 'songstress', 1, 500), ...[1, 2, 3, 4, 5].map(() => U(g, 'skel', 0, 500))], [U(g, 'skel', 1, 200)]);
    const at = c.frames.findIndex((f) => f.note?.startsWith('Band Leader'));
    expect(at).toBeGreaterThan(c.frames.findIndex((f) => f.kind === 'death'));
    expect(c.frames.every((f) => f.sides[0].length <= 7)).toBe(true);
  });
  it('no Cloister unit in hand: nothing', () => {
    const { g, p } = setup();
    p.hand = [U(g, 'knight', 99, 9)];
    expect(summoned(fight(g, [U(g, 'songstress', 1, 50)], [U(g, 'skel', 1, 20)]))).toEqual([]);
  });
});

describe('Shadow Place', () => {
  it('Tier 6; End of Turn: the Arrives of the units next to it, not others (Golden: twice)', () => {
    expect(def('shadow_place').tier).toBe(6);
    for (const golden of [false, true]) {
      const { g, p } = setup();
      const far = U(g, 'privateer', 1, 1), a = U(g, 'privateer', 1, 1), b = U(g, 'privateer', 1, 1);
      p.azurePlayed = 0;
      p.board = [far, U(g, 'skel', 1, 1), a, U(g, 'shadow_place', 4, 9, golden), b];
      endTurnEffects(g, p); // each Privateer Arrive: +1/+1 to your 3 Azure units
      const n = golden ? 4 : 2;
      expect([far.atk, a.atk, b.atk]).toEqual([1 + n, 1 + n, 1 + n]);
      expect(p.board[3].atk).toBe(4);
    }
  });
  it('an Arrive that Discovers waits for you in the next Shop', () => {
    const { g, p } = setup();
    const id = ['architect', 'librarian', 'command', 'intern'].find((x) => { const s = setup(); s.p.board = [U(s.g, 'shadow_place'), U(s.g, x)]; endTurnEffects(s.g, s.p); return s.p.discovers.length > 0; });
    if (!id) throw new Error('no Discover Arrive found');
    p.board = [U(g, 'shadow_place'), U(g, id)];
    endTurn(g);
    expect(p.discovers.length).toBe(1);
  });
});
