/**
 * Bot personas: the rivals you meet. Each has a skill (0 = beginner, 1 = the Expert bot), a play-style
 * quirk, and an Elo rating measured by having them play each other (tests/calibrate.test.ts writes
 * src/data/personaElo.json). See DESIGN_NOTES "Bots and Elo".
 */
import type { BotProfile, Tribe } from './types';
import { FEATURES, type Feature } from './ai';
import eloData from '../data/personaElo.json';

/**
 * Skill to bot profile. Expert habits switch on as skill rises, most valuable last (so the top personas
 * are the ones that position by simulation and reroll with discipline); below that, evaluation noise and
 * blunders grow, and the weakest also level their Tavern late.
 */
const UNLOCK: Record<Feature, number> = {
  triples: 0.2, hero: 0.25, discover: 0.3, tribe: 0.35, value: 0.4, freeze: 0.5, econ: 0.55, spend: 0.6, reroll: 0.65, arrange: 0.8,
  growth: 0.45, hold: 0.5, smartsell: 0.6, place: 0.7, hand: 0.3,
  level: 0, simbuy: 2, powerFirst: 2, engine: 2, plans: 2, trinkets: 0.45, // level: everyone uses the leveling curve now; simbuy/powerFirst/engine/plans never (measured not to help); trinkets: measured +100 Elo
};

export function profileForSkill(skill: number): BotProfile {
  // below 0 (the lowest-rated personas only): the same dial carried on down, everything a beginner does wrong, more so
  const s = Math.max(-1.5, Math.min(1, skill));
  const f = Object.fromEntries(FEATURES.map((k) => [k, s >= UNLOCK[k]])) as Record<string, boolean>;
  const x: Record<string, number> = {};
  if (s < 0.45) {
    // beginners level late and never on a whim
    f.level = true;
    const late = Math.round((0.45 - s) * 11);
    x.lvl3 = 4 + late; x.lvl4 = 6 + late; x.lvl5 = 8 + late; x.cheap = 0;
  }
  // beginners also wander off with gold unspent and hang on to weak units
  if (s < 0.5) { x.lazy = +Math.min(0.9, (0.5 - s) * 1.2).toFixed(2); x.keep = +((0.5 - s) * 40).toFixed(1); }
  // below 0: some turns they don't shop at all
  if (s < 0) x.idle = +Math.min(1, -s * 0.66).toFixed(2);
  return { noise: +(3 * (1 - s) ** 2).toFixed(3), blunder: +Math.min(0.9, 0.3 * (1 - s) ** 2).toFixed(3), f, x };
}

export interface Persona {
  id: string;
  /** username shown in game */
  name: string;
  skill: number;
  /** one line shown when you look at them */
  style: string;
  /** play-style quirks layered on the skill profile */
  quirk?: { tribe?: Tribe; x?: Record<string, number> };
  /** favourite factions, most liked first (a slight lean when buying) */
  favs?: Tribe[];
  /** chance to level up when it means to and it costs 4 Gold (see BotProfile.tech) */
  tech?: number;
  /** the low-rated personas: their skill is used as it is (no SKILL_FLOOR), and goes below 0 */
  raw?: boolean;
}

