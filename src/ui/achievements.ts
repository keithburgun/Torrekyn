/**
 * Achievements: 1st place with each hero and faction (and with all of them), and wins at each rating. Also the lifetime
 * counters behind the Stats screen. All of it is kept with your progress (save/store.ts).
 */
import { store } from '../save/store';
import { ALL_TRIBES, def, TRIBE_NAMES } from '../engine/core';
import { HEROES } from '../engine/heroes';
import type { GameState, Player, Tribe } from '../engine/types';
import { getRating } from './rating';

type Stats = Record<string, number>;

export interface CombatInfo { won: boolean; lost: boolean; damage: number }

export interface AchievementDef {
  id: string;
  name: string;
  group: string;
  /** how far along you are: [so far, needed] */
  have(s: Stats): [number, number];
  /** for those with several parts: the names of the ones still to do */
  left?(s: Stats): string[];
}

/** units of a faction that make an army "mostly" that faction: more than half of a full one */
const MOSTLY = 4;
export const WIN_RATINGS = [1000, 1200, 1400, 1600, 1800, 2000];
/** a win is a Victory: the top half */
const WIN_PLACE = 3;

const won = (s: Stats, key: string) => ((s[key] ?? 0) > 0 ? 1 : 0);
/** won a rated match that started with at least this rating (from the rating's own history) */
const wonAt = (elo: number) => (getRating().history.some((h) => h.place <= WIN_PLACE && h.rating - h.delta >= elo) ? 1 : 0);

export const ACHIEVEMENTS: AchievementDef[] = [
  // (the ids are those these had before 0.16.477, so what you'd already done still counts)
  ...HEROES.map((h) => ({ id: `win_${h.id}`, name: `1st place with ${h.name}`, group: 'Heroes', have: (s: Stats): [number, number] => [won(s, `heroWin:${h.id}`), 1] })),
  { id: 'all_heroes', name: '1st place with all heroes', group: 'Heroes', have: (s) => [HEROES.reduce((n, h) => n + won(s, `heroWin:${h.id}`), 0), HEROES.length],
    left: (s) => HEROES.filter((h) => !won(s, `heroWin:${h.id}`)).map((h) => h.name) },
  ...ALL_TRIBES.map((t) => ({ id: `tw_${t}`, name: `1st place with mostly ${TRIBE_NAMES[t]}`, group: 'Factions', have: (s: Stats): [number, number] => [won(s, `tribeWin:${t}`), 1] })),
  { id: 'all_factions', name: '1st place with all factions', group: 'Factions', have: (s) => [ALL_TRIBES.reduce((n, t) => n + won(s, `tribeWin:${t}`), 0), ALL_TRIBES.length],
    left: (s) => ALL_TRIBES.filter((t) => !won(s, `tribeWin:${t}`)).map((t) => TRIBE_NAMES[t]) },
  ...WIN_RATINGS.map((elo) => ({ id: `elo_${elo}`, name: `Win at ${elo} Elo`, group: 'Rating', have: (): [number, number] => [wonAt(elo), 1] })),
];

// ---------------- persistence ----------------
const KEY = 'torrekin-achievements';
interface Saved { unlocked: Record<string, number>; stats: Stats }
let saved: Saved = { unlocked: {}, stats: {} };
/** (re)read from storage: at startup, and after a cloud save brought progress from another device */
export function reloadAchievements() {
  saved = { unlocked: {}, stats: {}, ...(store.getJSON<Saved>(KEY) ?? {}) };
}
reloadAchievements();
function persist() {
  store.setJSON(KEY, saved);
}

let notify: (a: AchievementDef) => void = () => undefined;

export function onUnlock(f: (a: AchievementDef) => void) { notify = f; }
export function isUnlocked(id: string) { return !!saved.unlocked[id]; }
export function unlockedCount() { return ACHIEVEMENTS.filter((a) => isUnlocked(a.id)).length; }
export const progress = (a: AchievementDef) => a.have(saved.stats);
export const remaining = (a: AchievementDef) => a.left?.(saved.stats) ?? [];
/** every counter (for the Stats screen) */
export function allStats(): Record<string, number> { return { ...saved.stats }; }

export function bump(stat: string, n = 1) {
  saved.stats[stat] = (saved.stats[stat] ?? 0) + n;
}

/** Save the counters; unlock and announce what's been achieved. */
export function evaluate() {
  for (const a of ACHIEVEMENTS) {
    if (saved.unlocked[a.id]) continue;
    const [n, of] = progress(a);
    if (n < of) continue;
    saved.unlocked[a.id] = Date.now();
    notify(a);
  }
  persist();
}

export function recordCombat(info: CombatInfo) {
  if (info.won) { bump('combatWins'); bump('damage', info.damage); }
  if (info.lost) bump('combatLosses');
  evaluate();
}

/** has today's (or that day's) Daily Challenge been won? */
export const dailyWonOn = (date: string) => (saved.stats[`dailyWin:${date}`] ?? 0) > 0;
export const dailyTriesOn = (date: string) => saved.stats[`dailyTry:${date}`] ?? 0;

/** a Daily Challenge finished: one more try, and a win counts once per day however many times you win it */
export function recordDaily(g: GameState) {
  if (!g.daily) return;
  const d = g.daily.date;
  bump('dailyTries');
  bump(`dailyTry:${d}`);
  if (g.players[0].placement === 1 && !dailyWonOn(d)) { bump('dailyWins'); bump(`dailyWin:${d}`); }
}

const countTribe = (p: Player, t: Tribe) => p.board.filter((u) => def(u.cardId).tribe === t).length;

/** a game finished (after its rating change, so wins at a rating count at once) */
export function recordGameEnd(g: GameState) {
  const p = g.players[0];
  bump('games');
  if (p.placement === 1) bump('firsts');
  if (p.placement <= 3) bump('top3');
  if (p.hero) {
    bump(`heroPlay:${p.hero}`);
    if (p.placement === 1) bump(`heroWin:${p.hero}`);
  }
  if (p.placement === 1) for (const t of ALL_TRIBES) if (countTribe(p, t) >= MOSTLY) bump(`tribeWin:${t}`);
  evaluate();
}
