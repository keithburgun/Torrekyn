/**
 * Battle simulation, following Hearthstone: Battlegrounds conventions:
 *  - the side with more units attacks first (coin flip if equal), sides alternate;
 *  - each side's units attack left-to-right; targets are random, Taunt first;
 *  - Bubble absorbs one hit; Doomstrike kills on damage (one use); Reborn returns at 1 Health;
 *  - Flurry attacks twice; deaths resolve left-to-right, attacking side first.
 */
import { CARDS, addEnch, addKw, addTempKw, cloneUnit, def, effStats, has, isTribe, makeUnit, mult, ownerBonus, pick, rand, removeKw, repeater, sample, tempKw, tribeOf, CONFIG, TMP_KW } from './core';
import { deathrattleOf, mergedIn, handDeaths, EFFECTS, MISSION_NEED, balloonRally, hasBattlecry, battlecryTimes, type CCtx } from './effects';
import { gainNew, returnToPool, combatDamage, drawFromPool, baseDamage, DAMAGE_PER_UNIT, onBattlecryTriggered } from './game';
import { heroHooks, heroSoc, powersOf, trinketCount, VESPER_TURN } from './heroes';
import { fxLit, withFx } from './fx';
import { boonDiff, boonSnap } from './boons';
import { anom } from './anomalies';
import { shopHooks } from './hooks';
import type { Body, CombatFrame, CombatFrameUnit, CombatFx, CombatResult, GameState, Keyword, Player, Tribe, Unit } from './types';

export interface CUnit extends Body {
  id: number;
  side: 0 | 1;
  src: number | null;
  avenge: number;
  /** damage taken this battle (Remember works out what a unit gained from it) */
  taken?: number;
  killedBy?: CUnit;
  startAtk: number;
  startHp: number;
  startKw: Keyword[];
  processed?: boolean;
}

export interface Side {
  idx: 0 | 1;
  units: CUnit[];
  owner: Player; // a throwaway copy for ghosts
  persistent: boolean;
  tier: number;
  died: CUnit[];
  secrets: boolean[];
  /** where in the line the next attacker stands (at the end: back to the first one) */
  ptr: number;
  afterFns: (() => void)[];
  /** Avenge counters for hero powers (Clover, Trevor L) */
  heroAvenge: Record<string, number>;
  /** Alabaster: how many more friendly summons this battle gain Reborn */
  alabaster?: number;
  /** The Owl Trinket's Owls already summoned this battle */
  owlsOut?: number;
  /** Vesper's Reflection has made its copy this battle */
  vesperOut?: number;
  /** Beetle Basket: Taunt Beetles still waiting for room in this battle (taken from the player when the battle starts) */
  basket?: number;
  /** The Mayor: Tier 5 units still waiting for room in this battle, each with the Mayor who called it */
  mayor?: CUnit[];
  /** Virus: enemy units whose Health becomes 1 at the start of this battle */
  virus?: number;
}

const MAX_STEPS = 400;

const DAMAGED_EVEN_DYING = new Set(['frizzy_bird', 'beetle_ghost']);

export class Combat {
  /** a Deathrattle going off in the Shop (Mausoleum, Samurai...): no real battle (Bomb doesn't hurt your army there) */
  tavern = false;
  g: GameState;
  sides: [Side, Side];
  frames: CombatFrame[] = [];
  nextId = 1;
  attacking: 0 | 1 = 0;
  steps = 0;
  depth = 0;

  /** lifetime stats for army units (by their uid), added to the real units after the battle (the game over screen shows them) */
  life = new Map<number, Record<string, number>>();
  private tally(u: CUnit | undefined, key: string, n = 1) {
    if (!u || u.src === null || !this.sides[u.side].persistent || n <= 0) return;
    const r = this.life.get(u.src) ?? {};
    r[key] = (r[key] ?? 0) + n;
    this.life.set(u.src, r);
  }

  constructor(g: GameState, a: { p: Player; board: Unit[]; tier: number; persistent: boolean; shop?: boolean },
    b: { p: Player; board: Unit[]; tier: number; persistent: boolean; shop?: boolean }) {
    this.g = g;
    this.sides = [this.makeSide(0, a), this.makeSide(1, b)];
  }

  private makeSide(idx: 0 | 1, s: { p: Player; board: Unit[]; tier: number; persistent: boolean; shop?: boolean }): Side {
    const side: Side = {
      idx, units: [], owner: s.p, persistent: s.persistent, tier: s.tier,
      died: [], secrets: [], ptr: 0, afterFns: [], heroAvenge: {},
    };
    // Beetle Basket, Virus: for the next battle only, so this one uses them up (not something set off in the Shop, which only borrows a battle)
    if (!s.shop) {
      if (s.p.beetleBasket) { side.basket = s.p.beetleBasket; if (s.persistent) s.p.beetleBasket = 0; }
      if (s.p.virus) { side.virus = s.p.virus; if (s.persistent) s.p.virus = 0; }
    }
    s.board.forEach((u, i) => {
      const st = effStats(s.p, u, 'board');
      side.units.push(this.makeCU(idx, u.cardId, u.golden, st.atk, st.hp, st.kw, u.uid, { ...u.mem }));
    });
    return side;
  }

  private makeCU(side: 0 | 1, cardId: string, golden: boolean, atk: number, hp: number, kw: Keyword[], src: number | null, mem: Record<string, number> = {}): CUnit {
    return {
      id: this.nextId++, side, cardId, golden, atk, hp, kw: [...kw], mem, src, avenge: 0,
      startAtk: atk, startHp: hp, startKw: [...kw],
    };
  }

  enemy(s: Side): Side {
    return this.sides[1 - s.idx];
  }

  /** name of the card whose effect is running (for where permanent gains came from) */
  hook = '';
  ctx(u: CUnit, pos = -1): CCtx {
    const side = this.sides[u.side];
    this.hook = def(u.cardId).name;
    return { g: this.g, c: this, side, self: u, m: mult(u), p: side.owner, pos };
  }

  // ---------- frames ----------
  /** Effects waiting to be attached to the next frame. */
  fx: CombatFx[] = [];
  /** true while an attacker and defender trade blows (that damage is shown by the lunge, not projectiles) */
  inExchange = false;
  /** a hero power / trinket of this side is acting */
  heroSide: 0 | 1 | undefined;

  /** stats each unit has gained so far (Health plus damage taken; Attack), for Turtlepult (+4 Health whenever another unit gains stats) */
  private seenHp = new Map<number, number>();
  private seenAtk = new Map<number, number>();
  private peebSync() {
    for (const s of this.sides) {
      const peebs = s.units.filter((u) => u.cardId === 'peebnup_bubber' && u.hp > 0 && !u.processed);
      const delta = new Map<number, number>();
      let total = 0;
      for (const u of s.units) {
        const v = u.hp + (u.taken ?? 0);
        const was = this.seenHp.get(u.id), wasA = this.seenAtk.get(u.id);
        if (u.hp > 0 && ((was !== undefined && v > was) || (wasA !== undefined && u.atk > wasA))) { delta.set(u.id, 1); total++; }
        this.seenHp.set(u.id, v);
        this.seenAtk.set(u.id, u.atk);
      }
      if (total <= 0) continue;
      // Roll Guard: after it gains stats, +1 Attack (Golden +2); that extra doesn't set it off again
      for (const u of s.units) if (u.cardId === 'roll_guard' && delta.has(u.id) && u.hp > 0 && !u.processed) {
        u.atk += mult(u);
        this.light(u);
        this.seenAtk.set(u.id, u.atk);
      }
      // +4 (Golden +8) for each other friendly unit that gained stats in this event; what it gets from this doesn't count again
      for (const pb of peebs) {
        const others = delta.size - (delta.has(pb.id) ? 1 : 0);
        if (others > 0) { pb.hp += 4 * others * mult(pb); this.light(pb); }
        this.seenHp.set(pb.id, pb.hp + (pb.taken ?? 0));
      }
    }
  }

