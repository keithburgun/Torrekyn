/** Background worker: bots take their turns here, on a copy of the game (engine/botTurns.ts). */
import { takeBotTurns } from '../engine/botTurns';
import type { GameState } from '../engine/types';

const ctx = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (m: unknown) => void };
ctx.onmessage = (e) => {
  const { key, g } = e.data as { key: string; g: string };
  takeBotTurns(JSON.parse(g) as GameState, (turn) => ctx.postMessage({ key, turn }));
  ctx.postMessage({ key, done: true });
};
