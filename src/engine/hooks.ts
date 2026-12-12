/**
 * Links between engine files that can't import each other (effects.ts is imported by combat.ts, so it can't import
 * combat.ts back): combat.ts fills these in when it loads.
 */
import type { GameState, Player, Unit } from './types';

export const shopHooks: {
  /** a unit's battle Rally, run in the Shop (Slinger) */
  rallyInShop?: (g: GameState, p: Player, u: Unit) => void;
} = {};