  /** units whose ability is going off right now: they flash white with the next frame */
  private lit = new Set<number>();
  light(u: CUnit) {
    if (this.practice) return;
    this.lit.add(u.id);
    if (this.tavern && u.src !== null) fxLit(u.src);
  }
  /** run a unit's "whenever..." ability: if it changed anything, the unit lights up (one that shows itself as a frame's source already does) */
  private watch(u: CUnit, fn: () => void) {
    if (this.practice) { fn(); return; }
    const sig = () => { let n = 0; for (const s of this.sides) { n += s.units.length * 7919 + s.owner.hand.length * 104729; for (const x of s.units) n += x.atk * 31 + x.hp * 17 + x.kw.length * 1009; } return n; };
    const was = sig(), frames = this.frames.length;
    fn();
    if (sig() !== was && !this.frames.slice(frames).some((f) => f.source === u.id)) this.light(u);
  }

  /** a bot's practice battle (ai.ts): only the result matters, so no frames are kept for a replay */
  practice = false;
  private seenKw = new Map<number, Set<Keyword>>();
  /** what you had at the last frame (free Refreshes, Gem levels...): what's new since is floated up in words */
  private boons?: ReturnType<typeof boonSnap>;
  snap(kind: CombatFrame['kind'], extra: Partial<CombatFrame> = {}) {
    this.peebSync();
    if (this.practice) {
      for (const s of this.sides) for (const u of s.units) if (u.kw.length && !u.processed) {
        let k = this.seenKw.get(u.id);
        if (!k) this.seenKw.set(u.id, k = new Set());
        for (const x of u.kw) k.add(x);
      }
      if (this.fx.length) this.fx = [];
      return;
    }
    // keywords that wear off (a Gem's "until next turn", or gained in this battle and not kept): blue on the zoomed card
    const tmp = (u: CUnit, s: Side): { tmp?: Keyword[] } => {
      const own = def(u.cardId).keywords;
      if (u.kw.every((k) => own.includes(k))) return {};
      const real = u.src !== null && s.persistent ? s.owner.board.find((x) => x.uid === u.src) : undefined;
      const out = u.kw.filter((k) => !own.includes(k) && (real ? !real.kw.includes(k) || tempKw(real, k) : tempKw(u, k) || !u.startKw.includes(k)));
      return out.length ? { tmp: out } : {};
    };
    const f = (s: Side): CombatFrameUnit[] =>
      s.units.filter((u) => !u.processed).map((u) => ({
        id: u.id, cardId: u.cardId, golden: u.golden, atk: u.atk, hp: Math.max(0, u.hp), kw: [...u.kw], ...tmp(u, s), ...(EFFECTS[u.cardId]?.avenge ? { avenge: u.avenge } : {}), ...(u.mem.rattle ? { rattle: 1 } : {}), ...(u.cardId === 'pumpkin' || mergedIn(u).length ? { drs: Object.fromEntries(Object.entries(u.mem).filter(([k]) => /^(dr|mg[12])_/.test(k))) } : {}), ...(u.mem.sellBonus ? { sellBonus: u.mem.sellBonus } : {}), ...(MISSION_NEED[u.cardId] && !u.mem.mDone ? { note: `${Math.min(MISSION_NEED[u.cardId], u.mem.mission ?? 0)}/${MISSION_NEED[u.cardId]}` } : {}), ...(u.hp <= 0 ? { dead: true, ...(u.hp < 0 ? { over: -u.hp } : {}) } : {}),
      }));
    const frame: CombatFrame = { kind, sides: [f(this.sides[0]), f(this.sides[1])], ...extra };
    // a note made while a hero power / trinket of one side runs belongs at that side's hero
    if (kind === 'trigger' && frame.note && frame.source === undefined && frame.noteSide === undefined && this.heroSide !== undefined) frame.noteSide = this.heroSide;
    const mine = !this.g.simulateAll && this.sides.find((s) => s.persistent && s.owner.human);
    if (mine) frame.hand = mine.owner.hand.map((u) => ({ uid: u.uid, cardId: u.cardId, golden: u.golden, atk: u.atk, hp: u.hp, kw: [...u.kw], ...(this.usedFromHand.has(u.uid) ? { used: true } : {}) }));
    if (mine) {
      const now = boonSnap(mine.owner), got = this.boons ? boonDiff(this.boons, now) : [];
      this.boons = now;
      if (got.length) frame.boons = got.map((b) => b.text);
    }
    if (this.lit.size) { frame.flash = [...this.lit]; this.lit.clear(); }
    if (this.fx.length) {
      frame.fx = this.fx;
      this.fx = [];
    }
    this.frames.push(frame);
  }

  /** a Gem played during battle landed on these units (see effects playGemOn) */
  gemFx(to: number[], from: number | undefined, side: Side) {
    const fromSide = this.sides.indexOf(side) as 0 | 1;
    for (const id of to) this.addFx({ k: 'gem', to: id, from, fromSide });
  }

  private addFx(fx: CombatFx) {
    this.fx.push(fx);
  }

  // ---------- helpers used by effects ----------
  randomEnemy(s: Side): CUnit | undefined {
    return pick(this.g, this.enemy(s).units.filter((u) => u.hp > 0));
  }

  adjacent(u: CUnit): CUnit[] {
    const s = this.sides[u.side];
    const i = s.units.indexOf(u);
    return [s.units[i - 1], s.units[i + 1]].filter((x): x is CUnit => !!x && x.hp > 0);
  }

  after(s: Side, fn: () => void) {
    s.afterFns.push(fn);
  }

  /** Remember: the unit behind this combat unit keeps the stats and keywords it gained in this battle (Golden: doubled) */
  keepGains(cu: CUnit, m: number, src = 'Frostmage') {
    const s = this.sides[cu.side];
    const u = s.owner.board.find((x) => x.uid === cu.src);
    if (!u) return;
    const a = Math.max(0, cu.atk - cu.startAtk);
    const h = Math.max(0, cu.hp + (cu.taken ?? 0) - cu.startHp);
    u.atk += a * m;
    u.hp += h * m;
    // any keyword it gained at some point in the battle (a Bubble gained and then broken still counts)
    const seen = new Set<Keyword>(cu.kw);
    this.seenKw.get(cu.id)?.forEach((k) => seen.add(k));
    for (const f of this.frames) for (const x of f.sides[cu.side]) if (x.id === cu.id) x.kw.forEach((k) => seen.add(k));
    const nk = [...seen].filter((k) => !cu.startKw.includes(k) && !u.kw.includes(k));
    u.kw.push(...nk);
    // a keyword it had only until next turn (a Blue Gem's Bubble) that it also had in the battle is now kept for good
    const madeLasting = [...seen].filter((k) => TMP_KW[k] && u.kw.includes(k) && u.mem[TMP_KW[k]!]);
    for (const k of madeLasting) delete u.mem[TMP_KW[k]!];
    addEnch(u, src, a * m, h * m, [...nk, ...madeLasting]);
    if (a || h) s.owner.log.push(`${src}: ${def(u.cardId).name} kept +${a * m}/+${h * m}.`);
  }

  /** Apply a permanent change to the persistent unit behind a combat unit, and an optional stat change in combat. */
  perm(cu: CUnit, fn: (u: Unit) => void, atk = 0, hp = 0) {
    cu.atk += atk;
    cu.hp += hp;
    const s = this.sides[cu.side];
    if (!s.persistent || cu.src === null) return;
    const u = s.owner.board.find((x) => x.uid === cu.src);
    if (!u) return;
    const [a0, h0, k0] = [u.atk, u.hp, [...u.kw]];
    fn(u);
    addEnch(u, this.hook || 'Battle', Math.max(0, u.atk - a0), Math.max(0, u.hp - h0), u.kw.filter((k) => !k0.includes(k)));
  }

