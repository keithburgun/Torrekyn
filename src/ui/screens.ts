/** Extra screens: tribe announcement, card viewer, achievements. */
import { PIX } from './pixicons';
import { ALL_TRIBES, CARDS, TRIBE_NAMES, def } from '../engine/core';
import { EFFECTS } from '../engine/effects';
import type { CardDef, GameState, Tribe } from '../engine/types';
import { ACHIEVEMENTS, allStats, isUnlocked, progress, remaining, unlockedCount } from './achievements';
import { getRating } from './rating';
import { historyBody, type MatchMeta } from './replays';
import { abilityTags, bigCardHtml, cardArt, esc, heroArt } from './view';
import { HEROES, TRINKETS, heroDef, heroHealth } from '../engine/heroes';
import { anomalyDef, anomalyList } from '../engine/anomalies';
import { ONBOARD_MATCHES, unlocksAt, type Unlock } from './onboarding';
import { dailyRuleName, dailyRuleText, type DailySetup } from '../engine/daily';

/** a sprite for each tribe on the announcement screen (no backdrop: the tribe's colour is on its name) */
const TRIBE_FACE = import.meta.glob('../assets/tribes/*.png', { eager: true, import: 'default' }) as Record<string, string>;
const tribeFace = (t: Tribe) => TRIBE_FACE[`../assets/tribes/${t}.png`] ?? '';
/** each face's size in its own art pixels (the source sprites come at different zooms), so every face is drawn at one pixel
 *  density: the CSS multiplies these by one stage size per art pixel (--fp) */
const FACE_ART: Record<string, [number, number]> = {
  neverending: [31, 24.75], azure: [31, 28], brambor: [25, 28], cloister: [24, 20], kindred: [16, 16],
  alcove: [10, 18], demons: [28, 27], dragons: [33, 20], monsters: [29, 24], neutral: [16, 16],
};
const faceSize = (t: Tribe) => { const [w, h] = FACE_ART[t] ?? [24, 24]; return `--fw:${w};--fh:${h}`; };

export function tribesAnnounceHtml(g: GameState, revealed = false) {
  const banned = ALL_TRIBES.filter((t) => !g.tribes.includes(t) && !g.locked?.includes(t));
  const badge = (t: Tribe, i: number, on: boolean) => `
    <div class="tribe-badge ${on ? 'in' : 'out'} t-${t}" style="animation-delay:${on ? 200 + i * 220 : 1000 + i * 260}ms">
      <div class="tb-face" style="background-image:url('${tribeFace(t)}');${faceSize(t)}"></div>
      <div class="tb-name">${esc(TRIBE_NAMES[t])}</div>
    </div>`;
  return `<div class="announce${revealed ? ' revealed' : ''}">
    <h2 class="an-title">This Match</h2>
    <div class="an-label in">~ In play ~</div>
    <div class="an-row">${g.tribes.map((t, i) => badge(t, i, true)).join('')}</div>
    ${banned.length ? `<div class="an-label out">~ Banned ~</div>
    <div class="an-row small${banned.length > 5 ? ' many' : ''}">${banned.map((t, i) => badge(t, i, false)).join('')}</div>` : ''}
    <button class="btn big primary an-go" data-act="to-hero">${g.players[0].heroOffer?.length === 1 ? 'Begin' : 'Choose Your Hero'}</button>
  </div>`;
}

/** this game's Anomaly, announced after the factions: a white flash, "Anomaly!", what it does */
/** `flash`: the lightning flash plays only when the screen first appears (a later redraw mustn't flash again) */
export function anomalyAnnounceHtml(g: GameState, flash = true) {
  const a = anomalyDef(g.anomaly);
  return `<div class="announce anomaly-announce${flash ? '' : ' settled'}">
    ${flash ? '<div class="an-flash"></div>' : ''}
    <h2 class="an-title anomaly-title">Anomaly!</h2>
    <div class="anomaly-name">${esc(a?.name ?? '')}</div>
    <div class="anomaly-text">${esc(a?.text ?? '')}</div>
    <button class="btn big primary an-go" data-act="to-hero">Choose Your Hero</button>
  </div>`;
}

