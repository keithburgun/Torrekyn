/**
 * Effect events for the human player, so the UI can show each effect happening (src/ui/fxPlayer.ts):
 * which card (or your hero) did it, what it buffed, which cards it gave you, gold, and counters that
 * ticked up. Effects are wrapped with `withFx`; it compares your units before and after and queues an
 * event on `p.fx`. Bots and simulations skip all of this.
 */
import { addEnch, addKw, CONFIG, def, effStats, enchTotal, logName, say } from './core';
import type { GameState, Player, Unit } from './types';
import { boonDiff, boonSnap, type Boon } from './boons';

export type FxPhase = 'shop' | 'end' | 'combat' | 'start';

export interface FxEvent {
  phase: FxPhase;
  /** unit that did it (by uid), or the hero */
  src?: number;
  hero?: boolean;
  /** name to show, e.g. "Shopkeep" or "Coffee Run" */
  name: string;
  /** what kind of trigger, e.g. "Arrive", "End of turn" */
  label: string;
  buffs: { uid: number; atk: number; hp: number; kw: string[] }[];
  /** new cards in your hand / new units in your army */
  gains: number[];
  summons: number[];
  gold: number;
  goldNext: number;
  /** counters that changed: key "hero", "quest" or "u<uid>", with the new text */
  counters: { key: string; text: string }[];
  /** part of a run of repeated Arrive effects: played at double speed */
  fast?: boolean;
  /** its buffs land all at the same moment, not one after another (Bonker) */
  together?: boolean;
  /** words floated up from the source (Hill Sorc: "+1 Attack") */
  float?: string;
  /** units that became a different card (Hack Factory): shown as a fade to white and back, not as stat changes */
  transforms?: number[];
  /** cards it took out of your hand (Builder's discard): they fly into the source before what it gives comes out */
  discards?: number[];
  /** units destroyed and brought back as an exact copy (Resurrector): the old unit's uid and the copy's */
  raised?: { from: number; to: number }[];
  /** what it gave you that no card shows: free Refreshes, better Gems, bonuses in the Shop (boons.ts) */
  boons?: Boon[];
  /** the Shop unit it vacuumed up (Vacuumer): that card flies into it before its stats go up */
  vacuum?: number;
  /** other units whose ability did part of it (The Tree Man, Deathberry Bush in a Deathrattle set off in the Shop): they flash white */
  lit?: number[];
}

/** a unit's effect that changes nothing you can see on the cards (Hill Sorc): it lights up and floats `float` */
export function unitPing(g: GameState, p: Player, u: Unit, label: string, float: string) {
  if (!tracking(g, p)) return;
  (p.fx ??= []).push({ phase, src: u.uid, name: def(u.cardId).name, label, float, buffs: [], gains: [], summons: [], gold: 0, goldNext: 0, counters: [] });
}

/** a hero power that kicks in without changing anything by itself (e.g. Derby Pocket's extra Arrive): just show it */
export function heroPing(g: GameState, p: Player, name: string, label: string, float?: string) {
  if (!tracking(g, p)) return;
  (p.fx ??= []).push({ phase, hero: true, name, label, ...(float ? { float } : {}), buffs: [], gains: [], summons: [], gold: 0, goldNext: 0, counters: [] });
}