  /**
   * A summon that doesn't fit in the army: The Tree Man gives all your units +2/+4 (Golden +4/+8) for each unit that
   * didn't fit (a summon effect that runs out of room for 2 units buffs twice).
   */
  noRoom(s: Side, cardId?: string): null {
    if (cardId) this.returnerGrow(s, cardId, false);
    const trees = s.units.filter((u) => u.cardId === 'tree_man' && u.hp > 0);
    if (!trees.length) return null;
    for (const t of trees) this.light(t);
    for (const t of trees) for (const u of s.units) if (u.hp > 0) { u.atk += 2 * mult(t); u.hp += 4 * mult(t); }
    this.snap('trigger', { note: `The Tree Man: No room! All units +${2 * mult(trees[0])}/+${4 * mult(trees[0])}` });
    return null;
  }

  spawn(s: Side, cardId: string, golden: boolean, pos: number): CUnit | null {
    // (a unit with no Health left still holds its slot until it's taken away: counting only living ones let a summon
    // squeeze in an 8th, e.g. Frizzy Bird hit by the same blow that killed a friend, drawn off the edge of the screen)
    if (s.units.length >= CONFIG.boardSize) return this.noRoom(s, cardId);
    const d = def(cardId);
    const m = golden ? 2 : 1;
    if (cardId === 'owl') {
      // Owls have +1/+2 for each Owl summoned this game: this one counts, and the Owls already fighting grow too
      s.owner.owlsSummoned = (s.owner.owlsSummoned ?? 0) + 1;
      for (const o of s.units) if (o.cardId === 'owl' && o.hp > 0) { o.atk += mult(o); o.hp += 2 * mult(o); }
    }
    // T-Rex: +4/+3 per Monster summoned this game (counted for your real army; the ones fighting grow too)
    if (isTribe(cardId, 'monsters') && s.persistent) {
      s.owner.monstersSummoned = (s.owner.monstersSummoned ?? 0) + 1;
      for (const t of s.units) if (t.cardId === 't_rex' && t.hp > 0) { this.light(t); t.atk += 4 * mult(t); t.hp += 3 * mult(t); }
    }
    // a fresh unit gets the same "all your X units have…" bonuses as the ones you brought in
    const bonus = ownerBonus(s.owner, { cardId, golden } as Body);
    const cu = this.makeCU(s.idx, cardId, golden, d.atk * m + bonus.atk, d.hp * m + bonus.hp, d.keywords, null);
    this.join(s, cu, pos);
    this.addFx({ k: 'summon', to: cu.id });
    this.onSummoned(s, cu);
    return cu;
  }

  /** Put a unit into the line. One that lands left of whoever attacks next moves that turn marker along with the line. */
  private join(s: Side, cu: CUnit, pos: number) {
    const at = Math.max(0, Math.min(pos, s.units.length));
    s.units.splice(at, 0, cu);
    if (at < s.ptr) s.ptr++;
  }

  /** Summon several copies one at a time: each gets its own frame, so they appear one after another. */
  spawnMany(s: Side, cardId: string, golden: boolean, n: number, pos: number) {
    for (let i = 0; i < n; i++) {
      if (this.spawn(s, cardId, golden, pos + i) === null) break;
      this.snap('trigger', i === 0 ? { note: `Summon ${def(cardId).name}` } : {});
    }
  }

  spawnCopy(s: Side, d: CUnit, pos: number): CUnit | null {
    if (s.units.length >= CONFIG.boardSize) return this.noRoom(s, d.cardId);
    const cu = this.makeCU(s.idx, d.cardId, d.golden, d.startAtk, d.startHp, d.startKw, null, { ...d.mem, rustHits: 0 });
    this.join(s, cu, pos);
    this.addFx({ k: 'summon', to: cu.id });
    this.onSummoned(s, cu);
    this.snap('trigger', { note: `Summon ${def(d.cardId).name}` });
    return cu;
  }

  /** hand cards already summoned into this battle: each can be summoned from hand once, then it's locked */
  readonly usedFromHand = new Set<number>();
  /** can this hand card still be summoned into the battle? */
  handFree = (u: Unit) => !this.usedFromHand.has(u.uid);

  /**
   * Summon a unit from hand into the battle. The card itself goes, for this battle only: the one left in hand is locked (it
   * can't be summoned again, but still takes buffs). With `copy` (Green Ninja) only a copy goes, and the card stays free.
   * scale: its stats are multiplied (Golden Green Ninja's copy has double).
   */
  spawnUnit(s: Side, u: Unit, pos: number, scale = 1, copy = false): CUnit | null {
    if (!copy && this.usedFromHand.has(u.uid)) return null;
    if (s.units.length >= CONFIG.boardSize) return this.noRoom(s, u.cardId);
    if (!copy) this.usedFromHand.add(u.uid);
    const st = effStats(s.owner, u, 'hand');
    const cu = this.makeCU(s.idx, u.cardId, u.golden, st.atk * scale, st.hp * scale, st.kw, null, { ...u.mem, fromHand: 1 });
    this.join(s, cu, pos);
    this.addFx({ k: 'summon', to: cu.id });
    this.onSummoned(s, cu);
    this.snap('trigger', { note: `Summon ${def(u.cardId).name}` });
    return cu;
  }

  /** Returner: whenever you summon a Neverending unit, +3/+3 for good (+9/+9 if it didn't fit; Golden doubles) */
  returnerGrow(s: Side, cardId: string, fits: boolean, summoned?: CUnit) {
    if (!isTribe(cardId, 'neverending')) return;
    const rs = s.units.filter((w) => w.cardId === 'returner' && w.hp > 0 && w !== summoned);
    for (const w of rs) { const n = (fits ? 3 : 9) * mult(w); this.light(w); this.perm(w, (u) => { u.atk += n; u.hp += n; }, n, n); }
    if (rs.length) this.snap('trigger', { source: rs[0].id, note: fits ? 'Returner: +3/+3' : "Returner: it didn't fit! +9/+9" });
  }

  /** a unit was summoned during battle: hero powers, Alabaster, then friendly units that care (Faris) */
  private onSummoned(s: Side, cu: CUnit) {
    heroHooks.onSummon(this, s, cu);
    this.returnerGrow(s, cu.cardId, true, cu);
    // Alabaster (from Start of Combat): Reborn for the next friendly summons; not a unit coming back from Reborn
    // (that would loop, and Battlegrounds doesn't either)
    if ((s.alabaster ?? 0) > 0 && !has(cu, 'reborn') && !cu.mem.wasReborn) { s.alabaster!--; addKw(cu, 'reborn'); }
    for (const w of [...s.units]) if (w !== cu && w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onSummonFriendly?.(this.ctx(w), cu));
    this.berries(s, cu);
  }

  /**
   * Deathberry Bush: each unit summoned by a Deathrattle on its side is summoned twice (Golden: 3 times; two Bushes
   * multiply). The extra copies are summons too (Faris, Alabaster see them) but aren't multiplied again. Other
   * summons (Reborn, Start of Combat, Rally, hero powers...) aren't doubled.
   */
  private berryBusy = false;
  /** > 0 while a Deathrattle is running (Deathberry Bush only doubles what those summon) */
  private drDepth = 0;
  private berries(s: Side, cu: CUnit) {
    if (this.berryBusy || this.drDepth <= 0) return;
    const k = s.units.filter((u) => u.cardId === 'deathberry_bush' && u.hp > 0 && u !== cu).reduce((n, u) => n * (u.golden ? 3 : 2), 1);
    if (k <= 1) return;
    for (const u of s.units) if (u.cardId === 'deathberry_bush' && u.hp > 0 && u !== cu) this.light(u);
    this.berryBusy = true;
    try {
      for (let i = 1; i < k; i++) {
        const pos = s.units.indexOf(cu) + 1;
        if (!this.spawnCopy(s, cu, pos)) break;
      }
    } finally { this.berryBusy = false; }
  }

  kill(t: CUnit, source?: CUnit) {
    if (t.hp <= 0) return;
    t.taken = (t.taken ?? 0) + t.hp;
    t.hp = 0;
    if (source && !t.killedBy) t.killedBy = source;
    this.addFx({ k: 'kill', to: t.id, from: source?.id });
  }

