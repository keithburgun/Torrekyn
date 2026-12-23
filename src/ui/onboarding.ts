/**
 * Onboarding: on a fresh save the game starts small, and every match you finish (won or lost) unlocks something. Only for new
 * saves (or after Options > Clear Data): anyone with progress from before this existed has everything.
 */
import { store } from '../save/store';
import { ALL_TRIBES } from '../engine/core';
import { HEROES } from '../engine/heroes';
import type { NewGameLimits } from '../engine/game';
import type { Tribe } from '../engine/types';

const KEY = 'torrekin-onboard';
/** `n`: matches finished; `seen`: the last one whose unlocks were shown; `all`: everything was unlocked in Options */
export interface OnboardState { n: number; seen: number; all?: boolean }

export type Unlock =
  | { kind: 'choices'; n: number }
  | { kind: 'faction'; tribe: Tribe }
  | { kind: 'lesser' | 'greater' | 'daily' | 'anomalies' }
  | { kind: 'heroes'; ids: string[] };

/** the tutorial's factions */
export const START_TRIBES: Tribe[] = ['neverending', 'azure', 'kindred', 'brambor', 'cloister'];
/** no Hero Power: who you play before you've unlocked the others */
export const START_HERO = 'kerrick';

/** what finishing each match unlocks */
const TRACK: Unlock[][] = [
  /* 1 */ [{ kind: 'choices', n: 2 }, { kind: 'heroes', ids: ['zara', 'agneth_sparrow', 'tom_judith_hero', 'andromeda_robin', 'gelf_lanz', 'lori_ann_davis', 'oren_bark', 'kayasha'] }],
  /* 2 */ [{ kind: 'lesser' }, { kind: 'heroes', ids: ['robot_boy_hero', 'trevor_l'] }],
  /* 3 */ [{ kind: 'faction', tribe: 'dragons' }, { kind: 'choices', n: 3 }, { kind: 'heroes', ids: ['clover', 'omar_evans'] }],
  /* 4 */ [{ kind: 'greater' }, { kind: 'heroes', ids: ['chant', 'croh_vosh'] }],
  /* 5 */ [{ kind: 'faction', tribe: 'monsters' }, { kind: 'heroes', ids: ['bunny_wizard', 'venice_gorn'] }],
  /* 6 */ [{ kind: 'choices', n: 4 }, { kind: 'heroes', ids: ['vesper', 'derby_pocket'] }],
  /* 7 */ [{ kind: 'faction', tribe: 'alcove' }, { kind: 'heroes', ids: ['may_danaris', 'locas_clare'] }],
  /* 8 */ [{ kind: 'faction', tribe: 'demons' }, { kind: 'heroes', ids: ['bill_milton', 'eve_williams'] }],
  /* 9 */ [{ kind: 'heroes', ids: ['marn_torf', 'mazrael_bettencourt'] }],
  /* 10 */ [{ kind: 'daily' }, { kind: 'anomalies' }, { kind: 'heroes', ids: ['abragail'] }],
];
export const ONBOARD_MATCHES = TRACK.length;

/** progress from before onboarding existed (or from another device's older save): nothing is locked */
const hasProgress = () => ['torrekin-rating', 'torrekin-achievements', 'torrekin-save'].some((k) => store.get(k) !== null);

export function onboardState(): OnboardState {
  const s = store.getJSON<OnboardState>(KEY);
  if (s && typeof s.n === 'number') return { ...s, seen: s.seen ?? s.n };
  return { n: 0, seen: 0, ...(hasProgress() ? { all: true } : {}) };
}
const put = (s: OnboardState) => store.setJSON(KEY, s);

/** something is still locked */
export const onboarding = () => { const s = onboardState(); return !s.all && s.n < ONBOARD_MATCHES; };

/** a match starts: from here on this save counts as a new player's, whatever gets saved next */
export function onboardStart() { if (store.get(KEY) === null) put(onboardState()); }
/** a match (not a Daily Challenge) was finished */
export function onboardMatch() {
  const s = onboardState();
  if (!s.all && s.n < ONBOARD_MATCHES) put({ ...s, n: s.n + 1 });
}
export function unlockEverything() { put({ ...onboardState(), all: true }); }

/** what a match unlocked (1 = the first) */
export const unlocksAt = (n: number): Unlock[] => TRACK[n - 1] ?? [];
const upTo = (n: number) => TRACK.slice(0, n).flat();
/** the first match whose unlocks haven't been shown yet */
export function pendingUnlock(): number | null { const s = onboardState(); return !s.all && s.seen < s.n ? s.seen + 1 : null; }
export function unlockShown(n: number) { const s = onboardState(); put({ ...s, seen: Math.max(s.seen, n) }); }

const has = (kind: Unlock['kind']) => { const s = onboardState(); return !!s.all || upTo(s.n).some((u) => u.kind === kind); };
export const dailyUnlocked = () => has('daily');
export const anomaliesUnlocked = () => has('anomalies');

/** what a new match may use; whatever was just unlocked is sure to turn up in the next one. Nothing locked: undefined */
export function matchLimits(): NewGameLimits | undefined {
  const s = onboardState();
  if (s.all) return undefined;
  const got = upTo(s.n), fresh = unlocksAt(s.n);
  if (s.n >= ONBOARD_MATCHES) return s.n === ONBOARD_MATCHES && matchLimits.firstFull() ? { anomaly: true } : undefined;
  const heroesOf = (us: Unlock[]) => us.flatMap((u) => (u.kind === 'heroes' ? u.ids : []));
  const tribesOf = (us: Unlock[]) => us.flatMap((u) => (u.kind === 'faction' ? [u.tribe] : []));
  return {
    tribes: [...START_TRIBES, ...tribesOf(got)], newTribes: tribesOf(fresh),
    heroes: [START_HERO, ...heroesOf(got)], newHeroes: s.n > 1 ? heroesOf(fresh) : [],
    choices: got.reduce((n, u) => (u.kind === 'choices' ? u.n : n), 1),
    lesser: got.some((u) => u.kind === 'lesser') ? (fresh.some((u) => u.kind === 'lesser') ? 'sure' : 'maybe') : 'no',
    greater: got.some((u) => u.kind === 'greater') ? (fresh.some((u) => u.kind === 'greater') ? 'sure' : 'maybe') : 'no',
  };
}
/** the first match after Anomalies unlock has one (the rating's game count says whether it's been played) */
matchLimits.firstFull = () => (store.getJSON<{ games?: number }>('torrekin-rating')?.games ?? 0) === ONBOARD_MATCHES;

/** every faction and hero is on the track (checked by tests/onboarding.test.ts) */
export const trackIds = () => ({ tribes: [...START_TRIBES, ...upTo(99).flatMap((u) => (u.kind === 'faction' ? [u.tribe] : []))], heroes: [START_HERO, ...upTo(99).flatMap((u) => (u.kind === 'heroes' ? u.ids : []))], allTribes: ALL_TRIBES, allHeroes: HEROES.map((h) => h.id) });
