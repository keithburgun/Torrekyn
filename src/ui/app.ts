import { ONBOARD_MATCHES, anomaliesOn, anomaliesUnlocked, dailyUnlocked, matchLimits, onboardMatch, onboardStart, onboarding, pendingUnlock, unlockEverything, unlockShown } from './onboarding';
import { botsAhead, botsBusy, botsTake, botsWait } from './botAhead';
import { applyBotTurns } from '../engine/botTurns';
import { ACTIONS, startInput, onAction, captureNext, capturing, candidates, moveFocus, focusedEl, clearFocus, restoreFocus, kbBind, padBind, keyName, padName, setBind, resetBinds, type Action } from './input';
import { pixSvg, PIX } from './pixicons';
import { CARDS, CONFIG, def, displayName, has, mainFaction, isMergeable, isSpell, isTribe, TRIBE_NAMES } from '../engine/core';
import { SHARE_URL } from '../config';
import { store } from '../save/store';
import { provider as cloudProvider, state as cloudState, statusText as cloudStatus, sync, syncNow, takeCombined } from '../save/sync';
import { friendly, supabase } from '../save/providers/supabase';
import { reloadAchievements } from './achievements';
import { reloadArtStyle } from './view';
import { TUT_SEED, TUT_TRIBES, TUT_HERO, TUT_SHOPS, TUT_STEPS } from './tutorial';
import { DICE, gamblerRoll } from '../engine/effects';
DICE.defer = true; // (Gambler's rolls wait for the die on screen)
import {
  LATE_DAMAGE_TURN, BASE_DAMAGE, baseDamage, damageRange, canReroll, canUpgrade, maxTierOf, activate, activateBlocked, activateTargets, activation, buy, chooseDiscover, endTurn, maxGoldFor, move, needsTarget, newGame, play, reroll, selectHero, sell, sellValue, toggleFreeze, upgrade, validTargets, handLocked,
  setShop,
  tidyPool,
} from '../engine/game';
import { HEROES, buyCost, canUseHeroPower, heroDef, heroHealth, mainActive, pickTrinket, powerCost, powersOf, trinketDef, usedNote, useHeroPower, type HeroDef } from '../engine/heroes';
import type { CombatResult, GameState, Player, TripleEvent, Unit } from '../engine/types';
import { CombatPlayer, SPEEDS, speedSetting } from './combatView';
import { art, cardKeywords, infoPanelHtml, bigCardHtml, cardArt, cardHtml, offeredUnit, setStat, statOf, esc, getArtStyle, heroArt, relatedCards, relatedCardHtml, textInfo, setArtStyle, trinketInfo, unitView, KEYWORD_HELP, KW_ICON, keywordPanelsHtml, enchRows, enchPanelHtml, type ArtStyle } from './view';
import { clearSave, loadSave, save } from './save';
import { debugOn, setDebug } from './debug';
import { handCursor, setHandCursor } from './cursor';
import { upgradeLines } from '../engine/upgrades';
import { sadBg, setSadBg } from './backdrop';
import { checkForUpdates, versionLabel } from './update';
import { audioPrefs, isMuted, setAudioPrefs, setMuted, setMusic, sfx, soundStatus, unitSfx } from './sfx';
import { rollDie } from './dice';
import { statsPanelHtml, type StatsTab, cardViewerHtml, tribesAnnounceHtml, anomalyAnnounceHtml, dailyAnnounceHtml, unlockHtml, viewerCount, viewerGridHtml, type ViewerState } from './screens';
import { playSlime, playTriple, type View as CardView } from './ceremony';
import { placeBoardBg, placeHud } from './hud';
import { dust } from './fx';
import type { FxEvent } from '../engine/fx';
import { Opening } from './opening';
import { battleIntro, canDeal, dealCards, recruitWipe, fadeOut, fadeClear, fadeIn } from './transitions';
import { getRating, isProvisional, rateGame, seatRating, setRatingDebug } from './rating';
import { LADDER_HIGH, PERSONAS, personaById, personaElo } from '../engine/personas';
import { bump, dailyTriesOn, dailyWonOn, evaluate, onUnlock, recordCombat, recordDaily, recordGameEnd, type AchievementDef } from './achievements';
import { dailyRuleName, dailyRuleText, dailySetup, todayStr, type DailySetup } from '../engine/daily';
import { currentLayout, getMode, keepIn, LANDSCAPE, setMode, type Layout, type LayoutMode } from './layout';
import { ALL_TRIBES } from '../engine/core';
import { FACTION } from './chrome';
import { anomalyDef } from '../engine/anomalies';
/** Quick Casting (Options, on by default): a targeted Spell dropped right on a unit it can take is cast on it at once */
const quickCastOn = () => store.get('torrekin-quickcast') !== 'off';
import { logHtml, logText, logTurns, type LogBattle, type LogTurn } from './matchLog';
import { clearMatches, deleteMatch, exportJson, exportName, finalBattleHtml, getMatch, importJson, listMatches, liveMatch, recordBattle, recordEnd, replayGame, replayHtml, saveFile, type MatchMeta, type MatchRecord , type ReplayBattle } from './replays';
/** Tinker's keyword gifts fly as a little white dot rather than the usual glowing orb */

declare const __NO_UPDATES__: boolean;

type Zone = 'shop' | 'hand' | 'board' | 'placing'; // placing: the card being played, while you aim its Arrive
interface Sel { zone: Zone; idx: number }
interface Press { zone: Zone; idx: number; x: number; y: number; el: HTMLElement; pointerId: number; aiming?: boolean; /** a Hero Power aimed by dragging from its button */ hero?: string; heroAimed?: boolean }
/** a die's roll, but never longer than it could take (if the screen stops drawing it, the game still goes on) */
const dieDone = (roll: Promise<void>) => Promise.race([roll, new Promise<void>((r) => setTimeout(r, 12000))]);
/** units that make your Arrives / Deathrattles / End of Turn effects go off again: the lifetime counts they show on the results */
const REPEATS: Record<string, string[]> = { esperanta: ['ltArrX'], tom_judith: ['ltDrX'], sarinee: ['ltEndX'], sea_queen: ['ltArrX', 'ltDrX'] };
interface Targeting { kind: 'play'; handIdx: number; pos: number; spell?: boolean } // play a card that needs a target (a Spell: aimed from your hand)
interface HeroTargeting { kind: 'hero'; id: string; shop?: boolean }
/** aiming an Activate unit's ability at another of your units (`uid`: the unit being activated) */
interface ActTargeting { kind: 'act'; uid: number }

// ---- layout: see layout.ts (landscape mirrors Battlegrounds on PC; portrait is for phones) ----
let L: Layout = LANDSCAPE;
const boardCardX = (i: number) => L.slotX(i) + (L.slotW - L.cardW) / 2;

/** where the Tavern's Spells start (they come after its units), set each render: they sit a little apart */
let shopSpellFrom = -1;
/** a phone's Shop with 7 cards or more (Tier 6: 6 units and the Spell) uses the army's smaller cards, so they all fit side by side */
const shopCrowded = (n: number) => L.portrait && n >= 7;
const shopW = (n: number) => (shopCrowded(n) ? L.cardW : L.shopCardW);
function shopX(i: number, n: number) {
  // a full Tavern (units plus the Spell) overlaps its cards a little rather than run off the screen
  const gap = shopSpellFrom > 0 && shopSpellFrom < n ? (L.portrait ? 14 : 8) : 0;
  const w = shopW(n);
  const room = (L.portrait ? L.W - 12 : L.W - 560) - gap;
  const step = Math.min(shopCrowded(n) ? w + 6 : L.shopStep, Math.floor((room - w) / Math.max(1, n - 1)));
  const total = (n - 1) * step + w;
  // a gap between the units and the Spells, so the Spells read as a different kind of card
  return L.cx - total / 2 + i * step + (i >= shopSpellFrom ? gap / 2 : -gap / 2);
}
function handX(i: number, n: number) {
  const w = L.handCardW;
  const step = Math.min(w + 8, Math.floor((L.handWidth - w) / Math.max(1, n - 1)));
  const total = (n - 1) * step + w;
  return L.cx - total / 2 + i * step;
}
const ordinal = (n: number) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

/** Interface style: 'smooth' (rounded; the default) or 'pixel' (square pixel-art frames). A new storage key, so everyone starts on Smooth again. */
/** Pixel-drawn icons for the Tavern buttons (Keith's pixel art; each row is "x,y,width" runs), drawn solid black at any size */
const PIX_ICON = {
  up: pixSvg(11, 14, '5,0,1 4,1,3 3,2,5 2,3,7 1,4,9 0,5,11 0,6,11 0,7,11 3,8,5 3,9,5 3,10,5 3,11,5 3,12,5 3,13,5'),
  refresh: pixSvg(12, 14, '4,0,5 2,1,9 1,2,10 1,3,3 8,3,4 0,4,3 10,4,2 0,5,2 11,5,1 0,6,2 5,6,5 0,7,2 5,7,4 0,8,2 5,8,6 0,9,3 5,9,2 8,9,4 1,10,3 5,10,1 8,10,4 1,11,11 2,12,9 4,13,5'),
  freeze: pixSvg(14, 14, '7,0,1 7,1,1 2,2,2 6,2,2 10,2,2 2,3,2 6,3,2 10,3,2 4,4,6 4,5,2 7,5,3 0,6,6 9,6,3 2,7,3 8,7,6 4,8,3 8,8,2 4,9,6 2,10,2 6,10,2 10,10,2 2,11,2 6,11,2 10,11,2 6,12,1 6,13,1'),
};


/** a card's id from its name (Shop effects name the unit that did them) */
const idByName = new Map(Object.values(CARDS).map((c) => [c.name, c.id]));
const cardIdByName = (name: string) => idByName.get(name);

/** the longest End Turn waits for bots still planning (ms); after that they play the quick way */
const BOT_WAIT = 6000;

export class App {
  stage: HTMLElement;
  g: GameState | null = null;
  /** when the factions reveal began (a redraw after it's over shows the badges without playing it again) */
  private tribesAt = 0;
  screen: 'title' | 'rules' | 'daily' | 'tribes' | 'anomaly' | 'hero' | 'shop' | 'combat' | 'over' | 'replay' | 'unlock' = 'title';
  sel: Sel | null = null;
  hover: Sel | null = null;
  press: Press | null = null;
  dragging = false;
  ghost: HTMLElement | null = null;
  targeting: Targeting | HeroTargeting | ActTargeting | null = null;
  inspect: number | null = null; // player id shown in rival modal
  options = false; // options window open
  /** Options > Controls (rebinding keys and controller buttons); `rebinding`: the action waiting for its new key */
  controls = false;
  /** Options > Log (during a match): the turn it shows, and its battles (from the match's recording) */
  private logView: { at: number; copied: boolean; battles: ReplayBattle[] } | null = null;
  /** the Log by turn; a battle still on screen (or about to be) isn't told yet */
  private logByTurn(): LogTurn[] {
    const g = this.g!, log = this.me.log;
    const battle = (round: number): LogBattle | undefined => {
      const b = this.logView?.battles.find((x) => x.round === round);
      return b && { r: b.r, meSide: b.meSide, opp: g.players[b.oppId]?.name ?? 'your opponent', health: b.health[0] };
    };
    const last = [...log].reverse().find((l) => /^@\d+$/.test(l));
    return logTurns(log, battle, (this.battle || this.toBattle || this.screen === 'combat') && last ? Number(last.slice(1)) : null);
  }
  private openLog() {
    this.logView = { at: 0, copied: false, battles: [] };
    this.logView.at = this.logByTurn().length - 1;
    this.render();
    const g = this.g!;
    // (after a reload the match's recording has to be read back first)
    void (async () => {
      const rec = liveMatch(g) ?? (g.replayId ? await getMatch(g.replayId) : null);
      if (!this.logView || !rec) return;
      this.logView.battles = rec.battles;
      this.render();
    })();
  }
  private logPanel() { const t = this.logByTurn(); this.logView!.at = Math.max(0, Math.min(this.logView!.at, t.length - 1)); return logHtml(t, this.logView!.at, this.logView!.copied); }
  rebinding: Action | null = null;
  /** the cloud-save sign-in window: which form, and any message to show */
  account: { msg: string; ok?: boolean; busy?: boolean } | null = null;
  viewer: ViewerState | null = null; // card viewer open
  matchInfo = false; // the Match screen: your hero, record, trinkets and this game's upgrades
  /** the Stats screen (tabs: Stats, Achievements, Match History; list: the matches, null while loading) */
  history: { tab: StatsTab; list: MatchMeta[] | null; msg: string } | null = null;
  get achOpen() { return !!this.history; }
  /** the replay being looked at; `watching`: a recorded battle playing */
  replayView: { rec: MatchRecord; msg: string } | null = null;
  watching: { prev: App['screen']; stash: { history: App['history']; replayView: App['replayView'] } } | null = null;
  private ceremony = false;
  /** games with an animation still to finish before you can act (a die rolling, a card sliding into another): one entry each */
  private held: GameState[] = [];
  /** a ceremony is playing (or something is held): nothing can be clicked, dragged or pressed */
  get busy() { return this.ceremony || this.dealing !== null || (!!this.g && this.held.includes(this.g)); }
  set busy(v: boolean) { this.ceremony = v; }
  /** nothing can be done in this game until the function this gives back is called */
  private hold(): () => void {
    const g = this.g;
    if (!g) return () => undefined;
    this.held.push(g);
    let on = true;
    return () => { if (on) { on = false; this.held.splice(this.held.indexOf(g), 1); } };
  }
  lastShopPos: { x: number; y: number } | null = null;
  showTribes = false; // tribes tooltip pinned open (tap on phones)
  /** phones have no hover: tapping your hero or a trinket opens this sheet instead of a tooltip */
  sheet: { kind: 'hero' } | { kind: 'trinket'; id: string } | null = null;
  /** your rating change in the game that just ended */
  lastRating: { before: number; after: number; delta: number } | null = null;
  seenBoards = new Map<number, CombatResult['frames'][number]['sides'][number]>();
  combat: CombatPlayer | null = null;
  /** the battle being shown on the shop screen: who you're fighting, and everyone's Health before it */
  /** your hero's counters from before the battle being shown (see endTurn) */
  private memBefore: Player['heroMem'] | null = null;
  private powerFiredHooked = false;
  battle: { r: CombatResult; meSide: 0 | 1; oppId: number; ghost: boolean; before: (id: number) => number; round?: number } | null = null;