  /** `spill`: this is Pyro's excess damage, which doesn't spill again (it used to chain through a whole army) */
  damage(t: CUnit | undefined, amount: number, source?: CUnit, spill = false, attacking = false) {
    if (!t || t.hp <= 0 || amount <= 0) return;
    if (spill) this.addFx({ k: 'splash', to: t.id });
    else if (!this.inExchange) this.addFx({ k: 'hit', to: t.id, from: source?.id, fromSide: source ? undefined : this.heroSide });
    if (has(t, 'divineShield')) {
      // Rust Angel: its Bubble takes 3 hits to break (Golden: 6)
      if (t.cardId === 'rust_angel') {
        t.mem.rustHits = (t.mem.rustHits ?? 0) + 1;
        if (t.mem.rustHits < 3 * mult(t)) { this.addFx({ k: 'shield', to: t.id }); return; }
        t.mem.rustHits = 0; // (another Bubble, from Reborn or given back, takes all its hits again)
      }
      removeKw(t, 'divineShield');
      this.addFx({ k: 'shield', to: t.id });
      for (const s of this.sides) for (const w of [...s.units]) {
        if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onShieldLost?.(this.ctx(w), t));
      }
      return;
    }
    // Resilient: half damage, rounded down (a 1-damage hit does nothing)
    if (has(t, 'resilient')) { amount = Math.floor(amount / 2); if (amount <= 0) return; }
    const before = t.hp;
    t.hp -= amount;
    t.taken = (t.taken ?? 0) + amount;
    this.tally(source, 'ltDealt', amount);
    // (a damage Mission counts up on the battle copy too, for its card: runCombat does the real one)
    if (source && DAMAGE_MISSIONS.includes(source.cardId) && !source.mem.mDone) source.mem.mission = Math.min(MISSION_NEED[source.cardId], (source.mem.mission ?? 0) + amount);
    this.tally(t, 'ltTaken', amount);
    // Doomstrike only works while their unit is alive, and never for a Deathrattle's damage (Gargoil's, even set off
    // while it's alive by Frost Beast): that's plain damage. In an attack both hits land together, so a defender killed by the attacker still strikes back with it.
    // Doomstrike is used up by any damage it deals to a unit, even when that damage alone was enough to kill it
    if (source && source !== this.rattling && (source.hp > 0 || this.inExchange) && has(source, 'venomous')) {
      if (t.hp > 0) {
        t.taken = (t.taken ?? 0) + t.hp;
        t.hp = 0;
        this.addFx({ k: 'venom', to: t.id });
      }
      removeKw(source, 'venomous');
    }
    if (t.hp <= 0 && source && !t.killedBy) {
      t.killedBy = source;
      this.tally(source, 'ltKills');
      const k = EFFECTS[source.cardId]?.onKill;
      if (k) { k(this.ctx(source), t); if (!this.inExchange) this.snap('trigger', { source: source.id, note: `${def(source.cardId).name}` }); }
    }
    // Old Skull-Arms: another friendly Monster dealt damage
    if (source && isTribe(source, 'monsters')) {
      for (const w of [...this.sides[source.side].units]) if (w !== source && w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onFriendlyMonsterDealt?.(this.ctx(w), source));
    }
    // (Frizzy Bird, Beetle Ghost: even the hit that kills it)
    if (t.hp > 0 || DAMAGED_EVEN_DYING.has(t.cardId)) EFFECTS[t.cardId]?.onDamaged?.(this.ctx(t));
    // Arachna Witch: another friendly unit took damage
    for (const w of [...this.sides[t.side].units]) if (w !== t && w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onFriendlyDamaged?.(this.ctx(w), t));
    // Pyro only spills when it's the one attacking (not when it's hit back while defending)
    if (t.hp <= 0 && !spill && attacking && source?.cardId === 'pyro' && source.hp > 0) {
      const excess = amount - before;
      if (excess > 0) {
        const adj = this.adjacent(t);
        const targets = source.golden ? adj : sample(this.g, adj, 1);
        for (const a of targets) this.damage(a, excess, source, true);
      }
    }
  }

  triggerBattlecry(s: Side, u: CUnit) {
    const e = EFFECTS[u.cardId];
    if (!e?.battlecry) return;
    const times = battlecryTimes(s.owner, u) + trinketCount(s.owner, 'crown_of_echoes') + heroHooks.battlecryExtra(s.owner);
    const again = repeater(s.owner.board.filter((b) => b.uid !== u.src), ['esperanta', 'sea_queen']);
    if (again) this.tally({ ...u, src: again.uid }, 'ltArrX');
    for (let i = 0; i < times; i++) {
      e.battlecry({ g: this.g, p: s.owner, self: u, m: mult(u), board: s.units.filter((x) => x.hp > 0), combat: this, side: s });
      if (s.persistent) onBattlecryTriggered(this.g, s.owner);
    }
    this.snap('trigger', { source: u.id, note: `${def(u.cardId).name}: Arrive` });
  }

  // ---------- deaths ----------
  resolveDeaths() {
    for (let guard = 0; guard < 50; guard++) {
      const order = [this.sides[this.attacking], this.sides[1 - this.attacking]];
      const batch: { u: CUnit; s: Side; pos: number }[] = [];
      for (const s of order) {
        for (const u of [...s.units]) {
          if (u.hp > 0 || u.processed) continue;
          u.processed = true;
          const pos = s.units.indexOf(u);
          s.units.splice(pos, 1);
          if (pos < s.ptr) s.ptr--; // the line closed up: whoever was next still is
          batch.push({ u, s, pos });
        }
      }
      if (!batch.length) return;
      this.snap('death');
      for (const { u, s, pos } of batch) {
        s.died.push(u);
        // Avenge counters on friendly units
        for (const f of [...s.units]) {
          const e = EFFECTS[f.cardId];
          if (!e?.avenge || f.hp <= 0) continue;
          f.avenge++;
          const need = e.avenge[f.golden ? 1 : 0];
          if (f.avenge >= need) {
            f.avenge = 0;
            e.avengeFn?.(this.ctx(f));
            this.snap('trigger', { source: f.id, note: `${def(f.cardId).name}: Avenge` });
          }
        }
        if (s.persistent && handDeaths(s.owner)) this.snap('trigger', { note: 'Mausoleum becomes Golden!' });
        // hero powers that count friendly deaths
        heroHooks.onFriendlyDeath(this, s, u);
        // watchers on both sides
        for (const side of this.sides) for (const w of [...side.units]) {
          if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onDeathAny?.(this.ctx(w), u));
        }
        // Pumpkins (Andromeda Robin) take the Deathrattle of any other friendly unit that dies (not the enemy's), for
        // this battle only; the same one again stacks (a Golden one counts as two)
        for (const got of [...(u.cardId !== 'pumpkin' ? [{ id: u.cardId, stacks: mult(u) }] : []), ...mergedIn(u).map((x) => ({ id: x.id, stacks: x.m * x.n }))]) {
          if (!EFFECTS[got.id]?.deathrattle) continue;
          const key = `dr_${got.id}`;
          for (const pk of s.units) {
            if (pk.cardId !== 'pumpkin' || pk.hp <= 0) continue;
            pk.mem[key] = (pk.mem[key] ?? 0) + got.stacks;
            this.snap('trigger', { source: pk.id, note: `Pumpkin gained ${def(got.id).name}'s Deathrattle${pk.mem[key] > 1 ? ` (x${pk.mem[key]})` : ''}` });
          }
        }
        // deathrattles (Amp Cabinet)
        const dr = deathrattleOf(u);
        const pumpkinEmpty = u.cardId === 'pumpkin' && !Object.keys(u.mem).some((k) => /^(dr|mg[12])_/.test(k));
        let times = 1;
        for (const f of s.units) if ((f.cardId === 'tom_judith' || f.cardId === 'sea_queen') && f.hp > 0) times = Math.max(times, f.golden ? 3 : 2);
        times += trinketCount(s.owner, 'gravebell');
        if (anom(s.owner, 'echo')) times++; // (Echoes, an Anomaly)
        if ((dr && !pumpkinEmpty) || u.mem.rattle || u.mem.leap || u.mem.nightmare) this.tally(repeater(s.units.filter((f) => f.hp > 0), ['tom_judith', 'sea_queen']), 'ltDrX');
        // Rattler (trinket): "Deathrattle: Summon a random Tier 1 unit", given at Start of Combat
        if (u.mem.rattle) {
          let at = Math.min(pos, s.units.length);
          for (let i = 0; i < times * u.mem.rattle; i++) {
            const id = drawFromPool(this.g, (cid) => def(cid).tier === 1, false);
            if (!id) break;
            this.drDepth++;
            let ok: unknown;
            try { ok = this.spawn(s, id, false, at); } finally { this.drDepth--; }
            if (!ok) break;
            at++;
            this.snap('trigger', { note: `Rattler: Summon ${def(id).name}` });
          }
          if (s.persistent) s.owner.deathrattlesGame = (s.owner.deathrattlesGame ?? 0) + times;
          for (const w of s.units) if (w.cardId === 'warmech' && w.hp > 0) { this.light(w); w.atk += 2 * mult(w) * times; }
        }
        this.tally(u, 'ltDeaths');
        if (dr && !pumpkinEmpty) {
          this.tally(u, 'ltDr', times);
          // (Amp Cabinet, Sea Queen: they're why it goes off again)
          if (times > 1) for (const f of s.units) if ((f.cardId === 'tom_judith' || f.cardId === 'sea_queen') && f.hp > 0) this.light(f);
          this.drDepth++;
          try { for (let i = 0; i < times; i++) dr(this.ctx(u, Math.min(pos, s.units.length))); } finally { this.drDepth--; }
          // WARMECH: +2 Attack (Golden +4) per Deathrattle triggered this game, growing as they happen
          if (s.persistent) s.owner.deathrattlesGame = (s.owner.deathrattlesGame ?? 0) + times;
          for (const w of s.units) if (w.cardId === 'warmech' && w.hp > 0) { this.light(w); w.atk += 2 * mult(w) * times; }
          this.snap('trigger', { source: u.id, note: `${def(u.cardId).name}: Deathrattle` });
        }
        // Airfrog's Deathrattle, passed on ("give a friendly Monster +1/+1 and this Deathrattle"): after the unit's own
        // Deathrattle (a gained one goes last), and all its copies hop at once
        if (u.mem.leap) {
          let hops = 0;
          for (let i = 0; i < times * u.mem.leap; i++) if (this.leapfrog(s, u, 1, true)) hops++;
          if (hops) this.snap('trigger', { source: u.id, note: `Airfrog's Deathrattle: +1/+1${hops > 1 ? ` (x${hops})` : ''} and the Deathrattle` });
          if (s.persistent) s.owner.deathrattlesGame = (s.owner.deathrattlesGame ?? 0) + times;
        }
        // Recurring Nightmare's gift: "Deathrattle: Summon a Recurring Nightmare"
        if (u.mem.nightmare) {
          let at = Math.min(pos, s.units.length);
          for (let i = 0; i < times * u.mem.nightmare; i++) {
            this.drDepth++;
            let ok: unknown;
            try { ok = this.spawn(s, 'recurring_nightmare', false, at); } finally { this.drDepth--; }
            if (!ok) break;
            at++;
            this.snap('trigger', { note: 'Deathrattle: Summon a Nightmare' });
          }
          if (s.persistent) s.owner.deathrattlesGame = (s.owner.deathrattlesGame ?? 0) + times;
        }
        // reborn
        if (has(u, 'reborn')) {
          const d = def(u.cardId);
          const m = u.golden ? 2 : 1;
          if (s.units.length < CONFIG.boardSize) {
            // an Owl coming back counts as an Owl summoned: the Owls fighting grow, and it comes back counting itself
            if (u.cardId === 'owl') {
              s.owner.owlsSummoned = (s.owner.owlsSummoned ?? 0) + 1;
              for (const o of s.units) if (o.cardId === 'owl' && o.hp > 0) { o.atk += mult(o); o.hp += 2 * mult(o); }
            }
            // Minion (horseman) comes back with its full stats and keywords (as it started the battle), a Golden one with double those;
            // others with 1 Health
            const full = u.cardId === 'horseman';
            const r = this.makeCU(s.idx, u.cardId, u.golden, full ? u.startAtk * m : d.atk * m + ownerBonus(s.owner, u).atk, full ? u.startHp * m : 1,
              (full ? u.startKw : d.keywords).filter((k) => k !== 'reborn'), u.src, { ...u.mem, rattle: 0, rustHits: 0, wasReborn: 1 });
            this.join(s, r, pos);
            this.addFx({ k: 'reborn', to: r.id });
            for (const side of this.sides) for (const w of [...side.units]) {
              if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onRebornAny?.(this.ctx(w), r));
            }
            // coming back counts as being summoned (as in Battlegrounds): Faris, Alabaster, hero powers, Deathberry Bush
            this.onSummoned(s, r);
            this.snap('trigger', { source: r.id, note: `${d.name}: Reborn` });
            heroHooks.onReborn(this, s, r); // (Arcade Fire)
          } else this.returnerGrow(s, u.cardId, false); // (no room to come back)
        }
      }
      // Secret: when your last unit dies, spawn a regular Beastoid (id white_ninja); a Golden Secret does the same
      for (const s of this.sides) {
        if (!s.units.some((u) => u.hp > 0) && s.secrets.length) {
          s.secrets.shift();
          this.spawn(s, 'white_ninja', false, 0);
          this.snap('trigger', { note: 'Beast Master: Beastoid' });
        }
      }
      this.snap('resolve');
    }
  }

  // ---------- attacking ----------
  chooseTarget(attacker: CUnit): CUnit | undefined {
    const foes = this.enemy(this.sides[attacker.side]).units.filter((u) => u.hp > 0);
    if (!foes.length) return undefined;
    const taunts = foes.filter((u) => has(u, 'taunt'));
    return pick(this.g, taunts.length ? taunts : foes);
  }

  /** Airfrog: a random other living friendly Monster gets +n/+n and one more Airfrog Deathrattle (for this battle) */
  /** quiet: no frame of its own (several hop at once: the caller shows them together) */
  leapfrog(s: Side, from: CUnit, n: number, quiet = false) {
    const can = s.units.filter((x) => x !== from && x.hp > 0 && isTribe(x, 'monsters'));
    const without = can.filter((x) => x.cardId !== 'airfrog' && !x.mem.leap); // (one that doesn't have it yet, if there is one)
    const t = pick(this.g, without.length ? without : can);
    if (!t) return false;
    t.atk += n; t.hp += n;
    t.mem.leap = (t.mem.leap ?? 0) + 1;
    // (a little frog hops from the one that died to this one)
    this.addFx({ k: 'frog', to: t.id, from: from.id });
    if (!quiet) this.snap('trigger', { source: from.id, note: `Airfrog: +${n}/+${n} and its Deathrattle` });
    return true;
  }

  /** the living unit whose Deathrattle is running now (its damage isn't a Doomstrike) */
  private rattling: CUnit | null = null;
  /** a living unit's Deathrattle, triggered without it dying (Frost Beast) */
  fireDeathrattle(u: CUnit) {
    const dr = deathrattleOf(u);
    const s = this.sides[u.side];
    if (!dr || u.hp <= 0) return;
    this.drDepth++;
    this.rattling = u;
    try { dr(this.ctx(u, s.units.indexOf(u) + 1)); } finally { this.drDepth--; this.rattling = null; }
    if (s.persistent) s.owner.deathrattlesGame = (s.owner.deathrattlesGame ?? 0) + 1;
    for (const w of s.units) if (w.cardId === 'warmech' && w.hp > 0) { this.light(w); w.atk += 2 * mult(w); }
    this.snap('trigger', { source: u.id, note: `${def(u.cardId).name}: Deathrattle` });
  }

  attackNow(a: CUnit, forced?: CUnit) {
    if (this.depth > 6 || a.hp <= 0) return;
    this.depth++;
    this.attackOnce(a, forced);
    this.depth--;
  }

  /**
   * Eve Williams' Doom Bauble: while this side has room, each loaded unit is summoned and attacks a random enemy
   * at once (Taunt units first, as with any attack). It's a temporary copy: once fired it's used up and goes back to the pool.
   */
  fireBaubles(s: Side) {
    // The Owl Trinket: once there's room in the battle, an Owl joins (one per copy of the Trinket, each battle)
    const owls = s.persistent ? trinketCount(s.owner, 'owl_trinket') : 0;
    while ((s.owlsOut ?? 0) < owls && s.units.length < CONFIG.boardSize && this.enemy(s).units.some((u) => u.hp > 0)) {
      s.owlsOut = (s.owlsOut ?? 0) + 1;
      if (!this.spawn(s, 'owl', false, s.units.length)) break;
      this.snap('trigger', { note: 'The Owl Trinket: Summon an Owl' });
    }
    // Band Leader: units that act when there's room
    for (const u of [...s.units]) if (EFFECTS[u.cardId]?.whenRoom && u.hp > 0 && s.units.length < CONFIG.boardSize && this.enemy(s).units.some((e) => e.hp > 0)) EFFECTS[u.cardId]!.whenRoom!(this.ctx(u));
    this.mayorCalls(s);
    // Vesper's Reflection (from Turn 7): once each battle, when there's room, a copy of your highest-Attack unit
    if (!s.vesperOut && this.g.round >= VESPER_TURN && powersOf(s.owner).some((h) => h.id === 'vesper')
      && s.units.length < CONFIG.boardSize && this.enemy(s).units.some((u) => u.hp > 0)) {
      const best = s.units.filter((u) => u.hp > 0).reduce<CUnit | null>((b, u) => (!b || u.atk > b.atk ? u : b), null);
      if (best) {
        s.vesperOut = 1;
        const cu = this.spawn(s, best.cardId, best.golden, s.units.indexOf(best) + 1);
        if (cu) {
          cu.atk = best.atk; cu.hp = best.hp; cu.kw = [...best.kw];
          this.snap('trigger', { source: cu.id, note: `Reflection: a copy of ${def(best.cardId).name}`, noteSide: s.idx });
        }
      }
    }
    // Beetle Basket: Taunt Beetles join as soon as there's room
    while ((s.basket ?? 0) > 0 && s.units.length < CONFIG.boardSize && this.enemy(s).units.some((u) => u.hp > 0)) {
      s.basket!--;
      const b = this.spawn(s, 'beetle', false, s.units.length);
      if (!b) break;
      if (!b.kw.includes('taunt')) b.kw.push('taunt');
      this.snap('trigger', { source: b.id, note: 'Beetle Basket: Summon a Beetle' });
    }
    const ammo = s.owner.bauble;
    if (!s.persistent || !ammo?.length) return;
    const live = (x: Side) => x.units.filter((u) => u.hp > 0);
    while (ammo.length && s.units.length < CONFIG.boardSize && live(this.enemy(s)).length) {
      const u = ammo.shift()!;
      const cu = this.spawnUnit(s, u, s.units.length);
      if (!cu) { ammo.unshift(u); return; }
      returnToPool(this.g, u);
      this.snap('trigger', { source: cu.id, note: `Doom Bauble: FIRE ${def(u.cardId).name}!` });
      this.attackNow(cu);
      this.resolveDeaths();
    }
  }

  /** The Mayor: his Tier 5 units join while there's room, right of him (at the end of the line once he's gone); the rest wait for a spot */
  mayorCalls(s: Side) {
    const last = new Map<CUnit, CUnit>(); // (several at once stand in the order they came)
    while (s.mayor?.length && s.units.length < CONFIG.boardSize && this.enemy(s).units.some((u) => u.hp > 0)) {
      const by = s.mayor.shift()!;
      const id = pick(this.g, CARDS.filter((d) => d.tier === 5 && !d.token && !d.spell).map((d) => d.id));
      const at = s.units.indexOf(last.get(by) ?? by);
      const cu = id && this.spawn(s, id, false, at < 0 ? s.units.length : at + 1);
      if (!cu) break;
      last.set(by, cu);
      this.snap('trigger', { source: by.hp > 0 ? by.id : cu.id, note: `The Mayor: Summon ${def(cu.cardId).name}` });
    }
  }

  private attackOnce(a: CUnit, forced?: CUnit) {
    if (++this.steps > MAX_STEPS) return;
    let t = forced && forced.hp > 0 ? forced : this.chooseTarget(a);
    if (!t) return;
    this.tally(a, 'ltAttacks');
    const side = this.sides[a.side];
    heroHooks.onAttack(this, side, a); // (Monster Kibble)
    const e = EFFECTS[a.cardId];
    // Tank and Sickle: the Rally only hits the units next to the target, so it lands with the attack itself
    const splash = !!(e?.rally && e.splash);
    this.snap('attack', { attacker: a.id, target: t.id, ...(splash ? { splash: this.adjacent(t).map((u) => u.id) } : {}) });
    if (splash) {
      this.inExchange = true;
      e!.rally!(this.ctx(a), t);
      this.inExchange = false;
      for (const w of [...side.units]) if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onRallyFriendly?.(this.ctx(w), a));
    }
    // Helliga: whenever a friendly unit attacks
    for (const w of [...side.units]) if (w.hp > 0 && EFFECTS[w.cardId]?.onFriendlyAttack) this.watch(w, () => EFFECTS[w.cardId]!.onFriendlyAttack!(this.ctx(w), a));
    // Rally
    if (e?.rally && !splash) {
      e.rally(this.ctx(a), t);
      for (const w of [...side.units]) if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onRallyFriendly?.(this.ctx(w), a));
      this.snap('trigger', { source: a.id, note: `${def(a.cardId).name}: Rally` });
      this.resolveDeaths();
      if (a.hp <= 0) return;
      if (t.hp <= 0) {
        t = this.chooseTarget(a);
        if (!t) return;
      }
    }
    // Rallies it was given in this battle (Ballooneer's)
    const gained = [1, 2].flatMap((m) => Array<number>(a.mem[`balloon${m}`] ?? 0).fill(m));
    if (gained.length) {
      for (const m of gained) balloonRally(this.ctx(a), m);
      for (const w of [...side.units]) if (w.hp > 0) this.watch(w, () => EFFECTS[w.cardId]?.onRallyFriendly?.(this.ctx(w), a));
      this.snap('trigger', { source: a.id, note: `${def(a.cardId).name}: Ballooneer's Rally` });
      this.resolveDeaths();
      if (a.hp <= 0) return;
      if (t.hp <= 0) {
        t = this.chooseTarget(a);
        if (!t) return;
      }
    }
    // Swordsman: whenever it's attacked, +1 Attack (Golden +2) for good, before the blows land
    if (t.cardId === 'swordsman' && t.hp > 0) {
      const m = mult(t);
      this.perm(t, (u) => { u.atk += m; }, m, 0);
      this.snap('trigger', { source: t.id, note: `Swordsman: +${m} Attack` });
    }
    // Manager: whenever a friendly unit with Taunt is attacked, your units get +1/+1 (Golden +2/+2) for this battle
    if (t.hp > 0 && has(t, 'taunt')) {
      const tSide = this.sides[t.side];
      for (const mg of tSide.units.filter((w) => w.cardId === 'manager' && w.hp > 0)) {
        const m = mult(mg);
        for (const w of tSide.units) if (w.hp > 0) { w.atk += m; w.hp += m; }
        this.snap('trigger', { source: mg.id, note: `Manager: +${m}/+${m}` });
      }
    }
    const idx = side.units.indexOf(a);
    let invuln = 0;
    for (const u of side.units) if (u.cardId === 'vulnerability' && u.hp > 0) invuln = Math.max(invuln, u.golden ? 2 : 1);
    const atkA = a.atk;
    const atkT = t.atk;
    const tAtk = t.atk;
    const tMaxHp = Math.max(t.hp, t.startHp);
    this.inExchange = true;
    this.damage(t, atkA, a, false, true);
    if (idx >= invuln) this.damage(a, atkT, t);
    this.inExchange = false;
    this.snap('hit', { attacker: a.id, target: t.id });
    // "when this attacks and kills a unit" (Adder)
    if (t.hp <= 0) {
      const k = EFFECTS[a.cardId]?.onAttackKill;
      if (k) {
        k(this.ctx(a), t, tAtk, tMaxHp);
        this.snap('trigger', { source: a.id, note: `${def(a.cardId).name}` });
      }
    }
    this.resolveDeaths();
  }

  // ---------- main loop ----------
  run(): 0 | 1 | -1 {
    // a card joining a hand mid-battle: Bartender gets its Health in this battle
    shopHooks.cardInBattle = (p) => {
      const s = this.sides.find((x) => x.persistent && x.owner === p);
      for (const u of s?.units ?? []) if (u.cardId === 'bartender' && u.hp > 0) { u.hp += mult(u); this.light(u); }
      return !!s;
    };
    shopHooks.alive = (p) => this.sides.find((x) => x.persistent && x.owner === p)?.units.filter((u) => u.hp > 0);
    try { return this.fight(); } finally { delete shopHooks.cardInBattle; delete shopHooks.alive; }
  }
  private fight(): 0 | 1 | -1 {
    const [A, B] = this.sides;
    // Remember: the Azure units next to it when the battle starts keep what they gain in it
    const remembered: { cu: CUnit; m: number; src?: string }[] = [];
    for (const s of this.sides) {
      if (!s.persistent) continue;
      // Trained Drake keeps what it gains too (Golden: double)
      for (const u of s.units) if (u.cardId === 'trained_drake') remembered.push({ cu: u, m: u.golden ? 2 : 1, src: 'Trained Drake' });
      s.units.forEach((u, i) => {
        if (u.cardId !== 'remember') return;
        for (const n of [s.units[i - 1], s.units[i + 1]]) if (n && isTribe(n, 'azure') && !remembered.some((r) => r.cu === n)) remembered.push({ cu: n, m: u.golden ? 2 : 1 });
      });
    }
    this.snap('start');
    const aCount = A.units.length;
    const bCount = B.units.length;
    this.attacking = aCount > bCount ? 0 : bCount > aCount ? 1 : rand(this.g) < 0.5 ? 0 : 1;
    // Start of Combat: hero powers and trinkets first, then units
    for (const s of [this.sides[this.attacking], this.sides[1 - this.attacking]]) {
      this.heroSide = s.idx;
      heroSoc(this, s);
      this.heroSide = undefined;
    }
    this.snap('trigger', { note: 'Start of Combat' });
    this.resolveDeaths();
    // Virus: a random enemy unit's Health becomes 1 (each one picks a unit that isn't at 1 already, if there is one)
    for (const s of [this.sides[this.attacking], this.sides[1 - this.attacking]]) for (let i = 0; i < (s.virus ?? 0); i++) {
      const foes = this.enemy(s).units.filter((u) => u.hp > 0), big = foes.filter((u) => u.hp > 1);
      const t = pick(this.g, big.length ? big : foes);
      if (!t) break;
      t.hp = 1;
      this.light(t);
      this.snap('trigger', { note: `Virus: ${def(t.cardId).name}'s Health is 1`, noteSide: s.idx });
    }
    // Green Ninja: a copy of the one in your hand joins the battle if there's room; the card itself stays free to be summoned
    for (const s of [this.sides[this.attacking], this.sides[1 - this.attacking]]) {
      if (!s.persistent) continue;
      for (const u of s.owner.hand) {
        if (u.cardId !== 'orange_ninja' || this.usedFromHand.has(u.uid)) continue;
        if (s.units.length >= CONFIG.boardSize) break; // no room: it just stays home (not a summon)
        if (!this.spawnUnit(s, u, s.units.length, u.golden ? 2 : 1, true)) break; // Golden: the copy has double stats
      }
    }
    for (const s of [this.sides[this.attacking], this.sides[1 - this.attacking]]) {
      for (const u of [...s.units]) {
        const soc = EFFECTS[u.cardId]?.soc;
        if (soc && u.hp > 0) {
          soc(this.ctx(u));
          this.snap('trigger', { source: u.id, note: `${def(u.cardId).name}: Start of Combat` });
          this.resolveDeaths();
        }
      }
    }
    while (this.steps < MAX_STEPS) {
      for (const s of [this.sides[this.attacking], this.sides[1 - this.attacking]]) this.fireBaubles(s);
      const live = (s: Side) => s.units.filter((u) => u.hp > 0);
      if (!live(A).length || !live(B).length) break;
      // every living unit attacks in turn, 0 Attack ones too (they take the defender's hit back). The battle
      // ends in a draw only once no unit on either side could ever deal damage (no Attack and no Rally).
      const attacks = (u: CUnit) => u.hp > 0;
      const canAttack = (s: Side) => s.units.some(attacks);
      const canHurt = (s: Side) => s.units.some((u) => u.hp > 0 && (u.atk > 0 || !!EFFECTS[u.cardId]?.rally));
      if (!canHurt(A) && !canHurt(B)) break;
      const s = this.sides[this.attacking];
      if (!canAttack(s)) {
        this.attacking = (1 - this.attacking) as 0 | 1;
        continue;
      }
      // find next attacker from pointer
      let attacker: CUnit | undefined;
      for (let k = 0; k < s.units.length; k++) {
        const u = s.units[(s.ptr + k) % s.units.length];
        if (attacks(u)) {
          attacker = u;
          break;
        }
      }
      if (!attacker) break;
      // the next turn is whoever stands right of this one; deaths and summons keep the marker in place (resolveDeaths, join)
      s.ptr = s.units.indexOf(attacker) + 1;
      const swings = has(attacker, 'windfury') ? 2 : 1;
      for (let i = 0; i < swings && attacker.hp > 0; i++) {
        if (!live(this.enemy(s)).length) break;
        this.attackOnce(attacker);
      }
      this.attacking = (1 - this.attacking) as 0 | 1;
    }
    const aLive = A.units.filter((u) => u.hp > 0).length;
    const bLive = B.units.filter((u) => u.hp > 0).length;
    const winner = aLive && !bLive ? 0 : bLive && !aLive ? 1 : -1;
    for (const { cu, m, src } of remembered) this.keepGains(cu, m, src);
    this.snap('end');
    return winner;
  }
}

