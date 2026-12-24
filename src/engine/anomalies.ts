/**
 * Anomalies: about one game in five starts with one, a rule that holds for the whole game, for every player.
 * The game keeps its id (g.anomaly) and every player carries a copy (p.anomaly), so rules that only see the player
 * (costs, sell values, Arrive counts) can check it.
 */
import type { CardDef, GameState, Player, Tribe } from './types';
import { ALL_TRIBES, SPELLS, TRIBE_NAMES } from './core';

export interface AnomalyDef { id: string; name: string; text: string }

/** how often a game has one (when they're on in Options) */
export const ANOMALY_CHANCE = 1 / 5;

export const ANOMALIES: AnomalyDef[] = [
  { id: 'double_first_buy', name: 'Two for One', text: 'The first time you buy a unit each turn, get an extra copy of it.' },
  { id: 'shop_churn', name: 'Revolving Door', text: "Units cost 2 Gold. You can't Refresh the Shop: it refreshes itself after you buy a unit." },
  { id: 'power_shuffle', name: 'Identity Crisis', text: 'At the start of each turn, Discover a different Hero Power to replace yours.' },
  { id: 'all_factions', name: 'Full House', text: 'All factions are in the Shop. It always has 6 units for sale.' },
  { id: 'penny_market', name: 'Penny Market', text: 'Start at 1 Gold. Units cost 1 Gold but sell for 0. Upgrading the Shop costs 2 less.' },
  { id: 'echo', name: 'Echoes', text: 'Your Arrives and Deathrattles trigger an extra time.' },
  { id: 'bookends', name: 'Bookends', text: "At the end of your turn, your left-most and right-most units' Attack becomes the higher of the two." },
  { id: 'shared_t5', name: 'Common Ground', text: 'At the start of the game, every player Discovers a Tier 5 unit from the same choices.' },
  { id: 'rich_start', name: 'Head Start', text: 'Start at 10 Gold.' },
  { id: 'half_health', name: 'Glass Heroes', text: 'Start at half Health.' },
  { id: 'escalator', name: 'Escalator', text: "You can't upgrade the Shop. It upgrades itself every 2 turns." },
  { id: 'only_faction', name: 'Takeover', text: 'Only one faction (and the Neutrals) is in the Shop.' },
  { id: 'free_first', name: "First One's Free", text: 'The first unit you buy each turn is free.' },
  { id: 'low_tiers', name: 'Low Ceiling', text: 'Only Shop Tiers 1 to 4 exist.' },
  { id: 'specialists', name: 'Specialists', text: 'After you upgrade the Shop, it refreshes with units of your most common faction.' },
  { id: 'no_trinkets', name: 'No Trinkets', text: 'There are no Trinkets this game.' },
  { id: 'alchemy', name: 'Alchemy', text: 'Start with an Alchemy Spell: make a friendly unit Golden.' },
];

/** a game's anomaly as shown (the faction one names its faction: "only_azure") */
export function anomalyDef(id: string | undefined): AnomalyDef | undefined {
  if (!id) return undefined;
  if (id.startsWith('only_')) {
    const t = id.slice(5) as Tribe;
    return { id, name: `${TRIBE_NAMES[t]?.split(' ')[0] ?? 'Faction'} Takeover`, text: `Only ${TRIBE_NAMES[t] ?? t} and Neutral units are in the Shop.` };
  }
  return ANOMALIES.find((a) => a.id === id);
}

/** every anomaly as listed in the Card Viewer: the faction one once per faction */
export function anomalyList(): AnomalyDef[] {
  return ANOMALIES.flatMap((a) => (a.id === 'only_faction' ? ALL_TRIBES.map((t) => anomalyDef(`only_${t}`)!) : [a]));
}

/** is this rule in place for this player (or game)? */
export const anom = (p: Player | GameState | undefined, id: string) => !!p && (id === 'only_faction' ? !!p.anomaly?.startsWith('only_') : p.anomaly === id);
/** the faction of a "Takeover" game */
export const onlyFaction = (x: Player | GameState | undefined): Tribe | undefined => (x?.anomaly?.startsWith('only_') ? (x.anomaly.slice(5) as Tribe) : undefined);

/** can this player Refresh the Shop? (Revolving Door, and the Daily's No Refreshes: no) */
export const canReroll = (p: Player) => !anom(p, 'shop_churn') && p.dailyRule !== 'no_refresh';
/** the Spells this player can be offered or given at random: no Soda (free Refreshes) when they can't Refresh */
export const spellsFor = (p: Player): CardDef[] => (canReroll(p) ? SPELLS : SPELLS.filter((d) => d.id !== 'scope'));