/** Progress shown on a card ("2/4"), if it has one. */
export function unitCounter(u: Unit): string | null {
  // a finished one-time ability shows no counter: its card text says "(Done!)" instead (bigCardHtml)
  if (u.cardId === 'larva') { if (u.mem.done) return null; const left = (u.golden ? 2 : 3) - (u.mem.turns ?? 0); return `${left} turn${left === 1 ? '' : 's'} left`; }
  if (u.cardId === 'farmer') { const left = 3 - (u.mem.turns ?? 0); return `${left} turn${left === 1 ? '' : 's'} left`; }
  if (u.cardId === 'mausoleum') return u.golden ? null : `${u.mem.deaths ?? 0}/15`;
  if (u.cardId === 'scout') return `T${Math.min(CONFIG.maxTier, 1 + (u.mem.age ?? 0) * (u.golden ? 2 : 1))}`;
  if (u.cardId === 'ocean_sky') { const n = (2 + (u.mem.imp ?? 0)) * (u.golden ? 2 : 1); return `+${n}/+${n}`; }
  if (u.cardId === 'commitment') { const n = (1 + (u.mem.imp ?? 0)) * (u.golden ? 2 : 1); return `+${n}/+${n}`; }
  if (u.cardId === 'green_gem') { const n = (1 + (u.mem.imp ?? 0)) * (u.golden ? 2 : 1); return `+${n}/+${n}`; }
  if (u.cardId === 'egg_of_eggs') { const left = 2 - (u.mem.turns ?? 0); return left <= 0 ? '6 Eggs' : `${left} turn${left === 1 ? '' : 's'} to 6 Eggs`; }
  if (u.cardId === 'courier') return `${u.mem.cards ?? 0}/5`;
  if (u.cardId === 'pumpkin') {
    const n = Object.entries(u.mem).filter(([k]) => k.startsWith('dr_')).reduce((s, [, v]) => s + v, 0);
    return n ? `${n} DR` : null;
  }
  return null;
}

/** set by heroes.ts: hero progress text (e.g. "Coffee Run 2/5"), so this module doesn't import heroes */
export const fxHooks: { heroProgress: (g: GameState, p: Player) => string } = { heroProgress: () => '' };

let phase: FxPhase = 'shop';
export const setFxPhase = (ph: FxPhase) => { phase = ph; };
export const getFxPhase = () => phase;

export const tracking = (g: GameState, p: Player) => p.human && !g.simulateAll;

interface Snap {
  units: Map<number, { atk: number; hp: number; kw: string[]; zone: 'board' | 'hand' | 'shop'; id?: string }>;
  gold: number;
  goldNext: number;
  counters: Map<string, string>;
}

/**
 * Where a unit's gains came from (the zoomed card's Enchantments panel): what an effect gave each of your units, less what
 * it already noted itself (addEnch). Runs for everyone, also bots and simulations, so a unit's list is the same either way.
 */
function enchSnap(p: Player) {
  const m = new Map<number, { u: Unit; id: string; atk: number; hp: number; kw: string[]; e: [number, number] }>();
  for (const u of [...p.board, ...p.hand, ...p.shop]) if (!m.has(u.uid)) m.set(u.uid, { u, id: u.cardId, atk: u.atk, hp: u.hp, kw: [...u.kw], e: enchTotal(u) });
  return m;
}
function noteEnch(p: Player, before: Map<number, { u: Unit; id: string; atk: number; hp: number; kw: string[]; e: [number, number] }>, src: string) {
  for (const u of [...p.board, ...p.hand, ...p.shop]) {
    const b = before.get(u.uid);
    if (!b || b.u !== u || b.id !== u.cardId) continue; // (a transformed unit starts over)
    const e = enchTotal(u);
    const a = u.atk - b.atk - (e[0] - b.e[0]), h = u.hp - b.hp - (e[1] - b.e[1]);
    const kw = u.kw.filter((k) => !b.kw.includes(k) && !(u.ench ?? []).some((x) => x.k?.includes(k)));
    addEnch(u, src, Math.max(0, a), Math.max(0, h), kw);
  }
}

