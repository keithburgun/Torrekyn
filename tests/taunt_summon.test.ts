import { describe, it, expect } from 'vitest';
import { newGame, play, endTurnEffects, buy, sell, reroll, gainCard } from '../src/engine/game';
import { makeUnit, def, CARDS, isTribe } from '../src/engine/core';
import { Combat } from '../src/engine/combat';
import { gemLevel, EFFECTS } from '../src/engine/effects';
import { peebSync } from '../src/engine/fx';
import { pickTrinket, TRINKETS } from '../src/engine/heroes';
// a test-only Trinket: +3/+3 to your units at Start of Combat (what Bannerlord's Standard used to do)
if (!TRINKETS.some((t) => t.id === 'test_soc33')) TRINKETS.push({ id: 'test_soc33', name: 'Test +3/+3', cost: 0, greater: true, text: '', soc: (_c, s) => { for (const u of s.units) { u.atk += 3; u.hp += 3; } } });
import type { GameState, Player, Tribe, Unit } from '../src/engine/types';

function setup(seed = 11, tribes?: Tribe[]) {
  const g = newGame(seed, 'You', tribes);
  for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.quests = []; }
  const p = g.players[0];
  p.tier = 5; p.gold = 50; p.board = []; p.hand = [];
  return { g, p, o: g.players[1] };
}
const U = (g: GameState, id: string, atk?: number, hp?: number, golden = false) => {
  const x = makeUnit(g, id, golden);
  if (atk !== undefined) x.atk = atk;
  if (hp !== undefined) x.hp = hp;
  return x;
};
const fight = (g: GameState, p: Player, o: Player, mine: Unit[], theirs: Unit[]) =>
  new Combat(g, { p, board: mine, tier: p.tier, persistent: true }, { p: o, board: theirs, tier: 1, persistent: false });

describe('summons do not inherit Taunt from the unit whose Deathrattle made them', () => {
  for (const how of ['own', 'pink gem'] as const) it(`3D Printer with Taunt (${how}): its Twinbot has no Taunt`, async () => {
    const { g, p, o } = setup();
    let pr = U(g, 'printer_3d', 1, 1);
    if (how === 'own') pr.kw = ['taunt'];
    else {
      const { play } = await import('../src/engine/game');
      p.board = [pr]; p.hand = [U(g, 'pink_gem')];
      expect(play(g, p, 0, 0, pr.uid).ok).toBe(true);
      expect(pr.kw).toContain('taunt');
      pr.hp = 1;
    }
    const c = fight(g, p, o, [pr], [U(g, 'skel', 5, 99)]);
    c.run();
    const bots = c.frames.flatMap((f) => f.sides[0]).filter((x) => /twinbot/.test(x.cardId) && x.id !== c.frames[0].sides[0][0].id);
    expect(bots.length).toBeGreaterThan(0);
    for (const b of bots) expect(b.kw ?? []).not.toContain('taunt');
  });
});
