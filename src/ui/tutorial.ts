// The first-game tutorial: a fixed, non-random start (same factions, hero and Shops every time) with a box of text per
// step. Steps either wait for "Next" or for you to do the thing they ask; everything else on screen is dimmed and blocked
// except what the step points at.
import type { GameState, Player, Tribe } from '../engine/types';
import { def, isSpell } from '../engine/core';

export const TUT_SEED = 424242;
export const TUT_TRIBES: Tribe[] = ['neverending', 'azure', 'kindred', 'brambor', 'cloister'];
/** Kerrick has no Hero Power: nothing to explain */
export const TUT_HERO = 'kerrick';
/** the unit you buy first (its name comes from the card, so a rename can't leave the text behind) */
const FIRST = 'memory', FIRST_NAME = def(FIRST).name;
/** the Shop on each of the first three turns: units, then the Spell */
export const TUT_SHOPS: Record<number, { units: string[]; spell?: string }> = {
  1: { units: ['memory', 'skeleton', 'storyteller'], spell: 'coin' },
  2: { units: ['architect', 'lake', 'gunner'], spell: 'shield_neutral' },
  3: { units: ['hug', 'message', 'skeleton', 'bramble'], spell: 'sword' },
};

export interface TutStep {
  text: string;
  /** a "Next" button (with this label); otherwise the step waits for `done` */
  next?: string;
  done?: (g: GameState, p: Player) => boolean;
  /** what you're meant to use: lit up, with a pulsing outline (CSS selectors) */
  hi?: (g: GameState, p: Player) => string[];
  /** what the text is about: lit up only */
  look?: (g: GameState, p: Player) => string[];
  /** wait this long (ms) before the box appears, with nothing dimmed: time to see what you just did */
  delay?: number;
  /** where the box sits: 'mid' (centre), 'top' (over the Shop), 'low' (just above your hand) */
  pos?: 'mid' | 'top' | 'low';
}

const owns = (p: Player, id: string) => [...p.hand, ...p.board].some((u) => u.cardId === id);
const shopIdx = (p: Player, pred: (i: number) => boolean) => p.shop.map((_, i) => i).filter(pred).map((i) => `.card[data-zone="shop"][data-idx="${i}"]`);

export const TUT_STEPS: TutStep[] = [
  {
    text: 'Welcome to <b>Torrekin</b>! This is a drafting autobattler: each turn you buy units and add them to your army. Your army battles one of 5 other opponents each turn, and the loser takes damage. Be one of the last 3 standing to win!',
    next: 'Next',
  },
  {
    text: "Each turn starts in the <b>Shop</b>, which shows some randomly drawn units from your <b>Shop Tier</b> (shown at the top). You start at Tier 1 and can go up to Tier 6.",
    next: 'Next',
    look: (g, p) => [...shopIdx(p, (i) => !isSpell(p.shop[i])), '.tavern-keeper'],
    pos: 'mid',
  },
  {
    text: `For now, let's buy <b>${FIRST_NAME}</b>. Drag it down to your hand to buy it. Units cost 3 Gold, and you have 3.`,
    done: (g, p) => owns(p, FIRST),
    hi: (g, p) => shopIdx(p, (i) => p.shop[i].cardId === FIRST),
    look: () => ['.gold-display'],
    pos: 'mid',
  },
  {
    text: `Now drag ${FIRST_NAME} from your hand up into play, onto your army here.`,
    done: (g, p) => p.board.some((u) => u.cardId === FIRST),
    hi: () => ['.card[data-zone="hand"]', '.zone-plate:not(.hand)'],
    pos: 'top',
  },
  {
    text: "Your army is ready. Start your first battle by pressing <b>Begin Battle</b>. Battles play out on their own: just watch!",
    done: (g) => g.round >= 2,
    hi: () => ['[data-act="end-turn"]'],
    pos: 'mid',
  },
  {
    text: "Units attack a random enemy, but they take turns in a fixed order, from left to right. So you usually want your strongest units on the left. (You can drag your units to reorder them.)",
    next: 'Next',
    look: () => ['.card[data-zone="board"]'],
    pos: 'top',
  },
  {
    text: "After a battle, the player that has units left deals damage to their opponent. You deal more damage the more units you have left. Reducing an opponent's Health to 0 removes them from the game!",
    next: 'Next',
    look: () => ['.leader', '.pstrip'], // (everyone's Health: the list, or a phone's strip)
    pos: 'mid',
  },
  {
    text: "You have 4 Gold, so let's press <b>Upgrade</b> to reach Shop Tier 2, which gives you better units. (Upgrading gets 1 Gold cheaper every turn you wait.)",
    done: (g, p) => p.tier >= 2,
    hi: () => ['[data-act="upgrade"]'],
    look: () => ['.gold-display'],
    pos: 'mid',
  },
  {
    text: "That spent all your Gold (you get more each turn), so let's <b>Begin Battle</b> again.",
    done: (g) => g.round >= 3,
    hi: () => ['[data-act="end-turn"]'],
    pos: 'mid',
  },
  {
    text: 'Units have special abilities. Hover over a unit (or tap it) to read what it does, then watch how it works in battle.',
    next: 'Next',
    look: (g, p) => shopIdx(p, (i) => !isSpell(p.shop[i])),
    pos: 'mid',
  },
  {
    text: "There are also <b>Spells</b>, which give one-time bonuses. They're good when you have a little Gold left over. Try buying this <b>Sword</b>: drag it down to your hand.",
    done: (g, p) => owns(p, 'sword') || (p.spellsCast ?? 0) > 0,
    hi: (g, p) => shopIdx(p, (i) => p.shop[i].cardId === 'sword'),
    pos: 'mid',
  },
  {
    text: `Now use it: drag the Sword onto ${FIRST_NAME} to give it +4 Attack.`,
    done: (g, p) => (p.spellsCast ?? 0) > 0,
    hi: () => ['.card[data-zone="hand"]', '.card[data-zone="board"]', '.target-bar'],
    pos: 'top',
  },
  {
    text: "There are lots of units and factions. To get started, try collecting units of one faction: they often work well together. And getting 3 copies of the same unit combines them into a more powerful Golden version!",
    next: 'Next',
    delay: 1900, // (the Sword's +4 lands after about 0.8 seconds: a full second to see it)
    pos: 'mid',
  },
  {
    text: "Experiment and try different builds. You're on your own for the rest of this match. Enjoy!",
    next: "Let's go!",
    pos: 'mid',
  },
];