const KW_WORD: Record<string, string> = { taunt: 'Taunt', divineShield: 'Bubble', reborn: 'Reborn', venomous: 'Doomstrike', windfury: 'Flurry', resilient: 'Resilient' };
const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);
/** an effect in words, for the Log: "Teacher (Arrive): +1/+1 to Party Guy 2/2, Sensei 6/6" */
function fxLine(p: Player, ev: FxEvent, before: Snap): string {
  const all = new Map([...p.board, ...p.hand].map((u) => [u.uid, u] as const));
  const shop = new Map(p.shop.map((u) => [u.uid, u] as const));
  const gone = new Map((p.tripleEvents ?? []).flatMap((t) => (t.units ?? []).map((s) => [s.unit.uid, s.unit] as const))); // (combined into a Golden card since)
  const name = (uid: number) => { const u = all.get(uid) ?? shop.get(uid) ?? gone.get(uid); return u ? `${logName(u)}${shop.has(uid) && !all.has(uid) ? ' (in the Shop)' : ''}` : before.units.get(uid)?.id ? def(before.units.get(uid)!.id!).name : 'a unit'; };
  const out: string[] = [];
  const groups = new Map<string, number[]>();
  for (const b of ev.buffs) {
    const what = [b.atk || b.hp ? `${signed(b.atk)}/${signed(b.hp)}` : '', ...b.kw.map((k) => KW_WORD[k] ?? k)].filter(Boolean).join(' and ');
    groups.set(what, [...(groups.get(what) ?? []), b.uid]);
  }
  if (ev.discards?.length) out.push(`took ${ev.discards.map(name).join(', ')} from your hand`);
  // (Golden Resurrector does it twice: the unit is named once, as it is now)
  if (ev.raised?.length) out.push(`${name(ev.raised[ev.raised.length - 1].to)} was destroyed and came back${ev.raised.length > 1 ? ` (x${ev.raised.length})` : ''}`);
  for (const [what, uids] of groups) out.push(`${what} to ${uids.map(name).join(', ')}`);
  if (ev.transforms?.length) out.push(`changed into ${ev.transforms.map(name).join(', ')}`);
  if (ev.gains.length) out.push(`you got ${ev.gains.map(name).join(', ')}`);
  if (ev.summons.length) out.push(`summoned ${ev.summons.map(name).join(', ')}`);
  if (ev.gold) out.push(`${signed(ev.gold)} Gold`);
  if (ev.goldNext) out.push(`${signed(ev.goldNext)} Gold next turn`);
  if (ev.boons?.length) out.push(ev.boons.map((b) => b.text).join(', '));
  const c = ev.counters.filter((x) => x.key !== 'quest').map((x) => x.text);
  if (c.length) out.push(`now ${c.join(', ')}`);
  return `${ev.name === 'Battle' ? 'Kept from the battle' : `${ev.name}${ev.label ? ` (${ev.label})` : ''}`}: ${out.join('; ')}.`;
}

function snap(g: GameState, p: Player): Snap {
  const units = new Map<number, { atk: number; hp: number; kw: string[]; zone: 'board' | 'hand' | 'shop'; id?: string }>();
  const counters = new Map<string, string>();
  // (a unit's own stats, without "your X units have +N" bonuses: those just become true, with no animation —
  // Ashlie, Romance, Castleabra, Medic, War Mech; only what's given to a unit animates)
  p.board.forEach((u) => units.set(u.uid, { atk: u.atk, hp: u.hp, kw: [...u.kw], zone: 'board', id: u.cardId }));
  p.hand.forEach((u) => units.set(u.uid, { atk: u.atk, hp: u.hp, kw: [...u.kw], zone: 'hand', id: u.cardId }));
  // the shop too, so a shop unit that gets something (Tinker) shows it; new shop units are just a Refresh
  p.shop.forEach((u) => { if (!units.has(u.uid)) units.set(u.uid, { atk: u.atk, hp: u.hp, kw: [...u.kw], zone: 'shop' }); });
  for (const u of [...p.board, ...p.hand]) {
    const c = unitCounter(u);
    if (c) counters.set(`u${u.uid}`, c);
  }
  counters.set('hero', fxHooks.heroProgress(g, p));
  counters.set('quest', p.quests.map((q) => `${q.have}/${q.need}`).join(','));
  return { units, gold: p.gold, goldNext: p.goldNextTurn, counters };
}

