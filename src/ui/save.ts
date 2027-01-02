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
  // a match from before 0.16.518: what units had counted toward goals they no longer have
  for (const pl of g.players) for (const u of [...pl.board, ...pl.hand]) {
    if (u.mem.mDone && u.cardId === 'farmer') u.mem.turns = 0;
    delete u.mem.mission; delete u.mem.mDone;
    if (u.cardId === 'corn_snail') { delete u.mem.spells; delete u.mem.done; }
  }
  // a match from before Virus became a Spell (0.16.488): the ones in an army can't fight, so they go off next battle
  for (const pl of g.players) { const n = pl.board.filter((u) => u.cardId === 'virus').length; if (n) { pl.board = pl.board.filter((u) => u.cardId !== 'virus'); pl.virus = (pl.virus ?? 0) + n; } }
  return g;
}

export function clearSave() {
  store.remove(KEY);
}
