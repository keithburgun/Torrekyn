/** 0.16.494: the turn judge (src/engine/value.ts): a network that predicts where a player will finish, used by the best rivals. */
import { describe, it, expect } from 'vitest';
import { newGame, selectHero, endTurn, human, startTurn } from '../src/engine/game';
import { CARDS } from '../src/engine/core';
import { EXPERT, aiTakeTurn, valueStats } from '../src/engine/ai';
import { PERSONAS, personaProfile } from '../src/engine/personas';
import { setValueModel, valueKnows, valueOf, valueReady } from '../src/engine/value';
import MODEL from '../src/data/aiValue.json';
import type { GameState } from '../src/engine/types';

const judged = { ...EXPERT, x: { ...EXPERT.x, vOn: 1, vHyb: 2, vEdge: 0.12, vDisc: 1 } };
function midGame(seed: number, turns = 6): GameState {
  const g = newGame(seed); g.simulateAll = true;
  selectHero(g, human(g).heroOffer![0]);
  for (const p of g.players) { p.human = false; p.bot = EXPERT; }
  for (let i = 0; i < turns && g.phase !== 'over'; i++) endTurn(g);
  return g;
}

describe('the turn judge', () => {
  it('the trained judge fits this version of the game (if this fails, it needs training again: DESIGN_NOTES "Turn judge")', () => {
    expect(valueReady()).toBe(true);
    const known = CARDS.filter((c) => valueKnows(c.id)).length;
    expect(known / CARDS.length).toBeGreaterThan(0.9);
    expect(valueKnows('no_such_card')).toBe(false);
  });

  it('predicts a place, and a better one for a stronger army', () => {
    const g = midGame(11);
    const p = g.players.find((x) => x.alive && x.board.length >= 3)!;
    const v = valueOf(g, p);
    expect(v).toBeGreaterThan(0.5);
    expect(v).toBeLessThan(8.5);
    const board = p.board;
    p.board = [];
    const empty = valueOf(g, p);
    p.board = board.map((u) => ({ ...u, atk: u.atk * 4, hp: u.hp * 4 }));
    const strong = valueOf(g, p);
    p.board = board;
    expect(strong).toBeLessThan(empty); // (1 = first place)
  });

  it('a rival with the judge weighs its moves on copies: nobody else is touched, and the game stays sound', () => {
    const g = midGame(23, 5);
    const p = g.players.find((x) => x.alive)!;
    p.bot = judged;
    startTurn(g, p);
    const others = JSON.stringify(g.players.filter((x) => x !== p).map((x) => ({ ...x, log: [] })));
    const asked = valueStats.asked;
    aiTakeTurn(g, p);
    expect(valueStats.asked).toBeGreaterThan(asked);
    expect(JSON.stringify(g.players.filter((x) => x !== p).map((x) => ({ ...x, log: [] })))).toBe(others);
    expect(Math.min(...Object.values(g.pool))).toBeGreaterThanOrEqual(0);
    const ids = g.players.flatMap((x) => [...x.board, ...x.hand, ...x.shop].map((u) => u.uid));
    expect(new Set(ids).size).toBe(ids.length);
    expect(p.gold).toBeGreaterThanOrEqual(0);
  });

  it('whole games with judged rivals finish, everyone placed', () => {
    const g = newGame(5150); g.simulateAll = true;
    selectHero(g, human(g).heroOffer![0]);
    g.players.forEach((p, i) => { p.human = false; p.bot = i % 2 ? judged : EXPERT; });
    for (let k = 0; g.phase !== 'over' && k < 80; k++) endTurn(g);
    expect(g.phase).toBe('over');
    expect(g.players.map((p) => p.placement).sort((a, b) => a - b)).toEqual(g.players.map((_, i) => i + 1));
  });

  it('without a trained judge, a rival set to use one plays exactly as usual', () => {
    const play = (bot: typeof EXPERT) => {
      const g = midGame(77, 4);
      const p = g.players[3];
      p.bot = bot;
      startTurn(g, p);
      aiTakeTurn(g, p);
      return JSON.stringify({ board: p.board.map((u) => [u.cardId, u.atk, u.hp]), gold: p.gold, tier: p.tier, hand: p.hand.map((u) => u.cardId) });
    };
    setValueModel({});
    try {
      expect(valueReady()).toBe(false);
      expect(play(judged)).toBe(play(EXPERT));
    } finally { setValueModel(MODEL); }
    expect(valueReady()).toBe(true);
  });

  it('a card added since the judge was trained does not stop a rival buying it', () => {
    // (the judge can say nothing of a card it never saw: there the usual move stands)
    const turn3 = (bot: typeof EXPERT) => {
      const g = midGame(31, 2);
      const p = g.players[2];
      p.bot = bot;
      const had = new Set([...p.board, ...p.hand].map((u) => u.uid));
      startTurn(g, p);
      aiTakeTurn(g, p);
      return [...p.board, ...p.hand].filter((u) => !had.has(u.uid)).map((u) => u.cardId);
    };
    const usual = turn3(EXPERT);
    expect(usual.length).toBeGreaterThan(0);
    const raw = JSON.parse(JSON.stringify(MODEL)) as { cards: string[] };
    raw.cards = raw.cards.map((id) => `old_${id}`); // (a judge that has never seen any of today's cards)
    setValueModel(raw);
    try {
      expect(valueReady()).toBe(true);
      expect(valueKnows(usual[0])).toBe(false);
      expect(turn3(judged)).toContain(usual[0]);
    } finally { setValueModel(MODEL); }
  });

  it('only the best rivals have it, the best trusting it most', () => {
    const withIt = PERSONAS.filter((x) => personaProfile(x).x?.vOn);
    expect(withIt.length).toBeGreaterThanOrEqual(1);
    expect(withIt.length).toBeLessThan(PERSONAS.length / 2);
    const best = [...PERSONAS].sort((a, b) => b.skill - a.skill)[0];
    expect(withIt).toContain(best);
    for (const x of withIt) expect(personaProfile(x).x!.vEdge).toBeGreaterThanOrEqual(personaProfile(best).x!.vEdge!);
  });
});