// ---------------- new-player unlocks (onboarding.ts) ----------------
const FACTION_BLURB: Partial<Record<Tribe, string>> = {
  dragons: 'Collect Crystal Eggs and play them on your Dragons to make them huge.',
  monsters: 'Swarms of Beetles, Deathrattles, and units that get stronger when they are hurt.',
  alcove: 'Robots that Merge into each other and power up at the Start of Combat.',
  demons: 'Earn and spend lots of Gold, then turn it into stats.',
};
const unlockName = (u: Unlock): string => u.kind === 'faction' ? TRIBE_NAMES[u.tribe] : u.kind === 'lesser' ? 'Lesser Trinkets' : u.kind === 'greater' ? 'Greater Trinkets'
  : u.kind === 'daily' ? 'Daily Challenge' : u.kind === 'anomalies' ? 'Anomalies' : u.kind === 'choices' ? (u.n === 2 ? 'Choose Your Hero' : `${u.n} Hero Choices`) : u.kind === 'heroes' && u.ids.length === 1 ? 'A new hero' : 'New heroes';
const unlockText = (u: Unlock): string => u.kind === 'faction' ? FACTION_BLURB[u.tribe] ?? '' : u.kind === 'lesser' ? 'On Turn 6, choose a Trinket: a bonus that lasts the rest of the match.'
  : u.kind === 'greater' ? 'On Turn 9, choose a second, stronger Trinket.' : u.kind === 'daily' ? 'A new match every day, with a set hero and a special rule. Finish 1st to win it.'
  : u.kind === 'anomalies' ? 'A special rule that changes the whole match. Turn them on in Options to get one every match.'
  : u.kind === 'choices' ? (u.n === 2 ? 'Each hero has their own Hero Power. Before each match, pick 1 of 2.' : `Before each match, you now pick 1 of ${u.n}.`) : '';
const unlockArt = (u: Unlock): string => u.kind === 'faction' ? `<div class="tribe-badge t-${u.tribe}"><div class="tb-face" style="background-image:url('${tribeFace(u.tribe)}');${faceSize(u.tribe)}"></div></div>`
  : u.kind === 'lesser' ? '<div class="trinket-orb un-orb"></div>' : u.kind === 'greater' ? '<div class="trinket-orb greater un-orb"></div>'
  : `<div class="un-ico">${u.kind === 'daily' ? PIX.trophy : u.kind === 'anomalies' ? PIX.bolt : PIX.star}</div>`;