function ghostPlayer(p: Player): Player {
  // a detached copy so ghost effects can't change the real (dead) player
  return JSON.parse(JSON.stringify({ ...p, ghost: undefined, log: [] }));
}

/** Missions that count the damage a unit deals */
const DAMAGE_MISSIONS = ['white_worm', 'devilsaur'];

export function runCombat(g: GameState, a: Player, b: Player, bIsGhost: boolean): CombatResult {
  const bBoard = bIsGhost ? b.ghost!.board : b.board;
  const bTier = bIsGhost ? b.ghost!.tier : b.tier;
  const c = new Combat(g,
    { p: a, board: a.board, tier: a.tier, persistent: true },
    { p: bIsGhost ? ghostPlayer(b) : b, board: bBoard, tier: bTier, persistent: !bIsGhost });
  // anything the battle permanently gave you (cards, growth) is shown when you're back in the shop
  const you = [a, b].find((x) => x.human);
  const winner = you ? withFx(g, you, { name: 'Battle' }, 'From the battle', () => c.run()) : c.run();
  let damage = 0;
  let dmgParts: CombatResult['dmgParts'];
  if (winner !== -1) {
    const ws = c.sides[winner];
    const survivors = ws.units.filter((u) => u.hp > 0);
    const bonusFrom: number[] = [];
    damage = combatDamage(ws.tier, survivors.length, bonusFrom.length, g.round);
    dmgParts = { tier: baseDamage(g.round), perUnit: DAMAGE_PER_UNIT, units: survivors.map((u) => u.id), bonus: bonusFrom }; // tier: the base damage, stars on the winner's hero
  }
  // both armies still standing when time runs out: both players take damage (otherwise two huge armies could
  // draw forever and the game would never end)
  let stalemate: CombatResult['stalemate'];
  if (winner === -1) {
    const left = c.sides.map((s) => s.units.filter((u) => u.hp > 0).length);
    if (left[0] && left[1]) stalemate = [combatDamage(c.sides[1].tier, left[1], 0, g.round), combatDamage(c.sides[0].tier, left[0], 0, g.round)];
  }
  for (const s of c.sides) {
    if (!s.persistent) continue;
    for (const fn of s.afterFns) withFx(g, s.owner, { name: 'Battle' }, 'After the battle', fn);
  }
  // lifetime stats: every unit that fought gets this battle's numbers added (shown on the game over screen)
  for (const [i, s] of c.sides.entries()) {
    if (!s.persistent) continue;
    for (const u of i === 0 ? a.board : b.board) {
      u.mem.ltBattles = (u.mem.ltBattles ?? 0) + 1;
      for (const [k, n] of Object.entries(c.life.get(u.uid) ?? {})) u.mem[k] = (u.mem[k] ?? 0) + n;
      // White Worm, Devilsaur: what it dealt in this battle goes on top of what its card showed. (It used to be set from the
      // unit's lifetime damage, which a Golden copy doesn't have from the three it's made of)
      const need = u.mem.mDone || !DAMAGE_MISSIONS.includes(u.cardId) ? 0 : MISSION_NEED[u.cardId];
      const dealt = need ? c.life.get(u.uid)?.ltDealt ?? 0 : 0;
      if (need && dealt) {
        u.mem.mission = Math.min(need, (u.mem.mission ?? 0) + dealt);
        if (u.mem.mission >= need) {
          u.mem.mDone = 1;
          withFx(g, s.owner, { unit: u }, 'Mission done!', () => {
            // White Worm: 3 White Gems (Golden: 6); Devilsaur: a random Tier 7 unit (Golden: 2)
            if (u.cardId === 'white_worm') for (let k = 0; k < 3 * mult(u); k++) gainNew(g, s.owner, 'white_gem');
            else for (let k = 0; k < mult(u); k++) gainNew(g, s.owner, pick(g, CARDS.filter((d) => d.tier === 7 && !d.token && !d.spell).map((d) => d.id)));
          });
        }
      }
    }
  }
  // remember boards for Remember / scouting
  a.lastFightBoard = a.board.map(cloneUnit);
  if (!bIsGhost) b.lastFightBoard = b.board.map(cloneUnit);
  a.lastOpponent = bIsGhost ? null : b.id;
  a.lastOpponentBoard = bBoard.map(cloneUnit);
  if (!bIsGhost) {
    b.lastOpponent = a.id;
    b.lastOpponentBoard = a.board.map(cloneUnit);
  }
  return {
    a: a.id, b: bIsGhost ? -1 : b.id, ghostOf: bIsGhost ? b.id : undefined,
    winner, damage, dmgParts, stalemate, frames: a.human || (!bIsGhost && b.human) ? c.frames : [],
  };
}

