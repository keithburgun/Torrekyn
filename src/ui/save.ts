import { SAVE_VERSION } from '../engine/game';
import type { GameState } from '../engine/types';
import { store } from '../save/store';

const KEY = 'torrekin-save';

/** the game in progress (synced, so you can continue on another device) */
export function save(g: GameState) {
  store.setJSON(KEY, g);
}

export function loadSave(): GameState | null {
  const g = store.getJSON<GameState>(KEY);
  if (!g || g.version !== SAVE_VERSION) return null;
  // a match from before Corn Snail's Mission (0.16.437): its count and "done" mark had other names
  for (const pl of g.players) for (const u of [...pl.board, ...pl.hand]) {
    if (u.cardId !== 'corn_snail') continue;
    if (u.mem.spells) { u.mem.mission ??= u.mem.spells; delete u.mem.spells; }
    if (u.mem.done) { u.mem.mDone = 1; delete u.mem.done; }
  }
  return g;
}

export function clearSave() {
  store.remove(KEY);
}
