import { expect, it } from 'vitest';
import { newGame } from '../src/engine/game';
import { PERSONAS, personaById, personaProfile, pickHero, picksHero } from '../src/engine/personas';
import learned from '../src/data/aiLearned.json';
import { HEROES } from '../src/engine/heroes';

it('the better rivals pick the better hero of three, most of the time, but not always the same', () => {
  const worth = learned.powers as Record<string, number>, ids = Object.keys(worth).sort((a, b) => worth[a] - worth[b]);
  const best = ids[0], worst = ids[ids.length - 1], mid = ids[Math.floor(ids.length / 2)];
  let r = 0; const seen: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) { r = (r + 0.6180339887) % 1; const h = pickHero([worst, mid, best], () => r); seen[h] = (seen[h] ?? 0) + 1; }
  expect(seen[best]).toBeGreaterThan(700);
  expect(seen[best]).toBeLessThan(1000);
  expect(picksHero(PERSONAS[0])).toBe(true);
  expect(picksHero(PERSONAS[PERSONAS.length - 1])).toBe(false);
});

it('every player still has a different hero, none of them from your own offer', () => {
  for (let s = 0; s < 60; s++) {
    const g = newGame(s, 'You', undefined, { rating: 500 + s * 25 });
    const heroes = g.players.slice(1).map((p) => p.hero!);
    expect(new Set(heroes).size).toBe(heroes.length);
    for (const h of heroes) { expect(g.players[0].heroOffer).not.toContain(h); expect(HEROES.some((x) => x.id === h)).toBe(true); }
  }
});

it('rivals from D.brenners up have every lesson: measured Trinkets, Refreshing for better units, Spells', () => {
  for (const id of ['mint', 'urchidscrawley', 'jjessicasax', 'robodavids', 'rothazar08', 'dbrenners', 'bogman']) {
    const f = personaProfile(personaById(id)!).f!;
    for (const k of ['trinkets', 'reroll', 'spells', 'place', 'growth']) expect(f[k], `${id} ${k}`).toBe(true);
  }
});