  constructor(stage: HTMLElement) {
    this.stage = stage;
    // a fault in a drag mustn't fail silently (the card would just snap back): show it, and reset the drag
    const safe = (f: (e: PointerEvent) => void) => (e: PointerEvent) => {
      try { f(e); } catch (err) { this.cancelDrag(); this.reportError(err); }
    };
    stage.addEventListener('pointerdown', safe((e) => this.onDown(e)));
    window.addEventListener('pointermove', safe((e) => this.onMove(e)));
    window.addEventListener('pointerup', safe((e) => this.onUp(e)));
    // the browser took the pointer away mid-drag (e.g. it started scrolling the page around the game):
    // drop the card where it was last seen instead of throwing the drag away
    window.addEventListener('pointercancel', safe((e) => {
      if (this.dragging && this.press && e.pointerId === this.press.pointerId && this.lastPt) this.drop(this.lastPt);
      else this.cancelDrag();
    }));
    stage.addEventListener('click', (e) => this.onClick(e));
    // keyboard hotkeys and controllers (input.ts); the mouse moving hides the controller's highlight
    startInput();
    onAction((a) => { try { this.onInput(a); } catch (err) { this.reportError(err); } });
    window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) clearFocus(); });
    new MutationObserver(() => restoreFocus(stage)).observe(stage, { childList: true, subtree: true });
    stage.addEventListener('mouseover', (e) => { if (!matchMedia('(hover: none)').matches) this.achTip(e.target as HTMLElement); this.onHover(e); });
    stage.addEventListener('mouseleave', () => this.achTip(null));
    stage.addEventListener('click', (e) => this.achTip(e.target as HTMLElement)); // (phones: a tap)
    stage.addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; });
    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // right-click cancels choosing a target (a Spell's, a hero power's or an Activate's), like the Cancel button
      if (this.targeting && this.screen !== 'combat') { this.targeting = null; this.render(); }
    });
    // Match History: a replay file picked to import
    // Card Viewer: hovering a card (with a mouse) shows it enlarged beside it, with its keyword panels, as in a game
    stage.addEventListener('pointerover', (e) => {
      if (!this.viewer || e.pointerType !== 'mouse' || stage.querySelector('.cv-full')) return;
      this.cvZoom((e.target as HTMLElement).closest('.cv-cell') as HTMLElement | null);
    });
    stage.addEventListener('pointerleave', () => this.cvZoom(null));
    stage.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id !== 'rp-file' || !t.files?.[0]) return;
      void t.files[0].text().then(importJson).then((rec) => { this.history = null; this.replayView = { rec, msg: 'Imported.' }; this.render(); })
        .catch((err: Error) => { if (this.history) { this.history.msg = err.message; this.render(); } });
    });
    stage.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id !== 'cv-search' || !this.viewer) return;
      this.viewer.q = t.value;
      const grid = stage.querySelector('#cv-grid');
      if (grid) grid.innerHTML = viewerGridHtml(this.viewer, this.viewer.fromGame ? this.g : null);
      const c = stage.querySelector('#cv-count');
      if (c) c.textContent = viewerCount(this.viewer, this.viewer.fromGame ? this.g : null);
    });
    onUnlock((a) => this.achievementToast(a));
    // cloud saves: don't swap the game being played underneath you; redraw when progress arrives from elsewhere
    sync.setBusyKeys(() => (this.g && (this.screen === 'shop' || this.screen === 'combat') ? ['torrekin-save'] : []));
    sync.onApplied(() => {
      reloadAchievements();
      reloadArtStyle();
      if (this.screen !== 'combat' && !this.account) this.render();
      if (takeCombined()) this.toast('Your progress here was combined with your account.');
    });
    sync.onStatus(() => {
      const el = this.stage.querySelector('#cloud-status');
      if (el) el.textContent = cloudStatus();
      else if (this.options && !this.account) this.render();
    });
    sync.start();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
      if (e.key === 'Escape') { this.matchInfo = false; this.sheet = null; this.targeting = null; this.sel = null; this.viewer = null; this.history = null; this.render(); }
    });
    // (unlocks not shown yet: the game was closed on the results screen)
    if (!this.showUnlocks('title', true)) this.render();
  }

  get me(): Player { return this.g!.players[0]; }

  // ---------------- rendering ----------------
  /** the screen the stage last showed (to fade in a new one) */
  private shownScreen: string | null = null;
  private shownGame: GameState | null = null;
  /** cards are being dealt over the screen (going into or out of a match): 'on' until they cover it (nothing is drawn till
   *  then), and what to do once the new screen can be seen */
  private dealing: 'on' | null = null;
  private whenSeen: (() => void)[] = [];
  private onSeen(fn: () => void) { if (this.dealing) this.whenSeen.push(fn); else fn(); }
  /** the match about to show its first Shop: the opening plays (opening.ts) */
  private begin = false;
  /** the title's entrance, when the game starts: when it began (0: not yet; -1: no entrance) */
  private bootAt = 0;
  /** your hero is picked: the iris closes on them and opens on the game */
  private async pickHero(el: HTMLElement) {
    const g = this.g!;
    selectHero(g, el.dataset.id!);
    if (!canDeal()) { this.screen = 'shop'; this.commit(); return; }
    this.dealing = 'on'; // (nothing is drawn, or can be pressed, until the match has begun)
    const o = new Opening(this.stage);
    try { await o.closeOn(el); } finally {
      this.dealing = null;
      this.begin = true;
      this.screen = this.shownScreen = 'shop';
      this.noFade = true;
      if (this.g === g) this.commit(); else this.render();
      await this.openMatch(o, true);
    }
  }
  /** the first Shop, drawn with its parts hidden (see `begin`): they come in one after another, then you have control */
  private async openMatch(o: Opening, iris: boolean) {
    this.begin = false;
    this.dealing = 'on';
    try {
      if (iris) await o.openFrom(this.stage.querySelector('.my-hero .hero-portrait'));
      await o.show(() => {
        for (const c of this.stage.querySelectorAll<HTMLElement>('.card')) c.style.visibility = 'visible';
        this.shopSeen.clear();
        this.stage.classList.remove('opening');
        for (const m of this.stage.querySelectorAll<HTMLElement>('.modal, .modal-return')) m.style.visibility = 'hidden'; // (a choice waits for the end)
        this.dealShop();
        return Math.max(0, this.dealUntil - performance.now()) + 120;
      });
    } finally {
      o.end();
      this.stage.classList.remove('opening');
      this.dealing = null;
      this.render();
    }
  }
  /** going into a match from the title (or from the last match's results), out of one, or on to Choose Your Hero: deal cards over the change */
  private dealOver(): boolean {
    const menu = (s: string) => s === 'title' || s === 'rules' || s === 'daily';
    const was = this.shownScreen, now = this.screen, g = this.g;
    if (was === null || was === 'replay' || now === 'replay' || !canDeal()) return false;
    const out = !menu(was) && menu(now);
    const pick = (was === 'tribes' || was === 'anomaly') && (now === 'hero' || now === 'shop');
    if (!out && !pick && !(menu(was) && !menu(now)) && !(was === 'over' && !menu(now) && now !== 'unlock' && this.shownGame !== g)) return false;
    this.dealing = 'on';
    void dealCards(this.stage, () => {
      this.dealing = null;
      // (a battle left while it was playing can end meanwhile: still out to the title)
      if (out && this.g === g && !menu(this.screen)) this.screen = now;
      this.stage.classList.add('under-cards');
      fadeClear(this.stage);
      this.noFade = true;
      this.shownScreen = this.screen;
      this.render();
    }, () => {
      this.stage.classList.remove('under-cards');
      for (const fn of this.whenSeen.splice(0)) fn();
    }).then(() => { if (this.begin && this.screen === 'shop') void this.openMatch(new Opening(this.stage), false); });
    return true;
  }
  /** the next screen change is already covered by a transition: no fade-in */
  private noFade = false;
  /** the unlocks already animated in (a redraw doesn't replay them) */
  private unlockDrawn: number | null = null;
  /** the Anomaly screen's lightning flash has played (redraws of that screen don't replay it) */
  private anomalyFlashed = false;

  /**
   * A triple made by an effect (Gold Banner giving the third copy) is shown in the order it happened: first the screen
   * as it was just before the three combined (the copies still in your army, the effect's cards drawn into your hand),
   * and only then the triple. While that's set, the screen is drawn with this army and hand; the game itself already
   * holds the Golden card. Nothing can be done until the triple has played (busy).
   */
  private preView: { board: Unit[]; hand: Unit[] } | null = null;
  private viewing = false;
  /** run `fn` seeing your army and hand as the screen shows them right now (see preView) */
  private viewed<T>(fn: () => T): T {
    const pv = this.preView, me = this.g?.players[0];
    if (!pv || !me || this.viewing) return fn();
    const real = { board: me.board, hand: me.hand };
    this.viewing = true;
    me.board = pv.board; me.hand = pv.hand;
    try { return fn(); } finally { me.board = real.board; me.hand = real.hand; this.viewing = false; }
  }

  render(): void {
    if (this.preView && !this.viewing) { this.viewed(() => this.render()); return; }
    if (this.dealing || (this.shownScreen !== this.screen && this.dealOver())) return;
    L = currentLayout();
    this.stage.classList.toggle('portrait', L.portrait);
    this.stage.classList.toggle('tall', !!L.tall);
    this.stage.classList.toggle('menu-bg', this.screen === 'title' || this.screen === 'rules' || this.screen === 'hero' || this.screen === 'tribes' || this.screen === 'anomaly' || this.screen === 'daily' || this.screen === 'unlock');
    this.stage.classList.toggle('title-bg', this.screen === 'title');
    // the title theme loops on the title screen (and How to Play, opened from it)
    setMusic(this.screen === 'title' || this.screen === 'rules' ? 'title' : null);
    // one night-sky backdrop for every screen, drawn once, very large and blurred (styles.css #stage::before)
    // made absolute: a url() inside a CSS variable is read relative to the stylesheet that uses it (assets/), not the page
    this.stage.style.setProperty('--bg', `url('${new URL(art('art/bg.png'), document.baseURI).href}')`);
    this.stage.style.setProperty('--trinket-art', `url('${new URL(art('art/trinket.png'), document.baseURI).href}')`);
    placeBoardBg(this.stage, L, null);
    // the gameplay screens (shop, battle, replays, results), Choose Your Hero and This Match have Keith's pixel-art backdrop
    // behind them (set before the battle's early return below, so a battle or replay entered from a menu still gets it)
    this.stage.classList.toggle('game-bg', ['shop', 'combat', 'replay', 'over', 'hero', 'tribes', 'anomaly', 'daily', 'unlock'].includes(this.screen));
    // This Match always has the dark (moonlit) backdrop, whatever Options > Background says
    this.stage.classList.toggle('bg-night', this.screen === 'tribes');
    if ((this.screen === 'combat' || this.screen === 'replay') && this.combat) { this.renderOverlays(); return; } // the battle is playing on this screen; leave it be (but Options can open over it)
    this.stage.classList.toggle('in-battle', this.screen === 'combat');
    this.stage.classList.toggle('opening', this.begin && this.screen === 'shop');
    // a new screen fades in quickly (shop and battle also fade out first; see afterEndTurn / startCombat)
    if (this.shownScreen !== this.screen) {
      if (this.shownScreen !== null && !this.noFade) fadeIn(this.stage);
      this.shownScreen = this.screen;
    }
    this.noFade = false;
    this.shownGame = this.g;
    let html = '';
    if (this.screen === 'title') html = this.titleHtml();
    else if (this.screen === 'rules') html = this.rulesHtml();
    else if (this.screen === 'hero') html = this.heroSelectHtml();
    else if (this.screen === 'unlock') { html = unlockHtml(this.unlock?.n ?? 1, this.shownScreen === 'unlock' && this.unlockDrawn === this.unlock?.n); this.unlockDrawn = this.unlock?.n ?? null; }
    else if (this.screen === 'daily') { const d = this.dailyNext ?? dailySetup(); html = dailyAnnounceHtml(d, dailyWonOn(d.date), dailyTriesOn(d.date)); }
    else if (this.screen === 'tribes') html = tribesAnnounceHtml(this.g!, Date.now() - this.tribesAt > 3200);
    else if (this.screen === 'anomaly') { html = anomalyAnnounceHtml(this.g!, !this.anomalyFlashed); this.anomalyFlashed = true; }
    else if (this.screen === 'shop') { this.tutSync(); html = this.shopHtml(); }
    else if (this.screen === 'combat') html = this.battleHtml();
    else if (this.screen === 'over') { this.sel = null; this.hover = null; html = this.shopHtml() + this.overHtml(); } // no zoomed card behind the results
    // the version, small and faint in the bottom-right corner while playing (for bug reports and screenshots)
    if (this.screen === 'shop' || this.screen === 'combat') html += `<div class="game-version">${esc(versionLabel())}</div>`;
    html += this.tutHtml();
    if (this.options) html += this.logView && this.g ? this.logPanel() : this.controls ? this.controlsHtml() : this.optionsHtml();
    if (this.account) html += this.accountHtml();
    if (this.matchInfo && this.g) html += this.matchInfoHtml();
    if (this.viewer) html += cardViewerHtml(this.viewer, this.g);
    if (this.history) html += statsPanelHtml(this.history.tab, this.history.list, this.history.msg);
    if (this.replayView) html += replayHtml(this.replayView.rec, !this.combat, this.replayView.msg);
    const before = this.cardCentres();
    // the players' list: where each player's box was, so a new order slides into place instead of jumping
    const lbRows = '.leader .row[data-id], .pstrip .pchip[data-id]';
    const lbBefore = new Map([...this.stage.querySelectorAll<HTMLElement>(lbRows)].map((el) => [el.dataset.id!, { x: el.offsetLeft, y: el.offsetTop }]));
    // messages on screen survive the redraw (a failed buy is followed straight away by one, which used to wipe
    // its "Not enough gold" / "Your hand is full" message, so the card just seemed to snap back)
    // (and so does a dust puff still playing: a hover right after a drop redraws the screen)
    const toasts = [...this.stage.querySelectorAll('.toast, .fx.dust, #update-banner')];
    // the Card Viewer keeps its place: the cards, and the rows of filters that scroll sideways on phones (another tab starts fresh)
    const cvScrolls = () => [...this.stage.querySelectorAll<HTMLElement>('.panel.cv .cv-tabs, .panel.cv .cv-filters, .panel.cv .cv-grid')];
    const cvTab = () => this.stage.querySelector<HTMLElement>('.panel.cv')?.dataset.tab;
    const cvWas = cvTab(), cvAt = cvScrolls().map((el) => [el.scrollLeft, el.scrollTop]);
    this.stage.innerHTML = html;
    if (cvWas && cvWas === cvTab()) cvScrolls().forEach((el, i) => { if (cvAt[i]) [el.scrollLeft, el.scrollTop] = cvAt[i]; });
    for (const t of toasts) this.stage.appendChild(t);
    placeHud(this.stage, L);
    this.slideCards(before);
    for (const el of this.stage.querySelectorAll<HTMLElement>(lbRows)) {
      const was = lbBefore.get(el.dataset.id!);
      if (!was) continue;
      const dx = was.x - el.offsetLeft, dy = was.y - el.offsetTop;
      if (dx || dy) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 650, easing: 'cubic-bezier(.3, .8, .3, 1)' });
    }
    if (this.screen === 'shop') this.shopFeedback();
    if (this.screen === 'shop') this.tauntSlams();
    if (this.screen === 'shop' && this.targeting) this.drawArrow();
    this.tutHighlight();
    this.related();
  }

  /** your units in play, and which had Taunt, at the last redraw: a unit there before that has just gained Taunt slams forward */
  private tauntSeen: { board: Set<string>; taunt: Set<string> } | null = null;
  private tauntSlams() {
    const cards = [...this.stage.querySelectorAll<HTMLElement>('.card[data-zone="board"][data-id]')];
    const board = new Set(cards.map((el) => el.dataset.id!));
    const taunt = new Set(cards.filter((el) => el.classList.contains('kw-taunt')).map((el) => el.dataset.id!));
    const was = this.tauntSeen;
    if (was) {
      let n = 0;
      for (const el of cards) if (taunt.has(el.dataset.id!) && was.board.has(el.dataset.id!) && !was.taunt.has(el.dataset.id!)) {
        el.style.animationDelay = `${n * 90}ms`; el.classList.add('taunt-slam'); sfx.slam(n * 0.09 + 0.25); n++;
      }
    }
    this.tauntSeen = { board, taunt };
  }

  // ---------------- targeting arrow ----------------
  /** last pointer position in stage pixels, so the arrow survives a re-render */
  private aimPt: { x: number; y: number } | null = null;

  /** where the arrow starts: the card being played (sitting in the slot it was dropped on) or your hero */
  private arrowSource(): { x: number; y: number } | null {
    const t = this.targeting;
    if (!t) return null;
    const el = (t.kind === 'play'
      ? this.stage.querySelector(t.spell ? '.card.casting' : '.card.placing')
      : t.kind === 'act' ? this.stage.querySelector(`.card[data-zone="board"][data-id="${t.uid}"]`)
      : this.stage.querySelector('.my-hero')) as HTMLElement | null;
    if (!el) return null;
    const c = this.centre(el);
    return { x: c.x, y: c.y - (t.kind === 'play' ? c.h * 0.25 : 0) };
  }

  /** the valid target under a stage point, if any */
  private targetAt(pt: { x: number; y: number }): HTMLElement | null {
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card.targetable')) {
      const x = parseFloat(el.style.left);
      const y = parseFloat(el.style.top);
      if (pt.x >= x - 6 && pt.x <= x + el.offsetWidth + 6 && pt.y >= y - 6 && pt.y <= y + el.offsetHeight + 6) return el;
    }
    return null;
  }

  /**
   * A curved arrow from the card (or hero) to the pointer, like Hearthstone's: it bends up and over,
   * its dashes flow toward the tip, and it snaps onto a valid target and turns gold when you're on one.
   */
  drawArrow(pt?: { x: number; y: number }) {
    if (pt) this.aimPt = pt;
    let svg = this.stage.querySelector('svg.aim-arrow') as SVGSVGElement | null;
    const src = this.arrowSource();
    if (!this.targeting || !src) { svg?.remove(); return; }
    let to = this.aimPt;
    if (!to) {
      // no pointer yet (phones): point at the first target
      const first = this.stage.querySelector('.card.targetable') as HTMLElement | null;
      to = first ? this.centre(first) : { x: src.x, y: src.y - 200 };
    }
    this.stage.querySelectorAll('.card.aimed').forEach((e) => e.classList.remove('aimed'));
    const hit = this.targetAt(to);
    if (hit) { hit.classList.add('aimed'); to = this.centre(hit); }
    const W = L.W;
    const H = this.stage.offsetHeight || 900;
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.classList.add('aim-arrow');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('shape-rendering', 'crispEdges');
      this.stage.appendChild(svg);
    }
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.classList.toggle('locked', !!hit);
    // a bend that rises with distance, always bulging upward
    const dx = to.x - src.x;
    const dy = to.y - src.y;
    const dist = Math.hypot(dx, dy);
    const lift = Math.min(260, 60 + dist * 0.35);
    const c = { x: src.x + dx * 0.5 - dx * 0.15, y: Math.min(src.y, to.y) - lift };
    // Pixel art, whatever the angle: square dots along the curve (never rotated, snapped to the UI's pixel grid),
    // an arrowhead picked from 8 pre-drawn directions, and square corner brackets round a target.
    const u = parseFloat(getComputedStyle(this.stage).getPropertyValue('--u')) || 2.5;
    const B = 2 * u; // one arrow pixel = two UI pixels (like the Tavern icons)
    const snap = (v: number) => Math.round(v / u) * u;
    const rects: string[] = [];
    const rect = (x: number, y: number, w: number, h: number, cls: string) => rects.push(`<rect class="${cls}" x="${snap(x)}" y="${snap(y)}" width="${w}" height="${h}"/>`);
    const ang = Math.atan2(to.y - c.y, to.x - c.x);
    const headR = 5.5 * B;
    const end = { x: to.x - Math.cos(ang) * headR * 1.6, y: to.y - Math.sin(ang) * headR * 1.6 };
    const at = (t: number) => ({ x: (1 - t) ** 2 * src.x + 2 * (1 - t) * t * c.x + t * t * end.x, y: (1 - t) ** 2 * src.y + 2 * (1 - t) * t * c.y + t * t * end.y });
    // even spacing along the curve
    const pts: { x: number; y: number }[] = [];
    let prev = at(0), acc = 0;
    const step = 4 * B;
    for (let k = 1; k <= 200; k++) {
      const q = at(k / 200);
      acc += Math.hypot(q.x - prev.x, q.y - prev.y);
      if (acc >= step) { pts.push(q); acc = 0; }
      prev = q;
    }
    const D = 2 * B; // a dot: 2 x 2 arrow pixels
    for (const q of pts) rect(q.x - D / 2 - u, q.y - D / 2 - u, D + 2 * u, D + 2 * u, 'ao');
    for (const q of pts) rect(q.x - D / 2, q.y - D / 2, D, D, 'af');
    // the head: 11 x 11, drawn pointing right or down-right, turned in exact quarter turns
    const RIGHT = ['.....#.....', '.....##....', '.....###...', '.....####..', '##########.', '###########', '##########.', '.....####..', '.....###...', '.....##....', '.....#.....'];
    // pointing down-right: a right-angled head with its corner at the tip, on a 3-pixel diagonal shaft
    const DIAG_FULL = Array.from({ length: 11 }, (_, y) => Array.from({ length: 11 }, (_, x) =>
      (x >= 4 && y >= 4 && x + y >= 14) || (Math.abs(x - y) <= 1 && x + y < 14) ? '#' : '.').join(''));
    const oct = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8; // 0 = right, 2 = down, 4 = left, 6 = up
    const base = oct % 2 === 0 ? RIGHT : DIAG_FULL;
    const turns = Math.floor(oct / 2);
    const cell = (x: number, y: number) => {
      // turn (x, y) back by the quarter turns to read from the base sprite
      let X = x, Y = y;
      for (let k = 0; k < turns; k++) { const nx = Y, ny = 10 - X; X = nx; Y = ny; }
      return base[Y]?.[X] === '#';
    };
    const hx = to.x - Math.cos(ang) * headR, hy = to.y - Math.sin(ang) * headR;
    const ox = snap(hx - 5.5 * B), oy = snap(hy - 5.5 * B);
    for (const cls of ['ao', 'af']) {
      for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) {
        if (!cell(x, y)) continue;
        if (cls === 'ao') rect(ox + x * B - u, oy + y * B - u, B + 2 * u, B + 2 * u, 'ao');
        else rect(ox + x * B, oy + y * B, B, B, 'af');
      }
    }
    // a target: square corner brackets round its card
    if (hit) {
      const r = hit.getBoundingClientRect(), sr = this.stage.getBoundingClientRect(), k = sr.width / (this.stage.offsetWidth || 1);
      const x0 = (r.left - sr.left) / k - 2 * B, y0 = (r.top - sr.top) / k - 2 * B, x1 = (r.right - sr.left) / k + 2 * B, y1 = (r.bottom - sr.top) / k + 2 * B;
      const len = 5 * B;
      for (const cls of ['ao', 'af']) {
        const o = cls === 'ao' ? u : 0, w = B + 2 * o;
        for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]] as const) {
          const X = sx > 0 ? cx : cx - B, Y = sy > 0 ? cy : cy - B;
          rect((sx > 0 ? X : X - len + B) - o, Y - o, len + 2 * o, w, `${cls} ring`);
          rect(X - o, (sy > 0 ? Y : Y - len + B) - o, w, len + 2 * o, `${cls} ring`);
        }
      }
    }
    svg.innerHTML = rects.join('');
  }

  /** Where each unit's card is on screen (its centre in stage pixels), keyed by unit id. */
  private cardCentres() {
    const m = new Map<string, { x: number; y: number; zone: string; taunt?: boolean }>();
    const sr = this.stage.getBoundingClientRect();
    const k = sr.width / (this.stage.offsetWidth || 1);
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-id]')) {
      if (el.classList.contains('ghost') || !['shop', 'hand', 'board'].includes(el.dataset.zone ?? '')) continue;
      const r = el.getBoundingClientRect();
      m.set(el.dataset.id!, { x: (r.left + r.width / 2 - sr.left) / k, y: (r.top + r.height / 2 - sr.top) / k, zone: el.dataset.zone ?? '', taunt: el.classList.contains('kw-taunt') });
    }
    return m;
  }

  /** After a redraw, cards that changed place slide there from where they were (instead of jumping). */
  private slideCards(before: Map<string, { x: number; y: number; zone: string; taunt?: boolean }>) {
    if (!before.size || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // (the new places are measured the same way as the old ones, Taunt's forward step included: measuring one with it
    // and one without made every Taunt unit "bounce" back into place on any redraw, e.g. a refused Refresh)
    const now = this.cardCentres();
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-id]')) {
      const old = before.get(el.dataset.id!);
      const cur = now.get(el.dataset.id!);
      const zone = el.dataset.zone ?? '';
      // played from hand onto the army: that one appears in a puff where it lands instead
      if (!old || !cur || (old.zone === 'hand' && zone === 'board')) continue;
      // just gained or lost Taunt: its step forward (or back) is its own animation (tauntSlams), not a slide
      if (old.taunt !== cur.taunt && old.zone === zone) continue;
      const dx = old.x - cur.x;
      const dy = old.y - cur.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 300, easing: 'cubic-bezier(.3, .85, .35, 1)', composite: 'add' }); // (on top of a Taunt's forward offset)
    }
  }

  /** Last seen stats of your units, so changes can be animated after each action. */
  private seen: { units: Map<number, { atk: number; hp: number; zone: string }> } | null = null;

  /** the Trinket / Discover choice is tucked away so the army can be looked at (no actions until it's made) */
  private modalHidden = false;
  /** true from Begin Battle until the battle starts showing: a Discover the battle already won stays hidden till after */
  private toBattle = false;
  /** Gambler rolls whose die has been started, and the dice still to roll (in order) */
  private diceShown = new WeakSet<object>();
  private diceHeld = false;
  private diceChain: Promise<void> = Promise.resolve();

  /** shop cards on the last render, so new ones (a Refresh, a new turn) can be dealt out one by one */
  private shopSeen = new Set<number>();
  /** when the current deal finishes (shop effects like Tinker wait for it) */
  private dealUntil = 0;

  private dealShop() {
    if (this.stage.classList.contains('opening')) return; // (dealt at the end of the opening)
    const els = [...this.stage.querySelectorAll('.card[data-zone="shop"]')] as HTMLElement[];
    const prev = this.shopSeen;
    this.shopSeen = new Set(els.map((e) => Number(e.dataset.id)));
    const fresh = els.filter((e) => !prev.has(Number(e.dataset.id)));
    // a single new card is a Discover/gain, not a Refresh; nothing to deal on the very first shop either
    if (fresh.length < 2 || this.fxHurry) return;
    const btn = this.stage.querySelector('[data-act="reroll"]') as HTMLElement | null;
    const st = this.stage.getBoundingClientRect();
    const scale = st.width / this.stage.offsetWidth || 1;
    const ob = btn?.getBoundingClientRect();
    const ox = ob ? (ob.left + ob.width / 2 - st.left) / scale : this.stage.offsetWidth / 2;
    const oy = ob ? (ob.top + ob.height / 2 - st.top) / scale : 0;
    const step = 110;
    fresh.forEach((el, i) => {
      const x = parseFloat(el.style.left) + el.offsetWidth / 2;
      const y = parseFloat(el.style.top) + el.offsetHeight / 2;
      el.animate(
        [
          { translate: `${ox - x}px ${oy - y}px`, scale: '0.25', rotate: '-14deg', opacity: 0 },
          { opacity: 1, offset: 0.25 },
          { translate: '0px 0px', scale: '1', rotate: '0deg', opacity: 1 },
        ],
        { duration: 300, delay: i * step, easing: 'cubic-bezier(.2,.9,.3,1.12)', fill: 'backwards' },
      );
      setTimeout(() => sfx.deal(), i * step);
    });
    this.dealUntil = performance.now() + fresh.length * step + 300;
  }

  private shopFeedback() {
    this.dealShop();
    const p = this.me;
    const units = new Map<number, { atk: number; hp: number; zone: string }>();
    p.board.forEach((u, i) => { const v = unitView(p, u, 'board', i); units.set(u.uid, { atk: v.atk, hp: v.hp, zone: 'board' }); });
    p.hand.forEach((u, i) => { const v = unitView(p, u, 'hand', i); units.set(u.uid, { atk: v.atk, hp: v.hp, zone: 'hand' }); });
    const prev = this.seen;
    this.seen = { units };
    if (!prev) return;
    for (const [uid, now] of units) {
      const el = this.stage.querySelector(`.card[data-id="${uid}"]`) as HTMLElement | null;
      if (!el || this.fxSkip.has(uid)) continue;
      const before = prev.units.get(uid);
      if (!before || (before.zone !== now.zone && now.zone === 'board')) {
        el.classList.add('summon-in');
        el.style.setProperty('--life', '650ms');
        if (now.zone === 'board') dust(this.stage, parseFloat(el.style.left) + el.offsetWidth / 2, L.slotTop + L.slotH, L.cardW, 850);
        continue;
      }
      const da = now.atk - before.atk;
      const dh = now.hp - before.hp;
      if (da > 0 || dh > 0) {
        el.classList.add('buff-flash');
        const f = document.createElement('div');
        f.className = 'float-num buff';
        f.textContent = `+${Math.max(0, da)}/+${Math.max(0, dh)}`;
        f.style.left = `${parseFloat(el.style.left) + el.offsetWidth / 2}px`;
        f.style.top = `${parseFloat(el.style.top) + 40}px`;
        this.stage.appendChild(f);
        setTimeout(() => f.remove(), 1000);
      }
    }
  }

  titleHtml() {
    const saved = loadSave();
    const canContinue = saved && saved.phase !== 'over';
    // the game starting: black, then the logo fades in, then the buttons one by one (a redraw meanwhile carries on from there)
    if (!this.bootAt) this.bootAt = this.shownGame || this.g || !canDeal() ? -1 : performance.now();
    const boot = this.bootAt > 0 ? performance.now() - this.bootAt : Infinity;
    return `<div class="title-wrap${boot < 1600 ? ` boot" style="--boot:-${Math.round(boot)}ms` : ''}">
      <h1 class="logo"><img src="${art('art/logo.png')}" alt="Torrekin" draggable="false"></h1>
      <div class="menu">
        ${canContinue ? `<div class="continue-row"><button class="btn big primary" data-act="continue">Continue</button>${this.savePeekHtml(saved!)}<span class="rb-portrait">${this.ratingBadge()}</span></div>` : ''}
        <div class="new-row"><button class="btn big ${canContinue ? '' : 'primary'}" data-act="new">New Game</button>${this.ratingBadge()}</div>
        ${dailyUnlocked() ? `<button class="btn big daily-btn" data-act="daily">Daily Challenge${dailyWonOn(todayStr()) ? ' <span class="dc-check">· Won</span>' : ''}</button>`
          : `<button class="btn big daily-btn locked" disabled>${PIX.lock} Daily Challenge<small>Finish ${ONBOARD_MATCHES} matches</small></button>`}
        <button class="btn big" data-act="rules">How to Play</button>
        <button class="btn big" data-act="stats">Stats</button>
      </div>
    </div>
    <button class="gear" data-act="options" style="left:${L.gear.x}px;top:${L.gear.y}px;width:${L.gear.size}px;height:${L.gear.size}px" title="Options" aria-label="Options"></button>
    <div class="version">${versionLabel()}${__NO_UPDATES__ ? '' : ' · <a href="#" data-act="check-update" style="color:inherit">Check for updates</a>'}</div>
    ${this.confirmNew ? `<div class="confirm-veil"><div class="panel confirm-box">
      <p>Are you sure you want to abandon your match in progress?</p>
      <div class="row"><button class="btn big primary" data-act="new-yes">Abandon it</button><button class="btn big" data-act="new-no">Cancel</button></div>
    </div></div>` : ''}
    ${this.askTut ? `<div class="confirm-veil"><div class="panel confirm-box">
      <p>Have you played Torrekin before?</p>
      <div class="row"><button class="btn big" data-act="tut-played">Yes</button><button class="btn big primary" data-act="tut-start">No, show me how</button></div>
    </div></div>` : ''}`;
  }

  // ---------------- the tutorial ----------------
  /** "Have you played before?" (the first New Game ever) */
  private askTut = false;
  /** the tutorial's start was asked for while a match was in progress (it asks to abandon it first) */
  private pendingTut = false;
  /** the tutorial in progress: its step, and the turn whose Shop has been set */
  private tut: { step: number; shopRound: number; /** the box waits until then */ hold?: number } | null = null;

  /** New Game: the very first time, ask whether to show the tutorial */
  private startNew() {
    // (the question is shown over the title screen: from Play Again on the results screen, go there first)
    if (store.get('torrekin-tutorial') === null) { this.askTut = true; this.screen = 'title'; this.render(); return; }
    this.newGame();
  }

  /** a fixed game (same factions, hero and first Shops every time), straight to the Shop, with the tutorial's boxes */
  startTutorial() {
    onboardStart();
    store.set('torrekin-tutorial', 'seen');
    this.askTut = false;
    this.options = false;
    clearSave();
    this.newGame(true);
    const g = this.g!;
    selectHero(g, TUT_HERO);
    this.tut = { step: 0, shopRound: 0 };
    this.screen = 'shop';
    this.commit();
  }

  /** each redraw of the Shop: set the fixed Shop for this turn, and move past steps that are done */
  private tutSync() {
    const t = this.tut, g = this.g;
    if (!t || !g || this.screen !== 'shop') return;
    const p = this.me;
    const fixed = TUT_SHOPS[g.round];
    if (fixed && t.shopRound !== g.round) {
      setShop(g, p, fixed.units, fixed.spell);
      t.shopRound = g.round;
      save(g);
    }
    const was = t.step;
    while (t.step < TUT_STEPS.length && TUT_STEPS[t.step].done?.(g, p)) t.step++;
    const wait = t.step !== was ? TUT_STEPS[t.step]?.delay : undefined;
    if (wait) {
      t.hold = performance.now() + wait;
      window.setTimeout(() => { t.hold = undefined; if (this.tut === t && this.screen === 'shop') this.render(); }, wait);
    }
    if (t.step >= TUT_STEPS.length) this.tut = null;
  }

  private tutHtml() {
    const t = this.tut;
    if (!t || this.screen !== 'shop' || this.toBattle || this.options || this.viewer || this.history) return '';
    // (nothing dimmed, nothing to press: watch what you just did)
    if (t.hold !== undefined) return '<div class="tut-block clear"></div>';
    const s = TUT_STEPS[t.step];
    // (phones: the Shop is higher up and the army in the middle, so "mid" sits over the army instead)
    const f = L.portrait ? { top: 0.1, mid: 0.5, low: 0.62 } : { top: 0.06, mid: 0.36, low: 0.55 };
    const top = L.H * f[s.pos ?? 'mid'];
    return `<div class="tut-block"></div>
      <div class="panel tut-box ${s.pos ?? 'mid'}" style="top:${Math.round(top)}px">
        <div class="tut-count">${t.step + 1} / ${TUT_STEPS.length}</div>
        <p>${s.text}</p>
        ${s.next ? `<div class="tut-row"><button class="btn primary" data-act="tut-next">${s.next}</button></div>` : ''}
      </div>
      <button class="btn tut-skip" data-act="tut-skip">Skip Tutorial</button>`;
  }

  /** after a redraw: light up (and let through) what this step points at */
  private tutHighlight() {
    const t = this.tut;
    this.stage.classList.toggle('tut-on', !!this.stage.querySelector('.tut-block'));
    const s = t && t.hold === undefined && this.stage.querySelector('.tut-block') ? TUT_STEPS[t.step] : undefined;
    this.stage.classList.toggle('tut-drag', !!s?.hi && s.pos === 'top');
    if (!s) return;
    for (const sel of s.look?.(this.g!, this.me) ?? []) for (const el of this.stage.querySelectorAll(sel)) el.classList.add('tut-hi');
    for (const sel of s.hi?.(this.g!, this.me) ?? []) for (const el of this.stage.querySelectorAll(sel)) el.classList.add('tut-hi', 'tut-use');
  }

  /** "New Game" with a match in progress asks first */
  private confirmNew = false;
  /** the abandon question was asked for a Daily Challenge (Abandon it starts the challenge) */
  private pendingDaily = false;
  /** the Daily Challenge shown on its screen (today's, fixed when the screen opened: it doesn't change at midnight under you) */
  private dailyNext: DailySetup | null = null;

  /** today's Daily Challenge: its screen first (the Rule, the hero and the factions), then Start */
  openDaily() {
    this.dailyNext = dailySetup();
    this.screen = 'daily';
    this.render();
  }

  /** start the Daily Challenge: its factions and hero, no Anomaly, unrated; straight to the Shop */
  startDaily() {
    this.dropPlayback();
    const d = this.dailyNext ?? dailySetup();
    this.toBattle = false;
    this.tut = null;
    this.seen = null;
    this.lbFrozen = null;
    this.lastRating = null;
    this.g = newGame(d.seed, 'You', d.tribes, { rating: d.rating, daily: d });
    this.sel = null;
    this.targeting = null;
    this.seenBoards.clear();
    selectHero(this.g, d.hero);
    this.screen = 'shop';
    this.commit();
  }

  /** the result of a Daily Challenge as text to share */
  dailyShareText() {
    const g = this.g!, d = g.daily!, p = this.me;
    const place = p.placement || 1;
    const when = new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const r = p.record ?? { w: 0, l: 0, d: 0 };
    const army = p.board.map((u) => (u.golden ? '★' : '') + displayName(u)).join(', ');
    return [
      `Torrekin Daily Challenge · ${when}`,
      `${dailyRuleName(d)} · ${heroDef(d.hero)?.name ?? ''}`,
      place === 1 ? `🏆 Won! 1st place on Turn ${g.round}` : `${ordinal(place)} place on Turn ${g.round}`,
      `⚔️ ${r.w} won · ${r.l} lost${r.d ? ` · ${r.d} tied` : ''} · ❤️ ${Math.max(0, p.health)} Health left`,
      army ? `Army: ${army}` : '',
      SHARE_URL,
    ].filter(Boolean).join('\n');
  }

  async shareDaily() {
    const text = this.dailyShareText();
    try {
      if (navigator.share && L.portrait) { await navigator.share({ text }); return; }
    } catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); this.toast('Result copied: paste it anywhere to share.'); }
    catch { this.shareFallback = text; this.render(); }
  }
  /** (no clipboard here) the result shown in a box to copy by hand */
  private shareFallback: string | null = null;
  /** (no clipboard for pictures here) the screenshot, shown to copy or save by hand */
  private shotFallback: string | null = null;

  /** Share (results screen): a screenshot of the screen, copied to the clipboard (a Daily Challenge's result as text with it) */
  async shareShot() {
    if (this.shooting) return; // (a second click while the first picture is being made)
    this.shooting = true;
    try { await this.takeShot(); } finally { this.shooting = false; }
  }
  private shooting = false;
  /** the "Screenshot copied to clipboard!" window is open */
  private shotCopied = false;

  private async takeShot() {
    const stage = this.stage;
    // full HD however small the window is: 1920x1080, or 1080 across in portrait. A bigger screen keeps its own size
    const scale = stage.getBoundingClientRect().width / (stage.offsetWidth || 1);
    const ratio = Math.max(1080 / Math.min(stage.offsetWidth, stage.offsetHeight), scale * (window.devicePixelRatio || 1));
    const shot = import('./stageShot').then((m) => m.stageShot(stage, ratio, (n) => !(n instanceof HTMLElement && (n.classList.contains('no-shot') || n.id === 'mute-btn'))));
    const text = this.g?.daily ? this.dailyShareText() : '';
    try {
      // (the promise goes straight into the clipboard item: Safari only allows the copy during the click)
      const item: Record<string, Promise<Blob> | Blob> = { 'image/png': shot };
      if (text) item['text/plain'] = new Blob([text], { type: 'text/plain' });
      await navigator.clipboard.write([new ClipboardItem(item)]);
      if (this.screen === 'over') { this.shotCopied = true; this.render(); }
      else this.toast('Screenshot copied to clipboard!'); // (you've already moved on)
    } catch {
      // no picture clipboard here: show the picture to copy or save by hand
      try { const b = await shot; this.shotFallback = URL.createObjectURL(b); this.render(); }
      catch { this.toast("Couldn't take the screenshot here, sorry."); }
    }
  }

  /** the match you'd continue (shown while hovering Continue): your hero, Health, turn and army */
  savePeekHtml(g: GameState) {
    const me = g.players.find((p) => p.human) ?? g.players[0];
    const h = heroDef(me.hero);
    const army = me.board.map((u) => {
      const d = def(u.cardId);
      return `<div class="pk-unit ${u.golden ? 'golden' : ''}" title="${esc(d.name)}"><i style="background-image:url('${cardArt(u.cardId)}')"></i><b>${u.atk}/${u.hp}</b></div>`;
    }).join('');
    const alive = g.players.filter((p) => p.alive).length;
    return `<div class="save-peek panel">
      <div class="pk-top"><div class="pk-hero" style="background-image:url('${heroArt(me.hero)}')"></div>
        <div class="pk-info"><div class="pk-name">${esc(h?.name ?? '')}</div>
          <div>Turn ${g.round} · Shop Tier ${me.tier}</div>
          <div><span class="pk-hp">${me.health}</span> Health · ${alive} players left</div></div></div>
      <div class="pk-army">${army || '<span class="hint">No units yet.</span>'}</div>
    </div>`;
  }

  ratingBadge() {
    const r = getRating();
    return `<div class="rating-badge" title="Your rating. The Expert bot is ${LADDER_HIGH}. ${isProvisional(r) ? `Provisional: ${r.games}/10 games played.` : `${r.games} games, best ${r.peak}.`}">
      <span class="rb-label">Rating</span><span class="rb-num">${r.rating}</span></div>`;
  }

  rulesHtml() {
    const kws = Object.entries(KEYWORD_HELP).map(([k, v]) => `<b>${k}</b>: ${v}`).join('<br>');
    return `<div class="title-wrap"><div class="panel rules">
      <h3>The Goal</h3>
      Six players draft armies of units and battle automatically each round. Everyone starts at about ${CONFIG.startHealth} Health (stronger heroes start with less).
      Lose a battle and you take the base damage, plus 1 for each of the winner's surviving units. The base damage is ${BASE_DAMAGE} on Turns 1 to ${LATE_DAMAGE_TURN - 1}, then goes up by 1 every turn (Turn ${LATE_DAMAGE_TURN}: ${BASE_DAMAGE + 1}, Turn ${LATE_DAMAGE_TURN + 1}: ${BASE_DAMAGE + 2}, and so on). The Turn counter shows how much a loss could cost you. If time runs out with both armies still standing, both players take damage that way.
      Be the last one standing.
      <h3>Your Turn</h3>
      Buy units from the Shop for ${CONFIG.buyCost} gold, then play them from your hand into your army (up to ${CONFIG.boardSize}).
      Sell units for ${CONFIG.sellValue} gold. Refresh the Shop for ${CONFIG.rerollCost}. Freeze it to keep the same units next turn.
      The Shop also always has one Spell (on the right), with its price on its coin: buy it, then cast it from your hand. It doesn't take a place in your army.
      Upgrade your Shop to find stronger units (Tier 1 to ${CONFIG.maxTier}). Gold refills each turn and grows by 1, up to ${CONFIG.maxGold}.
      <h3>Your Army</h3>
      Your army has room for 7 units. Units attack in order from left to right, so drag them to rearrange.
      <h3>Golden Units</h3>
      Collect three copies of a unit and they combine into a Golden version with double stats and a stronger ability. Playing it lets you Discover a unit from one tier higher.
      <h3>Heroes and Trinkets</h3>
      Pick a hero at the start. Each has a Hero Power: some cost gold to use once per turn, others are always on.
      On turn 6 and turn 9 you can buy a Trinket, a permanent bonus.
      <h3>Combat</h3>
      The army with more units attacks first. Units attack from left to right, each hitting a random enemy (Taunt units first).
      <h3>Keywords</h3>${kws}
      <div style="text-align:center;margin-top:18px"><button class="btn" data-act="title">Back</button></div>
    </div></div>`;
  }

  heroSelectHtml() {
    const offer = this.me.heroOffer ?? HEROES.slice(0, 3).map((h) => h.id);
    // the factions in two rows (narrower)
    const names = this.g!.tribes.map((t) => TRIBE_NAMES[t]);
    const half = Math.ceil(names.length / 2);
    const tribes = `${esc(names.slice(0, half).join(' · '))}<br>${esc(names.slice(half).join(' · '))}`;
    return `<div class="modal hero-modal" style="background:rgba(255,255,255,.08)">
      <h2 class="hero-pick-title">Choose Your Hero</h2>
      <div class="hint lead hero-factions">Factions this game:<br>${tribes}</div>
      ${(() => { const an = this.g!.anomaly ? anomalyDef(this.g!.anomaly) : undefined; return an ? `<div class="hint lead hero-anomaly"><b>Anomaly: ${esc(an.name)}.</b> ${esc(an.text)}</div>` : ''; })()}
      <div class="choices pairs">${offer.map((id, i) => {
        const h = heroDef(id)!;
        return `<div class="choice herocard" data-act="hero-pick" data-id="${id}">
          <div class="hero-portrait" style="background-image:url('${heroArt(h.id)}')"><div class="hp">${heroHealth(h.id)}</div></div>
          <div class="hgroup"><div class="hn">${esc(h.name)}</div>
          <div class="pc htitle" style="font-size:14px;text-align:center">${esc(h.title)}</div></div>
          <div class="pgroup"><div class="pw">${esc(h.power)} ${h.passive ? '' : `<span class="pc">(${h.costFn ? h.costFn(this.g!, this.me!) : h.cost}g)</span>`}</div>
          <div class="pt">${esc(h.text)}</div></div>
          ${this.heroInfoHtml(h.text, i >= offer.length / 2 ? 'left' : 'right')}
        </div>`;
      }).join('')}</div>
    </div>`;
  }

  /** a hero's extra explanations: keyword panels and the cards its power names. Beside the card on hover; on phones behind a "More info" button */
  heroInfoHtml(text: string, side: 'left' | 'right') { return this.infoHtml(textInfo(text), side); }

  /** the same for a Trinket: also what its text leaves out, and which of your units it works with */
  private infoHtml(info: { kws: string[]; cards: string[]; notes?: [string, string][] }, side: 'left' | 'right', from?: { cardId: string; golden: boolean }) {
    const { kws, cards, notes = [] } = info;
    if (!kws.length && !cards.length && !notes.length) return '';
    const panels = [...notes, ...kws.map((k) => [k, KEYWORD_HELP[k]] as const)].map(([t, x]) => infoPanelHtml(t, x));
    const shown = cards.map((id) => `<div class="pop-card rel">${relatedCardHtml(id, this.me, from)}</div>`).join('');
    // (a Trinket's stand side by side: the panels, in two columns when there are many, then the cards)
    const body = !info.notes ? panels.join('') + shown
      : (shown ? `<div class="ti-cards ${cards.length > 1 ? 'two' : ''} ${cards.length > 2 ? 'three' : ''}">${shown}</div>` : '') + (panels.length ? `<div class="ti-kws ${panels.length > 5 ? 'many' : ''}">${panels.join('')}</div>` : '');
    return `<button class="btn hero-more" data-act="hero-more">More info</button><div class="hero-info ${side}" data-act="hero-more">${body}</div>`;
  }

  /** what a player's army is mostly made of, always known: a square in that faction's colour, or an empty one with a "?" */
  private playing(p: Player): { square: string; text: string } {
    const army = p.board.length ? p.board : p.ghost?.board ?? [], t = mainFaction(army);
    const text = t ? `Playing: ${TRIBE_NAMES[t]}` : army.length ? 'Playing: Mixed Units' : 'No units yet';
    return { text, square: `<span class="fac ${t ? '' : 'mixed'}" ${t ? `style="--fac:${FACTION[t]}"` : ''} role="img" aria-label="${text}">${t ? '' : '<svg viewBox="0 0 3 5" shape-rendering="crispEdges"><path d="M0 0h3v3h-1v-2h-2zM1 2h1v1h-1zM1 4h1v1h-1z"/></svg>'}<span class="tip">${text}</span></span>` };
  }

  /**
   * The player list as it stood when you pressed Begin Battle. Every battle of the round is already decided
   * by then, but the list keeps showing the old standings until yours has played out and you're back in the shop.
   */
  private lbFrozen: string | null = null;

  leaderboardHtml() {
    // during your battle, the opponent you're fighting is NOW, not NEXT
    const html = this.leaderboardRaw();
    return this.screen === 'combat' ? html.replace(/(class="tag">)NEXT</g, '$1NOW<') : html;
  }

  private leaderboardRaw() {
    if (this.lbFrozen) return this.lbFrozen;
    const g = this.g!;
    // every Health bar is out of the biggest starting Health in the match, so they shrink down the list
    const most = Math.max(1, ...g.players.map((p) => Math.max(p.maxHealth ?? heroHealth(p.hero), p.health)));
    const order = [...g.players].sort((a, b) => (b.alive ? 1 : 0) - (a.alive ? 1 : 0) || b.health - a.health || a.placement - b.placement);
    if (L.portrait) {
      // phones: just a portrait, a health bar and the number; tap a player for the details
      const chips = order.map((p) => {
        const next = this.me.nextOpponent === p.id;
        const pct = Math.max(0, Math.min(100, (p.health / most) * 100));
        return `<button class="pchip ${p.human ? 'me' : ''} ${next ? 'next' : ''} ${p.alive ? '' : 'dead'}" data-act="inspect" data-id="${p.id}" aria-label="${esc(p.name)}, ${p.health} Health">
          <div class="avatar" style="background-image:url('${heroArt(p.hero)}')">${next ? '<span class="tag">NEXT</span>' : ''}${p.human ? '<span class="tag you">YOU</span>' : ''}${!p.alive ? `<span class="place">${ordinal(p.placement)}</span>` : ''}${this.playing(p).square}</div>
          <div class="hpbar"><div style="width:${pct}%"></div></div>
          <div class="hpn">${Math.max(0, p.health)}</div>
        </button>`;
      }).join('');
      const b = L.leader;
      return `<div class="abs pstrip" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px">${chips}</div>`;
    }
    const rows = order.map((p) => {
      const h = heroDef(p.hero);
      const next = this.me.nextOpponent === p.id;
      const pct = Math.max(0, Math.min(100, (p.health / most) * 100));
      return `<div class="row ${p.human ? 'me' : ''} ${next ? 'next' : ''} ${p.alive ? '' : 'dead'}" data-act="inspect" data-id="${p.id}">
        <div class="avatar" style="background-image:url('${heroArt(p.hero)}')"></div>
        <div class="meta">
          <div class="nm">${esc(p.name)}</div>
          <div class="nm-elo">(${p.human ? Math.round(this.g!.rating ?? getRating().rating) : seatRating(this.g!, p.id)})</div>
          <div class="hero-nm">${esc(h?.name ?? '')}${p.human ? '' : ` · ${seatRating(this.g!, p.id)}`}</div>
          <div class="hpbar"><div style="width:${pct}%"></div></div>
        </div>
        <div class="nums"><span class="lhp"><i class="hp-dot"></i>${Math.max(0, p.health)}</span><span class="ltier"><i class="pip"></i>${p.tier}</span>${p.alive && (p.streak ?? 0) >= 2 ? `<span class="streak" title="${p.streak} wins in a row"><i class="flame"></i>${p.streak}</span>` : ''}</div>
        ${next ? '<div class="tag">NEXT</div>' : ''}${p.human ? '<div class="tag you">YOU</div>' : ''}
        ${this.playing(p).square}
        <div class="lb-hist">${this.historyHtml(p)}</div>
        ${!p.alive ? `<div class="place">${ordinal(p.placement)}</div>` : ''}
      </div>`;
    }).join('');
    const ghostNext = this.me.nextOpponent === -1 ? '<div class="hint" style="margin-top:4px">Next: a ghost</div>' : '';
    const b = L.leader;
    return `<div class="abs panel leader ${b.horizontal ? 'horizontal' : ''}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px">${rows}${b.horizontal ? '' : ghostNext}</div>`;
  }

  shopHtml() {
    const p = this.me;
    const tgt = this.targeting;
    const targetUids = tgt?.kind === 'play'
      ? new Set(validTargets(p, p.hand[tgt.handIdx]?.cardId ?? '', p.hand[tgt.handIdx]).map((u) => u.uid))
      : tgt?.kind === 'hero' ? new Set((tgt.shop ? p.shop.filter((u) => !isSpell(u)) : p.board).map((u) => u.uid))
      : tgt?.kind === 'act' ? new Set(activateTargets(p, p.board.find((b) => b.uid === tgt.uid) ?? p.board[0]).map((u) => u.uid)) : null;
    let h = this.leaderboardHtml();
    h += this.tavernBarHtml();
    // copies you already own (hand + army, not Golden; locked ones count too): 1 = shimmer, 2 = one buy away
    const owned = new Map<string, number>();
    for (const u of [...p.hand, ...p.board]) if (!u.golden && !isSpell(u)) owned.set(u.cardId, (owned.get(u.cardId) ?? 0) + 1);
    shopSpellFrom = p.shop.findIndex((x) => isSpell(x));
    p.shop.forEach((u, i) => {
      const sel = this.sel?.zone === 'shop' && this.sel.idx === i ? 'selected' : '';
      const v = unitView(p, u, 'shop', i);
      const have = owned.get(u.cardId) ?? 0;
      const hint = have >= 2 ? 'triple-hint' : have === 1 ? 'pair-hint' : '';
      const crowd = shopCrowded(p.shop.length);
      h += cardHtml(v, { zone: 'shop', idx: i, id: u.uid, x: shopX(i, p.shop.length), y: L.shopY + (crowd ? (L.shopCardH - L.cardH) / 2 : 0), small: crowd ? L.small : L.small && !L.shopBig, large: !crowd && L.shopBig, extraClass: `${sel} ${hint} ${!this.canAfford(u.cardId) ? 'unaffordable' : ''} ${p.frozen ? 'frozen' : ''} ${targetUids?.has(u.uid) ? 'targetable' : ''}`,
        badge: have >= 2 ? '<div class="trip-tag">TRIPLE!</div>' : '', ...(isSpell(u) ? { price: buyCost(p, u.cardId) } : {}) });
    });
    const skipping = p.heroMem.skipRound === this.g!.round;
    if (!p.shop.length) h += `<div class="hint abs" style="left:${L.cx - 240}px;top:${L.shopY + 70}px;width:480px">${skipping ? 'You skip your first turn. The Shop opens next turn.' : 'The Shop is empty. Refresh for new units.'}</div>`;
    // the play area and the hand: one plain panel each (no slots drawn)
    h += this.zonePlatesHtml(true);
    // army positions (drop targets)
    for (let i = 0; i < CONFIG.boardSize; i++) {
      h += `<div class="slot-plate" data-slot="${i}" style="left:${L.slotX(i)}px;top:${L.slotTop}px;width:${L.slotW}px;height:${L.slotH}px"></div>`;
    }
    // cards gained while the hand was full wait here until there's room
    if (p.overflow?.length) h += `<div class="overflow-pill abs" style="left:${L.cx - 160}px;top:${L.handY - 34}px;width:320px">Hand full · ${p.overflow.length} more card${p.overflow.length > 1 ? 's' : ''} waiting for room</div>`;
    // a unit being played with a targeted Arrive stays in the slot it was dropped on while you aim
    const placing = tgt?.kind === 'play' && !tgt.spell && p.hand[tgt.handIdx] ? tgt : null;
    const casting = tgt?.kind === 'play' && tgt.spell ? tgt.handIdx : -1;
    p.board.forEach((u, i) => {
      const sel = this.sel?.zone === 'board' && this.sel.idx === i ? 'selected' : '';
      const tg = targetUids?.has(u.uid) ? 'targetable' : '';
      const at = placing && i >= placing.pos ? i + 1 : i;
      h += cardHtml(unitView(p, u, 'board', i), { zone: 'board', idx: i, x: boardCardX(at), y: L.boardY, small: L.small, extraClass: `${sel} ${tg} ${tgt?.kind === 'act' && tgt.uid === u.uid ? 'activating' : ''}`, id: u.uid });
      // Activate units: a button just above the card's tier stars (its cost; greyed once used this turn or when you
      // can't pay); it rides up with the card when Taunt stands it forward
      const act = activation(u.cardId);
      if (act && !placing) {
        const why = activateBlocked(this.g!, p, u);
        const lift = has(u, 'taunt') ? L.cardH * 0.15 : 0;
        h += `<button class="abs act-pill ${why ? 'off' : ''}" data-act="activate" data-idx="${i}" title="${esc(why ?? `Activate: pay ${act.cost} Gold to use this unit's Activate ability (once a turn)`)}" style="left:${boardCardX(at) + L.cardW / 2}px;top:${L.boardY - lift}px">${L.portrait ? '' : 'Activate '}<span class="cost">${act.cost}<span class="coin"></span></span></button>`;
      }
    });
    if (placing) {
      const u = p.hand[placing.handIdx];
      h += cardHtml(unitView(p, u, 'hand', placing.handIdx), { zone: 'placing', idx: placing.handIdx, x: boardCardX(Math.min(placing.pos, p.board.length)), y: L.boardY, small: L.small, extraClass: `placing ${targetUids?.has(u.uid) ? 'targetable' : ''}` });
    }
    h += this.heroAreaHtml();
    // hand: along the bottom edge, cards rise when hovered
    p.hand.forEach((u, i) => {
      if (placing && i === placing.handIdx) return;
      const sel = this.sel?.zone === 'hand' && this.sel.idx === i ? 'selected' : '';
      const waiting = handLocked(p, u) ? `hand-locked unlock-${u.mem.unlockTier}` : '';
      h += cardHtml(unitView(p, u, 'hand', i), { zone: 'hand', idx: i, x: handX(i, p.hand.length), y: L.handY, small: !L.shopBig, large: L.shopBig, extraClass: `in-hand ${sel} ${waiting} ${i === casting ? 'casting' : ''}`, id: u.uid });
    });
    h += this.rightSideHtml();
    h += `<div id="popover">${this.popoverHtml()}</div>`;
    if (tgt) {
      const merging = tgt.kind === 'play' && p.hand[tgt.handIdx]?.cardId === 'merge_o';
      h += `<div class="abs panel target-bar" style="left:${L.targetBar.x}px;top:${L.targetBar.y}px;width:${L.targetBar.w}px">
        <span>${tgt.kind === 'act' ? `Choose a unit for ${esc(def(p.board.find((b) => b.uid === tgt.uid)?.cardId ?? 'skel').name)}` : tgt.kind === 'hero' ? (tgt.shop ? 'Choose a unit in the Shop to load' : 'Choose a unit for your Hero Power') : merging ? `Choose an Alcove unit to Merge ${esc(def('merge_o').name)} into` : `Choose a target for ${esc(def(p.hand[tgt.handIdx]?.cardId ?? 'skel').name)}`}</span>
        ${tgt.kind === 'play' && !tgt.spell ? `<button class="btn" data-act="no-target">${merging ? "Don't Merge" : 'No target'}</button>` : ''}
        <button class="btn" data-act="cancel-target">Cancel</button></div>`;
    }
    if (this.toBattle) { /* the battle is about to play: what it won comes after */ }
    else if ((p.discovers.length || p.trinketOffer) && this.modalHidden) {
      h += `<button class="btn primary modal-return" data-act="modal-show">${p.discovers.length ? 'Back to your Discover' : 'Back to the Trinkets'} ${PIX.up}</button>`;
    } else if (p.discovers.length) h += this.discoverHtml();
    else if (p.trinketOffer) h += this.trinketHtml();
    if (!p.discovers.length && !p.trinketOffer) this.modalHidden = false;
    if (this.inspect !== null) h += this.inspectHtml();
    return h;
  }

  /**
   * The shop screen while a battle plays on it: everything stays where it was (leaderboard, your hero, gold,
   * the Cards button...), the Tavern's circle shows your opponent, and the battle draws both armies and your hand.
   */
  /** a plain grey panel behind the army (and, in the Tavern, one behind the hand) */
  private zonePlatesHtml(hand: boolean) {
    const pad = L.portrait ? 14 : 10;
    const left = L.slotX(0) - pad, right = L.slotX(CONFIG.boardSize - 1) + L.slotW + pad;
    let h = `<div class="zone-plate" style="left:${left}px;top:${L.slotTop - pad}px;width:${right - left}px;height:${L.slotH + pad * 2}px"></div>`;
    if (hand) {
      const w = L.handWidth + pad * 2;
      h += `<div class="zone-plate hand" style="left:${L.cx - w / 2}px;top:${L.handY - pad}px;width:${w}px;height:${Math.round(L.handCardH * 79 / 66) + pad + 4}px"></div>`; // (down past the cards' faction plates, which hang 13/66 of a card below)
    }
    return h;
  }

  // ---------- Match History and replays ----------

  /** open the Stats screen on a tab (Match History loads its list) */
  private openStats(tab: StatsTab) {
    this.options = false;
    this.history = { tab, list: this.history?.list ?? null, msg: this.history?.tab === tab ? this.history.msg : '' };
    this.render();
    if (tab === 'history') void listMatches().then((list) => { if (this.history) { this.history.list = list; this.render(); } });
  }

  private async exportReplay(id: string) {
    const rec = this.replayView?.rec.id === id ? this.replayView.rec : await getMatch(id);
    if (!rec) return;
    const res = await saveFile(exportName(rec), exportJson(rec));
    const msg = res === 'saved' ? 'Replay saved.' : res === 'declined' ? '' : "Couldn't save the file here.";
    if (this.replayView) this.replayView.msg = msg; else if (this.history) this.history.msg = msg;
    this.render();
  }

  /** play a recorded battle on the battle screen (and, for "Watch all", the ones after it); then back to the replay */
  private watchReplay(rec: MatchRecord, i: number, all: boolean) {
    const b = rec.battles[i];
    if (!b || (this.combat && this.screen !== 'replay')) return;
    this.combat?.stop();
    if (!this.watching) this.watching = { prev: this.screen, stash: { history: this.history, replayView: this.replayView } };
    this.history = null;
    this.replayView = null;
    this.sel = null;
    this.hover = null;
    this.screen = 'replay';
    for (const el of [...this.stage.children]) if (el.id !== 'update-banner') el.remove();
    const back = () => {
      this.combat = null;
      const w = this.watching!;
      this.watching = null;
      this.screen = w.prev;
      this.history = w.stash.history;
      this.replayView = w.stash.replayView ?? { rec, msg: '' };
      this.render();
    };
    const n = rec.battles.length;
    this.combat = new CombatPlayer(this.stage, replayGame(rec, b), b.r, b.meSide, b.round, () => {
      if (all && i + 1 < n) { this.watchReplay(rec, i + 1, true); return; }
      back();
    }, undefined, {
      label: `Replay · Turn ${b.round}`,
      prev: i > 0 ? () => this.watchReplay(rec, i - 1, all) : undefined,
      next: i + 1 < n ? () => this.watchReplay(rec, i + 1, all) : undefined,
      exit: back,
      extraHtml: this.replayLeaderHtml(rec, i),
    });
    void this.combat.play();
  }

  /** the other players during a replay: each one's hero, name and Health going into that battle */
  private replayLeaderHtml(rec: MatchRecord, i: number) {
    const b = rec.battles[i];
    const before = (id: number) => (i > 0 ? rec.battles[i - 1].health[id] : undefined) ?? heroHealth(rec.players[id]?.hero);
    const opp = b.oppId;
    const order = rec.players.map((p, id) => ({ ...p, id, health: before(id) })).sort((a, c) => (c.health > 0 ? 1 : 0) - (a.health > 0 ? 1 : 0) || c.health - a.health);
    const most = Math.max(1, ...order.map((p) => Math.max(heroHealth(p.hero), p.health))); // (as in a match: out of the biggest)
    if (L.portrait) {
      const chips = order.map((p) => {
        const pct = Math.max(0, Math.min(100, (p.health / most) * 100));
        return `<div class="pchip ${p.id === 0 ? 'me' : ''} ${p.id === opp ? 'next' : ''} ${p.health > 0 ? '' : 'dead'}">
          <div class="avatar" style="background-image:url('${heroArt(p.hero)}')">${p.id === opp ? '<span class="tag">VS</span>' : ''}${p.id === 0 ? '<span class="tag you">YOU</span>' : ''}</div>
          <div class="hpbar"><div style="width:${pct}%"></div></div><div class="hpn">${Math.max(0, p.health)}</div></div>`;
      }).join('');
      const lb = L.leader;
      return `<div class="abs pstrip replay-lb" style="left:${lb.x}px;top:${lb.y}px;width:${lb.w}px;height:${lb.h}px">${chips}</div>`;
    }
    const rows = order.map((p) => {
      const pct = Math.max(0, Math.min(100, (p.health / most) * 100));
      return `<div class="row ${p.id === 0 ? 'me' : ''} ${p.id === opp ? 'next' : ''} ${p.health > 0 ? '' : 'dead'}">
        <div class="avatar" style="background-image:url('${heroArt(p.hero)}')"></div>
        <div class="meta"><div class="nm">${esc(p.name)}</div><div class="hero-nm">${esc(heroDef(p.hero)?.name ?? '')}</div>
          <div class="hpbar"><div style="width:${pct}%"></div></div>
          <div class="nums"><span class="lhp"><i class="hp-dot"></i>${Math.max(0, p.health)}</span></div></div>
        ${p.id === opp ? '<div class="tag">VS</div>' : ''}</div>`;
    }).join('');
    const lb = L.leader;
    return `<div class="abs panel leader replay-lb ${lb.horizontal ? 'horizontal' : ''}" style="left:${lb.x}px;top:${lb.y}px;width:${lb.w}px;height:${lb.h}px">${rows}</div>`;
  }

  /**
   * While a battle plays, the screen isn't redrawn (the battle owns it): Options, the account panel, the Card Viewer
   * and achievements are drawn in a layer of their own on top, so the gear works mid-battle.
   */
  private renderOverlays() {
    // (one drawn with the screen itself, open as the battle began: this layer has it from here on, so it can be closed)
    this.stage.querySelectorAll(':scope > .modal').forEach((m) => m.remove());
    let el = this.stage.querySelector<HTMLElement>('#ovl');
    let html = '';
    if (this.matchInfo && this.g) html += this.matchInfoHtml();
    if (this.options) html += this.logView && this.g ? this.logPanel() : this.controls ? this.controlsHtml() : this.optionsHtml();
    if (this.account) html += this.accountHtml();
    if (this.viewer) html += cardViewerHtml(this.viewer, this.g);
    if (this.history) html += statsPanelHtml(this.history.tab, this.history.list, this.history.msg);
    if (this.replayView) html += replayHtml(this.replayView.rec, !this.combat, this.replayView.msg);
    if (!html) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'ovl';
      el.className = 'abs';
      el.style.cssText = 'inset:0;z-index:200';
      this.stage.appendChild(el);
    }
    el.innerHTML = html;
  }

  battleHtml() {
    const g = this.g!;
    const b = this.battle!;
    // everyone's Health as it was before this battle (the damage is shown when it lands)
    const saved = g.players.map((x) => x.health);
    g.players.forEach((x) => { x.health = b.before(x.id); });
    try {
      // (from here on, every player's .health already IS their Health before the battle: don't add the damage again)
      const opp = g.players[b.oppId];
      const t = L.phone?.tavern;
      const kp = t ? t.kp : 116;
      let h = this.leaderboardHtml();
      h += `<div class="tavern-keeper enemy-keeper" style="left:${L.cx - (t ? t.kp : 132) / 2}px;top:${L.tavernY}px;${t ? `width:${t.kp}px` : ''}">
        <div class="tk-portrait battle-av" id="avatar-enemy" style="background-image:url('${heroArt(opp.hero)}');${t ? `width:${kp}px;height:${kp}px` : ''}"><div class="hp hpb">${b.ghost ? 'X' : Math.max(0, opp.health)}</div></div>
        <div class="tk-name">${b.ghost ? 'Ghost of ' : ''}${esc(opp.name)}</div>
      </div>`;
      h += this.zonePlatesHtml(false);
      for (let i = 0; i < CONFIG.boardSize; i++) h += `<div class="slot-plate" data-slot="${i}" style="left:${L.slotX(i)}px;top:${L.slotTop}px;width:${L.slotW}px;height:${L.slotH}px"></div>`;
      h += this.heroAreaHtml().replace('class="hero-portrait"', 'class="hero-portrait battle-av" id="avatar-me"').replace('<div class="hp">', '<div class="hp hpb">');
      h += this.rightSideHtml();
      return h;
    } finally {
      g.players.forEach((x, i) => { x.health = saved[i]; });
    }
  }

  /** Top of the screen, as in Battlegrounds: Upgrade — Tavern — Refresh, Freeze. */
  tavernBarHtml() {
    const p = this.me;
    const upCost = p.tier >= maxTierOf(p) || !canUpgrade(p) ? null : p.upgradeCost;
    const t = L.phone?.tavern;
    const at = (cx: number, landX: number) => (t ? `left:${cx - t.btn / 2}px;top:${t.btnTop}px` : `left:${landX}px;top:${L.tavernY + 14}px`);
    return `
      <div class="tavern-btn upgrade ${upCost === null || p.gold < upCost ? 'off' : ''}" data-act="upgrade" style="${at(t?.up ?? 0, L.cx - 175)}" title="Upgrade the Shop">
        <div class="tb-icon">${PIX_ICON.up}</div>${upCost === null ? '' : `<div class="tb-cost">${upCost}</div>`}
        <div class="tb-label">${!canUpgrade(p) ? 'Auto' : upCost === null ? 'Max Tier' : 'Upgrade'}</div>
      </div>
      <div class="tavern-keeper" style="left:${t ? L.cx - t.kp / 2 : L.cx - 66}px;top:${L.tavernY}px">
        <div class="tk-portrait"></div>
        <div class="tk-num"><small>Tier</small><span>${p.tier}</span></div>
        <div class="tk-tier">${'<i class="pip"></i>'.repeat(p.tier)}</div>
        <div class="tk-label">Shop · Tier ${p.tier}</div>
      </div>
      <div class="tavern-btn refresh ${!canReroll(p) || (p.gold < CONFIG.rerollCost && !p.freeRerolls) ? 'off' : ''}" data-act="reroll" style="${at(t?.refresh ?? 0, L.cx + 87)}" title="${p.freeRerolls ? `${p.freeRerolls} free Refresh${p.freeRerolls > 1 ? 'es' : ''} left` : 'Refresh the Shop'}">
        <div class="tb-icon">${PIX_ICON.refresh}</div><div class="tb-cost">${p.freeRerolls ? 0 : CONFIG.rerollCost}</div><div class="tb-label">${p.freeRerolls ? `Free x${p.freeRerolls}` : 'Refresh'}</div>
      </div>
      <div class="tavern-btn freeze ${p.frozen ? 'on' : ''}" data-act="freeze" style="${at(t?.freeze ?? 0, L.cx + 187)}" title="Freeze the Shop">
        <div class="tb-icon">${PIX_ICON.freeze}</div><div class="tb-label">${p.frozen ? 'Frozen' : 'Freeze'}</div>
      </div>`;
  }

  /** One hero power's state for display: label suffix and whether it can be used now. */
  powerStatus(h: HeroDef): { ready: boolean; note: string } {
    const g = this.g!;
    const p = this.me;
    const raw = h.progress?.(g, this.battle && this.memBefore ? { ...p, heroMem: this.memBefore } : p) ?? null;
    // (a power still to be switched on says so: "Not active yet (2/3)"; once on, its state: "(Ready)", "(Used)")
    const prog = h.unlocks && raw && raw !== 'Active' ? (/^\d+\/\d+$/.test(raw) ? `Not active yet (${raw})` : `(${raw})`) : raw === 'Active' ? null : raw; // (always on: nothing to say)
    if (h.passive) return { ready: false, note: prog ?? '' };
    if (p.usedPowers.includes(h.id)) return { ready: false, note: 'Used' };
    const lock = h.locked?.(g, p);
    if (lock) return { ready: false, note: lock };
    if (p.gold < powerCost(g, p, h)) return { ready: false, note: prog ?? '' };
    return { ready: canUseHeroPower(g, p, h.id), note: prog ?? '' };
  }

  /** a counter badge on your hero (e.g. "2/5"); a power still to be switched on (Derby's) also shows a lock over the
   *  portrait. Once it's on, neither shows: the hero's tooltip / sheet says it's Active */
  heroCountHtml() {
    const g = this.g!;
    const p = this.battle && this.memBefore ? { ...this.me, heroMem: this.memBefore } : this.me;
    for (const h of powersOf(p)) {
      const t = h.progress?.(g, p);
      if (!t || t === 'Active') continue;
      const locked = h.unlocks && /^\d+\/\d+$/.test(t);
      const cls = t === 'Ready' ? ' on ready' : t === 'Used' ? ' used' : '';
      return `${locked ? `<div class="hero-lock" aria-hidden="true">${PIX.lock}</div>` : ''}<div class="hero-count${cls}" title="${esc(h.power)}">${esc(t)}</div>`;
    }
    return '';
  }

  /** the cards a Trinket of yours names, beside its tooltip */
  private tipCards(text: string) {
    const ids = textInfo(text).cards;
    return ids.length ? `<div class="tip-cards">${ids.map((id) => `<div class="pop-card rel">${relatedCardHtml(id, this.me)}</div>`).join('')}</div>` : '';
  }

  /** Bottom centre: your hero (it carries your Hero Powers), trinkets beside it. */
  heroAreaHtml() {
    const g = this.g!;
    const p = this.me;
    const powers = powersOf(p);
    const main = mainActive(p);
    const canPower = powers.some((h) => !h.passive && canUseHeroPower(g, p, h.id));
    const state = `${!powers.length ? '' : !main ? 'passive' : canPower ? 'ready' : 'spent'}`;
    const costBadge = main ? `<div class="tb-cost">${powerCost(g, p, main)}</div>` : '';
    const ph = L.phone;
    if (ph) {
      // phones: tapping the hero opens a sheet with the powers and Use buttons (there is no hover)
      const hs = ph.heroSize;
      let out = `<button class="my-hero ${state}${p.trinkets.length ? ' has-tk' : ''}" data-act="hero-info" aria-label="Your hero powers" style="left:${L.cx - hs / 2}px;top:${L.heroY - hs / 2}px;width:${hs}px;height:${hs}px">
        <div class="hero-portrait" style="width:${hs}px;height:${hs}px;background-image:url('${heroArt(p.hero)}')"><div class="hp">${p.health}</div></div>
        ${costBadge}${this.heroCountHtml()}
      </button>`;
      p.trinkets.forEach((tid, i) => {
        const td = trinketDef(tid);
        out += `<button class="trinket-orb ${td.greater ? 'greater' : ''}" data-act="trinket-info" data-id="${tid}" aria-label="${esc(td.name)}" style="left:${ph.trinket.x}px;top:${ph.trinket.y + i * ph.trinket.step}px;width:${ph.trinket.size}px;height:${ph.trinket.size}px"></button>`;
      });
      // (room for two here: the ones closest to done; the Match screen lists them all)
      const qs = p.quests.filter((q) => q.have < q.need).sort((a, b) => (a.need - a.have) - (b.need - b.have)).slice(0, 2);
      if (qs.length) out += `<div class="quest-chip" style="left:${ph.quest.x}px;top:${ph.quest.y}px;width:${ph.quest.w}px">${qs.map((q) => `${q.kind === 'bill' ? 'Demons' : 'Kindred'} ${q.have}/${q.need}`).join('<br>')}</div>`;
      return out;
    }
    // PC: hover for the tooltip; click uses your one active power, or opens the list when you have several
    const act = powers.length > 1 ? 'data-act="hero-info"' : main ? `data-act="hero-power" data-id="${main.id}"` : '';
    const tipRows = powers.map((h) => {
      const st = this.powerStatus(h);
      return `<div class="tip-power"><b>${esc(h.power)}</b> ${h.passive ? '(Passive)' : `(${powerCost(g, p, h)}g)`}${st.note ? ` · <i>${esc(st.note)}</i>` : ''}<br>${esc(h.text)}</div>`;
    }).join('');
    const hint = powers.length > 1 ? 'Click your hero to choose a power.' : main ? (p.usedPowers.includes(main.id) ? 'Used this turn.' : '') : '';
    const named = [...new Set(powers.flatMap((h) => textInfo(h.text).cards))].slice(0, 2); // (Derby's Flaming Yardstick)
    let h = `<div class="my-hero ${state}" ${act} style="left:${L.cx - 35}px;top:${L.heroY - 35}px">
      <div class="hero-portrait" style="background-image:url('${heroArt(p.hero)}')"><div class="hp">${p.health}</div></div>
      ${costBadge}${this.heroCountHtml()}
      ${powers.length ? `<div class="tip">${tipRows}${hint ? `<i>${hint}</i>` : ''}</div>${named.length ? `<div class="tip-cards">${named.map((id) => `<div class="pop-card rel">${relatedCardHtml(id, p)}</div>`).join('')}</div>` : ''}` : ''}
    </div>`;
    p.trinkets.forEach((t, i) => {
      const td = trinketDef(t);
      h += `<div class="trinket-orb ${td.greater ? 'greater' : ''}" style="left:${L.cx - 118 - i * 70}px;top:${L.heroY - 30}px">
        <div class="tip"><b>${esc(td.name)}</b><br>${esc(td.text + usedNote(p, td.id))}${td.progress ? `<br><i>${esc(td.progress(p))}</i>` : ""}</div>${this.tipCards(td.text)}</div>`;
    });
    const quests = p.quests.filter((q) => q.have < q.need);
    if (quests.length) {
      h += `<div class="quest-chip" style="left:${L.cx - 108 - p.trinkets.length * 70 - 120}px;top:${L.heroY - 16}px">${quests.map((q) => `${q.kind === 'bill' ? 'Demons' : 'Kindred'} ${q.have}/${q.need}`).join('<br>')}</div>`;
    }
    return h;
  }

  /** Right edge: End Turn in the middle, gold at the bottom right, menu gear in the corner. */
  rightSideHtml() {
    const p = this.me;
    const max = maxGoldFor(this.g!, p);
    const pips = Array.from({ length: Math.min(max, 12) }, (_, i) => `<span class="pip ${i < p.gold ? 'full' : ''}"></span>`).join('');
    const ph = L.phone;
    // during a battle the game has already moved on to the next turn: show the turn being fought (its base damage)
    const shownRound = this.battle?.round ?? this.g!.round;
    return `
      <div class="turn-label" style="${ph ? `left:${ph.turnLabel.x}px;top:${ph.turnLabel.y}px;width:${ph.turnLabel.w}px` : `left:${L.endTurn.x + 6}px;top:${L.endTurn.y - 40}px`}">Turn ${shownRound}<br>${((lo, hi) => `<span class="late-dmg${hi >= p.health ? ' on' : ''}" tabindex="0">(${lo}-${hi} damage)<span class="tip">When you lose a battle, take ${BASE_DAMAGE} (base damage) + 1 per remaining unit. Starting on turn ${LATE_DAMAGE_TURN}, base damage increases by 1 each turn.</span></span>`)(...damageRange(shownRound))}</div>
      <button class="end-turn" data-act="end-turn" style="left:${L.endTurn.x}px;top:${L.endTurn.y}px${ph ? `;width:${ph.endTurnW}px` : ''}">Begin Battle</button>
      <div class="gold-bar" style="left:${L.gold.x}px;top:${L.gold.y}px">
        <div class="gold-display"><span class="coin"></span>${p.gold}<span class="gmax">/${max}</span></div>
        <div class="pips">${pips}</div>
        ${p.goldNextTurn && !ph ? `<div class="hint" style="padding:0">+${p.goldNextTurn} gold next turn</div>` : ''}
      </div>
      <button class="gear" data-act="options" style="left:${L.gear.x}px;top:${L.gear.y}px;width:${L.gear.size}px;height:${L.gear.size}px;font-size:${Math.round(L.gear.size * 0.5)}px" title="Options" aria-label="Options"></button>
      ${this.tribesHtml()}
      <button class="btn cards-btn side-btn" data-act="cards" style="left:${L.cardsBtn.x}px;top:${L.cardsBtn.y}px${ph ? `;width:${ph.cardsW - 172}px` : ''}">Cards</button>
      <button class="btn undo-btn side-btn" data-act="undo" ${this.canUndo() ? '' : 'disabled'} title="Undo (Ctrl+Z). Anything that showed you something new, like a Refresh or a random effect, can't be undone." aria-label="Undo"
        style="${ph ? `left:${L.cardsBtn.x + ph.cardsW - 80}px;top:${L.cardsBtn.y}px;width:80px` : `left:${L.cardsBtn.x}px;top:${L.cardsBtn.y + 44}px`}">Undo</button>
      <button class="btn match-btn side-btn" data-act="match-info" title="This match: your hero, battles, trinkets and upgrades" aria-label="Match"
        style="${ph ? `left:${L.cardsBtn.x + ph.cardsW - 168}px;top:${L.cardsBtn.y}px;width:84px` : `left:${L.cardsBtn.x}px;top:${L.cardsBtn.y + 88}px`}">Match</button>
      ${this.sheet ? this.sheetHtml() : ''}`;
  }

  /** Hover (or tap) to see which tribes are in this match. */
  tribesHtml() {
    const g = this.g!;
    const b = L.tribes;
    const dots = g.tribes.map((t) => `<span class="tdot t-${t}"></span>`).join('');
    const rows = ALL_TRIBES.map((t) => {
      const on = g.tribes.includes(t);
      return `<div class="trow ${on ? 'on' : 'off'}"><span class="tdot t-${t}"></span>${esc(TRIBE_NAMES[t])}<span class="tstate">${on ? 'In' : g.locked?.includes(t) ? 'Locked' : 'Out'}</span></div>`;
    }).join('');
    const an = anomalyDef(g.anomaly);
    const d = g.daily;
    const anChip = an ? `<div class="tribes-chip anomaly-chip" title="${esc(an.name)}: ${esc(an.text + usedNote(this.me, an.id))}"><span class="tlabel">Anomaly:</span> ${esc(an.name)}</div>`
      : d ? `<div class="tribes-chip anomaly-chip daily-chip" title="Daily Challenge: ${esc(dailyRuleName(d))}. ${esc(dailyRuleText(d))} Finish 1st to win."><span class="tlabel">Daily:</span> ${esc(d.rule === 'turns' ? `Turn ${g.round} of ${d.turns}` : dailyRuleName(d))}</div>` : '';
    return `${anChip}<div class="tribes-chip ${this.showTribes ? 'open' : ''}" data-act="tribes" style="left:${b.x}px;top:${b.y}px;width:${b.w}px">
      <span class="tlabel">Factions</span><span class="tdots">${dots}</span>
      <div class="tribes-tip"><b>Factions this game</b>${rows}</div>
    </div>`;
  }

  optionsHtml() {
    const mode = getMode();
    const speed = speedSetting();
    const seg = (act: string, items: [string, string][], cur: string, key = 'mode') => `<div class="seg">${items.map(([v, label]) =>
      `<button class="btn ${cur === v ? 'on' : ''}" data-act="${act}" data-${key}="${v}">${label}</button>`).join('')}</div>`;
    // a grid of small cells (two columns; one on phones): each a label, its choices, and a note if it needs one
    const ap = audioPrefs();
    // a volume: − 70% + (steps of 10)
    const vol = (act: string, v: number) => `<div class="seg vol"><button class="btn" data-act="${act}" data-d="-10" aria-label="Quieter" ${v <= 0 ? 'disabled' : ''}><i class="pm"></i></button><b class="vol-val">${v}%</b><button class="btn" data-act="${act}" data-d="10" aria-label="Louder" ${v >= 100 ? 'disabled' : ''}><i class="pm plus"></i></button></div>`;
    // one row each: a label and its choices (a longer note goes in the row's tooltip); two columns, one on phones
    const row = (label: string, ctl: string, tip = '') => `<div class="opt-line"${tip ? ` title="${esc(tip)}"` : ''}><span class="opt-label">${label}</span><div class="opt-ctl">${ctl}</div></div>`;
    const ratingCtl = `<div class="seg rating-adjust">${[-100, -25].map((d) => `<button class="btn" data-act="rating-adj" data-d="${d}">${d}</button>`).join('')}<b class="rating-val">${getRating().rating}</b>${[25, 100].map((d) => `<button class="btn" data-act="rating-adj" data-d="${d}">+${d}</button>`).join('')}</div>`;
    const bots = `Bots: weakest about ${Math.round(Math.min(...PERSONAS.map(personaElo)))}, Expert ${LADDER_HIGH}, strongest about ${Math.round(Math.max(...PERSONAS.map(personaElo)))}.`;
    return `<div class="modal" style="z-index:80"><div class="panel options">
      <h2>Options</h2>
      <div class="opt-cols">
        <div class="opt-col">
          ${row('Sound', seg('sound', [['on', 'On'], ['off', 'Off'], ['test', 'Test']], isMuted() ? 'off' : 'on'), `Sound engine: ${soundStatus()}`)}
          ${row('Effects', `<div class="vol-row">${seg('sfx-onoff', [['on', 'On'], ['off', 'Off']], ap.sfxOn ? 'on' : 'off')}${vol('sfx-vol', ap.sfxVol)}</div>`)}
          ${row('Music', `<div class="vol-row">${seg('music-onoff', [['on', 'On'], ['off', 'Off']], ap.musicOn ? 'on' : 'off')}${vol('music-vol', ap.musicVol)}</div>`)}
          ${row('Layout', seg('layout', [['auto', 'Auto'], ['landscape', 'Landscape'], ['portrait', 'Portrait']], mode), 'Auto: portrait when the window is taller than wide.')}
          ${row('Battle speed', seg('speed', SPEEDS.map((s) => [String(s.v), s.label]), String(speed), 'v'))}
        </div>
        <div class="opt-col">
          ${row('Transitions', seg('scenes', [['on', 'On'], ['off', 'Off']], canDeal() ? 'on' : 'off'), 'Cards dealt between screens, and the start and end of a match.')}
          ${row('Quick Casting', seg('quickcast', [['on', 'On'], ['off', 'Off']], quickCastOn() ? 'on' : 'off'), 'Drop a Spell on a unit to cast it there.')}
          ${row('Anomalies', anomaliesUnlocked() ? seg('anomalies', [['on', 'On'], ['off', 'Off']], anomaliesOn() ? 'on' : 'off') : `<span class="opt-locked">${PIX.lock} After ${ONBOARD_MATCHES} matches</span>`, 'On: every new match has an Anomaly, a rule that changes the whole match.')}
          ${row('Cursor', seg('cursor', [['hand', 'Hand'], ['normal', 'Normal']], handCursor() ? 'hand' : 'normal'))}
          ${row('Background', seg('backdrop', [['happy', 'Happy'], ['sad', 'Sad']], sadBg() ? 'sad' : 'happy'))}
          ${row('Debug mode', seg('debug', [['on', 'On'], ['off', 'Off']], debugOn() ? 'on' : 'off'), 'Errors shown on screen.')}
          ${row('Rating', ratingCtl, `Your rating (for testing). ${bots}`)}
        </div>
      </div>
      ${this.cloudRowHtml() ? `<div class="opt-cloud">${this.cloudRowHtml()}</div>` : ''}
      <div class="opt-actions">
        <button class="btn" data-act="controls">Controls</button>
        <button class="btn" data-act="cards">Card Viewer</button>
        <button class="btn" data-act="stats">Stats</button>
        ${this.g && (this.screen === 'shop' || this.screen === 'combat') ? '<button class="btn" data-act="log" title="Exactly what happened this match, turn by turn">Log</button>' : ''}
        ${this.screen === 'title' ? '<button class="btn" data-act="tutorial">Tutorial</button>' : ''}
        ${this.screen === 'shop' ? '<button class="btn" data-act="menu">Quit to Title</button>' : ''}
        ${onboarding() ? '<button class="btn" data-act="unlock-all" title="Every faction, hero, Trinket, Anomaly and the Daily Challenge, right away">Unlock Everything</button>' : ''}
        <button class="btn danger" data-act="clear-data">Clear Data</button>
        <button class="btn primary" data-act="close-options">Done</button>
      </div>
    </div>${this.confirmOpt ? `<div class="confirm-veil"><div class="panel confirm-box">${this.confirmOpt === 'clear'
      ? `<h3>Are you sure?</h3><p>This deletes your rating, achievements, stats, Match History and any match in progress. You start again as a new player, with factions, heroes and modes to unlock.</p>
      <p>${cloudState() === 'off' || cloudState() === 'signedOut' ? '' : 'Your cloud save is cleared too, on all your devices. '}Your settings are kept. <b>This can't be undone.</b></p>
      <div class="row"><button class="btn big danger" data-act="clear-yes">Clear Data</button><button class="btn big primary" data-act="confirm-no">Cancel</button></div>`
      : `<h3>Unlock everything?</h3><p>Every faction, hero, Trinket, Anomaly and the Daily Challenge open up right away. Best if you've played before.</p>
      <div class="row"><button class="btn big" data-act="unlock-yes">Unlock Everything</button><button class="btn big primary" data-act="confirm-no">Cancel</button></div>`}</div></div>` : ''}</div>`;
  }

  /** the "are you sure" over Options: Clear Data, or Unlock Everything */
  private confirmOpt: 'clear' | 'unlock' | null = null;
  /** the unlock screen (after a match, onboarding.ts): which match's unlocks it shows, and the button that was pressed to get here */
  private unlock: { n: number; then: string } | null = null;
  /** leaving the results (or opening the title) with new unlocks to show: show them first */
  private showUnlocks(then: string, quiet = false): boolean {
    const n = pendingUnlock();
    if (n === null) return false;
    this.unlock = { n, then };
    this.screen = 'unlock';
    this.render();
    if (!quiet) unitSfx.fanfare();
    return true;
  }

  /** Options > Clear Data, confirmed: back to a fresh save */
  private clearData() {
    this.confirmOpt = null;
    this.options = false;
    this.g = null;
    this.tut = null;
    this.dropPlayback();
    this.lastRating = null;
    this.history = null;
    this.sel = null;
    this.targeting = null;
    store.clearProgress();
    reloadAchievements();
    void clearMatches();
    this.screen = 'title';
    this.render();
    this.toast('Your data was cleared.');
  }

  /** Options > Controls: every action's key (or extra mouse button) and controller button; click one, then press the new one */
  controlsHtml() {
    const pads = (navigator.getGamepads?.() ?? []).filter((p) => p && p.connected) as Gamepad[];
    const cell = (a: Action, dev: 'kb' | 'pad') => {
      const waiting = this.rebinding === a;
      const label = waiting ? 'Press…' : dev === 'kb' ? keyName(kbBind(a)) : padName(padBind(a));
      return `<button class="btn bind${waiting ? ' on' : ''}" data-act="rebind" data-a="${a}" data-dev="${dev}">${esc(label)}</button>`;
    };
    return `<div class="modal" style="z-index:80"><div class="panel options controls">
      <h2>Controls</h2>
      <p class="hint ctl-note">${this.rebinding ? 'Press a key, a mouse button (not left click) or a controller button for it. Esc cancels.' : 'Click a key or button, then press the new one.'} ${pads.length ? `Controller: ${esc(pads[0].id.replace(/\s*\(.*$/, '').slice(0, 40))}.` : 'No controller found (press a button on it to wake it).'}</p>
      <div class="ctl-grid">
        <span class="ctl-h">Action</span><span class="ctl-h">Keyboard / Mouse</span><span class="ctl-h">Controller</span>
        ${ACTIONS.map((x) => `<span class="ctl-label">${esc(x.label)}</span>${cell(x.id, 'kb')}${cell(x.id, 'pad')}`).join('')}
      </div>
      <p class="hint ctl-note">The left stick always moves the highlight too. Ctrl+Z undoes as well.</p>
      <div class="opt-actions">
        <button class="btn" data-act="binds-reset">Reset to defaults</button>
        <button class="btn primary" data-act="controls-close">Done</button>
      </div>
    </div></div>`;
  }

  /** a hotkey, mouse button or controller button (input.ts) */
  private onInput(a: Action) {
    if (this.busy) return;
    const root = this.stage;
    const cs = () => candidates(root);
    const find = (sel: string) => cs().find((el) => el.matches(sel)) ?? null;
    const primary = () => {
      for (const sel of ['[data-act="continue"]', '[data-act="to-hero"]', '[data-act="controls-close"]', '[data-act="close-options"]', '[data-act="tut-next"]',
        '[data-act="daily-go"]', '[data-act="end-turn"]', '.btn.primary:not(.tk-select)', '.btn.big:not(.tk-select)']) { // (Space never buys a Trinket)
        const el = find(sel); if (el) return el; }
      return null;
    };
    const press = (el: HTMLElement | null) => { if (el) this.pressEl(el); return !!el; };
    switch (a) {
      case 'up': case 'down': case 'left': case 'right': moveFocus(root, a, primary()); return;
      case 'select': { const f = focusedEl(); if (f && cs().includes(f)) press(f); else moveFocus(root, 'down', primary()); return; }
      case 'primary':
        if (this.overIn && this.screen === 'over' && !this.options) { this.overDone(); return; } // (the results are still coming in)
        press(primary()); return;
      case 'refresh': press(find('[data-act="reroll"]')); return;
      case 'upgrade': press(find('[data-act="upgrade"]')); return;
      case 'freeze': press(find('[data-act="freeze"]')); return;
      case 'undo': if (this.screen === 'shop' && !this.options) this.undo(); return;
      case 'options': if (!press(find('[data-act="options"]')) && this.options) press(find('[data-act="close-options"], [data-act="controls-close"]')); return;
      case 'cards': press(find('[data-act="cards"]')); return;
      case 'pause': press(find('[data-cact="pause"]')); return;
      case 'skip': press(find('[data-cact="skip"]')); return;
      case 'speed': press(find('[data-cact="speed"]')); return;
      case 'back': {
        if (this.logView) { this.logView = null; this.render(); return; }
        if (this.controls) { this.controls = false; this.rebinding = null; this.render(); return; }
        const close = find('[data-act="close-options"], [data-act$="-close"], [data-act="close-inspect"], [data-act="cancel-target"], [data-act="cv-close"], [data-act="new-no"], [data-act="modal-show"], [data-act="title"], [data-cact="exit"]');
        if (press(close)) return;
        // (what Esc always did: put away what's open)
        this.matchInfo = false; this.sheet = null; this.targeting = null; this.sel = null; this.viewer = null; this.history = null; this.render();
      }
    }
  }

  /** press something on screen for a hotkey or the controller: a card is tapped (selected, or a target), anything else clicked */
  private pressEl(el: HTMLElement) {
    if (el.matches('.card[data-zone]') && !el.dataset.act && this.screen === 'shop') {
      const zone = el.dataset.zone as Zone;
      if (!['shop', 'hand', 'board', 'placing'].includes(zone)) { el.click(); return; }
      const pt = { x: parseFloat(el.style.left) + el.offsetWidth / 2, y: parseFloat(el.style.top) + el.offsetHeight / 2 };
      this.finish({ zone, idx: Number(el.dataset.idx), x: pt.x, y: pt.y, el, pointerId: -1 }, pt, false);
      return;
    }
    el.click();
  }

  /** Options: cloud save status, sign in / out */
  cloudRowHtml() {
    const p = cloudProvider();
    const st = cloudState();
    if (!p || st === 'off') return '';
    if (p.kind === 'platform') {
      return `<div class="opt-row"><span>Cloud save</span><div class="cloud-info"><b>${esc(p.label)}</b> · <span id="cloud-status">${esc(cloudStatus())}</span></div></div>`;
    }
    if (st === 'signedOut') {
      return `<div class="opt-row" title="Spellstorm accounts work here too."><span>Cloud save</span><span class="hint">Sign in to keep your progress on all your devices.</span><button class="btn" data-act="account">Sign in</button></div>`;
    }
    return `<div class="opt-row"><span>Cloud save</span><div class="cloud-info">${esc(supabase.email() ?? '')}<br><span id="cloud-status" class="cloud-st">${esc(cloudStatus())}</span></div></div>
      <div style="display:flex;gap:12px;justify-content:center;margin-top:-6px"><button class="btn" data-act="sync-now">Sync now</button><button class="btn" data-act="sign-out">Sign out</button></div>`;
  }

  /** the sign-in window (email + password; the same accounts as Spellstorm) */
  accountHtml() {
    const a = this.account!;
    return `<div class="modal" style="z-index:90"><form class="panel account" data-form="account" onsubmit="return false">
      <h2 style="font-size:30px">Cloud save</h2>
      <p class="hint">Sign in or create an account to keep your progress in sync on all your devices. If you play Spellstorm, use that account.</p>
      <label>Email<input id="acc-email" type="email" autocomplete="email" required></label>
      <label>Password<input id="acc-pw" type="password" autocomplete="current-password" minlength="6"></label>
      <div class="acc-msg ${a.ok ? 'ok' : ''}" id="acc-msg">${esc(a.msg)}</div>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
        <button class="btn big primary" data-act="acc-signin" ${a.busy ? 'disabled' : ''}>Sign in</button>
        <button class="btn big" data-act="acc-create" ${a.busy ? 'disabled' : ''}>Create account</button>
      </div>
      <div style="display:flex;gap:12px;justify-content:center;margin-top:6px">
        <button class="btn" data-act="acc-forgot" ${a.busy ? 'disabled' : ''}>Forgot password</button>
        <button class="btn" data-act="acc-close">Cancel</button>
      </div>
    </form></div>`;
  }

  private async accountAction(kind: 'signin' | 'create' | 'forgot') {
    const email = (this.stage.querySelector('#acc-email') as HTMLInputElement | null)?.value.trim() ?? '';
    const pw = (this.stage.querySelector('#acc-pw') as HTMLInputElement | null)?.value ?? '';
    const msg = (t: string, ok = false) => {
      if (!this.account) return;
      this.account = { msg: t, ok, busy: false };
      const m = this.stage.querySelector('#acc-msg');
      if (m) { m.textContent = t; m.classList.toggle('ok', ok); }
      this.stage.querySelectorAll<HTMLButtonElement>('[data-form="account"] button').forEach((b) => { b.disabled = false; });
    };
    if (!email.includes('@')) return msg('Enter your email address.');
    if (kind !== 'forgot' && pw.length < 6) return msg('Passwords need at least 6 characters.');
    this.stage.querySelectorAll<HTMLButtonElement>('[data-form="account"] button:not([data-act="acc-close"])').forEach((b) => { b.disabled = true; });
    try {
      if (kind === 'forgot') {
        await supabase.resetPassword(email);
        return msg('If that email has an account, a reset link is on its way.', true);
      }
      const r = await supabase.signIn(email, pw, kind === 'create');
      if (r === 'confirmEmail') return msg('Account created. Check your email to confirm it, then sign in here.', true);
      this.account = null;
      this.render();
      await sync.signedIn();
      this.toast(cloudState() === 'error' ? cloudStatus() : 'Signed in. Your progress is saved to the cloud.');
      this.render();
    } catch (e) {
      msg(friendly(e));
    }
  }

  /** when the current card was selected (see justSelected) */
  private selAt = 0;
  /** 'touch' after a tap: only then do the buttons wait a moment (a mouse can't tap through by accident) */
  private lastPointer = 'mouse';
  private justSelected() { return this.lastPointer === 'touch' && performance.now() - this.selAt < 450; }

  /** The enlarged card shown next to a hovered or selected card (with actions when selected). */
  popoverHtml() {
    const p = this.me;
    const s = this.sel ?? (this.targeting && L.popover !== "stack" ? null : this.hover);
    // while aiming, the enlarged card would sit on top of the targets
    if (!s || s.zone === 'placing') return '';
    const list = s.zone === 'shop' ? p.shop : s.zone === 'hand' ? p.hand : p.board;
    const u = list[s.idx];
    if (!u) return '';
    const v = unitView(p, u, s.zone, s.idx);
    let actions = '';
    if (this.sel) {
      const hpCost = def(u.cardId).healthCost;
      if (s.zone === 'shop') actions = `<button class="btn primary" data-act="buy" ${!this.canAfford(u.cardId) ? 'disabled' : ''}>Buy <span class="cost">${hpCost ? def(u.cardId).cost : buyCost(p, u.cardId)}<span class="${hpCost ? 'coin hp-cost' : 'coin'}"></span></span></button>`;
      if (s.zone === 'hand') actions = handLocked(p, u)
        ? `<button class="btn" disabled>Unlocks at Tier ${u.mem.unlockTier}</button>`
        : isSpell(u) ? `<button class="btn primary" data-act="play">Cast</button>`
        : `<button class="btn primary" data-act="play" ${p.board.length >= CONFIG.boardSize ? 'disabled' : ''}>Play</button>`;
      if (s.zone === 'board') actions = `<button class="btn" data-act="left" ${s.idx === 0 || u.mem.locked ? 'disabled' : ''}>${PIX.back}</button>
        ${activation(u.cardId) ? `<button class="btn primary" data-act="activate" data-idx="${s.idx}" ${activateBlocked(this.g!, p, u) ? 'disabled' : ''}>Activate <span class="cost">${activation(u.cardId)!.cost}<span class="coin"></span></span></button>` : ''}
        <button class="btn primary" data-act="sell" ${u.mem.locked ? 'disabled' : ''}>Sell <span class="cost">+${sellValue(u, p)}<span class="coin"></span></span></button>
        <button class="btn" data-act="right" ${s.idx >= p.board.length - 1 || u.mem.locked ? 'disabled' : ''}>${PIX.play}</button>`;
    }
    // place it beside the card (above it for cards in hand)
    // phones get a much bigger card (zoomed in CSS) and big buttons; numbers here match styles.css
    // twice the old size: 236x340 card zoomed 1.78 (landscape) or 2.6 (phones)
    // on a phone, a card with keywords is shown a bit smaller, on the left, with the keyword panels beside it
    // phones: related cards (Farmer's Potato Gem...) are tabs of the zoomed card itself (◀ ▶ step through them)
    const rel = L.portrait ? relatedCards(v.cardId) : [];
    const key = `${s.zone}:${s.idx}:${v.cardId}`;
    if (key !== this.relTabKey) { this.relTabKey = key; this.relTab = 0; }
    const tab = rel.length ? ((this.relTab % (rel.length + 1)) + rel.length + 1) % (rel.length + 1) : 0;
    // hovered for 5 seconds: it turns into its Golden version, labelled
    const goldNow = !this.sel && !tab && !v.golden && !isSpell(u) && this.goldKey === key;
    const gd = def(v.cardId);
    const shownHtml = tab ? relatedCardHtml(rel[tab - 1], this.me, { cardId: v.cardId, golden: v.golden })
      : goldNow ? `<div class="gold-label">GOLD VERSION</div>${bigCardHtml({ ...v, golden: true, atk: gd.atk * 2, hp: gd.hp * 2, kw: [...gd.keywords] }, '', this.me)}`
        : bigCardHtml(v, '', this.me);
    const shownId = tab ? rel[tab - 1] : v.cardId;
    // (◀ ▶ sit on the card's edges, with a count on top: no extra height)
    const tabs = rel.length ? `<button class="btn rel-arrow prev" data-act="rel-prev" aria-label="Previous">${PIX.back}</button><button class="btn rel-arrow next" data-act="rel-next" aria-label="Next">${PIX.play}</button><div class="btn rel-count">${tab ? 'Related · ' : ''}${tab + 1}/${rel.length + 1}</div>` : '';
    // where its gains came from: under the card (on a phone, at the top of the side column)
    const enchN = tab ? 0 : enchRows(p, u, s.zone).length;
    const ench = enchN ? enchPanelHtml(p, u, s.zone) : '';
    const kws = (L.portrait ? ench : '') + keywordPanelsHtml(tab ? { cardId: shownId, golden: false } : v);
    const kwBeside = L.portrait && !!kws;
    const W = L.portrait ? (kwBeside ? 472 : 614) : 420;
    const H = L.portrait ? (kwBeside ? 680 : 884) + (actions ? 118 : 0) : 605 + (actions ? 54 : 0) + (enchN ? 44 + 26 * enchN : 0);
    let x: number;
    let y: number;
    let actionsTop = false;
    if (L.popover === 'stack') {
      // portrait: shop cards show it over the army, army cards over the shop, hand cards above the hand
      const cx = s.zone === 'shop' ? shopX(s.idx, p.shop.length) + shopW(p.shop.length) / 2
        : s.zone === 'hand' ? handX(s.idx, p.hand.length) + L.handCardW / 2 : L.slotX(s.idx) + L.slotW / 2;
      x = kwBeside ? 8 : Math.max(8, Math.min(L.W - W - 8, cx - W / 2));
      y = s.zone === 'shop' ? L.shopY + L.shopCardH + 14 : s.zone === 'board' ? L.slotTop - H - 6 : L.handY - H - 12;
      y = Math.max(8, Math.min(L.H - H - 8, y));
      // if there isn't room above the card, the big card covers it: then the buttons go on top of the
      // big card (far from your finger) instead of at its bottom, right where you just tapped
      const cardTop = s.zone === 'board' ? L.slotTop : s.zone === 'hand' ? L.handY : -1;
      if (actions && cardTop >= 0 && y + H > cardTop) actionsTop = true;
    } else if (s.zone === 'hand') {
      x = handX(s.idx, p.hand.length) + L.handCardW / 2 - W / 2;
      y = L.handY - H - 40;
    } else {
      const cx = s.zone === 'shop' ? shopX(s.idx, p.shop.length) : boardCardX(s.idx);
      const cy = s.zone === 'shop' ? L.shopY : L.boardY;
      x = cx + L.cardW + W + 16 < L.W - 200 ? cx + L.cardW + 12 : cx - W - 12;
      y = cy - 50;
    }
    if (L.popover === 'beside') {
      x = Math.max(220, Math.min(L.W - 210 - W, x));
    }
    y = Math.max(8, Math.min(L.H - 10 - H, y));
    // what each keyword on it means, in panels on the roomier side (on a tall screen: across from the related cards)
    // (related cards go on the roomier side: put the panels across from them when they fit there, else beside them)
    const relSide = x + W / 2 < L.W / 2 ? 'right' : 'left';
    const across = relSide === 'right' ? 'left' : 'right';
    const roomAcross = across === 'left' ? x : L.W - (x + W);
    const kwSide = L.portrait ? 'right'
      : !relatedCards(v.cardId).length ? relSide : roomAcross >= 290 ? across : relSide;
    return `<div class="popover ${kwBeside ? 'kw-beside' : ''} ${kws && kwSide === relSide ? 'has-kw' : ''} ${actions ? 'interactive' : ''} ${actionsTop ? 'actions-top' : ''} ${actions && this.justSelected() ? 'arming' : ''}" style="left:${x}px;top:${y}px;width:${W}px">
      <div class="pop-cardwrap">${tabs}<div class="pop-card ${tab ? 'rel-shown' : ''}" data-card="${v.cardId}" data-golden="${v.golden ? 1 : 0}">${shownHtml}</div></div>${!L.portrait && ench ? ench : ''}${actions ? `<div class="actions">${actions}</div>` : ''}${kws ? `<div class="pop-kw ${kwSide}">${kws}</div>` : ''}</div>`;
  }

  /** The Match screen (the Match button, under Undo): everything about your game so far, scrollable — your hero and
   *  powers, your battles, trinkets and quests, this game's upgrades, the factions and the Anomaly */
  matchInfoHtml() {
    const g = this.g!, p = this.me;
    const h = heroDef(p.hero);
    const r = p.record ?? { w: 0, l: 0, d: 0 };
    const sec = (title: string, body: string) => `<section class="mi-sec"><div class="mi-label">${esc(title)}</div>${body}</section>`;
    const powers = powersOf(p).map((hd) => {
      const st = this.powerStatus(hd);
      return `<div class="mi-item"><div class="mi-name">${esc(hd.power)} <span class="mi-sub">${hd.passive ? 'Passive' : `${powerCost(g, p, hd)} Gold`}${st.note ? ` · ${esc(st.note)}` : ''}</span></div><div class="mi-text">${esc(hd.text)}</div></div>`;
    }).join('');
    const stat = (n: number | string, label: string, cls = '') => `<div class="mi-stat ${cls}"><b>${n}</b><span>${esc(label)}</span></div>`;
    const trinkets = p.trinkets.map((tid) => {
      const td = trinketDef(tid);
      return `<div class="mi-item"><div class="mi-name">${esc(td.name)} <span class="mi-sub">${td.greater ? 'Greater' : 'Lesser'} Trinket${td.progress ? ` · ${esc(td.progress(p))}` : ''}</span></div><div class="mi-text">${esc(td.text + usedNote(p, td.id))}</div></div>`;
    }).join('');
    const quests = p.quests.map((q) => `<div class="mi-item"><div class="mi-name">${q.kind === 'bill' ? 'Demons' : 'Kindred'} quest <span class="mi-sub">${Math.min(q.have, q.need)}/${q.need}${q.have >= q.need ? ' · Done' : ''}</span></div></div>`).join('');
    const ups = [...(p.goldNextTurn ? [`+${p.goldNextTurn} Gold next turn`] : []), ...upgradeLines(p)];
    const an = g.anomaly ? anomalyDef(g.anomaly) : undefined;
    const rules = [
      `<div class="mi-text"><b>Factions:</b> ${g.tribes.map((t) => esc(TRIBE_NAMES[t])).join(', ')}</div>`,
      an ? `<div class="mi-item"><div class="mi-name">Anomaly: ${esc(an.name)}</div><div class="mi-text">${esc(an.text + usedNote(p, an.id))}</div></div>` : '',
      g.daily ? `<div class="mi-item"><div class="mi-name">Daily Challenge: ${esc(dailyRuleName(g.daily))}</div></div>` : '',
    ].join('');
    return `<div class="modal match-modal" data-act="match-close"><div class="panel match-panel">
      <h2 class="mi-title">Match</h2>
      <div class="mi-scroll">
        <section class="mi-sec mi-hero">
          <div class="hero-portrait" style="background-image:url('${heroArt(p.hero)}')"></div>
          <div class="mi-htx"><div class="mi-hn">${esc(h?.name ?? 'You')}</div><div class="mi-sub">${h?.title ? esc(h.title) : ''}</div>
            <div class="mi-stats">${stat(p.health, 'Health', 'hp')}${stat(p.tier, 'Shop Tier')}${stat(g.round, 'Turn')}</div></div>
        </section>
        ${powers ? sec(powersOf(p).length > 1 ? 'Hero Powers' : 'Hero Power', powers) : ''}
        ${sec('Battles', `<div class="mi-stats">${stat(r.w, 'Won', 'w')}${stat(r.l, 'Lost', 'l')}${stat(r.d, r.d === 1 ? 'Tie' : 'Ties')}</div>`)}
        ${trinkets ? sec('Trinkets', trinkets) : ''}
        ${quests ? sec('Quests', quests) : ''}
        ${sec('This game', ups.length ? `<div class="mi-ups">${ups.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '<div class="mi-text mi-none">No upgrades yet.</div>')}
        ${sec('Rules', rules)}
      </div>
      <div class="mi-actions"><button class="btn big" data-act="match-close">Close</button></div>
    </div></div>`;
  }

  /** a full-screen panel is opening (Options, Cards, Match, Stats, an opponent's army): put away the zoomed card */
  private closeZoom() {
    this.sel = null;
    this.hover = null;
  }

  /** Phones: details for your hero power or a trinket, with a big Use button where it applies. */
  sheetHtml() {
    const p = this.me;
    const s = this.sheet!;
    let title = '';
    let sub = '';
    let body = '';
    let action = '';
    let cards = '';
    if (s.kind === 'hero') {
      // every power you have, each with its own Use button
      const blocks = powersOf(p).map((hd) => {
        const st = this.powerStatus(hd);
        const cost = powerCost(this.g!, p, hd);
        const use = hd.passive ? '' : `<button class="btn big primary" data-act="hero-power" data-id="${hd.id}" ${st.ready ? '' : 'disabled'}>${p.usedPowers.includes(hd.id) ? 'Used this turn' : `Use <span class="cost">${cost}<span class="coin"></span></span>`}</button>`;
        return `<div class="sheet-power"><div class="sheet-title">${esc(hd.power)}</div>
          <div class="sheet-sub">${esc(hd.name)} · ${hd.passive ? 'Passive' : `${cost} gold, once per turn`}${st.note ? ` · ${esc(st.note)}` : ''}</div>
          <div class="sheet-body">${esc(hd.text)}</div>${use ? `<div class="sheet-actions">${use}</div>` : ''}</div>`;
      }).join('');
      return `<div class="modal sheet-wrap" data-act="sheet-close"><div class="panel sheet">${blocks}
        <div class="sheet-actions"><button class="btn big" data-act="sheet-close">Close</button></div></div></div>`;
    } else {
      const td = trinketDef(s.id);
      title = td.name;
      sub = td.greater ? 'Greater Trinket' : 'Lesser Trinket';
      body = td.text + usedNote(this.me, td.id) + (td.progress ? ` (${td.progress(this.me)})` : "");
      cards = this.tipCards(td.text);
    }
    return `<div class="modal sheet-wrap" data-act="sheet-close"><div class="panel sheet">
      <div class="sheet-title">${esc(title)}</div><div class="sheet-sub">${esc(sub)}</div>
      <div class="sheet-body">${esc(body)}</div>${cards}
      <div class="sheet-actions">${action}<button class="btn big" data-act="sheet-close">Close</button></div>
    </div></div>`;
  }

  discoverHtml() {
    const d = this.me.discovers[0];
    if (d.powers) {
      return `<div class="modal"><button class="btn modal-hide" data-act="modal-hide" title="Look at your army, then come back">Look at army ${PIX.down}</button><h2 class="disc-title">${esc(d.reason)}</h2><div class="choices pairs">${d.options.map((id, i) => {
        const h = heroDef(id)!;
        return `<div class="choice herocard" data-act="discover" data-idx="${i}">
          <div class="hero-portrait" style="background-image:url('${heroArt(h.id)}')"></div>
          <div class="hn">${esc(h.power)}</div>
          <div class="pw"><span class="pc">${esc(h.name)} · ${h.passive ? 'Passive' : `${powerCost(this.g!, this.me, h)} gold`}</span></div>
          <div class="pt">${esc(h.text)}</div>
          ${this.heroInfoHtml(h.text, i >= d.options.length / 2 ? 'left' : 'right')}
        </div>`;
      }).join('')}</div></div>`;
    }
    return `<div class="modal"><button class="btn modal-hide" data-act="modal-hide" title="Look at your army, then come back">Look at army ${PIX.down}</button><h2 class="disc-title">${esc(d.reason)}</h2><div class="choices">${d.options.map((id, i) => {
      // with the stats it will have once it's yours (War Mech's Deathrattles and so on), not its base stats
      const u = d.units?.[i] ?? offeredUnit(id, !!d.golden, this.me);
      // what its keywords mean and the cards its text names, beside it on hover (phones: "More info"), as in the Shop
      const info = this.infoHtml({ kws: cardKeywords(u), cards: relatedCards(id), notes: [] }, i >= d.options.length / 2 ? 'left' : 'right', { cardId: id, golden: u.golden });
      return `<div class="choice disccard" data-act="discover" data-idx="${i}">${bigCardHtml(u, '', this.me)}${info}</div>`;
    }).join('')}</div></div>`;
  }

  /** the Trinkets on offer whose screen has been opened, and when: it comes in step by step once (a redraw meanwhile carries on from there) */
  private tkOpen: { key: string; at: number } | null = null;
  trinketHtml() {
    const p = this.me;
    const offer = p.trinketOffer!;
    const key = `${this.g!.seed}:${this.g!.round}:${offer.join()}`;
    if (this.tkOpen?.key !== key) {
      this.tkOpen = { key, at: performance.now() };
      // (the same times as styles.css .tk-modal.coming)
      offer.forEach((_, i) => setTimeout(() => { if (this.tkOpen?.key === key && !this.modalHidden && this.stage.querySelector('.tk-modal')) sfx.shoom(i); }, 650 + i * 150));
    }
    const since = performance.now() - this.tkOpen.at;
    const greater = trinketDef(offer[0]).greater;
    return `<div class="modal tk-modal ${since < 2000 ? 'coming' : ''}" style="--since:-${Math.round(Math.min(since, 9999))}ms;--count:${offer.length}"><button class="btn modal-hide" data-act="modal-hide" title="Look at your army, then come back">Look at army ${PIX.down}</button><h2 class="trinket-title ${greater ? 'greater' : ''}"><i class="tk-ico"></i><span>${greater ? 'Greater' : 'Lesser'} Trinket</span><i class="tk-ico"></i></h2>
      <div class="hint lead">${p.trinketFree ? 'Traveler: choose one, free.' : `Choose one to buy. You have ${p.gold} gold.`}</div>
      <div class="choices pairs">${offer.map((id, i) => {
        const t = trinketDef(id);
        const cost = p.trinketFree ? 0 : t.cost;
        return `<div class="tk-opt ${cost > p.gold ? 'cant' : ''}" style="--i:${i}"><div class="trinketcard ${t.greater ? 'greater' : ''}" data-id="${id}">
          <div class="tn">${esc(t.name)}</div><div class="tt">${esc(t.text)}</div>
          <div class="pc" style="font-family:var(--display);color:#e6a10f;font-size:18px">${p.trinketFree ? 'Free' : `${t.cost} <span class="coin"></span>`}</div>
          ${this.infoHtml(trinketInfo(id, p), i >= offer.length / 2 ? 'left' : 'right')}</div>
          <button class="btn big tk-select ${cost > p.gold ? 'disabled' : 'primary'}" data-act="trinket" data-id="${id}" aria-label="Select ${esc(t.name)}">Select</button></div>`;
      }).join('')}</div>
      <button class="btn skip-btn" data-act="trinket-skip">Skip</button></div>`;
  }

  /** a player's last 3 battles: round, opponent, result and damage */
  /** an opponent's army at a glance: the faction more than half of their units belong to, or "Mixed Units" */

  historyHtml(p: Player) {
    const recent = (p.history ?? []).slice(-3).reverse();
    if (!recent.length) return `<div class="lh-title">No battles yet</div>`;
    const g = this.g!;
    const rows = recent.map((h) => {
      const o = g.players[h.vs];
      const who = o ? `${o.human ? 'You' : esc(o.name)}${h.ghost ? ' (ghost)' : ''}` : 'a ghost';
      const res = h.result === 'win' ? `<b class="w">Won</b> vs ${who}` : h.result === 'loss' ? `<b class="l">Lost</b> to ${who}` : `<b class="d">Draw</b> with ${who}`;
      const dmg = h.result === 'win' ? ` · dealt ${h.dmg}` : h.result === 'loss' || h.dmg ? ` · took ${h.dmg}` : '';
      return `<div class="lh-row"><span class="lh-r">R${h.round}</span>${res}<span class="lh-d">${dmg}</span></div>`;
    }).join('');
    return `<div class="lh-title">Last ${recent.length === 1 ? 'battle' : `${recent.length} battles`}</div>${rows}`;
  }

  inspectHtml() {
    const p = this.g!.players[this.inspect!];
    const h = heroDef(p.hero);
    const per = personaById(p.persona);
    const seen = this.me.seenBoards?.[p.id] ?? this.seenBoards.get(p.id);
    const cards = seen?.length
      ? seen.map((u, i) => cardHtml({ cardId: u.cardId, golden: u.golden, atk: u.atk, hp: u.hp, kw: u.kw }, { zone: 'none', idx: i, x: 0, y: 0, small: true }).replace('position:absolute', '').replace(/style="left:0px;top:0px"/, 'style="position:relative"')).join('')
      : '<div class="hint">You have not fought this player yet.</div>';
    return `<div class="modal" data-act="close-inspect">
      <div class="panel inspect-panel" style="padding:24px 30px;display:flex;flex-direction:column;gap:14px;align-items:center;min-width:700px">
        <div style="display:flex;gap:18px;align-items:center">
          <div class="hero-portrait" style="width:96px;height:96px;background-image:url('${heroArt(p.hero)}')"><div class="hp">${p.health}</div></div>
          <div><div class="ip-name" style="font-family:var(--display);font-size:26px">${esc(p.name)}${per ? ` <span class="ip-rating">${seatRating(this.g!, p.id)}</span>` : ''}</div>
          <div class="hint" style="padding:0;text-align:left">Playing <b>${esc(h?.name ?? '')}</b>, ${esc(h?.title ?? '')}<br>${powersOf(p).map((x) => `${esc(x.power)}${x.text ? `: ${esc(x.text)}` : ''}`).join('<br>')}<br>Shop Tier ${p.tier}${p.trinkets.length ? ' · Trinkets: ' + p.trinkets.map((t) => trinketDef(t).name).join(', ') : ''}</div></div>
        </div>
        <div class="ip-fac">${this.playing(p).square}<span>${this.playing(p).text}</span></div>
        <div class="ip-hist">${this.historyHtml(p)}</div>
        ${p.human ? '' : `<div class="hint">Army when you last fought:</div>
        <div class="ip-army" style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">${cards}</div>`}
        <button class="btn" data-act="close-inspect">Close</button>
      </div></div>`;
  }

  /** The results coming in, step by step: the dark, your hero, army and the buttons; then the word; then your place; then
   *  your rating and the stats one by one. Once per match. A tap or Space shows the rest at once (times in ms from the start) */
  private overIn: { at: number } | null = null;
  private static readonly OVER = { dark: 200, word: 1500, place: 2300, rating: 3300, stats: 3800, stat: 220, fade: 500 };
  showResults(g: GameState) {
    if (canDeal()) {
      const T = App.OVER, p = g.players[0], run = this.overIn = { at: performance.now() };
      const on = (ms: number, f: () => void) => setTimeout(() => { if (this.overIn === run && this.screen === 'over') f(); }, ms);
      on(T.word, () => { if (p.placement === 1) unitSfx.fanfare(); else if (this.wonMatch(g)) sfx.win(); else sfx.lose(); });
      on(T.place, () => sfx.shoom());
      on(T.rating, () => sfx.shoom(1));
      const n = 3 + (p.record?.d ? 1 : 0);
      for (let i = 0; i < n; i++) on(T.stats + i * T.stat, () => sfx.shoom(2 + i));
      setTimeout(() => { if (this.overIn === run) this.overDone(); }, T.stats + n * T.stat + T.fade);
    } else if (g.players[0].placement === 1) unitSfx.fanfare(); // (first place!)
    this.screen = 'over';
    this.gameEnded(g);
    this.commit();
  }
  /** all of the results are showing: achievements may pop up now */
  private overDone() {
    this.overIn = null;
    if (this.screen === 'over') this.stage.querySelector('.over-modal')?.classList.remove('coming');
    if (!this.achShowing) this.nextAchievementToast();
  }
  /** the top half (top 3 of 6) is a win; a Daily Challenge is won only by finishing 1st */
  private wonMatch(g: GameState) {
    const place = g.players[0].placement || 1;
    return g.daily ? place === 1 : place <= Math.floor(g.players.length / 2);
  }

  /** The game is over for you: achievements and your rating (once per game). */
  gameEnded(g: GameState) {
    recordDaily(g);
    // (a Daily Challenge is unrated)
    const c = g.daily ? null : rateGame(g);
    recordGameEnd(g);
    if (c) { this.lastRating = c; onboardMatch(); save(g); }
    void recordEnd(g, c ?? this.lastRating).then(() => { if (this.screen === 'over') this.render(); });
  }

  overHtml() {
    const PLACES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
    const p = this.me;
    const place = p.placement || 1;
    const c = this.lastRating;
    const rating = c ? `<div class="rating-change ${c.delta >= 0 ? 'up' : 'down'}">
        <span class="rc-label">Rating</span><span class="rc-from">${c.before}</span><span class="rc-arrow">${PIX.arrow}</span><span class="rc-to">${c.after}</span>
        <span class="rc-delta">${c.delta >= 0 ? '+' : ''}${c.delta}</span></div>` : '';
    const daily = this.g!.daily, won = this.wonMatch(this.g!);
    // (coming in: each part's wait, less what has already passed, so a redraw in the middle carries on)
    const T = App.OVER, past = this.overIn ? performance.now() - this.overIn.at : 0;
    const coming = this.overIn ? ` coming" style="${(['dark', 'word', 'place', 'rating', 'stats'] as const).map((k) => `--t-${k}:${Math.round(T[k] - past)}ms`).join(';')};--t-stat:${T.stat}ms;--t-fade:${T.fade}ms` : '';
    const r = p.record ?? { w: 0, l: 0, d: 0 };
    const stat = (n: number, label: string, cls = '') => `<div class="over-stat ${cls}"><b>${n}</b><span>${label}</span></div>`;
    // your final army, whole cards (what they had at the end, with every bonus)
    // hovering a unit shows its lifetime stats for this game
    const lt = (u: Unit) => {
      const m = u.mem, row = (n: number | undefined, label: string) => `<div><b>${n ?? 0}</b><span>${label}</span></div>`;
      return `<div class="lt-panel"><div class="lt-title">This game</div>
        ${row(m.ltBattles, 'Battles fought')}${row(m.ltAttacks, 'Attacks')}${row(m.ltDealt, 'Damage dealt')}${row(m.ltTaken, 'Damage taken')}
        ${row(m.ltKills, 'Units killed')}${row(m.ltDeaths, 'Times died')}${m.ltDr ? row(m.ltDr, 'Deathrattles triggered') : ''}${
        // Flaming Yardstick, Amp Cabinet, Sarinee, Sea Queen: how many effects they made go off again
        ([['ltArrX', 'Arrives'], ['ltDrX', 'Deathrattles'], ['ltEndX', 'End of Turns']] as const).filter(([k]) => REPEATS[u.cardId]?.includes(k)).map(([k, w]) => row(m[k], `${w} ${u.golden ? 'tripled' : 'doubled'}`)).join('')}</div>`;
    };
    const army = p.board.map((u, i) => `<div class="over-card">${bigCardHtml(unitView(p, u, 'board', i), '', p)}${lt(u)}</div>`).join('');
    const dailyLine = daily ? `<div class="dc-over">Daily Challenge · ${esc(dailyRuleName(daily))}${won ? '' : ' · finish 1st to win'}</div>` : '';
    return `<div class="modal over-modal${coming}"><div class="over-head${won ? ' won' : ''}"><div class="over-hero" style="background-image:url('${heroArt(p.hero)}')"></div><div class="over-res"><h2 class="${won ? 'over-win' : 'over-lose'}">${daily ? (won ? 'Challenge Won!' : 'Challenge Failed') : won ? 'Victory!' : 'Defeat'}</h2>
        <div class="over-label over-place">${PLACES[place - 1] ?? ordinal(place)} place</div></div></div>
      ${dailyLine}${rating}
      <div class="over-stats">${stat(this.g!.round, this.g!.round === 1 ? 'Turn played' : 'Turns played')}${stat(r.w, r.w === 1 ? 'Battle won' : 'Battles won', 'w')}${stat(r.l, r.l === 1 ? 'Battle lost' : 'Battles lost', 'l')}${r.d ? stat(r.d, r.d === 1 ? 'Tie' : 'Ties') : ''}</div>
      <div class="over-army-wrap"><div class="over-label">Your final army</div>
        <div class="over-army">${army || '<div class="hint">(no army)</div>'}</div></div>
      <div class="over-actions" style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">${daily
        ? `<button class="btn big primary" data-act="daily-again">Try Again</button>`
        : '<button class="btn big primary" data-act="new">Play Again</button>'}
        <button class="btn big no-shot" data-act="share-shot" title="This takes a screenshot and copies it to the clipboard so you can share it with friends.">Share</button>
        ${liveMatch(this.g)?.battles.length ? '<button class="btn big" data-act="over-replay">Watch Replay</button>' : ''}
        <button class="btn big" data-act="history">Match History</button><button class="btn big" data-act="title">Title</button></div></div>
      ${this.shareFallback !== null ? `<div class="confirm-veil no-shot"><div class="panel confirm-box share-box"><p>Copy your result:</p>
        <textarea class="share-text" readonly rows="7">${esc(this.shareFallback)}</textarea>
        <div class="row"><button class="btn big" data-act="share-close">Close</button></div></div></div>` : ''}
      ${this.shotCopied ? `<div class="confirm-veil no-shot"><div class="panel confirm-box"><p>Screenshot copied to clipboard!</p>
        <div class="row"><button class="btn big primary" data-act="copied-close">OK</button></div></div></div>` : ''}
      ${this.shotFallback ? `<div class="confirm-veil no-shot"><div class="panel confirm-box share-box"><p>Couldn't copy it here: right-click (or press and hold) the picture to copy or save it.</p>
        <img class="share-shot" src="${this.shotFallback}" alt="Screenshot of your result">
        <div class="row"><button class="btn big" data-act="shot-close">Close</button></div></div></div>` : ''}`;
  }

  updateDetail() {
    const el = this.stage.querySelector('#popover');
    if (el) el.innerHTML = this.popoverHtml();
    this.related();
  }

  /** the zoomed card, and when it was first shown (its related cards appear beside it after half a second) */
  private relKey = '';
  /** phones: which of a zoomed card's tabs is showing (0: the card; 1+: its related cards) */
  private relTab = 0;
  private relTabKey = '';
  private relAt = 0;
  private relTimer = 0;

  /** after a card has been zoomed in for half a second, show the cards its text names beside it */
  private related() {
    const pc = this.stage.querySelector('#popover .pop-card') as HTMLElement | null;
    const id = pc?.dataset.card ?? '';
    if (id !== this.relKey) {
      this.relKey = id;
      this.relAt = performance.now();
      clearTimeout(this.relTimer);
      if (id && relatedCards(id).length) this.relTimer = window.setTimeout(() => this.showRelated(), 500);
      return;
    }
    if (id && performance.now() - this.relAt >= 500) this.showRelated(true);
  }

  private showRelated(instant = false) {
    const pop = this.stage.querySelector('#popover .popover') as HTMLElement | null;
    const pc = pop?.querySelector('.pop-card') as HTMLElement | null;
    if (L.portrait || !pop || !pc || pc.dataset.card !== this.relKey || pop.querySelector('.pop-related')) return; // (phones: tabs instead)
    const ids = relatedCards(pc.dataset.card!);
    if (!ids.length) return;
    const x = parseFloat(pop.style.left);
    const w = pop.offsetWidth;
    const y = parseFloat(pop.style.top);
    // beside it on the roomier side; on a tall screen above or below it
    const where = x + w / 2 < L.W / 2 ? 'right' : 'left';
    const el = document.createElement('div');
    el.className = `pop-related ${where} ${instant ? '' : 'fresh'}`;
    const from = { cardId: pc.dataset.card!, golden: pc.dataset.golden === '1' };
    el.innerHTML = ids.map((id) => `<div class="pop-card rel">${relatedCardHtml(id, this.me, from)}</div>`).join('');
    pop.appendChild(el);
  }

  toast(msg: string) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    this.stage.appendChild(t);
    setTimeout(() => t.remove(), 1900);
  }

  // ---------------- state changes ----------------
  commit() {
    if (!this.g) return this.render();
    save(this.g);
    if (this.screen === 'shop') botsAhead(this.g);
    // Gambler: a black-and-white die for each roll just made; what it rolled happens once that die has finished rolling
    // (a choice comes first, e.g. a Golden Gambler's unit: the dice roll once it's made)
    const unrolled = this.screen === 'shop' ? (this.me.pendingDice ?? []).filter((r) => !this.diceShown.has(r)) : [];
    const choosing = !!this.me.discovers.length || !!this.me.trinketOffer;
    const fresh = choosing ? [] : unrolled;
    const beat = fresh.length && this.diceHeld ? 700 : 0; // (what was chosen lands in the hand first)
    this.diceHeld = choosing && unrolled.length > 0;
    if (fresh.length) {
      const words = ['', 'Nothing!', 'Taunt!', 'A Spell!', 'A unit!', '+3/+3!', 'JACKPOT!'];
      for (const r of fresh) this.diceShown.add(r);
      const g = this.g, me = this.me;
      const release = fresh.map(() => this.hold()); // (no selling the Gambler mid-roll: you can act again once every die has landed)
      // (after this commit has drawn the screen; one die after another, each after any still rolling)
      window.setTimeout(() => {
        for (const [i, r] of fresh.entries()) {
          this.diceChain = this.diceChain
            .then(() => dieDone(rollDie(this.stage, r.n, L.W, L.H, () => {}, { bw: true, label: words[r.n], jackpot: r.n === 6 })))
            .catch(() => {}) // (a die that fails to draw still lets its roll happen)
            .then(() => { if (this.g === g && me.pendingDice?.includes(r)) { gamblerRoll(g, me, r); this.commit(); } })
            .catch(() => {}).then(release[i]);
        }
      }, beat);
    }
    const events = this.screen === 'shop' ? (this.me.tripleEvents?.splice(0) ?? []) : [];
    const fx = this.screen === 'shop' ? this.takeFx() : [];
    this.trackUndo();
    // remember where the copies were before they disappear from the screen
    const where = new Map<number, { x: number; y: number; gained?: boolean; view?: CardView }>();
    for (const e of events) for (const uid of e.uids) {
      const el = this.stage.querySelector(`.card[data-id="${uid}"]`) as HTMLElement | null;
      if (el) where.set(uid, { x: parseFloat(el.style.left), y: parseFloat(el.style.top), gained: el.dataset.zone === 'shop' });
    }
    // a triple an effect made: the screen first shows the moment before the three combined
    const staged = events.filter((e) => e.staged && e.units?.length);
    if (staged.length && !this.preView) {
      const onScreen = (zone: string) => [...this.stage.querySelectorAll<HTMLElement>(`.card[data-zone="${zone}"][data-id]:not(.ghost)`)]
        .sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left)).map((el) => Number(el.dataset.id));
      const was = { board: onScreen('board'), hand: onScreen('hand') };
      const view = { board: [...this.me.board], hand: [...this.me.hand] };
      for (const e of [...staged].reverse()) {
        // the Golden card's place in your hand is taken by the copies the effect had just given you
        const fresh = e.units!.filter((s) => s.zone === 'hand' && !was.hand.includes(s.unit.uid)).map((s) => s.unit);
        const at = view.hand.findIndex((u) => u.uid === e.goldenUid);
        if (at >= 0) view.hand.splice(at, 1, ...fresh); else view.hand.push(...fresh);
        // the ones that were already there go back where they were on screen
        for (const zone of ['board', 'hand'] as const) {
          const back = e.units!.filter((s) => s.zone === zone && !fresh.includes(s.unit))
            .map((s) => ({ u: s.unit, i: was[zone].includes(s.unit.uid) ? was[zone].indexOf(s.unit.uid) : s.idx })).sort((a, b) => a.i - b.i);
          for (const b of back) view[zone].splice(Math.min(b.i, view[zone].length), 0, b.u);
        }
      }
      this.preView = view;
      this.busy = true;
    } else staged.length = 0; // (one is already being shown: these play the plain way after it)
    // units that effect playback animates itself are left alone by the generic feedback
    this.fxSkip = new Set(fx.flatMap((e) => [...e.buffs.map((b) => b.uid), ...e.gains, ...e.summons]));
    for (const e of events) this.fxSkip.delete(e.goldenUid);
    this.render();
    this.fxSkip = new Set();
    // the Golden card stays out of sight until the combine animation brings it in (not sitting in your hand first)
    for (const e of events) { const el = this.stage.querySelector(`.card[data-id="${e.goldenUid}"]`) as HTMLElement | null; if (el) el.style.visibility = 'hidden'; }
    const triples = events.filter((e) => !e.slime).length;
    if (triples) {
      bump('triples', triples);
    }
    if (fx.length || events.length) {
      // shop effects don't lock the shop (keep buying while they play); triples still do
      // new cards wait hidden for their moment (e.g. behind the Recruit transition)
      for (const e of fx) for (const uid of [...e.gains, ...e.summons]) {
        const el = this.stage.querySelector(`.card[data-id="${uid}"]`) as HTMLElement | null;
        if (el) el.style.visibility = 'hidden';
      }
      const gate = this.fxGate;
      // (a unit dying and coming back, or a card pulled into another: wait for it too)
      const release = fx.some((e) => e.raised?.length || e.discards?.length || e.vacuum !== undefined) ? this.hold() : undefined;
      void (async () => {
        try {
          await gate;
          if (fx.length) await this.playFx(fx.filter((e) => !events.some((t) => e.gains.includes(t.goldenUid) && e.gains.length === 1)), false);
        } finally {
          // (whatever happened to the effects, the screen goes on to the game as it really is)
          if (staged.length) this.endPreView(staged, where);
          release?.();
        }
        if (events.length) await this.celebrate(events, where);
      })();
    }
    evaluate();
  }

  /** Freezing the shop: frost sweeps over every shop card and snowflakes drift down off them */
  private freezeFx() {
    const cards = [...this.stage.querySelectorAll<HTMLElement>('.card[data-zone="shop"]')];
    cards.forEach((el, i) => {
      const ice = document.createElement('div');
      ice.className = 'freeze-sheet';
      ice.style.animationDelay = `${i * 70}ms`;
      el.appendChild(ice);
      setTimeout(() => ice.remove(), 1400 + i * 70);
      const x = parseFloat(el.style.left);
      const y = parseFloat(el.style.top);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      for (let k = 0; k < 9; k++) {
        const f = document.createElement('div');
        f.className = 'snowflake';
        f.innerHTML = k % 3 ? PIX.snow : PIX.dot;
        f.style.left = `${x + 10 + Math.random() * (w - 20)}px`;
        f.style.top = `${y + h * (0.55 + Math.random() * 0.4)}px`;
        f.style.setProperty('--dx', `${(Math.random() - 0.5) * 50}px`);
        f.style.setProperty('--dy', `${70 + Math.random() * 80}px`);
        f.style.setProperty('--rot', `${(Math.random() - 0.5) * 360}deg`);
        f.style.fontSize = `${12 + Math.random() * 14}px`;
        f.style.animationDelay = `${i * 70 + 250 + Math.random() * 500}ms`;
        this.stage.appendChild(f);
        setTimeout(() => f.remove(), 2400);
      }
    });
  }

  // ---------------- undo ----------------
  /** saved states you can go back to this turn, newest last */
  private undoStack: string[] = [];
  private undoAt: { json: string; rng: number; round: number } | null = null;

  /**
   * Called on every change in the shop. A change that drew a random number (rerolls, random targets,
   * Discovers, random cards) showed you something new, so everything before it is locked in;
   * anything else (playing a card with a fixed target, moving, selling, freezing) can be undone.
   */
  private trackUndo() {
    const g = this.g;
    if (!g || g.phase !== 'shop' || this.screen !== 'shop') { this.undoStack = []; this.undoAt = null; return; }
    const json = JSON.stringify(g);
    const prev = this.undoAt;
    if (!prev || prev.round !== g.round || prev.rng !== g.rng) this.undoStack = [];
    else if (prev.json !== json) { this.undoStack.push(prev.json); if (this.undoStack.length > 40) this.undoStack.shift(); }
    this.undoAt = { json, rng: g.rng, round: g.round };
  }

  canUndo() { return this.undoStack.length > 0 && this.screen === 'shop' && !this.busy; }

  undo() {
    if (!this.canUndo()) return;
    const json = this.undoStack.pop()!;
    const g = JSON.parse(json) as GameState;
    this.g = g;
    this.undoAt = { json, rng: g.rng, round: g.round };
    this.sel = null;
    this.targeting = null;
    this.sheet = null;
    this.pendingFx = [];
    save(g);
    sfx.click();
    this.render();
  }

  /** effect events still to show: carried over from end of turn (after battle) plus anything new */
  private pendingFx: FxEvent[] = [];
  /** effect playback waits for this (the Recruit transition) */
  private fxGate: Promise<void> = Promise.resolve();
  private fxSkip = new Set<number>();
  private fxHurry = false;
  private takeFx(): FxEvent[] {
    const out = [...this.pendingFx, ...(this.me.fx?.splice(0) ?? [])];
    this.pendingFx = [];
    return out;
  }

  /** stage-coordinate centre of an element positioned on the stage */
  private centre(el: HTMLElement) {
    return { x: parseFloat(el.style.left) + el.offsetWidth / 2, y: parseFloat(el.style.top) + el.offsetHeight / 2, h: el.offsetHeight };
  }

  /**
   * Show effects happening, one after another: the card (or your hero) that does it lights up with a
   * label, glowing orbs fly to what it buffs, cards it gives you fly into your hand, gold and counters
   * pop. `stale`: the screen still shows the shop from before the battle (end-of-turn effects), so
   * numbers are updated by hand and new cards fly toward the hand without landing.
   */
  async playFx(events: FxEvent[], stale: boolean) {
    if (!events.length) return;
    this.fxHurry = false;
    const hurry = () => { this.fxHurry = true; };
    this.stage.addEventListener('pointerdown', hurry);
    let speed = 1; // 0.5 for a run of repeated Arrive effects
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, this.fxHurry ? ms * 0.2 : ms * speed));
    const card = (uid: number) => this.stage.querySelector(`.card[data-id="${uid}"]:not(.ghost)`) as HTMLElement | null;
    // new cards stay hidden until they arrive
    for (const e of events) for (const uid of [...e.gains, ...e.summons]) { const el = card(uid); if (el) el.style.visibility = 'hidden'; }
    // cards drawn into the hand come one at a time, the hand re-centring around each as it arrives
    const dealer = this.viewed(() => this.handDealer(events.flatMap((e) => e.gains), stale));
    // the screen already shows the final stats: wind them back, so each buff's number changes as its float lands
    // (before the wait for a Refresh's deal: a card being dealt shows its stats from before the effect, e.g. Root's)
    // (a redraw part-way, from whatever you do next, draws the cards anew with their final stats: a buff still to land
    // then has nothing left to add, so its number only changes on the card that was wound back)
    const wound = new Set<HTMLElement>();
    if (!stale) {
      for (const e of events) for (const b of e.buffs) {
        const el = card(b.uid);
        if (el) wound.add(el);
        const a = el?.querySelector('.stat.atk'); const h = el?.querySelector('.stat.hp');
        if (a && b.atk) setStat(a, statOf(a) - b.atk);
        if (h && b.hp) setStat(h, statOf(h) - b.hp);
        restat(a); restat(h);
        // new keywords too (Tinker's Bubble etc.) appear when the effect lands
        for (const k of b.kw) { el?.classList.remove(`kw-${k}`); const sp = el?.querySelector(`.kws .kw-${k}`) as HTMLElement | null; if (sp) sp.style.visibility = 'hidden'; }
      }
    }
    // a Refresh deals its cards out first; effects on them (Root, Tinker) start a beat after they've landed
    const dealLeft = this.dealUntil - performance.now();
    if (dealLeft > 0) await new Promise((r) => setTimeout(r, dealLeft + 250));
    try {
      if (stale) {
        // end of turn: say so, then go through the effects one by one
        const ban = document.createElement('div');
        ban.className = 'eot-banner';
        ban.textContent = 'End of Turn';
        ban.style.left = `${L.cx}px`;
        ban.style.top = `${L.slotTop - 70}px`;
        this.stage.appendChild(ban);
        setTimeout(() => ban.remove(), 1100);
        await wait(650);
      }
      for (const e of events) {
        speed = e.fast ? 0.5 : 1;
        const heroEl = e.hero ? (this.stage.querySelector('.my-hero') as HTMLElement | null) : null;
        const srcEl = heroEl ?? (e.src !== undefined ? card(e.src) : null);
        const src = srcEl ? this.centre(srcEl) : { x: L.cx, y: L.slotTop - 30, h: 0 };
        const counter = e.counters.find((c) => (e.hero ? c.key === 'hero' : c.key === `u${e.src}`)) ?? e.counters.find((c) => c.key === 'quest');
        // 1. the source lights up and says what it's doing
        srcEl?.classList.remove('fx-src', 'arrive-flash');
        void srcEl?.offsetWidth;
        srcEl?.classList.add('fx-src');
        // its ability going off: the unit flashes white (so do others that had a part in it, e.g. Deathberry Bush)
        if (!e.hero) srcEl?.classList.add('arrive-flash');
        for (const uid of e.lit ?? []) { const l = card(uid); if (l && l !== srcEl) { l.classList.remove('arrive-flash'); void l.offsetWidth; l.classList.add('arrive-flash'); } }
        const lab = document.createElement('div');
        lab.className = 'fx-label';
        const short = (t: string) => { const one = t.split(' · ').find((x) => x.startsWith(e.name)) ?? t.split(' · ').pop() ?? t; return one.startsWith(e.name) ? one.slice(e.name.length).trim() : one; };
        lab.innerHTML = `<b>${esc(e.name)}</b>${counter ? `<span class="fx-count">${esc(short(counter.text))}</span>` : `<span>${esc(e.label)}</span>`}`;
        lab.style.left = `${src.x}px`;
        lab.style.top = `${src.y - src.h / 2 - 8}px`;
        this.stage.appendChild(lab);
        // (from the middle of the card, the label covers its top; once a just-played card has landed)
        if (e.float) { const at = { ...src }; setTimeout(() => this.floatText(at.x, at.y, e.float!, 'buff'), this.fxHurry ? 0 : 250); }
        for (const c of e.counters) this.popCounter(c.key, c.text, stale, !e.hero);
        if (e.hero) {
          // a hero power going off is an event: big flash, a burst of light and its own sound
          lab.classList.add('hero');
          const burst = document.createElement('div');
          burst.className = 'hero-burst';
          burst.style.left = `${src.x}px`;
          burst.style.top = `${src.y}px`;
          this.stage.appendChild(burst);
          setTimeout(() => burst.remove(), 900);
          sfx.heroFx();
          await wait(e.buffs.length || e.gains.length || e.summons.length ? 450 : 700);
        } else {
          // the unit's own sound if it has one (Soda Truck, Blacksmith...), else a click
          if (!unitSfx.ability(cardIdByName(e.name))) sfx.click();
          await wait(300);
        }
        // 2. orbs fly to each target; buffs, new units and new cards land
        let longest = 0;
        // first, a card it took from your hand (Builder's discard) hops up and into it; what it gives then hops out of it
        let after = 0;
        for (const uid of e.discards ?? []) {
          const el = card(uid);
          if (!el || !srcEl) continue;
          const dur = this.fxHurry ? 160 : 560 * speed;
          const c = this.centre(el);
          const fly = el.cloneNode(true) as HTMLElement;
          fly.classList.remove('pad-focus', 'selected');
          fly.style.transition = 'none';
          fly.style.zIndex = '70';
          el.parentElement?.appendChild(fly);
          el.remove(); // (gone from the hand: the others close up as the new cards come)
          const dx = src.x - c.x, dy = src.y - c.y;
          fly.animate([
            { transform: 'none' },
            { transform: `translate(${dx * 0.25}px, ${-c.h * 0.55}px) scale(1.06)`, offset: 0.35 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 1, offset: 0.88 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.15)`, opacity: 0 },
          ], { duration: dur, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'both' }).finished.then(() => fly.remove()).catch(() => fly.remove());
          setTimeout(() => { sfx.puff(); srcEl.classList.remove('buff-flash'); void srcEl.offsetWidth; srcEl.classList.add('buff-flash'); }, dur * 0.88);
          after = Math.max(after, dur + (this.fxHurry ? 20 : 120));
        }
        const out = after ? src : undefined;
        // Vacuumer: the Shop unit is sucked up into it
        if (e.vacuum !== undefined && srcEl) {
          const el = this.stage.querySelector<HTMLElement>(`.card[data-id="${e.vacuum}"]:not(.ghost)`);
          if (el) {
            const dur = this.fxHurry ? 160 : 620 * speed;
            const c = this.centre(el);
            const fly = el.cloneNode(true) as HTMLElement;
            fly.classList.remove('pad-focus', 'selected');
            fly.classList.add('ghost');
            fly.style.transition = 'none';
            fly.style.zIndex = '70';
            el.parentElement?.appendChild(fly);
            el.remove();
            const dx = src.x - c.x, dy = src.y - c.y;
            fly.animate([
              { transform: 'none' },
              { transform: 'translate(-6px, 0) scale(1.04)', offset: 0.12 }, { transform: 'translate(6px, 0) scale(1.06)', offset: 0.24 },
              { transform: `translate(${dx * 0.3}px, ${dy * 0.3}px) scale(0.8) rotate(25deg)`, offset: 0.55 },
              { transform: `translate(${dx}px, ${dy}px) scale(0.12) rotate(200deg)` },
            ], { duration: dur, easing: 'ease-in', fill: 'both' }).finished.then(() => fly.remove()).catch(() => fly.remove());
            sfx.gust();
            after = Math.max(after, dur);
            longest = Math.max(longest, after);
          }
        }
        longest = Math.max(longest, this.showBoons(e, src));
        // Resurrector: the unit goes down (as units die in battle), then the copy comes back in its place, Reborn's way
        (e.raised ?? []).forEach((r, i) => {
          const half = this.fxHurry ? 110 : 520;
          const start = i * half * 2;
          longest = Math.max(longest, start + half * 2);
          if (!i) after = Math.max(after, half); // (what its Deathrattle does lands once it's dead)
          setTimeout(() => {
            const el = card(r.from);
            if (!el) return;
            el.dataset.id = String(r.to); // (the copy from here on: later effects find it)
            const at = this.centre(el);
            sfx.destroy();
            el.classList.remove('buff-flash', 'reborn-in');
            el.animate([{ opacity: 1, filter: 'none', translate: '0px 0px' }, { opacity: 0, filter: 'grayscale(1) brightness(0.6)', translate: '0px 18px' }], { duration: half * 0.7, easing: 'ease-in', fill: 'forwards' });
            setTimeout(() => {
              for (const a of el.getAnimations()) a.cancel();
              el.style.setProperty('--life', `${half}ms`);
              el.classList.add('reborn-in');
              setTimeout(() => el.classList.remove('reborn-in'), half + 50);
              dust(this.stage, at.x, L.slotTop + L.slotH, L.cardW, 850);
              sfx.reborn();
            }, half);
          }, start);
        });
        const targets: { uid: number; kind: 'buff' | 'gain' | 'summon'; b?: FxEvent['buffs'][number] }[] = [
          ...e.buffs.map((b) => ({ uid: b.uid, kind: 'buff' as const, b })), ...e.summons.map((uid) => ({ uid, kind: 'summon' as const })), ...e.gains.map((uid) => ({ uid, kind: 'gain' as const })),
        ];
        let drawn = 0;
        targets.forEach((t, i) => {
          const el = card(t.uid);
          if (t.kind === 'gain') {
            // one card at a time: each lands before the next is drawn
            const dur = this.fxHurry ? 140 : 420 * speed;
            const air = out ? dur * 1.25 : dur; // (hopping out of a card takes a little longer: see handDealer)
            const delay = after + drawn++ * (air + (this.fxHurry ? 10 : 40));
            longest = Math.max(longest, air + delay);
            dealer.draw(t.uid, delay, dur, out);
            return;
          }
          const dur = e.vacuum !== undefined ? 20 : this.fxHurry ? 120 : 340 * speed; // (vacuumed up: its stats land with the card)
          const delay = (e.vacuum !== undefined ? after : 0) + (e.together ? 0 : (this.fxHurry ? 20 : 70 * speed) * i);
          longest = Math.max(longest, dur + delay);
          if (!el) return;
          const to = this.centre(el);
          // (a unit's gain for itself: nothing flies)
          if (t.uid !== e.src || e.hero) { this.orb(src, to, dur, delay); setTimeout(() => sfx.dot(), delay); }
          setTimeout(() => {
            if (t.kind === 'summon') {
              el.style.visibility = '';
              el.classList.add('summon-in');
              // the puff at the bottom of its slot (army units), over the card
              dust(this.stage, to.x, el.dataset.zone === 'board' ? L.slotTop + L.slotH : to.y + el.offsetHeight / 2, L.cardW, 850);
              sfx.puff();
              return;
            }
            const b = t.b!;
            for (const k of b.kw) { el.classList.add(`kw-${k}`); const sp = el.querySelector(`.kws .kw-${k}`) as HTMLElement | null; if (sp) sp.style.visibility = ''; }
            el.classList.remove('buff-flash');
            void el.offsetWidth;
            el.classList.add('buff-flash');
            const parts = [b.atk || b.hp ? `${b.atk >= 0 ? '+' : ''}${b.atk}/${b.hp >= 0 ? '+' : ''}${b.hp}` : '', ...b.kw.map((k) => KW_ICON[k as keyof typeof KW_ICON]?.[1] ?? k)].filter(Boolean);
            this.floatText(to.x, to.y - to.h / 2 + 30, parts.join(' '), b.atk < 0 || b.hp < 0 ? 'down' : 'buff');
            if (stale || wound.has(el)) {
              const a = el.querySelector('.stat.atk'); const h = el.querySelector('.stat.hp');
              if (a && b.atk) { setStat(a, statOf(a) + b.atk); a.classList.remove('stat-bump'); void (a as HTMLElement).offsetWidth; a.classList.add('stat-bump'); }
              if (h && b.hp) { setStat(h, statOf(h) + b.hp); h.classList.remove('stat-bump'); void (h as HTMLElement).offsetWidth; h.classList.add('stat-bump'); }
              restat(a); restat(h);
            }
            // stats going up: Quest's jingle (and Bubble's own sound)
            if (b.kw.includes('divineShield')) unitSfx.bubble();
            if (b.atk > 0 || b.hp > 0) unitSfx.statUp(); else if (!b.kw.length) sfx.zap();
          }, dur + delay);
        });
        // a unit that became a different card (Hack Factory): it fades up to pure white, becomes the new card at the
        // whitest moment, and fades back down (no stat floats: it didn't gain or lose anything, it's another card)
        for (const uid of e.transforms ?? []) {
          const el = card(uid);
          const u = [...this.me.board, ...this.me.hand].find((x) => x.uid === uid);
          if (!el || !u) continue;
          const tdur = this.fxHurry ? 200 : 900 * speed;
          longest = Math.max(longest, tdur);
          const white = document.createElement('div');
          white.className = 'fx-transform-white';
          el.appendChild(white);
          white.animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: tdur, easing: 'ease-in-out', fill: 'both' })
            .finished.then(() => white.remove()).catch(() => white.remove());
          setTimeout(() => sfx.puff(), tdur * 0.4);
          setTimeout(() => {
            // (End of Turn: the screen still shows the old card; draw the new one in its place)
            const zone = el.dataset.zone === 'hand' ? 'hand' : 'board';
            const list = zone === 'hand' ? this.me.hand : this.me.board;
            const tmp = document.createElement('div');
            tmp.innerHTML = cardHtml(unitView(this.me, u, zone, list.indexOf(u)), { zone, idx: Math.max(0, list.indexOf(u)), x: 0, y: 0 });
            const fresh = tmp.firstElementChild as HTMLElement | null;
            if (!fresh) return;
            el.innerHTML = fresh.innerHTML;
            el.className = fresh.className;
            el.appendChild(white);
          }, tdur * 0.5);
        }
        if (e.gold || e.goldNext) {
          const g = this.stage.querySelector('.gold-display') as HTMLElement | null;
          const at = g ? { x: parseFloat((g.parentElement as HTMLElement).style.left) + 60, y: parseFloat((g.parentElement as HTMLElement).style.top) } : { x: L.cx, y: L.heroY };
          if (e.gold) this.floatText(at.x, at.y, `${e.gold > 0 ? '+' : ''}${e.gold} gold`, 'gold');
          if (e.goldNext) this.floatText(at.x, at.y + 34, `+${e.goldNext} gold next turn`, 'gold');
          g?.classList.remove('count-pop'); void g?.offsetWidth; g?.classList.add('count-pop');
          sfx.buy();
        }
        await wait(Math.max(longest, 150) + (stale ? 520 : 280));
        srcEl?.classList.remove('fx-src');
        // each effect finishes before the next starts
        lab.classList.add('out');
        setTimeout(() => lab.remove(), 250);
        await wait(stale ? 140 : 60);
      }
    } finally {
      this.stage.removeEventListener('pointerdown', hurry);
      this.fxHurry = false; // a click that hurried these effects mustn't also skip the next Refresh's deal
      for (const e of events) for (const uid of [...e.gains, ...e.summons]) { const el = card(uid); if (el) el.style.visibility = ''; }
      dealer.finish();
      this.settleHand(250);
    }
  }

  /** The hand is always centred: whatever is showing in it right now (cards still on their way excluded) is laid out
   *  evenly around the middle, in the order it's in on screen. A safety net after effects have moved cards about. */
  private settleHand(ms: number) {
    const st = this.stage.getBoundingClientRect();
    const k = st.width / (this.stage.offsetWidth || 1);
    const seen = (e: HTMLElement) => (e.getBoundingClientRect().left - st.left) / k;
    const els = [...this.stage.querySelectorAll<HTMLElement>('.card[data-zone="hand"], .card.in-hand')]
      .filter((e) => !e.classList.contains('ghost') && !e.classList.contains('fx-gain-fly') && !e.classList.contains('dragging') && e.style.visibility !== 'hidden')
      .map((e) => ({ e, x: seen(e) })).sort((a, b) => a.x - b.x);
    els.forEach(({ e, x: from }, i) => {
      const x = handX(i, els.length);
      if (Math.abs(parseFloat(e.style.left) - x) < 0.5 && Math.abs(from - x) < 0.5) return;
      e.getAnimations().forEach((a) => { if (!(a instanceof CSSAnimation)) a.cancel(); });
      e.style.transition = 'none';
      e.style.left = `${x}px`;
      void e.offsetWidth;
      e.style.transition = '';
      if (Math.abs(from - x) >= 0.5) e.animate([{ translate: `${from - x}px 0px` }, { translate: '0px 0px' }], { duration: ms, easing: 'cubic-bezier(.3, .85, .35, 1)' });
    });
  }

  /** What an effect gave you that no card shows (boons.ts): the Refresh or Upgrade button flashes with words floating out of
   *  it, the whole Shop glows white, or words float up from the card. How long it takes, in ms. */
  private showBoons(e: FxEvent, src: { x: number; y: number; h: number }): number {
    const quick = this.fxHurry;
    const boons = e.boons ?? [];
    if (!boons.length) return 0;
    const white = (el: HTMLElement) => {
      const w = document.createElement('div');
      w.className = 'fx-white';
      const frame = el.querySelector(':scope > .chrome'); // (a card: just its frame, under its numbers and stars)
      if (frame) frame.after(w); else el.appendChild(w);
      setTimeout(() => w.remove(), 700);
    };
    const at = { refresh: 0, upgrade: 0, shop: 0, src: 0 };
    const say = (x: number, y: number, text: string, where: keyof typeof at) => setTimeout(() => this.floatText(x, y, text, 'boon'), (quick ? 40 : 180) + at[where]++ * (quick ? 60 : 260));
    const button = (act: string) => {
      const b = this.stage.querySelector<HTMLElement>(`[data-act="${act}"]`);
      if (!b) return null;
      if (!b.querySelector('.fx-white')) white(b);
      const r = b.getBoundingClientRect(), s = this.stage.getBoundingClientRect(), k = s.width / (this.stage.offsetWidth || 1);
      return { x: (r.left + r.width / 2 - s.left) / k, y: (r.bottom - s.top) / k + 40 };
    };
    const units = [...this.stage.querySelectorAll<HTMLElement>('.card[data-zone="shop"]:not(.ghost)')];
    // the whole Shop glows only for something you did yourself (played a Potato Gem or Root, used Platinum) that changes the
    // Shop from now on; not for what goes off by itself (a Refresh, End of Turn...): that only shows its words
    const yours = /^(Arrive|Spell|Again!|Activate|Rally \(Slinger\)|Hero Power)/.test(e.label ?? '');
    if (yours && units.length && boons.some((b) => b.at === 'shop')) { units.forEach(white); sfx.shopGlow(); }
    if (boons.some((b) => b.at === 'refresh' || b.at === 'upgrade')) sfx.gust();
    for (const b of boons) {
      const p = b.at === 'refresh' ? button('reroll') : b.at === 'upgrade' ? button('upgrade')
        : b.at === 'shop' && units.length ? { x: L.cx, y: this.centre(units[0]).y + units[0].offsetHeight * 0.8 } : null; // (under the glowing cards)
      // (from the middle of the card, not over its label)
      const to = p ?? { x: src.x, y: src.y - src.h * 0.1 };
      say(to.x, to.y, b.text, b.at);
    }
    return boons.length ? (quick ? 150 : 700 + (boons.length - 1) * 200) : 0;
  }

  /** a little white dot hops from the card that gives something to the one that gets it */
  private orb(from: { x: number; y: number }, to: { x: number; y: number }, dur: number, delay: number) {
    const o = document.createElement('div');
    o.className = 'fx-orb dot';
    o.style.left = `${from.x}px`;
    o.style.top = `${from.y}px`;
    this.stage.appendChild(o);
    const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 60 };
    o.animate([
      { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
      { transform: `translate(calc(-50% + ${mid.x - from.x}px), calc(-50% + ${mid.y - from.y}px)) scale(1.1)`, opacity: 1, offset: 0.5 },
      { transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px)) scale(0.8)`, opacity: 1 },
    ], { duration: dur, delay, easing: 'cubic-bezier(.4, 0, .4, 1)', fill: 'both' }).finished.then(() => o.remove()).catch(() => o.remove());
  }

  /**
   * Drawing cards into the hand, the usual card game way: one at a time. The hand is always laid out evenly around the
   * middle for the cards showing in it; when a card is drawn its slot opens (the others slide aside) as it rises in from
   * below, and it lands in that slot before the next one is drawn. Works on the live hand (the new cards' elements are
   * already there, hidden) and at End of Turn, when the screen still shows the hand from before (the drawn card's flying
   * copy then stays as its card in the hand).
   */
  private handDealer(gains: number[], stale: boolean) {
    const hand = this.me.hand;
    const st = () => { const r = this.stage.getBoundingClientRect(); return { left: r.left, k: r.width / (this.stage.offsetWidth || 1) }; };
    const els = new Map<number, HTMLElement>();
    for (const e of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="hand"]:not(.ghost), .card.in-hand:not(.ghost)')) {
      const uid = Number(e.dataset.id);
      if (hand.some((u) => u.uid === uid)) els.set(uid, e);
    }
    const coming = new Set(gains.filter((uid) => hand.some((u) => u.uid === uid)));
    const shown = () => hand.filter((u) => !coming.has(u.uid) && els.has(u.uid));
    // every shown card to its slot, sliding from wherever it is on screen now (but not `skip`, which is on its way)
    const layout = (ms: number, skip?: number) => {
      const list = shown();
      const s = st();
      list.forEach((u, i) => {
        const e = els.get(u.uid)!;
        if (u.uid === skip) return;
        const x = handX(i, list.length);
        const seen = (e.getBoundingClientRect().left - s.left) / s.k;
        e.getAnimations().forEach((a) => { if (!(a instanceof CSSAnimation)) a.cancel(); });
        e.style.transition = 'none'; // (cards have a CSS slide on 'left' too: two at once overshoot)
        e.style.left = `${x}px`;
        void e.offsetWidth;
        e.style.transition = '';
        if (ms > 0 && Math.abs(seen - x) >= 0.5) e.animate([{ translate: `${seen - x}px 0px` }, { translate: '0px 0px' }], { duration: ms, easing: 'cubic-bezier(.3, .85, .35, 1)' });
      });
    };
    // to begin with, the hand is centred on what's there (the redraw laid it out with the cards still to come)
    if (coming.size) layout(260);
    /** `from`: it hops out of the card at that point (Builder), instead of flying up from below the screen */
    const draw = (uid: number, delay: number, dur: number, from?: { x: number; y: number }) => {
      const u = hand.find((x) => x.uid === uid);
      if (!u || !coming.has(uid)) return;
      setTimeout(() => {
        coming.delete(uid);
        if (isSpell(u.cardId)) unitSfx.spell(); // (getting a Spell)
        // the card that flies in (from below the screen, tilting, overshooting a little before it settles)
        const tmp = document.createElement('div');
        tmp.innerHTML = cardHtml(unitView(this.me, u, 'hand', 0), { zone: 'fx', idx: 0, x: 0, y: 0, small: !(L.handCardW > L.cardW), large: L.handCardW > L.cardW });
        const fly = tmp.firstElementChild as HTMLElement;
        fly.classList.add('fx-gain-fly');
        fly.style.transition = 'none'; // (cards slide when moved: this one would glide in from the corner it's made in)
        this.stage.appendChild(fly);
        const w = fly.offsetWidth, h = fly.offsetHeight;
        // its slot in the hand as it will be with it in it
        if (!els.has(uid)) els.set(uid, fly);
        const list = shown();
        const i = list.findIndex((x) => x.uid === uid);
        const x = handX(i, list.length);
        const real = els.get(uid)!;
        if (real !== fly) { real.style.transition = 'none'; real.style.left = `${x}px`; void real.offsetWidth; real.style.transition = ''; }
        fly.style.left = `${x}px`;
        fly.style.top = `${L.handY}px`;
        // the others make room as it comes
        layout(Math.max(140, dur * 0.6), uid);
        const below = L.H + h * 0.6 - (L.handY + h / 2);
        const tilt = i % 2 ? 7 : -7;
        // End of Turn: the flying copy stays as the card in the hand
        const settle = () => {
          if (!fly.classList.contains('fx-gain-fly')) return;
          fly.classList.remove('fx-gain-fly'); fly.classList.add('in-hand'); fly.dataset.id = String(uid);
          fly.getAnimations().forEach((a) => a.cancel());
          fly.style.transition = '';
        };
        const fx0 = from ? from.x - (x + w / 2) : 0, fy0 = from ? from.y - (L.handY + h / 2) : 0;
        fly.animate(from ? [
          { transform: `translate(${fx0}px, ${fy0}px) scale(0.3)` },
          { transform: `translate(${fx0 * 0.55}px, ${Math.min(fy0, 0) * 0.55 - h * 0.6}px) scale(0.95) rotate(${tilt}deg)`, offset: 0.45 },
          { transform: `translate(0px, -${Math.round(h * 0.08)}px) rotate(${-tilt / 3}deg)`, offset: 0.8 },
          { transform: 'none' },
        ] : [
          { transform: `translate(${tilt * 3}px, ${below}px) rotate(${tilt}deg)` },
          { transform: `translate(0px, -${Math.round(h * 0.1)}px) rotate(${-tilt / 3}deg)`, offset: 0.7 },
          { transform: 'none' },
        ], { duration: from ? dur * 1.25 : dur, easing: from ? 'cubic-bezier(.3, .6, .4, 1)' : 'cubic-bezier(.2, .8, .3, 1)', fill: 'both' }).finished.then(() => {
          if (real === fly) { settle(); return; }
          fly.remove();
          real.style.visibility = '';
          real.classList.remove('buff-flash'); void real.offsetWidth; real.classList.add('buff-flash');
        }).catch(() => { if (real === fly) settle(); else fly.remove(); }); // (cut short by the hand making room: it's still a card you got)
        setTimeout(() => sfx.deploy(), dur - 60);
      }, delay);
    };
    return {
      draw,
      /** effects cut short: anything not drawn yet goes straight to its place */
      finish: () => { if (coming.size) { coming.clear(); layout(220); } },
    };
  }

  /** End of Turn: the hand cards already shown slide to where they sit in the hand as it is now (making room) */
  private spreadHand(ms: number) {
    const n = this.me.hand.length;
    this.me.hand.forEach((u, i) => {
      const el = this.stage.querySelector(`.card[data-zone="hand"][data-id="${u.uid}"]`) as HTMLElement | null;
      if (!el) return;
      const x = handX(i, n);
      const ox = parseFloat(el.style.left);
      if (ox === x) return;
      el.style.left = `${x}px`;
      el.animate([{ translate: `${ox - x}px 0px` }, { translate: '0px 0px' }], { duration: Math.max(200, ms), easing: 'ease-out' });
    });
  }

  private floatText(x: number, y: number, text: string, kind: 'buff' | 'down' | 'gold' | 'card' | 'boon') {
    if (!text) return;
    const f = document.createElement('div');
    f.className = `float-num fx-float ${kind}`;
    f.textContent = text;
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    this.stage.appendChild(f);
    if (kind === 'boon') keepIn(f, x, L);
    setTimeout(() => f.remove(), kind === 'boon' ? 1700 : 1300);
  }

  /** a counter ticked up: pop it (and make your hero glow for hero counters) */
  private popCounter(key: string, text: string, stale: boolean, label = false) {
    const els: HTMLElement[] = [];
    if (key === 'hero') {
      const hero = this.stage.querySelector('.my-hero') as HTMLElement | null;
      if (hero) {
        hero.classList.remove('fx-glow'); void hero.offsetWidth; hero.classList.add('fx-glow');
        if (label) {
          // something else moved your hero's counter: say so over the hero too
          const c = this.centre(hero);
          const lab = document.createElement('div');
          lab.className = 'fx-label';
          lab.innerHTML = `<span class="fx-count">${esc(text)}</span>`;
          lab.style.left = `${c.x}px`;
          lab.style.top = `${c.y - c.h / 2 - 8}px`;
          this.stage.appendChild(lab);
          setTimeout(() => lab.remove(), this.fxHurry ? 400 : 1500);
        }
      }
      this.stage.querySelectorAll<HTMLElement>('.hero-count').forEach((e) => els.push(e));
      if (stale) {
        const short = text.split(' · ')[0].replace(/^.*? (?=\S+$)/, '');
        this.stage.querySelectorAll<HTMLElement>('.hero-count').forEach((e) => { if (short === 'Active') { e.previousElementSibling?.classList.contains('hero-lock') && e.previousElementSibling.remove(); e.remove(); } else e.textContent = short; });
      }
    } else if (key === 'quest') {
      this.stage.querySelectorAll<HTMLElement>('.quest-chip').forEach((e) => els.push(e));
    } else {
      const c = this.stage.querySelector(`.card[data-id="${key.slice(1)}"] .counter`) as HTMLElement | null;
      if (c) { if (stale) c.textContent = text; els.push(c); }
    }
    for (const e of els) { e.classList.remove('count-pop'); void e.offsetWidth; e.classList.add('count-pop'); }
  }

  /** The effect has been shown with the copies still there (preView): note where each of the three is on screen, then
   *  draw the game as it really is (the rest of your army closes up; the Golden card waits out of sight for its triple). */
  private endPreView(staged: TripleEvent[], where: Map<number, { x: number; y: number; gained?: boolean; view?: CardView }>) {
    if (!this.preView) return;
    for (const e of staged) for (const s of e.units ?? []) {
      const el = this.stage.querySelector(`.card[data-id="${s.unit.uid}"]:not(.ghost)`) as HTMLElement | null;
      const view = this.viewed(() => unitView(this.me, s.unit, s.zone, s.idx));
      if (el) where.set(s.unit.uid, { x: parseFloat(el.style.left), y: parseFloat(el.style.top), view });
      else where.delete(s.unit.uid);
    }
    this.preView = null;
    if (this.screen !== 'shop') { this.busy = false; return; }
    this.render();
    for (const e of staged) { const el = this.stage.querySelector(`.card[data-id="${e.goldenUid}"]`) as HTMLElement | null; if (el) el.style.visibility = 'hidden'; }
  }

  /** Play the triple ceremony for each triple (and Slime's change for each Slime), one after another. */
  async celebrate(events: TripleEvent[], where: Map<number, { x: number; y: number; gained?: boolean; view?: CardView }>) {
    this.busy = true;
    save(this.g!);
    try { await this.celebrateEach(events, where); } finally { this.busy = false; }
  }

  private async celebrateEach(events: TripleEvent[], where: Map<number, { x: number; y: number; gained?: boolean; view?: CardView }>) {
    for (const e of events) {
      const fallback = this.lastShopPos ?? { x: L.cx - L.cardW / 2, y: L.shopY };
      // a copy that wasn't on screen (gained straight into your hand) comes in from the shop row like a bought card
      const sources = e.uids.map((uid, i) => where.get(uid) ?? { x: fallback.x + (i - 1) * 30, y: fallback.y, gained: true });
      const golden = this.me.hand.find((u) => u.uid === e.goldenUid);
      const view = golden ? unitView(this.me, golden, 'hand', 0) : { cardId: e.cardId, golden: true, atk: def(e.cardId).atk * 2, hp: def(e.cardId).hp * 2, kw: [...def(e.cardId).keywords] };
      const handEl = this.stage.querySelector(`.card[data-id="${e.goldenUid}"]`) as HTMLElement | null;
      if (e.slime) { await playSlime(this.stage, L, { cardId: e.cardId, ...e.slime, kw: [...def(e.cardId).keywords] }, view, handEl, this.me.tier); continue; }
      await playTriple(this.stage, L, e.cardId, sources, view, handEl, this.me.tier);
    }
  }

  /** achievements waiting to be shown; popups appear one at a time so they never pile up over the screen */
  private achQueue: AchievementDef[] = [];
  private achShowing = false;

  achievementToast(a: AchievementDef) {
    this.achQueue.push(a);
    if (!this.achShowing && !this.overIn) this.nextAchievementToast(); // (they wait for the results to come in)
  }

  private nextAchievementToast() {
    const a = this.achQueue.shift();
    if (!a) { this.achShowing = false; return; }
    this.achShowing = true;
    sfx.achievement();
    const holder = document.getElementById('ach-toasts') ?? (() => {
      const d = document.createElement('div');
      d.id = 'ach-toasts';
      document.body.appendChild(d);
      return d;
    })();
    // keep the popup inside the game canvas: under the mute button on PC, over the top strip on phones
    const r = this.stage.getBoundingClientRect();
    const scale = r.width / L.W;
    holder.style.right = `${Math.max(8, window.innerWidth - r.right + 12 * scale)}px`;
    holder.style.top = `${r.top + (L.portrait ? 12 : L.mute.y + L.mute.size + 70) * scale}px`;
    holder.style.maxWidth = `${Math.max(200, r.width - (L.portrait ? 120 : 24) * scale)}px`;
    const t = document.createElement('div');
    t.className = 'ach-toast';
    t.innerHTML = `<div class="ach-icon">${PIX.trophy}</div><div><div class="at-label">Achievement unlocked${this.achQueue.length ? ` · ${this.achQueue.length} more` : ''}</div><div class="at-name">${esc(a.name)}</div></div>`;
    t.addEventListener('click', () => t.classList.add('out'));
    holder.appendChild(t);
    const life = this.achQueue.length ? 2200 : 3400;
    setTimeout(() => t.classList.add('out'), life);
    setTimeout(() => { t.remove(); this.nextAchievementToast(); }, life + 500);
  }

  result(r: { ok: boolean; reason?: string }, sound?: () => void, stat?: string) {
    if (r.ok) sound?.();
    if (r.ok && stat) bump(stat);
    if (!r.ok && r.reason) { unitSfx.fail(); this.toast(r.reason); }
  }

  /** Starting or loading a game: nothing of the one before may still play (the last battle's "Shop units: +3 Health" used to
   *  pop up on turn 1 of the next game) */
  private dropPlayback() {
    this.combat?.stop();
    this.combat = null;
    this.battle = null;
    this.pendingFx = [];
  }

  newGame(tutorial = false) {
    this.dropPlayback();
    onboardStart();
    this.toBattle = false;
    this.tut = null;
    this.seen = null;
    this.lbFrozen = null;
    this.lastRating = null;
    // (the tutorial: always the same game, no Anomaly)
    this.g = tutorial ? newGame(TUT_SEED, 'You', TUT_TRIBES, { rating: 900, anomalies: false })
      : newGame((Math.random() * 2 ** 31) | 0, 'You', undefined, { rating: getRating().rating, anomalies: anomaliesOn(), limits: matchLimits() });
    this.sel = null;
    this.targeting = null;
    this.seenBoards.clear();
    if (tutorial) return;
    this.screen = 'tribes';
    this.tribesAt = Date.now(); // (before the first draw: the reveal plays)
    this.commit();
    // sounds timed with the announcement animation
    const inN = this.g.tribes.length, outN = ALL_TRIBES.length - inN - (this.g.locked?.length ?? 0);
    this.onSeen(() => {
      this.tribesAt = Date.now();
      for (let i = 0; i < inN; i++) setTimeout(() => this.screen === 'tribes' && sfx.reveal(), 260 + i * 220);
      for (let i = 0; i < outN; i++) setTimeout(() => this.screen === 'tribes' && sfx.ban(), 1300 + i * 260);
      // a failsafe: once the reveal is over, every badge is shown for certain (a reveal that stalled partway, as one did in a
      // Common Ground game, left the last badge of each row invisible, still taking its space)
      setTimeout(() => { if (this.screen === 'tribes') this.stage.querySelector('.announce')?.classList.add('revealed'); }, 3200);
    });
  }

  /** a game saved before a keyword was retired (Bounty Hunter): drop keywords the game no longer has */
  private tidySave(g: GameState) {
    tidyPool(g);
    for (const pl of g.players) for (const u of [...pl.board, ...pl.hand, ...pl.shop]) {
      if (!u?.kw) continue;
      u.kw = u.kw.filter((k) => KW_ICON[k as keyof typeof KW_ICON]);
      if (u.mem) delete (u.mem as Record<string, unknown>).tmpBounty;
      // Reborn that Computer's Earthen Husk gave for good before 0.16.185 (it should have lasted only the battle)
      for (const e of u.ench ?? []) if (e.s === 'Earthen Husk' && e.k?.includes('reborn')) {
        e.k = e.k.filter((k) => k !== 'reborn');
        if (!def(u.cardId).keywords.includes('reborn') && !u.mem?.tmpReborn) u.kw = u.kw.filter((k) => k !== 'reborn');
      }
      // a Garland from before it lost Flurry (the old Assassin): keeps it only if something gave it (Tinker, a Gem)
      if (u.cardId === 'assassin' && u.kw.includes('windfury') && !u.mem?.tmpTwin && !(u.ench ?? []).some((e) => e.k?.includes('windfury'))) u.kw = u.kw.filter((k) => k !== 'windfury');
    }
  }

  /** Pick up a game handed over by a live page update (Claude artifact). */
  resume(g: GameState) {
    this.dropPlayback();
    this.toBattle = false;
    this.tut = null;
    this.tidySave(g);
    this.g = g;
    this.undoStack = [];
    this.undoAt = null;
    for (const pl of g.players) pl.fx = [];
    this.screen = g.phase === 'hero' ? 'hero' : g.phase === 'over' ? 'over' : 'shop';
    this.render();
  }

  continueGame() {
    const g = loadSave();
    if (!g) return this.newGame();
    this.dropPlayback();
    this.tidySave(g);
    this.g = g;
    this.lbFrozen = null;
    this.screen = g.phase === 'hero' ? 'hero' : g.phase === 'over' ? 'over' : 'shop';
    this.render();
  }

  /** Merge a card into the unit at board index `idx`: it slides into that card and disappears, then the unit grows */
  doMerge(handIdx: number, idx: number, from: { x: number; y: number }) {
    const p = this.me;
    const u = p.hand[handIdx];
    const t = p.board[idx];
    if (!u || !t) return;
    const src = this.stage.querySelector<HTMLElement>(`.card[data-zone="hand"][data-idx="${handIdx}"]`);
    const dst = this.stage.querySelector<HTMLElement>(`.card[data-zone="board"][data-idx="${idx}"]`);
    const finish = () => { this.result(play(this.g!, p, handIdx, idx, t.uid), sfx.deploy, 'played'); this.sel = null; this.commit(); };
    if (!src || !dst) return finish();
    const fly = src.cloneNode(true) as HTMLElement;
    fly.classList.add('ghost', 'merging');
    fly.classList.remove('selected', 'dragging');
    const release = this.hold();
    const w = src.offsetWidth, h = src.offsetHeight;
    fly.style.left = `${from.x - w / 2}px`;
    fly.style.top = `${from.y - h / 2}px`;
    fly.style.transform = '';
    this.stage.appendChild(fly);
    src.style.visibility = 'hidden';
    const tx = parseFloat(dst.style.left) + dst.offsetWidth / 2 - from.x;
    const ty = parseFloat(dst.style.top) + dst.offsetHeight / 2 - from.y;
    sfx.whoosh();
    const a = fly.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1, filter: 'brightness(1)' },
        { transform: `translate(${tx * 0.75}px, ${ty * 0.75}px) scale(.8)`, opacity: 1, filter: 'brightness(1.6)', offset: 0.7 },
        { transform: `translate(${tx}px, ${ty}px) scale(.35)`, opacity: 0, filter: 'brightness(2.2)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' },
    );
    dst.classList.add('merge-pulse');
    a.finished.catch(() => undefined).then(() => { fly.remove(); release(); finish(); });
  }

  /** can you pay for this Tavern card? (Haste is paid with Health: you need more than it costs) */
  canAfford(cardId: string) {
    const p = this.me;
    const d = def(cardId);
    return d.healthCost ? p.health > (d.cost ?? 0) : p.gold >= buyCost(p, cardId);
  }

  /** cast a Spell from hand: a targeted one waits for you to pick a unit (an arrow from the card in your hand) */
  doCast(handIdx: number, targetUid?: number) {
    const p = this.me;
    const u = p.hand[handIdx];
    if (!u) return;
    if (needsTarget(u.cardId) && targetUid === undefined) {
      if (!validTargets(p, u.cardId).length) return this.toast(p.board.length ? 'No unit can take that' : 'You have no units to cast that on');
      this.targeting = { kind: 'play', handIdx, pos: 0, spell: true };
      this.aimPt = null;
      this.sel = null;
      this.render();
      return;
    }
    const castId = u.cardId;
    this.result(play(this.g!, p, handIdx, 0, targetUid), () => unitSfx.cast(castId, targetUid !== undefined), 'cast');
    this.sel = null;
    this.commit();
  }

  doPlay(handIdx: number, pos: number) {
    const p = this.me;
    const u = p.hand[handIdx];
    if (!u) return;
    if (isSpell(u)) return this.doCast(handIdx);
    // Merge-o with a full army: it can only Merge, so go straight to choosing the Alcove unit
    const mergeOnly = u.cardId === 'merge_o' && p.board.length >= CONFIG.boardSize && p.board.some((b) => isTribe(b, 'alcove'));
    // (another Mergeable unit Merges when it's dragged into the gap on an Alcove unit's left)
    if (p.board.length >= CONFIG.boardSize && !mergeOnly) return this.toast(isMergeable(u.cardId) && p.board.some((b) => isTribe(b, 'alcove')) ? 'Your army is full: drag it next to an Alcove unit to Merge' : 'Your army is full');
    if (needsTarget(u.cardId) && validTargets(p, u.cardId).length) {
      this.targeting = { kind: 'play', handIdx, pos };
      this.aimPt = null;
      this.sel = null;
      this.render();
      return;
    }
    this.result(play(this.g!, p, handIdx, pos), sfx.deploy, 'played');
    this.sel = null;
    this.commit();
  }

  endTurn() {
    // once per turn: a second click (or key press) while the end of the turn plays out must not run it again
    if (!this.g || this.g.phase !== 'shop' || this.screen !== 'shop' || this.busy) return;
    const p = this.me;
    if (p.discovers.length) return this.toast('Choose a card first');
    if (p.trinketOffer) return this.render();
    this.sel = null;
    this.targeting = null;
    const g = this.g!;
    // the bots plan their turns in the background while you play yours: a quick turn may have to wait for them a moment
    if (botsBusy(g)) {
      this.busy = true;
      const note = window.setTimeout(() => this.toast('Rivals are finishing their turns...'), 400);
      void botsWait(BOT_WAIT).then(() => { clearTimeout(note); this.busy = false; if (this.g === g && this.screen === 'shop') this.runEndTurn(); });
      return;
    }
    this.runEndTurn();
  }

  private runEndTurn() {
    const g = this.g!;
    const p = this.me;
    const round = g.round;
    this.lbFrozen = this.leaderboardRaw();
    for (const t of this.stage.querySelectorAll('.toast')) t.remove(); // shop messages don't follow you into battle
    this.toBattle = true; // (a Discover won in this battle waits until the battle has been shown)
    // the battle is worked out in full before it's shown: hero counters (Clover's Hellcats) show what they were going in
    this.memBefore = JSON.parse(JSON.stringify(this.me.heroMem)) as typeof this.me.heroMem;
    const results = endTurn(g, applyBotTurns(g, botsTake(g)));
    save(g);
    botsAhead(g); // (they start on the next turn while the battle plays)
    if (!this.powerFiredHooked) {
      this.powerFiredHooked = true;
      // Broodmother summoned a Hellcat in the battle being shown: the next one is +1/+1 (counted on the before-copy)
      window.addEventListener('torrekin-power-fired', (e) => {
        const m = this.memBefore;
        if (!this.battle || !m || !String((e as CustomEvent).detail).startsWith('Broodmother')) return;
        m.brood = (m.brood ?? 0) + 1;
        const el = this.stage.querySelector('.hero-count');
        const fresh = this.heroCountHtml().match(/<div class="hero-count"[^>]*>([^<]*)<\/div>/);
        if (el && fresh) el.textContent = fresh[1].replace(/&amp;/g, '&');
      });
    }
    // end-of-turn effects play on the shop before the battle; the rest wait until you're back
    const all = p.fx?.splice(0) ?? [];
    const endFx = all.filter((e) => e.phase === 'end');
    this.pendingFx.push(...all.filter((e) => e.phase !== 'end'));
    if (endFx.length) {
      this.busy = true;
      void this.playFx(endFx, true).then(() => { this.busy = false; this.afterEndTurn(results, round); });
      return;
    }
    this.afterEndTurn(results, round);
  }

  private afterEndTurn(results: CombatResult[], round: number) {
    const g = this.g!;
    const p = this.me;
    const mine = results.find((r) => r.a === 0 || r.b === 0);
    if (!mine) {
      this.toBattle = false;
      this.lbFrozen = null;
      this.screen = g.phase === 'over' ? 'over' : 'shop';
      if (g.phase === 'over') this.gameEnded(g);
      return this.commit();
    }
    const meSide = mine.a === 0 ? 0 : 1;
    const oppId = meSide === 0 ? (mine.b === -1 ? mine.ghostOf! : mine.b) : mine.a;
    if (mine.frames[0]) this.seenBoards.set(oppId, mine.frames[0].sides[1 - meSide]);
    void recordBattle(g, mine, meSide, oppId, round); // (Match History: this battle, everyone's Health after it)
    const opp = g.players[oppId];
    // the battle plays right here on the shop screen: Health shown is from before this battle's damage
    const loserId = mine.winner === -1 ? -2 : mine.winner === 0 ? mine.b : mine.a;
    this.battle = { r: mine, meSide, oppId, ghost: mine.b === -1, round, before: (id) =>
      // (Another Chance already put them back to 20: what they really had going in is kept on the result)
      mine.rescuedFrom !== undefined && id === (mine.rescuedId ?? loserId) ? mine.rescuedFrom
      : g.players[id].health + (id === loserId ? mine.damage : 0) };
    this.sel = null;
    this.hover = null;
    this.busy = true;
    // the Tavern clears out (its units lift away, the Tavern's buttons fade), then the battle screen takes over
    const leaving = [...this.stage.querySelectorAll('.card[data-zone="shop"], .tavern-keeper, .tavern-bar, .tavern-btn, [data-act="upgrade"], [data-act="reroll"], [data-act="freeze"], #popover')] as HTMLElement[];
    const out = this.fxHurry ? 0 : 220;
    leaving.forEach((el, i) => el.animate([{ opacity: 1 }, { opacity: 0, translate: el.classList.contains('card') ? '0 -60px' : '0 0' }],
      { duration: out, delay: el.classList.contains('card') ? i * 25 : 0, easing: 'ease-in', fill: 'forwards' }));
    window.setTimeout(() => {
      this.busy = false;
      this.toBattle = false;
      this.screen = 'combat';
      this.noFade = true;
      this.render();
      this.startCombat(mine, meSide, round);
      void this.combat?.play();
    }, out + (leaving.length ? 60 : 0));
  }

  private startCombat(mine: CombatResult, meSide: 0 | 1, round: number) {
    const g = this.g!;
    const t = L.phone?.tavern;
    const kp = t ? t.kp : 116;
    const onShop = {
      myX: boardCardX,
      myY: L.boardY,
      enemyY: L.shopY + ((L.shopBig ? L.shopCardH : L.cardH) - L.cardH) / 2,
      myHero: { x: L.cx, y: L.heroY },
      enemyHero: { x: L.cx, y: L.tavernY + kp / 2 },
      handPos: (i: number, n: number) => ({ x: handX(i, n), y: L.handY }),
      handSize: { small: !L.shopBig, large: !!L.shopBig, w: L.handCardW, h: L.handCardH },
      controls: L.phone ? { x: L.endTurn.x, y: L.endTurn.y } : { x: L.endTurn.x, y: L.endTurn.y - 6 },
    };
    this.combat = new CombatPlayer(this.stage, g, mine, meSide, round, () => {
      this.combat = null;
      this.battle = null;
      this.lbFrozen = null; // back in the shop: now the list catches up with every battle of the round
      const last = mine.frames[mine.frames.length - 1];
      recordCombat({ won: mine.winner === meSide, lost: mine.winner === 1 - meSide, damage: mine.damage });
      if (g.phase === 'over') {
        // fades back in on the results screen
        void fadeOut(this.stage).then(() => this.showResults(g));
        return;
      }
      // cards that reached your hand during the battle were already shown there: they're not new in the shop (no
      // deal-in animation for them)
      // ...and their "gained" effects aren't replayed in the shop either (that made the card vanish, then fly in as if
      // drawn at the start of the turn)
      {
        const inBattle = new Set((last?.hand ?? []).map((h) => h.uid));
        this.pendingFx = this.pendingFx.filter((e) => {
          if (e.phase !== 'combat') return true;
          e.gains = e.gains.filter((uid) => !inBattle.has(uid));
          e.buffs = []; // (stats gained in the battle are just there)
          return e.gains.length + e.summons.length + e.buffs.length + e.counters.length + (e.discards?.length ?? 0) > 0 || e.gold !== 0 || e.goldNext !== 0 || !!e.float;
        });
      }
      if (this.seen) {
        // stats your units kept from the battle are simply there: no gain animation for them in the Shop
        for (const zone of ['board', 'hand'] as const) this.me[zone].forEach((u, i) => {
          const was = this.seen!.units.get(u.uid);
          if (was) { const v = unitView(this.me, u, zone, i); this.seen!.units.set(u.uid, { ...was, atk: v.atk, hp: v.hp }); }
        });
        const shown = new Map((last?.hand ?? []).map((h) => [h.uid, h]));
        this.me.hand.forEach((u, i) => {
          if (!shown.has(u.uid) || this.seen!.units.has(u.uid)) return;
          const v = unitView(this.me, u, 'hand', i);
          this.seen!.units.set(u.uid, { atk: v.atk, hp: v.hp, zone: 'hand' });
        });
      }
      // straight back to the shop: same screen, the Tavern's new units are dealt in
      this.screen = 'shop';
      this.noFade = true;
      this.commit();
    }, onShop);
  }

  // ---------------- input ----------------
  onClick(e: MouseEvent) {
    if (this.busy) return;
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    // Card Viewer: clicking a card opens it full screen
    const cvCell = this.viewer && e.button === 0 ? (e.target as HTMLElement).closest<HTMLElement>('.cv-cell') : null;
    if (cvCell) { this.cvFull(cvCell); return; }
    if (!el) {
      if (this.overIn && this.screen === 'over') { this.overDone(); return; } // (the results: all of it now)
      // clicking anywhere else closes the enlarged card
      const t = e.target as HTMLElement;
      if (this.sel && !t.closest('#popover, .card, .sheet')) { this.sel = null; this.render(); }
      return;
    }
    const act = el.dataset.act!;
    if ((el as HTMLButtonElement).disabled) return;
    const g = this.g;
    const p = g ? this.me : null;
    // while a Trinket / Discover choice is tucked away you can look around, but not act
    const LOCKED = ['upgrade', 'reroll', 'freeze', 'end-turn', 'buy', 'play', 'sell', 'left', 'right', 'hero-power', 'undo'];
    // during a battle (it plays on the shop screen) you can look at everything, but not act
    if (this.screen === 'combat' && [...LOCKED, 'discover', 'trinket', 'trinket-skip', 'no-target', 'cancel-target'].includes(act)) return;
    if (p && this.screen === 'shop' && (p.discovers.length || p.trinketOffer) && LOCKED.includes(act)) {
      this.toast(p.discovers.length ? 'Make your Discover choice first' : 'Choose a Trinket (or Skip) first');
      return;
    }
    // a soft click for every UI button (Options, Card Viewer, menus...); cards and the board make their own sounds
    if (el.tagName === 'BUTTON' || el.classList.contains('btn')) unitSfx.uiClick();
    // the results: what this match unlocked comes before whatever's next
    if (this.screen === 'over' && (act === 'new' || act === 'title') && this.showUnlocks(act)) return;
    switch (act) {
      case 'unlock-go': {
        const u = this.unlock;
        sfx.click();
        if (u) unlockShown(u.n);
        if (this.showUnlocks(u?.then ?? 'title')) break; // (more than one match's worth)
        this.unlock = null;
        this.screen = 'title';
        if (u?.then === 'new') { clearSave(); this.startNew(); } else this.render();
        break;
      }
      case 'clear-data': this.confirmOpt = 'clear'; this.render(); break;
      case 'unlock-all': this.confirmOpt = 'unlock'; this.render(); break;
      case 'confirm-no': this.confirmOpt = null; this.render(); break;
      case 'clear-yes': this.clearData(); break;
      case 'unlock-yes': unlockEverything(); this.confirmOpt = null; this.render(); this.toast('Everything is unlocked.'); break;
      case 'modal-hide': this.modalHidden = true; this.render(); break;
      case 'modal-show': this.modalHidden = false; this.render(); break;
      case 'new': {
        const s = loadSave();
        if (s && s.phase !== 'over') { this.confirmNew = true; this.render(); break; }
        unitSfx.menuGo(); clearSave(); this.startNew(); break;
      }
      case 'daily': {
        const s = loadSave();
        if (s && s.phase !== 'over') { this.pendingDaily = true; this.confirmNew = true; this.screen = 'title'; this.render(); break; }
        unitSfx.menuGo(); this.openDaily(); break;
      }
      case 'daily-go': {
        const s = loadSave();
        if (s && s.phase !== 'over') { this.pendingDaily = true; this.confirmNew = true; this.screen = 'title'; this.render(); break; }
        sfx.click(); clearSave(); this.startDaily(); break;
      }
      case 'daily-share': void this.shareDaily(); break;
      // (the same challenge again, from the results: its screen, then Start)
      case 'daily-again': { const d = this.g?.daily; this.dailyNext = d ? dailySetup(d.date) : dailySetup(); this.screen = 'daily'; this.render(); break; }
      case 'share-close': this.shareFallback = null; this.render(); break;
      case 'copied-close': this.shotCopied = false; this.render(); break;
      case 'share-shot': if (this.overIn) this.overDone(); void this.shareShot(); break;
      case 'shot-close': if (this.shotFallback) URL.revokeObjectURL(this.shotFallback); this.shotFallback = null; this.render(); break;
      case 'new-yes': this.confirmNew = false; clearSave(); if (this.pendingDaily) { this.pendingDaily = false; this.openDaily(); } else if (this.pendingTut) { this.pendingTut = false; this.startTutorial(); } else this.startNew(); break;
      case 'new-no': this.confirmNew = false; this.pendingTut = false; this.pendingDaily = false; this.render(); break;
      case 'tut-played': store.set('torrekin-tutorial', 'seen'); this.askTut = false; this.newGame(); break;
      case 'tut-start': this.startTutorial(); break;
      case 'tutorial': {
        this.options = false;
        const s = loadSave();
        if (s && s.phase !== 'over') { this.pendingTut = true; this.confirmNew = true; this.render(); break; }
        this.startTutorial(); break;
      }
      case 'tut-next': if (this.tut) { this.tut.step++; if (this.tut.step >= TUT_STEPS.length) this.tut = null; } sfx.click(); this.render(); break;
      case 'tut-skip': this.tut = null; sfx.click(); this.render(); break;
      case 'continue': unitSfx.menuGo(); this.continueGame(); break;
      case 'rules': this.screen = 'rules'; this.render(); break;
      case 'title': this.screen = 'title'; this.render(); break;
      case 'menu': this.options = false; this.screen = 'title'; this.render(); break;
      case 'options': unitSfx.panelOpen(); this.closeZoom(); this.options = true; this.render(); break;
      case 'close-options': unitSfx.panelClose(); this.options = false; this.logView = null; this.confirmOpt = null; this.render(); break;
      case 'controls': this.controls = true; this.rebinding = null; this.render(); break;
      case 'log': this.openLog(); break;
      case 'log-close': this.logView = null; this.render(); break;
      case 'log-turn': if (this.logView) { this.logView.at += Number(el.dataset.d); this.logView.copied = false; this.render(); const l = this.stage.querySelector('.lg-lines'); if (l) l.scrollTop = 0; } break;
      case 'log-copy': {
        const t = this.logView && this.logByTurn()[this.logView.at];
        if (t) void navigator.clipboard?.writeText(logText(t)).then(() => { if (this.logView) { this.logView.copied = true; this.render(); } }, () => this.toast('Could not copy here.'));
        break;
      }
      case 'controls-close': captureNext(null); this.controls = false; this.rebinding = null; this.render(); break;
      case 'binds-reset': captureNext(null); resetBinds(); this.rebinding = null; this.render(); break;
      case 'rebind': {
        const a = el.dataset.a as Action;
        this.rebinding = a;
        // the next key / mouse button / controller button is its new one (Esc cancels)
        captureNext((dev, v) => {
          if (!(dev === 'kb' && v === 'Escape')) setBind(dev, a, v);
          this.rebinding = null;
          this.render();
        });
        this.render();
        break;
      }
      case 'sfx-onoff': setAudioPrefs({ sfxOn: el.dataset.mode === 'on' }); if (el.dataset.mode === 'on') sfx.buy(); this.render(); break;
      case 'music-onoff': setAudioPrefs({ musicOn: el.dataset.mode === 'on' }); this.render(); break;
      case 'sfx-vol': setAudioPrefs({ sfxVol: audioPrefs().sfxVol + Number(el.dataset.d) }); sfx.buy(); this.render(); break;
      case 'music-vol': setAudioPrefs({ musicVol: audioPrefs().musicVol + Number(el.dataset.d) }); this.render(); break;
      case 'account': this.account = { msg: '' }; this.render(); (this.stage.querySelector('#acc-email') as HTMLInputElement | null)?.focus(); break;
      case 'acc-close': this.account = null; this.render(); break;
      case 'acc-signin': void this.accountAction('signin'); break;
      case 'acc-create': void this.accountAction('create'); break;
      case 'acc-forgot': void this.accountAction('forgot'); break;
      case 'sync-now': void syncNow(); break;
      case 'sign-out': void sync.signOut().then(() => { this.toast('Signed out. Your progress stays on this device.'); this.render(); }); break;
      case 'layout': setMode(el.dataset.mode as LayoutMode); break;
      case 'sound':
        if (el.dataset.mode === 'test') { if (isMuted()) setMuted(false); sfx.win(); }
        else setMuted(el.dataset.mode === 'off');
        this.render();
        setTimeout(() => { const h = document.querySelector('.sound-status'); if (h) h.textContent = `Sound engine: ${soundStatus()}`; }, 900);
        break;
      case 'debug': setDebug(el.dataset.mode === 'on'); this.render(); break;
      case 'cursor': setHandCursor(el.dataset.mode === 'hand'); this.render(); break;
      case 'backdrop': setSadBg(el.dataset.mode === 'sad'); this.render(); break;
      case 'anomalies': store.set('torrekin-anomalies', el.dataset.mode!); this.render(); break;
      case 'scenes': store.set('torrekin-scenes', el.dataset.mode!); this.render(); break;
      case 'quickcast': store.set('torrekin-quickcast', el.dataset.mode!); this.render(); break;
      case 'rating-adj': setRatingDebug(getRating().rating + Number(el.dataset.d)); this.render(); break;
      case 'art-style': setArtStyle(el.dataset.mode as ArtStyle); this.render(); break;
      case 'ui-style': store.set('torrekin-ui2', el.dataset.mode!); this.render(); break;
      case 'speed': store.set('torrekin-speed', el.dataset.v!); this.render(); break;
      case 'tribes': this.showTribes = !this.showTribes; this.render(); break;
      case 'to-hero':
        sfx.click();
        // an Anomaly: announced first (a white flash and a crack of lightning)
        if (this.screen === 'tribes' && this.g?.anomaly) { this.screen = 'anomaly'; this.anomalyFlashed = false; this.render(); sfx.lightning(); }
        else if (this.g?.players[0].heroOffer?.length === 1) { selectHero(this.g, this.g.players[0].heroOffer[0]); this.begin = canDeal(); this.screen = 'shop'; this.commit(); } // (a new player's first match: only Kerrick)
        else { this.screen = 'hero'; this.render(); }
        break;
      case 'cards': this.closeZoom(); this.options = false; this.viewer = { fromGame: this.screen === 'shop' && !!this.g, onlyMatch: this.screen === 'shop', tribe: '', tier: 0, ability: '', golden: false, q: '' }; this.render(); break;
      case 'cv-close': this.viewer = null; this.render(); break;
      case 'cv-tab': if (this.viewer) {
        this.viewer.tab = el.dataset.v as ViewerState['tab'];
        if (this.viewer.tribe === 'spell') this.viewer.tribe = '';
        if (this.viewer.tab === 'spells' && this.viewer.ability && this.viewer.ability !== 'Discover') this.viewer.ability = '';
        this.render();
      } break;
      case 'cv-kind': if (this.viewer) { this.viewer.kind = el.dataset.v!; this.render(); } break;
      case 'cv-tribe': if (this.viewer) { this.viewer.tribe = el.dataset.v!; if (this.viewer.tribe === 'spell' && this.viewer.ability !== 'Discover') this.viewer.ability = ''; this.render(); } break;
      case 'cv-tier': if (this.viewer) { this.viewer.tier = Number(el.dataset.v); this.render(); } break;
      case 'cv-ab': if (this.viewer) { this.viewer.ability = el.dataset.v!; this.render(); } break;
      case 'cv-golden': if (this.viewer) { this.viewer.golden = (el as HTMLInputElement).checked; this.render(); } break;
      case 'cv-match': if (this.viewer) { this.viewer.onlyMatch = (el as HTMLInputElement).checked; this.render(); } break;
      case 'achievements': this.openStats('achievements'); break;
      case 'stats': this.closeZoom(); this.openStats('stats'); break;
      case 'stats-tab': this.openStats(el.dataset.v as StatsTab); break;
      case 'stats-close': this.history = null; this.render(); break;
      case 'history': this.closeZoom(); this.openStats('history'); break;
      case 'rp-open': void getMatch(el.dataset.id!).then((rec) => { if (rec) { this.replayView = { rec, msg: '' }; this.render(); } }); break;
      case 'over-replay': { const rec = liveMatch(this.g); if (rec) { this.replayView = { rec, msg: '' }; this.render(); } break; }
      case 'rp-close': this.replayView = null; this.render(); break;
      case 'rp-delete': void deleteMatch(el.dataset.id!).then(() => this.openStats('history')); break;
      case 'rp-export': void this.exportReplay(el.dataset.id!); break;
      case 'rp-import': (this.stage.querySelector('#rp-file') as HTMLInputElement | null)?.click(); break;
      case 'rp-watch': if (this.replayView) this.watchReplay(this.replayView.rec, Number(el.dataset.i), el.dataset.all === '1'); break;
      case 'check-update': e.preventDefault(); checkForUpdates(true); break;
      case 'hero-pick': void this.pickHero(el); break;
      case 'hero-more': { // (phones) show this hero's explanations; tap again to hide them
        const card = el.closest('.herocard, .trinketcard, .disccard');
        const was = card?.classList.contains('info-open');
        for (const c of this.stage.querySelectorAll('.herocard.info-open, .trinketcard.info-open, .disccard.info-open')) c.classList.remove('info-open');
        if (!was) card?.classList.add('info-open');
        break;
      }
      case 'undo': this.undo(); break;
      case 'match-info': this.closeZoom(); this.matchInfo = true; this.options = false; this.render(); break;
      case 'match-close': if (e.target === el || el.tagName === 'BUTTON') { this.matchInfo = false; this.render(); } break;
      case 'upgrade': this.result(upgrade(g!, p!), sfx.upgrade, 'upgrades'); this.commit(); break;
      case 'reroll': this.result(reroll(g!, p!), sfx.refresh, 'rerolls'); this.sel = null; this.commit(); break;
      case 'freeze': toggleFreeze(p!); sfx.click(); if (p!.frozen) bump('freezes'); this.commit(); if (p!.frozen) this.freezeFx(); break;
      case 'end-turn': sfx.click(); this.endTurn(); break;
      // the Buy / Play / Sell buttons ignore taps in the first moments after a card is selected,
      // so the tap that opened the card (or a quick double-tap) can't land on them by accident
      case 'buy': if (this.sel && !this.justSelected()) { this.lastShopPos = { x: shopX(this.sel.idx, p!.shop.length), y: L.shopY }; this.result(buy(g!, p!, this.sel.idx), sfx.buy, 'bought'); /* (itempickup, for a unit or a Spell) */ this.sel = null; this.commit(); } break;
      case 'play': if (this.sel && !this.justSelected()) this.doPlay(this.sel.idx, p!.board.length); break;
      case 'sell': if (this.sel && !this.justSelected()) { this.result(sell(g!, p!, this.sel.idx), sfx.sell, 'sold'); this.sel = null; this.commit(); } break;
      case 'rel-prev': case 'rel-next': this.relTab += act === 'rel-next' ? 1 : -1; this.render(); break;
      case 'left': case 'right': if (this.sel) {
        const to = this.sel.idx + (act === 'left' ? -1 : 1);
        const r = move(p!, this.sel.idx, to);
        if (r.ok) this.sel = { zone: 'board', idx: to };
        this.result(r);
        this.commit();
      } break;
      case 'discover': { const d0 = p!.discovers[0]; const pickedSpell = !d0?.powers && isSpell(d0?.options[Number(el.dataset.idx)] ?? ''); chooseDiscover(g!, p!, Number(el.dataset.idx)); unitSfx.discover(); if (pickedSpell) unitSfx.spell(); } bump('discovers'); this.commit(); break;
      case 'trinket': if (!pickTrinket(g!, p!, el.dataset.id!)) this.toast('Not enough gold'); else { sfx.upgrade(); bump('trinkets'); } this.commit(); break;
      case 'trinket-skip': pickTrinket(g!, p!, null); this.commit(); break;
      case 'hero-info': this.sel = null; this.sheet = { kind: 'hero' }; sfx.click(); this.render(); break;
      case 'trinket-info': this.sel = null; this.sheet = { kind: 'trinket', id: el.dataset.id! }; sfx.click(); this.render(); break;
      case 'sheet-close': if (e.target === el || el.tagName === 'BUTTON') { this.sheet = null; this.render(); } break;
      case 'hero-power': {
        this.sheet = null;
        const h = el.dataset.id ? heroDef(el.dataset.id) : mainActive(p!);
        if (!h || h.passive) break;
        if (!canUseHeroPower(g!, p!, h.id)) {
          const st = this.powerStatus(h);
          this.toast(p!.usedPowers.includes(h.id) ? 'Already used this turn' : h.locked?.(g!, p!) ?? (p!.gold < powerCost(g!, p!, h) ? 'Not enough gold' : st.note || "Can't use that now"));
          this.render();
          break;
        }
        if (h.targetShop) {
          this.targeting = { kind: 'hero', id: h.id, shop: true };
          this.aimPt = null;
          this.render();
        } else if (h.target) {
          if (!p!.board.length) { this.toast('You need a unit in your army'); break; }
          this.targeting = { kind: 'hero', id: h.id };
          this.aimPt = null;
          this.render();
        } else if (h.id === 'oren_bark') {
          // D6 Potion: the die rolls across the screen; the Gold counter catches up when it lands
          const before = p!.gold, fx0 = p!.fx?.length ?? 0;
          if (!useHeroPower(g!, p!, undefined, h.id)) { this.commit(); break; }
          unitSfx.heroPower(h.id); bump('heroPowers');
          p!.fx?.splice(fx0); // (the die shows it instead of the usual hero-power effect)
          const roll = p!.heroMem.potionWait ?? p!.gold - before;
          this.commit();
          const gd = this.stage.querySelector('.gold-display') as HTMLElement | null;
          const num = gd ? [...gd.childNodes].find((x) => x.nodeType === 3) : undefined;
          if (num) num.textContent = String(before);
          const release = this.hold();
          void dieDone(rollDie(this.stage, roll, L.W, L.H, () => {
            const g2 = this.stage.querySelector('.gold-display') as HTMLElement | null;
            const t = g2 ? [...g2.childNodes].find((x) => x.nodeType === 3) : undefined;
            if (t) t.textContent = String(p!.gold);
            g2?.classList.remove('count-pop'); void g2?.offsetWidth; g2?.classList.add('count-pop');
          })).catch(() => {}).then(release);
        } else { if (useHeroPower(g!, p!, undefined, h.id)) { unitSfx.heroPower(h.id); bump('heroPowers'); } this.commit(); }
        break;
      }
      case 'no-target': if (this.targeting?.kind === 'play') {
        const t = this.targeting;
        this.targeting = null;
        this.result(play(g!, p!, t.handIdx, t.pos), sfx.deploy, 'played');
        this.commit();
      } break;
      case 'cancel-target': this.targeting = null; this.render(); break;
      case 'activate': {
        const i = Number(el.dataset.idx);
        const u = p!.board[i];
        if (!u) break;
        const why = activateBlocked(g!, p!, u);
        if (why) { this.toast(why); break; }
        this.sel = null;
        if (activation(u.cardId)!.target) { this.targeting = { kind: 'act', uid: u.uid }; sfx.click(); this.render(); this.drawArrow(); break; }
        this.result(activate(g!, p!, i), sfx.power, 'activated');
        this.commit();
        break;
      }
      case 'inspect': this.closeZoom(); this.inspect = Number(el.dataset.id); this.render(); break;
      case 'close-inspect': this.inspect = null; this.render(); break;
    }
  }

  /** a card the mouse has just moved onto: it zooms in after a short wait (see onHover) */
  private hoverWait = 0;
  private mouse = { x: 0, y: 0 };

  /** which card (if any) should zoom for the mouse at this screen point */
  private hoverTarget(cx: number, cy: number): { zone: Zone; idx: number } | null {
    const stack = document.elementsFromPoint(cx, cy) as HTMLElement[];
    const el = stack[0]?.closest('.card[data-zone]') as HTMLElement | null;
    if (!el || !['shop', 'hand', 'board'].includes(el.dataset.zone!)) return null;
    // a button under the card (e.g. Refresh, while new cards fly out of it): the mouse is there for the button
    if (stack.some((x) => !el.contains(x) && x.closest('button, .btn, [data-act]') && !x.closest('.card'))) return null;
    return { zone: el.dataset.zone as Zone, idx: Number(el.dataset.idx) };
  }

  /** the hovered card that has turned into its Golden version (after 5 seconds), and the timer for it */
  private goldKey = '';
  private goldTimer = 0;
  private hoverKey(h: { zone: Zone; idx: number } | null) {
    if (!h) return '';
    const list = h.zone === 'shop' ? this.me.shop : h.zone === 'hand' ? this.me.hand : this.me.board;
    const u = list[h.idx];
    return u ? `${h.zone}:${h.idx}:${u.cardId}` : '';
  }

  /** Achievements: what's still missing for "all heroes" / "all factions", while the mouse is on it (phones: a tap) */
  private achTip(at: HTMLElement | null) {
    const tile = at?.closest?.<HTMLElement>('.ach[data-left]') ?? null;
    const old = this.stage.querySelector<HTMLElement>('.ach-tip');
    if (old && tile && old.dataset.for === tile.dataset.left) return;
    old?.remove();
    if (!tile) return;
    const tip = document.createElement('div');
    tip.className = 'tip ach-tip';
    tip.dataset.for = tile.dataset.left;
    tip.innerHTML = `<b>Remaining</b><span>${tile.dataset.left!.split(', ').map((n, i, l) => `<i>${esc(n)}${i < l.length - 1 ? ',' : ''}</i>`).join(' ')}</span>`;
    this.stage.appendChild(tip);
    // above the tile if it fits, else below; always inside the screen
    const s = this.stage.getBoundingClientRect(), k = s.width / this.stage.offsetWidth, r = tile.getBoundingClientRect();
    const x = (r.left + r.width / 2 - s.left) / k - tip.offsetWidth / 2, top = (r.top - s.top) / k - tip.offsetHeight - 10;
    tip.style.left = `${Math.max(14, Math.min(L.W - tip.offsetWidth - 14, x))}px`;
    tip.style.top = `${top >= 10 ? top : Math.min(L.H - tip.offsetHeight - 10, (r.bottom - s.top) / k + 10)}px`;
  }

  onHover(e: MouseEvent) {
    // phones have no hover (a tap would fire it too), so previews there only come from selecting a card
    if (this.screen !== 'shop' || this.dragging || this.sel || L.portrait) { if (L.portrait && this.hover) { this.hover = null; this.updateDetail(); } return; }
    this.mouse = { x: e.clientX, y: e.clientY };
    const next = this.hoverTarget(e.clientX, e.clientY);
    if (JSON.stringify(next) === JSON.stringify(this.hover)) { clearTimeout(this.hoverWait); return; }
    clearTimeout(this.hoverWait);
    clearTimeout(this.goldTimer);
    this.goldKey = '';
    if (!next) { this.hover = null; this.updateDetail(); return; }
    // zoom in after a quarter of a second, if the mouse is still on that card (cards dealt out of the Refresh
    // button pass under it for a moment)
    this.hoverWait = window.setTimeout(() => {
      if (this.screen !== 'shop' || this.dragging || this.sel) return;
      const still = this.hoverTarget(this.mouse.x, this.mouse.y);
      if (JSON.stringify(still) !== JSON.stringify(next)) return;
      this.hover = next;
      this.goldKey = '';
      this.updateDetail();
      clearTimeout(this.goldTimer);
      const k = this.hoverKey(next);
      this.goldTimer = window.setTimeout(() => {
        if (this.sel || this.hoverKey(this.hover) !== k) return;
        this.goldKey = k;
        this.updateDetail();
      }, 5000);
    }, 250);
  }

  /** the enlarged card beside a hovered Card Viewer card (null: hide it) */
  /** Card Viewer: one card full screen on the moon backdrop, its keyword panels beside it (below it on a phone); a click
   *  anywhere (the card too) closes it */
  private cvFull(cell: HTMLElement) {
    this.cvZoom(null);
    this.stage.querySelector('.cv-full')?.remove();
    const id = cell.dataset.card!;
    const golden = cell.dataset.golden === '1';
    const d = def(id);
    const m = golden ? 2 : 1;
    const u = { cardId: id, golden, atk: d.atk * m, hp: d.hp * m, kw: [...d.keywords] };
    const CW = 236, CH = 300;
    const kws = keywordPanelsHtml(u);
    const s = L.portrait ? Math.min((L.W * 0.8) / CW, (L.H * (kws ? 0.5 : 0.7)) / CH) : (L.H * 0.78) / CH;
    const el = document.createElement('div');
    el.className = 'cv-full';
    el.innerHTML = `<div class="cvf-card" style="width:${CW * s}px;height:${CH * s}px">
      <div class="cvf-scale" style="transform:scale(${s})">${bigCardHtml(u, '', this.g ? this.me : undefined)}</div>
      ${kws ? `<div class="cvf-kw ${L.portrait ? 'below' : 'right'}">${kws}</div>` : ''}</div>`;
    const close = (ev: Event) => {
      ev.stopPropagation();
      el.remove();
      window.removeEventListener('keydown', esc);
    };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { el.remove(); window.removeEventListener('keydown', esc); } };
    el.addEventListener('click', close);
    window.addEventListener('keydown', esc);
    this.stage.appendChild(el);
  }

  private cvZoomCell: HTMLElement | null = null;
  private cvZoom(cell: HTMLElement | null) {
    if (cell === this.cvZoomCell) return;
    this.cvZoomCell = cell;
    this.stage.querySelector('.cv-zoom')?.remove();
    if (!cell || L.portrait) return;
    const id = cell.dataset.card!;
    const golden = cell.dataset.golden === '1';
    const d = def(id);
    const m = golden ? 2 : 1;
    const u = { cardId: id, golden, atk: d.atk * m, hp: d.hp * m, kw: [...d.keywords] };
    const r = cell.getBoundingClientRect();
    const sr = this.stage.getBoundingClientRect();
    const k = sr.width / L.W;
    const cx = (r.left - sr.left) / k, cy = (r.top - sr.top) / k, cw = r.width / k;
    const W = 236 * 1.78, H = 340 * 1.78;
    const right = cx + cw + 12 + W < L.W - 10;
    const x = right ? cx + cw + 12 : cx - W - 12;
    const y = Math.max(8, Math.min(L.H - H - 10, cy - 40));
    const kws = keywordPanelsHtml(u);
    const el = document.createElement('div');
    el.className = 'popover cv-zoom';
    el.style.cssText = `left:${x}px;top:${y}px;width:${W}px;z-index:200;pointer-events:none`;
    el.innerHTML = `<div class="pop-cardwrap"><div class="pop-card">${bigCardHtml(u, '', this.g ? this.me : undefined)}</div></div>${kws ? `<div class="pop-kw ${right ? 'right' : 'left'}">${kws}</div>` : ''}`;
    this.stage.appendChild(el);
  }

  toStage(e: PointerEvent) {
    const r = this.stage.getBoundingClientRect();
    const scale = r.width / L.W;
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }

  onDown(e: PointerEvent) {
    if (this.screen !== 'shop' || e.button > 0 || this.busy || this.viewer || this.achOpen || this.options) return;
    // a Hero Power that needs a target (Marn Torf, Doom Bauble...): press it and drag the arrow onto the target
    const hp = (e.target as HTMLElement).closest('[data-act="hero-power"]') as HTMLElement | null;
    if (hp && !this.targeting) {
      const h = hp.dataset.id ? heroDef(hp.dataset.id) : mainActive(this.me);
      if (h && !h.passive && (h.target || h.targetShop) && canUseHeroPower(this.g!, this.me, h.id) && (h.targetShop || this.me.board.length)) {
        const { x, y } = this.toStage(e);
        this.press = { zone: 'board', idx: -1, x, y, el: hp, pointerId: e.pointerId, hero: h.id };
      }
      return;
    }
    const el = (e.target as HTMLElement).closest('.card[data-zone]') as HTMLElement | null;
    if (!el) return;
    const zone = el.dataset.zone as Zone;
    if (!['shop', 'hand', 'board'].includes(zone) && !(zone === 'placing' && this.targeting)) return;
    const { x, y } = this.toStage(e);
    this.press = { zone, idx: Number(el.dataset.idx), x, y, el, pointerId: e.pointerId };
  }

  onMove(e: PointerEvent) {
    if (this.targeting && this.screen === 'shop') this.drawArrow(this.toStage(e));
    if (!this.press || e.pointerId !== this.press.pointerId) return;
    const pt = this.toStage(e);
    if (this.press.hero) {
      // dragged off the Hero Power button: start aiming it (the arrow follows; let go on a target to use it)
      if (!this.press.heroAimed && Math.hypot(pt.x - this.press.x, pt.y - this.press.y) >= 10) {
        const h = heroDef(this.press.hero)!;
        this.press.heroAimed = true;
        this.targeting = h.targetShop ? { kind: 'hero', id: h.id, shop: true } : { kind: 'hero', id: h.id };
        this.aimPt = pt;
        try { this.stage.setPointerCapture(this.press.pointerId); } catch { /* not supported */ }
        this.render();
        this.drawArrow(pt);
      }
      return;
    }
    if (!this.dragging) {
      if (Math.hypot(pt.x - this.press.x, pt.y - this.press.y) < 10) return;
      if (this.targeting || this.me.discovers.length || this.me.trinketOffer) return;
      if (this.press.zone === 'board' && this.me.board[this.press.idx]?.mem.locked) return;
      this.dragging = true;
      // the enlarged card would cover the army while you drag
      this.hover = null;
      this.updateDetail();
      this.ghost = this.press.el.cloneNode(true) as HTMLElement;
      this.ghost.classList.add('ghost');
      this.ghost.classList.remove('selected');
      this.stage.appendChild(this.ghost);
      this.press.el.classList.add('dragging');
      // a Tavern card goes to your hand: light up the hand's panel
      if (this.press.zone === 'shop') this.stage.classList.add('shop-drag');
      // keep getting this pointer's events even if it leaves the game's frame (itch.io shows the game in a frame)
      try { this.stage.setPointerCapture(this.press.pointerId); } catch { /* not supported */ }
    }
    this.lastPt = pt;
    const w = this.press.el.offsetWidth;
    const hgt = this.press.el.offsetHeight;
    this.ghost!.style.left = `${pt.x - w / 2}px`;
    this.ghost!.style.top = `${pt.y - hgt / 2}px`;
    this.updateMarker(pt);
  }

  /** the army unit whose card is under a stage point */
  private boardUnitAt(pt: { x: number; y: number }) {
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="board"]:not(.ghost)')) {
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
      if (pt.x >= x - 6 && pt.x <= x + el.offsetWidth + 6 && pt.y >= y - 6 && pt.y <= y + el.offsetHeight + 6) return this.me.board[Number(el.dataset.idx)];
    }
    return undefined;
  }

  /** the Shop unit whose card is under a stage point */
  private shopUnitAt(pt: { x: number; y: number }) {
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="shop"]:not(.ghost)')) {
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
      if (pt.x >= x - 6 && pt.x <= x + el.offsetWidth + 6 && pt.y >= y - 6 && pt.y <= y + el.offsetHeight + 6) return this.me.shop[Number(el.dataset.idx)];
    }
    return undefined;
  }

  /** The board slot under x (0-6). */
  slotAt(x: number) {
    const step = L.slotX(1) - L.slotX(0);
    return Math.max(0, Math.min(CONFIG.boardSize - 1, Math.floor((x - L.slotX(0) + (step - L.slotW) / 2) / step)));
  }

  /**
   * Where a dragged unit would land. Units always fill slots from the left, so dropping on an empty slot
   * lands in the first empty one; dropping on a unit puts the new one there and slides the rest right.
   * Returns the index it would take, or -1 if it can't go anywhere.
   */
  dropIndex(x: number): number {
    const p = this.me;
    if (this.mergeAt(x) >= 0) return -1; // (Merge-o over a Merge slot: it won't take a slot)
    const k = this.slotAt(x);
    if (this.press!.zone === 'board') return Math.min(k, p.board.length - 1);
    if (p.board.length >= CONFIG.boardSize) return -1;
    return Math.min(k, p.board.length);
  }

  /** dragging a card that can Merge (Merge-o) out of the hand? */
  private draggingMerge() {
    const u = this.press?.zone === 'hand' ? this.me.hand[this.press.idx] : undefined;
    return !!u && isMergeable(u.cardId);
  }

  /** the gap on the left of a unit (where a Merge card can be dropped into that unit) */
  private gapX(i: number) {
    const step = L.slotX(1) - L.slotX(0);
    return L.slotX(i) - (step - L.slotW) / 2;
  }

  /** The army index of the Alcove unit whose Merge slot (the gap on its left) is under x, or -1. */
  mergeAt(x: number): number {
    if (!this.draggingMerge()) return -1;
    let best = -1, bestD = 46;
    this.me.board.forEach((u, i) => {
      if (!isTribe(u, 'alcove')) return;
      const d = Math.abs(x - this.gapX(i));
      if (d < bestD) { best = i; bestD = d; }
    });
    return best;
  }

  /** Merge slots: a glowing bar in the gap left of each Alcove unit, shown while a Merge card is dragged */
  private showMergeGaps(on: number) {
    if (!this.draggingMerge()) return;
    if (!this.stage.querySelector('.merge-gap')) {
      this.me.board.forEach((u, i) => {
        if (!isTribe(u, 'alcove')) return;
        const d = document.createElement('div');
        d.className = 'merge-gap';
        d.dataset.i = String(i);
        d.style.left = `${this.gapX(i)}px`;
        d.style.top = `${L.slotTop + 12}px`;
        d.style.height = `${L.slotH - 24}px`;
        this.stage.appendChild(d);
      });
    }
    this.stage.querySelectorAll<HTMLElement>('.merge-gap').forEach((d) => d.classList.toggle('on', Number(d.dataset.i) === on));
  }

  /** While dragging over the army: light up the slot it will take and slide the other units to show the result. */
  updateMarker(pt: { x: number; y: number }) {
    const zone = this.press!.zone;
    if (zone === 'hand' && isSpell(this.me.hand[this.press!.idx])) {
      // a Spell takes no slot: light up the unit it would land on
      const u = this.me.hand[this.press!.idx];
      const on = needsTarget(u.cardId) ? this.boardUnitAt(pt) ?? this.shopUnitAt(pt) : undefined;
      const ok = on && validTargets(this.me, u.cardId).includes(on) ? on : undefined;
      for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="board"]:not(.ghost)')) el.classList.toggle('aimed', !!ok && this.me.board[Number(el.dataset.idx)] === ok);
      for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="shop"]:not(.ghost)')) el.classList.toggle('aimed', !!ok && this.me.shop[Number(el.dataset.idx)] === ok);
      return;
    }
    const over = pt.y > L.boardTop && pt.y < L.boardBottom && (zone === 'hand' || zone === 'board');
    const merge = over ? this.mergeAt(pt.x) : -1;
    this.showMergeGaps(merge);
    const target = over ? this.dropIndex(pt.x) : -1;
    // the units' new order (as board indexes) if dropped here
    const n = this.me.board.length;
    const order = Array.from({ length: n }, (_, i) => i);
    if (target >= 0) {
      if (zone === 'board') { order.splice(this.press!.idx, 1); order.splice(target, 0, this.press!.idx); }
      else order.splice(target, 0, -1);
    }
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="board"]:not(.ghost)')) {
      const i = Number(el.dataset.idx);
      const to = order.indexOf(i); // (the faded original of a dragged unit shows where it will land)
      el.classList.toggle('sliding', target >= 0 && to !== i);
      el.style.transform = target >= 0 && to !== i ? `translateX(${L.slotX(to) - L.slotX(i)}px)` : '';
    }
    this.stage.querySelectorAll('.slot-plate.drop-target').forEach((e) => e.classList.remove('drop-target'));
    if (target >= 0) this.stage.querySelector(`.slot-plate[data-slot="${target}"]`)?.classList.add('drop-target');
    this.stage.classList.toggle('board-full-drag', over && target < 0 && merge < 0);
  }

  cancelDrag() {
    this.stage.querySelectorAll('.merge-gap').forEach((e) => e.remove());
    this.ghost?.remove();
    this.ghost = null;
    for (const el of this.stage.querySelectorAll<HTMLElement>('.card[data-zone="board"]:not(.ghost)')) { el.style.transform = ''; el.classList.remove('sliding', 'aimed'); }
    this.stage.querySelectorAll('.slot-plate.drop-target').forEach((e) => e.classList.remove('drop-target'));
    this.stage.classList.remove('board-full-drag', 'shop-drag');
    this.press?.el.classList.remove('dragging');
    this.press = null;
    this.dragging = false;
  }

  /** shown on screen (and in the console) so a player can tell us what went wrong */
  private lastError = 0;
  reportError(err: unknown) {
    console.error('[torrekin]', err);
    if (Date.now() - this.lastError < 3000) return;
    this.lastError = Date.now();
    const msg = err instanceof Error ? err.message : String(err ?? 'unknown');
    this.toast(`Something went wrong: ${msg.slice(0, 120)}`);
  }

  private lastPt: { x: number; y: number } | null = null;

  /** finish a drag at a stage point (as if released there) */
  drop(pt: { x: number; y: number }) {
    const press = this.press!;
    this.finish(press, pt, true);
  }

  onUp(e: PointerEvent) {
    this.lastPointer = e.pointerType;
    const press = this.press;
    if (!press || e.pointerId !== press.pointerId) return;
    this.finish(press, this.toStage(e), this.dragging);
  }

  private finish(press: Press, pt: { x: number; y: number }, wasDrag: boolean) {
    this.lastPt = null;
    this.cancelDrag();
    const g = this.g!;
    const p = this.me;
    if (press.hero) {
      // let go after dragging a Hero Power's arrow: on a target it can take, use it; anywhere else, keep aiming
      // (tap a target, or cancel). A plain click on the button is handled as before.
      const t = this.targeting;
      if (!press.heroAimed || t?.kind !== 'hero') return;
      const el = this.targetAt(pt);
      if (!el) return;
      const idx = Number(el.dataset.idx);
      const u = el.dataset.zone === 'shop' ? p.shop[idx] : el.dataset.zone === 'board' ? p.board[idx] : undefined;
      if (!u || (t.shop ? el.dataset.zone !== 'shop' : el.dataset.zone !== 'board')) return;
      this.targeting = null;
      if (useHeroPower(g, p, u, t.id)) { unitSfx.heroPower(t.id); bump('heroPowers'); }
      this.commit();
      return;
    }
    if (press.aiming) {
      // let go while aiming a Spell: on a unit it can take, cast it; anywhere else, keep aiming (tap a unit, or cancel)
      const t = this.targeting;
      const u = this.boardUnitAt(pt) ?? this.shopUnitAt(pt);
      if (t?.kind === 'play' && u && validTargets(p, p.hand[t.handIdx]?.cardId ?? '').includes(u)) {
        this.targeting = null;
        { const pid = p.hand[t.handIdx]?.cardId ?? ''; this.result(play(g, p, t.handIdx, t.pos, u.uid), isSpell(pid) ? () => unitSfx.cast(pid, true) : sfx.deploy, 'played'); }
        this.commit();
      }
      return;
    }
    if (!wasDrag) {
      // a tap: targeting or selection
      // a Hero Power aimed at the Tavern (Doom Bauble)
      if (this.targeting?.kind === 'hero' && this.targeting.shop) {
        if (press.zone !== 'shop') return;
        const t = this.targeting;
        this.targeting = null;
        if (useHeroPower(g, p, p.shop[press.idx], t.id)) { unitSfx.heroPower(t.id); bump('heroPowers'); }
        this.commit();
        return;
      }
      // the card being played aims its Arrive at itself
      if (this.targeting?.kind === 'play' && press.zone === 'placing') {
        const t = this.targeting;
        const self = p.hand[t.handIdx];
        if (!self || !validTargets(p, self.cardId, self).includes(self)) return;
        this.targeting = null;
        this.result(play(g, p, t.handIdx, t.pos, self.uid), sfx.deploy, 'played');
        this.commit();
        return;
      }
      // a Spell that can choose a Shop unit (the Banners)
      if (this.targeting?.kind === 'play' && press.zone === 'shop') {
        const t = this.targeting, u = p.shop[press.idx], pid = p.hand[t.handIdx]?.cardId ?? '';
        if (!u || !validTargets(p, pid).includes(u)) return;
        this.targeting = null;
        this.result(play(g, p, t.handIdx, t.pos, u.uid), () => unitSfx.cast(pid, true), 'played');
        this.commit();
        return;
      }
      if (this.targeting && press.zone === 'board') {
        const u = p.board[press.idx];
        const t = this.targeting;
        if (t.kind === 'play') {
          if (!validTargets(p, p.hand[t.handIdx].cardId).includes(u)) return;
          this.targeting = null;
          { const pid = p.hand[t.handIdx]?.cardId ?? ''; this.result(play(g, p, t.handIdx, t.pos, u.uid), isSpell(pid) ? () => unitSfx.cast(pid, true) : sfx.deploy, 'played'); }
        } else if (t.kind === 'act') {
          const src = p.board.findIndex((b) => b.uid === t.uid);
          if (src < 0 || !activateTargets(p, p.board[src]).includes(u)) return;
          this.targeting = null;
          this.result(activate(g, p, src, u.uid), sfx.power, 'activated');
        } else {
          this.targeting = null;
          if (useHeroPower(g, p, u, t.id)) { unitSfx.heroPower(t.id); bump('heroPowers'); }
        }
        this.commit();
        return;
      }
      if (this.targeting) return;
      const same = this.sel && this.sel.zone === press.zone && this.sel.idx === press.idx;
      this.sel = same ? null : { zone: press.zone, idx: press.idx };
      this.selAt = performance.now();
      this.render();
      return;
    }
    // a drag
    if (press.zone === 'shop') {
      if (pt.y > L.shopDrop) { this.lastShopPos = { x: shopX(press.idx, p.shop.length), y: L.shopY }; this.result(buy(g, p, press.idx), sfx.buy, 'bought'); }
      else if (Math.hypot(pt.x - press.x, pt.y - press.y) > 80) this.toast('Drag it down onto your army to buy it (or tap it, then Buy)');
    } else if (press.zone === 'hand' && isSpell(p.hand[press.idx])) {
      // a Spell dropped anywhere above your hand is cast. One that needs a target: dropped right on a unit it can take, it's
      // cast on that unit (Quick Casting, in Options); otherwise it goes on to the aiming step (an arrow; tap the unit)
      if (pt.y < L.boardBottom) {
        const spell = p.hand[press.idx];
        const on = quickCastOn() && needsTarget(spell.cardId) ? this.boardUnitAt(pt) ?? this.shopUnitAt(pt) : undefined;
        if (on && validTargets(p, spell.cardId).includes(on)) { this.doCast(press.idx, on.uid); return; }
        this.doCast(press.idx);
        if (this.targeting) this.drawArrow(pt);
        return;
      }
    } else if (press.zone === 'hand') {
      if (pt.y > L.boardTop && pt.y < L.boardBottom) {
        this.press = press; // dropIndex reads the zone being dragged
        const merge = this.mergeAt(pt.x);
        const to = this.dropIndex(pt.x);
        const merging = this.draggingMerge();
        this.press = null;
        if (merge >= 0) { this.doMerge(press.idx, merge, pt); return; }
        // Merge-o dropped on a slot (not a Merge slot): it just joins the army
        if (merging) {
          if (to < 0) { this.toast('Your army is full'); this.render(); return; }
          this.result(play(g, p, press.idx, to), sfx.deploy, 'played');
          this.commit();
          return;
        }
        this.doPlay(press.idx, to < 0 ? p.board.length : to);
        return;
      }
    } else if (press.zone === 'board') {
      if (pt.y < L.shopDrop) this.result(sell(g, p, press.idx), sfx.sell, 'sold');
      else if (pt.y < L.boardBottom) {
        this.press = press;
        const to = this.dropIndex(pt.x);
        this.press = null;
        this.result(move(p, press.idx, to), sfx.click);
      }
    }
    this.sel = null;
    this.commit();
  }
}

/** a stat badge's colour follows its number: bright green when it differs from the card's base stat (red tint: hurt) */
function restat(el: Element | null | undefined) {
  if (!el) return;
  const base = Number((el as HTMLElement).dataset.base);
  if (Number.isNaN(base)) return;
  const v = statOf(el);
  const hp = el.classList.contains('hp');
  el.classList.toggle('buffed', hp ? v > base : v !== base);
  el.classList.toggle('hurt', hp && v < base);
}