let depth = 0;
let together = false;
/** the effect running now destroyed this unit and brought back an exact copy */
let raised: { from: number; to: number }[] = [];
export const fxRaised = (from: number, to: number) => { if (depth > 0) raised.push({ from, to }); };
/** the effect running now: this unit's passive ability had a part in it */
let lit: number[] = [];
let vac: number | undefined;
/** (Vacuumer) the running effect took this Shop unit */
export const vacuumed = (uid: number) => { vac = uid; };
export const fxLit = (uid: number) => { if (depth > 0 && !lit.includes(uid)) lit.push(uid); };
/** the effect running now: show its buffs landing all at once */
export const fxTogether = () => { if (depth > 0) together = true; };

/**
 * Run an effect and, for the human, queue an event describing what it changed. Effects triggered from
 * inside another effect count toward the outer one.
 */
/** (the old Lake's "once this has 6 Attack, Bubble" lived here; Haunted Lake has no such rule, so nothing to check) */
/** Corn Snail: once it has 6 Health (in your army or hand), Bubble for good */
export function snailCheck(p: Player) {
  for (const zone of ['board', 'hand'] as const) for (const u of p[zone]) {
    if (u.cardId !== 'corn_snail' || u.mem.snail || effStats(p, u, zone).hp < 6) continue;
    u.mem.snail = 1;
    addKw(u, 'divineShield');
  }
}

/** Do this once the effect that's running is done, as its own moment (straight away if none is): what a unit does because of it
 *  then shows, and is listed under Enchantments, as that unit's own doing. */
const after: (() => void)[] = [];
export function afterFx(fn: () => void) { if (depth > 0) after.push(fn); else fn(); }
export function withFx<T>(g: GameState, p: Player, who: { unit?: Unit; hero?: boolean; name?: string }, label: string, fn: () => T): T {
  try { return runFx(g, p, who, label, fn); } finally { while (!depth && after.length) after.shift()!(); }
}
function runFx<T>(g: GameState, p: Player, who: { unit?: Unit; hero?: boolean; name?: string }, label: string, fn: () => T): T {
  const srcName = who.name ?? (who.unit ? def(who.unit.cardId).name : '');
  if (depth > 0) {
    depth++;
    try { return fn(); } finally { depth--; }
  }
  const eb = enchSnap(p);
  if (!tracking(g, p)) {
    depth++;
    try { return fn(); } finally { depth--; snailCheck(p); noteEnch(p, eb, srcName); peebSync(g, p); }
  }
  const before = snap(g, p), boons0 = boonSnap(p);
  vac = undefined;
  const triples0 = p.tripleEvents?.length ?? 0;
  together = false;
  raised = [];
  lit = [];
  depth++;
  try {
    return fn();
  } finally {
    depth--;
    snailCheck(p);
    noteEnch(p, eb, srcName);
    const after = snap(g, p);
    const ev: FxEvent = {
      phase, src: who.unit?.uid, hero: who.hero, name: who.name ?? (who.unit ? def(who.unit.cardId).name : ''), label,
      buffs: [], gains: [], summons: [], gold: after.gold - before.gold, goldNext: after.goldNext - before.goldNext, counters: [],
      ...(together ? { together } : {}), ...(raised.length ? { raised } : {}), ...(lit.length ? { lit } : {}),
    };
    for (const [uid, a] of after.units) {
      const b = before.units.get(uid);
      if (!b && raised.some((r) => r.to === uid)) continue; // (back again: shown by `raised`)
      if (!b) { if (a.zone !== 'shop') (a.zone === 'hand' ? ev.gains : ev.summons).push(uid); continue; }
      if (b.zone !== a.zone) continue; // just moved (played)
      // a different card now (Hack Factory): not a gain or loss of stats
      if (a.id && b.id && a.id !== b.id) { (ev.transforms ??= []).push(uid); continue; }
      const kw = a.kw.filter((k) => !b.kw.includes(k));
      if (a.atk !== b.atk || a.hp !== b.hp || kw.length) ev.buffs.push({ uid, atk: a.atk - b.atk, hp: a.hp - b.hp, kw });
    }
    // triples the effect made (Gold Banner giving the third copy)
    const trips = (p.tripleEvents ?? []).slice(triples0).filter((t) => !t.slime);
    const tripled = new Set(trips.flatMap((t) => t.uids));
    if (phase === 'shop') {
      // in the Shop the screen shows it in the order it happened: the effect's cards are drawn into your hand one at a
      // time, the ones that then combined too, and the Golden card comes from the triple, not from the effect
      for (const t of trips) {
        t.staged = true;
        const fresh = t.uids.filter((uid) => !before.units.has(uid));
        const at = ev.gains.indexOf(t.goldenUid);
        if (at >= 0) ev.gains.splice(at, 1, ...fresh); else ev.gains.push(...fresh);
      }
    }
    // (Gold next turn has its own float already)
    const boons = boonDiff(boons0, boonSnap(p)).filter((x) => !/Gold next turn/.test(x.text));
    if (boons.length) ev.boons = boons;
    if (vac !== undefined) ev.vacuum = vac;
    // a card that left your hand without going anywhere you can see (not played to your army): taken by the effect
    // (but not one that combined into a Golden card)
    for (const [uid, b] of before.units) if (b.zone === 'hand' && !after.units.has(uid) && !tripled.has(uid)) (ev.discards ??= []).push(uid);
    for (const [k, t] of after.counters) if (before.counters.get(k) !== t && t) ev.counters.push({ key: k, text: t });
    if (ev.buffs.length || ev.transforms?.length || ev.gains.length || ev.summons.length || ev.gold || ev.goldNext || ev.counters.length || ev.discards?.length || ev.raised || boons.length || ev.vacuum !== undefined) {
      (p.fx ??= []).push(ev);
      say(p, () => fxLine(p, ev, before));
    }
    peebSync(g, p);
  }
}

