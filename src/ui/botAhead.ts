/** Keeps the bots' background turns (engine/botTurns.ts) going for the current turn, and hands them over at End Turn. */
import { planningBots, turnKey, type BotTurn } from '../engine/botTurns';
import type { GameState } from '../engine/types';

let worker: Worker | null = null;
let broken = false; // (no workers here: bots play their turns the quick way)
let key = '', turns: BotTurn[] = [], busy = false;
let onDone: (() => void) | null = null;
const finish = () => { busy = false; onDone?.(); };

/** start on this turn's bots (does nothing if they're already under way) */
export function botsAhead(g: GameState) {
  if (broken || g.phase !== 'shop' || g.round < 2 || key === turnKey(g) || !planningBots(g).length) return;
  if (busy) { worker?.terminate(); worker = null; } // (still on a turn nobody needs any more)
  key = turnKey(g); turns = []; busy = true;
  try {
    if (!worker) {
      worker = new Worker(new URL('./botWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const m = e.data as { key: string; turn?: BotTurn; done?: boolean };
        if (m.key !== key) return;
        if (m.turn) turns.push(m.turn);
        if (m.done) finish();
      };
      worker.onerror = (e) => { e.preventDefault?.(); broken = true; worker = null; finish(); };
    }
    worker.postMessage({ key, g: JSON.stringify({ ...g, players: g.players.map((p) => ({ ...p, fx: [] })) }) });
  } catch { broken = true; worker = null; busy = false; }
}

export const botsBusy = (g: GameState) => busy && key === turnKey(g);

/** the turns finished for this turn (any still being planned are dropped: those bots play the quick way) */
export function botsTake(g: GameState): BotTurn[] {
  if (key !== turnKey(g)) return [];
  if (busy) { worker?.terminate(); worker = null; busy = false; }
  const out = turns;
  key = ''; turns = []; onDone = null;
  return out;
}

/** wait for the bots still planning, up to `ms` */
export function botsWait(ms: number): Promise<void> {
  if (!busy) return Promise.resolve();
  return new Promise((r) => { const t = setTimeout(r, ms); onDone = () => { clearTimeout(t); r(); }; });
}
