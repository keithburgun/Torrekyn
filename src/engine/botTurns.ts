/**
 * Bots plan their turns ahead: while you play yours, a copy of the game goes to a background worker (ui/botWorker.ts),
 * where each bot takes its turn with whole-turn planning (ai.ts planStep), which is far too slow for the page itself.
 * When you end your turn, those finished turns are put into the game. A bot's turn only touches its own player, the
 * shared pool and unit ids, so that's all that is carried over.
 */
import { aiTakeTurn, plansTurns, setPlanning } from './ai';
import type { GameState, Player } from './types';

export interface BotTurn { id: number; player: Player; pool: Record<string, number>; nextUid: number }
/** which game and turn a set of planned turns is for */
export const turnKey = (g: GameState) => `${g.seed}:${g.round}:${g.replayId ?? ''}`;
/** ids given to units made in the background start this far on, clear of the ones made on your side meanwhile */
const UID_GAP = 100_000;

export const planningBots = (g: GameState) => g.players.filter((p) => !p.human && p.alive && plansTurns(p));

/** (in the worker) play every planning bot's turn on this copy of the game, handing each over as it's done */
export function takeBotTurns(g: GameState, done: (t: BotTurn) => void) {
  g.nextUid += UID_GAP;
  setPlanning(true);
  try {
    for (const p of planningBots(g)) {
      const before = { ...g.pool };
      aiTakeTurn(g, p);
      const pool: Record<string, number> = {};
      for (const id of Object.keys(g.pool)) { const d = g.pool[id] - (before[id] ?? 0); if (d) pool[id] = d; }
      done({ id: p.id, player: p, pool, nextUid: g.nextUid });
    }
  } finally { setPlanning(false); }
}

/** put the finished turns into the game; returns the bots that have had their turn (for endTurn) */
export function applyBotTurns(g: GameState, turns: BotTurn[]): Set<number> {
  const had = new Set<number>();
  for (const t of turns) {
    if (!g.players[t.id]?.alive || g.players[t.id].human) continue;
    g.players[t.id] = t.player;
    for (const [id, d] of Object.entries(t.pool)) g.pool[id] = Math.max(0, (g.pool[id] ?? 0) + d);
    g.nextUid = Math.max(g.nextUid, t.nextUid);
    had.add(t.id);
  }
  return had;
}
