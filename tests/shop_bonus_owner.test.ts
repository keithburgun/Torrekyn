/** Potato Gem and Root are for the Shop of whoever played them, never for anyone else's. */
import { describe, it, expect } from 'vitest';
import { newGame, play } from '../src/engine/game';
import { makeUnit } from '../src/engine/core';

describe('bonuses for the Shop', () => {
  it.each(['ancient_name_brambor', 'root'])('%s played by a rival changes only their Shop, and shows you nothing', (id) => {
    const g = newGame(5);
    g.anomaly = undefined; g.phase = 'shop';
    for (const p of g.players) { p.hero = undefined; p.powers = []; p.trinkets = []; p.discovers = []; p.trinketOffer = null; p.fx = []; }
    const own = (p: (typeof g.players)[number]) => JSON.stringify([p.shopBuff ?? [], p.rootRefresh ?? 0]);
    const before = g.players.map(own);
    g.players[1].hand = [makeUnit(g, id)];
    expect(play(g, g.players[1], 0, 0).ok).toBe(true);
    g.players.forEach((p, i) => (i === 1 ? expect(own(p)).not.toBe(before[i]) : expect(own(p)).toBe(before[i])));
    expect(g.players[0].fx).toEqual([]);
  });
});