/** after a match: what finishing it unlocked, how far along you are, and what's next */
export function unlockHtml(n: number, still = false) {
  const us = unlocksAt(n);
  const main = us.filter((u) => u.kind !== 'heroes');
  const ids = us.flatMap((u) => (u.kind === 'heroes' ? u.ids : []));
  // (the heroes that come along are only mentioned when they're all there is)
  const later = unlocksAt(n + 1), big = later.filter((u) => u.kind !== 'heroes');
  const next = (big.length ? big : later).map((u) => (u.kind === 'faction' ? `the ${TRIBE_NAMES[u.tribe]} faction` : u.kind === 'heroes' ? 'new heroes' : u.kind === 'daily' ? 'the Daily Challenge' : u.kind === 'choices' ? `${u.n} hero choices` : unlockName(u)));
  const full = ids.length <= 2; // (the first match unlocks many: names only)
  const hero = (id: string) => { const h = heroDef(id)!; return `<div class="un-hero"${full ? '' : ` title="${esc(`${h.power}: ${h.text}`)}"`}><div class="hero-portrait" style="background-image:url('${heroArt(id)}')"></div>
    <div class="un-ht"><div class="un-hn">${esc(h.name)}</div>${full ? `<div class="un-hp">${esc(h.power)}</div><div class="un-hx">${esc(h.text)}</div>` : ''}</div></div>`; };
  return `<div class="announce unlock-screen${still ? ' settled' : ''}">
    <h2 class="an-title">Unlocked!</h2>
    ${main.length ? `<div class="un-main n${main.length}">${main.map((u) => `<section class="un-item k-${u.kind}">${unlockArt(u)}<div class="un-tx">${u.kind === 'faction' ? '<div class="un-kind">New faction</div>' : ''}<div class="un-name">${esc(unlockName(u))}</div><div class="un-text">${esc(unlockText(u))}</div></div></section>`).join('')}</div>` : ''}
    ${ids.length ? `<div class="un-label">${ids.length === 1 ? 'New hero' : full ? 'New heroes' : 'Your first heroes'}</div><div class="un-heroes${full ? '' : ' many'}">${ids.map(hero).join('')}</div>` : ''}
    <div class="un-track">${Array.from({ length: ONBOARD_MATCHES }, (_, i) => `<i class="${i + 1 < n ? 'on' : i + 1 === n ? 'on now' : ''}"></i>`).join('')}</div>
    <div class="un-next">${next.length ? `Your next match unlocks ${esc(next.join(' and '))}.` : 'You have unlocked everything. Have fun!'}</div>
    <button class="btn big primary an-go" data-act="unlock-go">Continue</button>
  </div>`;
}

/** today's Daily Challenge, before you start it: the Rule, the hero you must play and the factions in the game */
export function dailyAnnounceHtml(d: DailySetup, won: boolean, tries: number) {
  const h = heroDef(d.hero)!;
  const when = new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const badge = (t: Tribe) => `<div class="tribe-badge in t-${t}"><div class="tb-face" style="background-image:url('${tribeFace(t)}');${faceSize(t)}"></div><div class="tb-name">${esc(TRIBE_NAMES[t])}</div></div>`;
  // stacked panels: Hero, Factions, then the day's special Rule; the fine print last, under the buttons
  const meta = `${esc(when)} <span class="dc-dot">·</span> Rivals rated ${d.rating}${won ? ' <span class="dc-dot">·</span> <span class="dc-won">Won!</span>' : tries ? ` <span class="dc-dot">·</span> ${tries} ${tries === 1 ? 'try' : 'tries'}` : ''}`;
  const hp = d.rule === 'tiny_health' ? Math.ceil(heroHealth(h.id) / 2) : heroHealth(h.id);
  return `<div class="announce daily-announce dcv">
    <header class="dc-head"><h2 class="an-title">Daily Challenge</h2><div class="dc-meta">${meta}</div></header>
    <section class="dc-panel dc-p-hero"><div class="dc-label">Your Hero</div><div class="dc-hrow">
      <div class="hero-portrait" style="background-image:url('${heroArt(h.id)}')"><div class="hp">${hp}</div></div>
      <div class="dc-htx"><div class="dc-hn">${esc(h.name)}</div><div class="dc-pn">${esc(h.power)}</div><div class="dc-pw">${esc(h.text)}</div></div>
    </div></section>
    <section class="dc-panel dc-p-facs"><div class="dc-label">Factions</div><div class="dc-facs n${d.tribes.length}">${d.tribes.map(badge).join('')}</div></section>
    <section class="dc-panel dc-p-rule"><div class="dc-label">Special Rule</div><div class="dc-rn">${esc(dailyRuleName(d))}</div><div class="dc-rt">${esc(dailyRuleText(d))}</div></section>
    <div class="dc-actions"><button class="btn big primary" data-act="daily-go">Start</button><button class="btn big" data-act="title">Back</button></div>
    <div class="dc-fine">Finish 1st to win${d.rule === 'turns' ? ` (the most Health after Turn ${d.turns})` : ''} · No Anomalies · Unrated: try as often as you like</div>
  </div>`;
}