function pickTribe(g: GameState, p: Player, tribe: string) {
  const ids = Object.keys(g.pool).filter((id) => g.pool[id] > 0 && isTribe(id, tribe as Tribe) && def(id).tier <= p.tier);
  const id = pick(g, ids);
  if (id) g.pool[id]--;
  return id;
}

export { tribeOf, hasBattlecry, addKw };

/**
 * Trigger a unit's Deathrattle outside battle (Computer, at the Start of your Turn). It runs in a throwaway battle of
 * your army against nobody, so every Deathrattle works as written, and then what happened is kept for good: summoned
 * units join your army (in their places; room permitting), stats and keywords gained last until the end of this
 * turn's battle, cards gained go to your hand. Amp Cabinet and Gravebell make it trigger more times, as in battle.
 */
export function triggerDeathrattleInShop(g: GameState, p: Player, u: Unit) {
  const dr = deathrattleOf(u);
  if (!dr || !p.board.includes(u)) return;
  runInShop(g, p, u, (c, s, cu) => {
    let times = 1;
    for (const f of s.units) if (f.cardId === 'tom_judith' || f.cardId === 'sea_queen') times = Math.max(times, f.golden ? 3 : 2);
    const amp = repeater(s.units, ['tom_judith', 'sea_queen']), ampUnit = p.board.find((b) => b.uid === amp?.src);
    if (ampUnit) ampUnit.mem.ltDrX = (ampUnit.mem.ltDrX ?? 0) + 1;
    times += trinketCount(p, 'gravebell');
    if (anom(p, 'echo')) times++;
    for (let i = 0; i < times; i++) {
      (c as unknown as { drDepth: number }).drDepth++;
      try { dr(c.ctx(cu, s.units.indexOf(cu) + 1)); } finally { (c as unknown as { drDepth: number }).drDepth--; }
    }
    p.deathrattlesGame = (p.deathrattlesGame ?? 0) + times;
  });
}

