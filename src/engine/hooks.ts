/**
 * Links between engine files that can't import each other (effects.ts is imported by combat.ts, so it can't import
 * combat.ts back): combat.ts fills these in when it loads.
 */
import type { Body, GameState, Player, Unit } from './types';

export const shopHooks: {
  /** a unit's battle Rally, run in the Shop (Slinger) */
  rallyInShop?: (g: GameState, p: Player, u: Unit) => void;
  /** a card joined this player's hand during a battle of theirs: true if that battle is the one running */
  cardInBattle?: (p: Player) => boolean;
  /** during a battle of this player's: their units still alive in it */
  alive?: (p: Player) => (Body & { src: number | null })[] | undefined;
} = {};