// ---------------- card viewer ----------------
export interface ViewerState {
  /** what's shown: units, Spells, heroes, or trinkets ('cards': an older name for units) */
  tab?: 'units' | 'spells' | 'cards' | 'heroes' | 'trinkets' | 'anomalies';
  /** trinkets: '' = all, 'lesser' or 'greater' */
  kind?: string;
  fromGame: boolean;
  onlyMatch: boolean;
  tribe: string; // '' = all
  tier: number; // 0 = all
  ability: string; // '' = all
  golden: boolean;
  q: string;
}

const ABILITIES: [string, (c: CardDef) => boolean][] = [
  // (a card that has the ability, or whose text is about it: Amp Cabinet "Your Deathrattles trigger twice", Sarinee)
  ['Arrive', (c) => !!EFFECTS[c.id]?.battlecry || /\barrives?\b/i.test(c.text)],
  ['Deathrattle', (c) => !!EFFECTS[c.id]?.deathrattle || /deathrattle/i.test(c.text)],
  ['Rally', (c) => !!EFFECTS[c.id]?.rally || /\brall(y|ies)\b/i.test(c.text)],
  ['Activate', (c) => !!EFFECTS[c.id]?.activate || /\bactivat/i.test(c.text)],
  ['Avenge', (c) => !!EFFECTS[c.id]?.avenge || /\bavenge/i.test(c.text)],
  ['Start of Combat', (c) => !!EFFECTS[c.id]?.soc || /start of combat/i.test(c.text)],
  ['End of Turn', (c) => !!EFFECTS[c.id]?.endTurn || /end of turn/i.test(c.text)],
  ['Mission', (c) => /\bmissions?\b/i.test(c.text)],
  ['Sell', (c) => !!EFFECTS[c.id]?.onSell || /\bsell/i.test(c.text)],
  ['Discover', (c) => /discover/i.test(c.text)],
  ['Taunt', (c) => c.keywords.includes('taunt') || /taunt/i.test(c.text)],
  ['Bubble', (c) => c.keywords.includes('divineShield') || /bubble/i.test(c.text)],
  ['Reborn', (c) => c.keywords.includes('reborn') || /reborn/i.test(c.text)],
  ['Doomstrike', (c) => c.keywords.includes('venomous') || /doomstrike/i.test(c.text)],
  ['Flurry', (c) => c.keywords.includes('windfury') || /flurry/i.test(c.text)],
  ['Resilient', (c) => c.keywords.includes('resilient') || /resilient/i.test(c.text)],
  ['Mergeable', (c) => /mergeable/i.test(c.text)],
  // anything to do with Refreshing the Shop (and Soda Truck, whose Soda gives free Refreshes)
  ['Refresh', (c) => /refresh/i.test(c.text) || /\bsoda\b/i.test(c.text)],
  // an ability with no trigger word (Has..., Whenever..., After you..., When this...)
  ['Passive', (c) => abilityTags(c.id).includes('Passive')],
  ['Token', (c) => !!c.token],
];

/** the ability filters that can match a Spell (Gems use the Arrive hook for their effect, but Spells have
 *  no Arrive, Deathrattle, keywords or the like): every other one shows units only */
const SPELL_ABILITIES = new Set(['Discover', 'Refresh']);
/** the tab, with older saved names mapped: 'cards' (and the old Spells faction filter) */
export const viewerTab = (v: ViewerState) => (v.tab === 'cards' || !v.tab ? (v.tribe === 'spell' ? 'spells' : 'units') : v.tab);
const abilitiesFor = (v: ViewerState) => (viewerTab(v) === 'spells' ? ABILITIES.filter(([n]) => SPELL_ABILITIES.has(n)) : ABILITIES);