/** a unit's battle Rally, made to happen in the Shop (Slinger): it runs in a throwaway battle with no enemies, so a
 *  Rally that needs the unit it attacks, or an enemy, does nothing; what it does to your own units (Bully's damage,
 *  and what that sets off: Biker's +2/+3) carries back the same way a Deathrattle in the Shop does */
export function triggerRallyInShop(g: GameState, p: Player, u: Unit) {
  const rally = EFFECTS[u.cardId]?.rally;
  if (!rally || !p.board.includes(u)) return;
  runInShop(g, p, u, (c, s, cu) => {
    try { rally(c.ctx(cu), undefined as unknown as CUnit); } catch { /* (it needed a target) */ }
  });
}

shopHooks.rallyInShop = triggerRallyInShop; // (effects.ts can't import this file: Slinger reaches it through here)

/** run something for one of your units inside a throwaway battle (no enemies) and carry its results back to your army */
function runInShop(g: GameState, p: Player, u: Unit, run: (c: Combat, s: Side, cu: CUnit) => void) {
  const before = new Map(p.board.map((x) => [x.uid, { atk: x.atk, hp: x.hp, kw: [...x.kw] }]));
  const nobody = { ...p, board: [], hand: [], human: false } as Player;
  const c = new Combat(g, { p, board: p.board, tier: p.tier, persistent: true, shop: true }, { p: nobody, board: [], tier: p.tier, persistent: false });
  c.tavern = true;
  const s = c.sides[0];
  const cu = s.units.find((x) => x.src === u.uid);
  if (!cu) return;
  run(c, s, cu);
  for (const fn of s.afterFns) fn();
  const board: Unit[] = [];
  // stats and keywords it gives last only until this turn's battle is over, as anything gained in battle does
  // (Samurai's Attack, Earthen Husk's Reborn): they wear off at the start of your next turn
  const temp = (u: Unit, a: number, h: number) => {
    if (a <= 0 && h <= 0) return;
    u.atk += a; u.hp += h;
    u.mem.tmpAtk = (u.mem.tmpAtk ?? 0) + a; u.mem.tmpHp = (u.mem.tmpHp ?? 0) + h;
  };
  for (const x of s.units) {
    if (x.src !== null) {
      const real = p.board.find((r) => r.uid === x.src);
      if (!real) continue;
      board.push(real); // (in its place, even if the throwaway battle "killed" it)
      if (x.hp <= 0) continue;
      // what the battle copy gained, less what was already written onto the real unit (effects that say "for good")
      const b = before.get(real.uid)!;
      temp(real, Math.max(0, x.atk - x.startAtk - (real.atk - b.atk)), Math.max(0, x.hp + (x.taken ?? 0) - x.startHp - (real.hp - b.hp))); // (damage taken in here doesn't eat into what it gained)
      for (const k of x.kw.filter((k) => !x.startKw.includes(k) && !real.kw.includes(k))) addTempKw(real, k);
    } else if (x.hp > 0 && board.length < CONFIG.boardSize) {
      const nu = makeUnit(g, x.cardId, x.golden);
      temp(nu, Math.max(0, x.atk - x.startAtk), Math.max(0, x.hp - x.startHp));
      for (const k of x.kw) if (!nu.kw.includes(k)) addTempKw(nu, k);
      board.push(nu);
    }
  }
  // (anything the battle copy lost track of stays where it was)
  for (const r of p.board) if (!board.includes(r)) board.push(r);
  p.board.splice(0, p.board.length, ...board.slice(0, Math.max(CONFIG.boardSize, p.board.length)));
}