export const PERSONAS: Persona[] = [
  // best first
  { id: 'norikajims', name: 'norikajims', skill: 1, style: 'Plays like the house always wins. Because it does.', favs: ['dragons', 'demons', 'cloister'], tech: 0.8 },
  { id: 'sturmjurglers', name: 'sturmJurglers', skill: 0.85, style: 'Will sell their grandmother for a triple.', quirk: { x: { trip2: 80, trip1: 16 } }, favs: ['monsters', 'alcove', 'azure'], tech: 0.65 },
  { id: 'mint', name: 'mint', skill: 0.7, style: 'Thinks about positioning more than is healthy.', favs: ['cloister', 'azure', 'kindred'], tech: 0.75 },
  { id: 'robodavids', name: 'robodavids_', skill: 0.62, style: 'Never met a Refresh button they didn\'t like.', quirk: { x: { rerollBar: 1.5 } }, favs: ['demons', 'alcove', 'dragons'], tech: 0.55 },
  { id: 'urchidscrawley', name: 'UrchidScrawley', skill: 0.56, style: 'Steady, sensible, a little smug about it.', favs: ['kindred', 'azure', 'brambor'], tech: 0.7 },
  { id: 'jjessicasax', name: 'jjessica_sax', skill: 0.5, style: 'Reads every card. Twice.', favs: ['azure', 'neverending', 'cloister'], tech: 0.7 },
  { id: 'dbrenners', name: 'D.brenners', skill: 0.45, style: 'Never first, never last, always fine.', favs: ['brambor', 'kindred', 'demons'], tech: 0.65 },
  { id: 'rothazar08', name: 'Rothazar08', skill: 0.4, style: 'Plays Neverending whenever it shows up.', quirk: { tribe: 'neverending' }, favs: ['neverending', 'monsters', 'dragons'], tech: 0.6 },
  { id: 'bogman', name: 'BOGMAN_', skill: 0.35, style: 'Brambor or bust. Usually bust.', quirk: { tribe: 'brambor' }, favs: ['brambor', 'monsters', 'alcove'], tech: 0.55 },
  { id: 'dirchgavels', name: 'dirch-gavels-dds', skill: 0.3, style: 'Levels up fast and asks questions later.', quirk: { x: { lvl3: 4, lvl4: 6, lvl5: 8 } }, favs: ['dragons', 'azure', 'demons'], tech: 0.95 },
  { id: 'fhowitt', name: 's.suugyomatsu', skill: 0.25, style: 'Confident. Unclear why.', favs: ['demons', 'dragons', 'cloister'], tech: 0.85 },
  { id: 'orbath', name: 'orbath', skill: 0.2, style: 'Kindred forever.', quirk: { tribe: 'kindred' }, favs: ['kindred', 'brambor', 'azure'], tech: 0.6 },
  { id: 'chocadillydoo', name: 'chocadillydoo', skill: 0.15, style: 'Clicks fast. Thinks later.', favs: ['alcove', 'monsters', 'neverending'], tech: 0.8 },
  { id: 'vivi001', name: 'vivi_001', skill: 0.1, style: 'Sure this strategy will work eventually.', favs: ['cloister', 'kindred', 'dragons'], tech: 0.5 },
  { id: 'mintyclyve', name: 'mintyclyve', skill: 0.05, style: 'Here for the art.', favs: ['azure', 'cloister', 'alcove'], tech: 0.55 },
  { id: 'bunnihooligan', name: 'bunnihooligan', skill: 0, style: 'Just happy to be here.', favs: ['kindred', 'brambor', 'monsters'], tech: 0.6 },
  // the low-rated ladder (raw skill, down to about 500 Elo)
  { id: 'cornsnale', name: 'Cornsnale614669', skill: 0.32, raw: true, style: 'Slow and steady. Mostly slow.', favs: ['brambor', 'kindred', 'cloister'], tech: 0.5 },
  { id: 'markus', name: 'KITT', skill: 0.26, raw: true, style: 'TYPES LIKE THIS. PLAYS LIKE IT TOO.', favs: ['alcove', 'demons', 'dragons'], tech: 0.75 },
  { id: 'james', name: 'James_', skill: 0.2, raw: true, style: 'Was going to read the cards. Maybe next game.', favs: ['monsters', 'dragons', 'demons'], tech: 0.65 },
  { id: 'cloud99', name: 'Cloud99', skill: 0.08, raw: true, style: 'Not interested in your strategy.', favs: ['neverending', 'alcove', 'azure'], tech: 0.6 },
  { id: 'tifa', name: 'tifa', skill: -0.1, raw: true, style: 'Punches above her weight. Sometimes.', favs: ['monsters', 'kindred', 'alcove'], tech: 0.7 },
  { id: 'aerith', name: 'Aerith', skill: -0.3, raw: true, style: 'Picks whatever has the prettiest art.', favs: ['cloister', 'azure', 'brambor'], tech: 0.6 },
  { id: 'sephiroth', name: 'sephiroth', skill: -0.5, raw: true, style: 'Dramatic entrances. Early exits.', favs: ['neverending', 'demons', 'dragons'], tech: 0.85 },
  { id: 'douglas', name: 'douglas', skill: -0.7, raw: true, style: 'Thought this was a different game.', favs: ['alcove', 'brambor', 'monsters'], tech: 0.5 },
  { id: 'armandaxe', name: 'Armand_AXE', skill: -0.95, raw: true, style: 'Swings first. Shops never.', favs: ['monsters', 'demons', 'dragons'], tech: 0.9 },
  { id: 'michiruyamane', name: 'michiruYamane', skill: -1.2, raw: true, style: 'Mostly here for the music.', favs: ['azure', 'kindred', 'neverending'], tech: 0.55 },
  { id: 'yokokanno', name: 'yokokanno', skill: -1.35, raw: true, style: 'Improvising. Loudly.', favs: ['demons', 'alcove', 'azure'], tech: 0.75 },
  { id: 'soyooka', name: 'SOYO_OKA!', skill: -1.5, raw: true, style: 'Every game is a first game!', favs: ['kindred', 'dragons', 'cloister'], tech: 0.6 },
];

export function personaById(id: string | undefined): Persona | undefined {
  return PERSONAS.find((p) => p.id === id);
}

/**
 * Even the weakest persona plays with this much skill: below it the bots barely build an army at all, which made
 * a new player's first lobbies (always the weakest bots) far too easy.
 */
export const SKILL_FLOOR = 0.35;

/** The bot profile a persona plays with (skill profile plus quirks). */
export function personaProfile(per: Persona): BotProfile {
  const b = profileForSkill(per.raw ? per.skill : SKILL_FLOOR + (1 - SKILL_FLOOR) * per.skill);
  if (per.quirk?.x) b.x = { ...b.x, ...per.quirk.x };
  if (per.quirk?.tribe) b.tribe = per.quirk.tribe;
  if (per.favs) b.favs = per.favs;
  if (per.tech !== undefined) b.tech = per.tech;
  return b;
}

/** measured ratings (calibration run); falls back to a line from 2000 (Expert) down if missing */
const ELO = eloData as Record<string, number>;
export function personaElo(per: Persona): number {
  return ELO[per.id] ?? Math.round(1000 + per.skill * 500);
}

/** the scale: the Expert bot is 1500; a new player starts mid-ladder (rating.ts START_RATING) */
export const EXPERT_ELO = 1500;

/**
 * Matchmaking: pick rivals near a rating, like Battlegrounds. Each persona's chance falls off with its
 * distance from the rating (about halving every 135 points), with a small floor so lobbies still vary.
 */
export function matchPersonas(rating: number, n: number, rnd: () => number): Persona[] {
  const left = [...PERSONAS];
  const out: Persona[] = [];
  while (out.length < n && left.length) {
    const w = left.map((p) => Math.max(0.015, Math.exp(-(((personaElo(p) - rating) / 165) ** 2))));
    let r = rnd() * w.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < w.length - 1 && (r -= w[i]) > 0) i++;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}
