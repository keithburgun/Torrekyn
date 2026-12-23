import { describe, it, expect } from 'vitest';
import { newGame, selectHero, endTurn, human } from '../src/engine/game';
import { EXPERT, planStats } from '../src/engine/ai';
import { applyBotTurns, planningBots, takeBotTurns, type BotTurn } from '../src/engine/botTurns';

describe('bots taking their turns ahead (in the background)', () => {
  it('plans on a copy, leaves the real game alone, and fits back into it', () => {
    const g = newGame(4242);
    selectHero(g, human(g).heroOffer![0]);
    for (const p of g.players.slice(1)) p.bot = { ...EXPERT, x: { planN: 0 } };
    for (let i = 0; i < 4; i++) { human(g).discovers = []; human(g).trinketOffer = null; endTurn(g); }
    for (const p of g.players.slice(1, 3)) p.bot = { ...EXPERT, x: { planN: 4 } };
    expect(planningBots(g).length).toBe(2);
    human(g).discovers = []; human(g).trinketOffer = null;
    const json = JSON.stringify(g);
    const turns: BotTurn[] = [];
    takeBotTurns(JSON.parse(json), (t) => turns.push(JSON.parse(JSON.stringify(t))));
    expect(JSON.stringify(g)).toBe(json);
    expect(planStats.asked).toBeGreaterThan(0);
    expect(turns.map((t) => t.id)).toEqual([1, 2]);
    const total = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
    const had = applyBotTurns(g, turns);
    expect([...had]).toEqual([1, 2]);
    expect(Math.min(...Object.values(g.pool))).toBeGreaterThanOrEqual(0);
    expect(total(g.pool)).toBeGreaterThan(0);
    for (const id of had) expect(g.players[id].gold).toBeLessThan(10); // (they've spent their Gold)
    const round = g.round;
    endTurn(g, had);
    expect(g.round === round + 1 || g.phase === 'over').toBe(true);
    // unit ids stay unique
    const ids = g.players.flatMap((p) => [...p.board, ...p.hand, ...p.shop].map((u) => u.uid));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