/**
 * Turtlepult: whenever another friendly unit gains stats (Attack and/or Health), it gains +4 Health (Golden: +8), once per
 * unit that gained. Each army unit remembers the stats it was last seen with (mem.pa, mem.pv); any rise since is a gain. Runs after every
 * shop effect and action, so nothing has to report its Health gains. A unit just played starts fresh (see play).
 * A Turtlepult's own gain counts for other Turtlepults (not itself), but only gains from the event itself: what they get
 * from this doesn't count again (once per event, no loops).
 */
let peebBusy = false;
export function peebSync(g: GameState, p: Player) {
  if (peebBusy) return;
  const delta = new Map<Unit, number>();
  let total = 0;
  for (const u of p.board) {
    const up = (u.mem.pv !== undefined && u.hp > u.mem.pv) || (u.mem.pa !== undefined && u.atk > u.mem.pa);
    if (up) { delta.set(u, 1); total++; }
    u.mem.pv = u.hp;
    u.mem.pa = u.atk;
  }
  if (total <= 0) return;
  peebBusy = true;
  try {
    // Roll Guard: after it gains stats, +1 Attack (Golden +2); that extra doesn't set it off again
    for (const rg of delta.keys()) if (rg.cardId === 'roll_guard') {
      withFx(g, p, { unit: rg }, 'Ability', () => { rg.atk += rg.golden ? 2 : 1; });
      rg.mem.pa = rg.atk;
    }
    for (const pb of p.board.filter((u) => u.cardId === 'peebnup_bubber')) {
      const others = delta.size - (delta.has(pb) ? 1 : 0);
      if (others > 0) withFx(g, p, { unit: pb }, 'Ability', () => { pb.hp += 4 * others * (pb.golden ? 2 : 1); });
      pb.mem.pv = pb.hp;
      pb.mem.pa = pb.atk;
    }
  } finally { peebBusy = false; }
}