export function filteredCards(v: ViewerState, g: GameState | null): CardDef[] {
  const q = v.q.trim().toLowerCase();
  const ab = abilitiesFor(v).find(([n]) => n === v.ability)?.[1];
  const spells = viewerTab(v) === 'spells';
  const tribe = spells || v.tribe === 'spell' ? '' : v.tribe;
  return CARDS.filter((c) => {
    if (c.hidden) return false;
    if (!!c.spell !== spells) return false; // the Units tab has no Spells, the Spells tab only Spells
    if (v.onlyMatch && g && c.tribe !== 'neutral' && !g.tribes.includes(c.tribe)) return false;
    if (tribe && c.tribe !== tribe) return false;
    if (v.tier && c.tier !== v.tier) return false;
    if (ab && !ab(c)) return false;
    if (ab && c.spell && !SPELL_ABILITIES.has(v.ability)) return false;
    if (!v.ability && c.token && c.id !== 'crystal_egg' && !q) return false; // tokens only when asked for (Crystal Egg is always among the Spells)
    if (q && !`${c.name} ${c.text} ${c.goldenText} ${TRIBE_NAMES[c.tribe]} ${abilityTags(c.id).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => a.tier - b.tier || a.tribe.localeCompare(b.tribe) || a.name.localeCompare(b.name));
}

const tribeNote = (t?: Tribe) => (t ? `<div class="cv-needs"><span class="tdot t-${t}"></span>Only with ${esc(TRIBE_NAMES[t])}</div>` : '');
const matches = (q: string, ...parts: string[]) => !q || parts.join(' ').toLowerCase().includes(q);

export function viewerHeroes(v: ViewerState, g: GameState | null) {
  const q = v.q.trim().toLowerCase();
  return HEROES.filter((h) => (!v.onlyMatch || !g || !h.needsTribe || g.tribes.includes(h.needsTribe)) && matches(q, h.name, h.title, h.power, h.text));
}
export function viewerTrinkets(v: ViewerState, g: GameState | null) {
  const q = v.q.trim().toLowerCase();
  return TRINKETS.filter((t) => (!v.onlyMatch || !g || !t.needsTribe || g.tribes.includes(t.needsTribe))
    && (!v.kind || (v.kind === 'greater') === !!t.greater) && matches(q, t.name, t.text)).sort((a, b) => Number(!!a.greater) - Number(!!b.greater) || a.cost - b.cost || a.name.localeCompare(b.name));
}

/** Anomalies (not cards: a list of the rules, this game's first) */
export function viewerAnomalies(v: ViewerState, g: GameState | null) {
  const q = v.q.trim().toLowerCase();
  return anomalyList().filter((a) => matches(q, a.name, a.text)).sort((a, b) => Number(b.id === g?.anomaly) - Number(a.id === g?.anomaly));
}

/** what the viewer's grid shows right now, and how many */
export function viewerGridHtml(v: ViewerState, g: GameState | null): string {
  if (v.tab === 'heroes') {
    const list = viewerHeroes(v, g);
    return list.length ? list.map((h) => `<div class="herocard cv-hero">
      <div class="hero-portrait" style="background-image:url('${heroArt(h.id)}')"><div class="hp">${heroHealth(h.id)}</div></div>
      <div class="hgroup"><div class="hn">${esc(h.name)}</div>
      <div class="pc htitle">${esc(h.title)}</div></div>
      <div class="pgroup"><div class="pw">${esc(h.power)} <span class="pc">(${h.passive ? 'Passive' : h.costFn ? 'cost varies' : `${h.cost}g`})</span></div>
      <div class="pt">${esc(h.text)}</div></div>${tribeNote(h.needsTribe)}
    </div>`).join('') : '<div class="hint" style="padding:40px">No heroes match.</div>';
  }
  if (v.tab === 'anomalies') {
    const list = viewerAnomalies(v, g);
    return list.length ? list.map((a) => `<div class="anomaly-row ${a.id === g?.anomaly ? 'now' : ''}"><b>${esc(a.name)}</b>${a.id === g?.anomaly ? ' <i>(this game)</i>' : ''}<span>${esc(a.text)}</span></div>`).join('') : '<div class="hint" style="padding:40px">No anomalies match.</div>';
  }
  if (v.tab === 'trinkets') {
    const list = viewerTrinkets(v, g);
    return list.length ? list.map((t) => `<div class="trinketcard cv-trinket ${t.greater ? 'greater' : ''}">
      <div class="gem"></div><div class="tk-kind">${t.greater ? 'Greater' : 'Lesser'}</div><div class="tn">${esc(t.name)}</div><div class="tt">${esc(t.text)}</div>${tribeNote(t.needsTribe)}
      <div class="pc">${t.cost ? `${t.cost} <span class="coin"></span>` : 'Free'}</div></div>`).join('') : '<div class="hint" style="padding:40px">No trinkets match.</div>';
  }
  return cardGridHtml(v, g);
}
export function viewerCount(v: ViewerState, g: GameState | null): string {
  if (v.tab === 'heroes') { const n = viewerHeroes(v, g).length; return `${n} hero${n === 1 ? '' : 'es'}`; }
  if (v.tab === 'trinkets') { const n = viewerTrinkets(v, g).length; return `${n} trinket${n === 1 ? '' : 's'}`; }
  if (v.tab === 'anomalies') { const n = viewerAnomalies(v, g).length; return `${n} anomal${n === 1 ? 'y' : 'ies'}`; }
  const n = filteredCards(v, g).length;
  return viewerTab(v) === 'spells' ? `${n} spell${n === 1 ? '' : 's'}` : `${n} unit${n === 1 ? '' : 's'}`;
}

export function cardGridHtml(v: ViewerState, g: GameState | null) {
  const list = filteredCards(v, g);
  if (!list.length) return '<div class="hint" style="padding:40px">No cards match these filters.</div>';
  return list.map((c) => {
    const m = v.golden && !c.spell ? 2 : 1;
    return `<div class="cv-cell" data-card="${c.id}" data-golden="${v.golden && !c.spell ? 1 : 0}">${bigCardHtml({ cardId: c.id, golden: v.golden && !c.spell, atk: c.atk * m, hp: c.hp * m, kw: [...c.keywords] })}</div>`;
  }).join('');
}

/** a faction's one-word name for the filter chips: Neverending, Azure, ... (Business Demons: Demons) */
const shortTribe = (t: Tribe) => t === 'demons' ? 'Demons' : TRIBE_NAMES[t].split(' ')[0];

export function cardViewerHtml(v: ViewerState, g: GameState | null) {
  // opened from the title screen: no current game, so nothing is crossed out or limited to a match (a finished or
  // abandoned game may still be in memory)
  if (!v.fromGame) g = null;
  const chip = (act: string, val: string, label: string, on: boolean, cls = '') => `<button class="chip ${on ? 'on' : ''} ${cls}" data-act="${act}" data-v="${val}">${label}</button>`;
  const tribes = [...ALL_TRIBES] as Tribe[]; // (Neutral isn't a faction)
  const tab = viewerTab(v);
  const cards = tab === 'units' || tab === 'spells';
  const factions = tab === 'units' ? `
    <div class="cv-filters">
      ${chip('cv-tribe', '', 'All factions', !v.tribe || v.tribe === 'spell')}${tribes.map((t) => chip('cv-tribe', t, `<span class="tdot t-${t}"></span>${esc(shortTribe(t))}`, v.tribe === t, g && t !== 'neutral' && !g.tribes.includes(t) ? 'banned' : '')).join('')}${chip('cv-tribe', 'neutral', '<span class="tdot t-neutral"></span>Neutral', v.tribe === 'neutral')}
    </div>` : '';
  const filters = cards ? `${factions}
    <div class="cv-filters">
      ${chip('cv-tier', '0', 'All tiers', !v.tier)}${[1, 2, 3, 4, 5, 6, 7].map((t) => chip('cv-tier', String(t), `Tier ${t}`, v.tier === t)).join('')}
      <span class="cv-sep"></span>
      ${chip('cv-ab', '', 'Any ability', !v.ability)}${abilitiesFor(v).map(([n]) => chip('cv-ab', n, n, v.ability === n)).join('')}
    </div>` : tab === 'trinkets' ? `
    <div class="cv-filters">${chip('cv-kind', '', 'All trinkets', !v.kind)}${chip('cv-kind', 'lesser', 'Lesser (turn 6)', v.kind === 'lesser')}${chip('cv-kind', 'greater', 'Greater (turn 9)', v.kind === 'greater')}</div>` : '';
  return `<div class="modal" style="z-index:85"><div class="panel cv" data-tab="${tab}">
    <div class="cv-head">
      <div class="cv-titleblock"><h2>Card Viewer</h2>
        <div class="cv-tabs">${chip('cv-tab', 'units', 'Units', tab === 'units')}${chip('cv-tab', 'spells', 'Spells', tab === 'spells')}${chip('cv-tab', 'heroes', 'Heroes', tab === 'heroes')}${chip('cv-tab', 'trinkets', 'Trinkets', tab === 'trinkets')}${chip('cv-tab', 'anomalies', 'Anomalies', tab === 'anomalies')}</div></div>
      <div class="cv-tools"><input id="cv-search" type="search" placeholder="Search names and text" value="${esc(v.q)}" autocomplete="off">
      ${tab === 'units' ? `<label class="cv-check"><input type="checkbox" data-act="cv-golden" ${v.golden ? 'checked' : ''}> Golden</label>` : ''}
      ${v.fromGame && g ? `<label class="cv-check"><input type="checkbox" data-act="cv-match" ${v.onlyMatch ? 'checked' : ''}> In this match</label>` : ''}
      <span class="cv-count" id="cv-count">${viewerCount(v, g)}</span></div>
    </div>${filters}
    <button class="btn cv-x" data-act="cv-close" title="Close">x</button>
    <div class="cv-grid ${cards ? '' : `cv-${tab}`}" id="cv-grid">${viewerGridHtml(v, g)}</div>
  </div></div>`;
}

// ---------------- achievements ----------------
export type StatsTab = 'stats' | 'achievements' | 'history';

/** the Stats screen: your numbers, Achievements and Match History, as tabs */
export function statsPanelHtml(tab: StatsTab, list: MatchMeta[] | null, msg: string) {
  const t = (v: StatsTab, label: string) => `<button class="chip ${tab === v ? 'on' : ''}" data-act="stats-tab" data-v="${v}">${label}</button>`;
  const body = tab === 'achievements' ? achievementsBody() : tab === 'history' ? historyBody(list, msg) : statsBody();
  const count = tab === 'achievements' ? `${unlockedCount()} / ${ACHIEVEMENTS.length} unlocked` : '';
  return `<div class="modal" style="z-index:85"><div class="panel achv stats">
    <div class="cv-head"><h2>Stats</h2><div class="cv-tabs">${t('stats', 'Stats')}${t('achievements', 'Achievements')}${t('history', 'Match History')}</div>
      <span class="cv-count">${count}</span><button class="btn" data-act="stats-close">Close</button></div>
    <div class="ach-scroll">${body}</div>
  </div></div>`;
}

function statsBody() {
  const s = allStats();
  const n = (k: string) => (s[k] ?? 0).toLocaleString();
  const r = getRating();
  const places = r.history.map((h) => h.place).filter((x) => x > 0);
  const avg = places.length ? (places.reduce((a, b) => a + b, 0) / places.length).toFixed(2) : '–';
  const box = (label: string, v: string, sub = '') => `<div class="st-box"><div class="st-v">${v}</div><div class="st-l">${esc(label)}</div>${sub ? `<div class="st-s">${esc(sub)}</div>` : ''}</div>`;
  const games = s.games ?? 0;
  const pct = (k: string) => (games ? `${Math.round(((s[k] ?? 0) / games) * 100)}% of games` : '');
  const battles = (s.combatWins ?? 0) + (s.combatLosses ?? 0);
  const heroes = HEROES.map((h) => ({ h, plays: s[`heroPlay:${h.id}`] ?? 0, wins: s[`heroWin:${h.id}`] ?? 0 })).filter((x) => x.plays).sort((a, b) => b.plays - a.plays || b.wins - a.wins);
  const tribes = ALL_TRIBES.map((t) => ({ t, wins: s[`tribeWin:${t}`] ?? 0 })).filter((x) => x.wins);
  return `<h3 class="ach-group">Games</h3><div class="st-grid">
      ${box('Games played', n('games'))}${box('1st places', n('firsts'), pct('firsts'))}${box('Top 3 finishes', n('top3'), pct('top3'))}
      ${box('Average place', avg, places.length ? `over ${places.length} rated game${places.length === 1 ? '' : 's'}` : '')}
      ${box('Rating', String(r.rating), `peak ${r.peak}`)}
    </div>
    <h3 class="ach-group">Daily Challenges</h3><div class="st-grid">
      ${box('Daily Challenges won', n('dailyWins'))}${box('Daily attempts', n('dailyTries'))}
    </div>
    <h3 class="ach-group">Battles</h3><div class="st-grid">
      ${box('Battles won', n('combatWins'), battles ? `${Math.round(((s.combatWins ?? 0) / battles) * 100)}% of battles` : '')}${box('Battles lost', n('combatLosses'))}${box('Damage dealt', n('damage'))}
    </div>
    <h3 class="ach-group">In the Shop</h3><div class="st-grid">
      ${box('Units bought', n('bought'))}${box('Units played', n('played'))}${box('Units sold', n('sold'))}${box('Spells cast', n('cast'))}
      ${box('Refreshes', n('rerolls'))}${box('Shop upgrades', n('upgrades'))}${box('Freezes', n('freezes'))}${box('Golden units', n('triples'))}
      ${box('Discovers', n('discovers'))}${box('Trinkets', n('trinkets'))}${box('Hero Powers used', n('heroPowers'))}
    </div>
    <h3 class="ach-group">Heroes</h3>${heroes.length ? `<div class="st-heroes">${heroes.map(({ h, plays, wins }) => `<div class="st-hero">
      <span class="rp-hero" style="background-image:url('${heroArt(h.id)}')"></span><div><div class="st-hn">${esc(h.name)}</div>
      <div class="hint" style="padding:0;text-align:left">${plays} game${plays === 1 ? '' : 's'} · ${wins} win${wins === 1 ? '' : 's'}</div></div></div>`).join('')}</div>` : '<div class="hint">Finish a game to see your heroes here.</div>'}
    ${tribes.length ? `<h3 class="ach-group">Wins with 4+ of a faction</h3><div class="st-grid">${tribes.map(({ t, wins }) => box(TRIBE_NAMES[t], String(wins))).join('')}</div>` : ''}`;
}

export function achievementsHtml() {
  return statsPanelHtml('achievements', null, '');
}

function achievementsBody() {
  const groups = [...new Set(ACHIEVEMENTS.map((a) => a.group))];
  const body = groups.map((grp) => `<h3 class="ach-group">${esc(grp)}</h3><div class="ach-grid">${ACHIEVEMENTS.filter((a) => a.group === grp).map((a) => {
    const done = isUnlocked(a.id);
    const [n, of] = progress(a);
    const left = done ? [] : remaining(a);
    return `<div class="ach ${done ? 'done' : ''}"${left.length ? ` data-left="${esc(left.join(', '))}"` : ''}>
      <div class="ach-icon">${done ? PIX.trophy : PIX.lock}</div>
      <div class="ach-text"><div class="ach-name">${esc(a.name)}</div>
      ${of > 1 && !done ? `<div class="ach-bar"><div style="width:${Math.round((n / of) * 100)}%"></div></div><div class="ach-num">${n} / ${of}</div>` : ''}</div>
    </div>`;
  }).join('')}</div>`).join('');
  return body;
}

export { def };
