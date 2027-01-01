import { trinketDef, usedNote } from '../engine/heroes';
import artManifest from '../data/art.json';
import { store } from '../save/store';
import artV2 from '../data/artV2.json';
import artRetro from '../data/artRetro.json';
import { CARDS, def, effStats, isSpell, isTribe, ownerBonusParts, tavernAura, tempKw, TRIBE_NAMES } from '../engine/core';
import { EFFECTS, GEMS, mergedIn, gemLevel, scoutTier, eggGives, privateerN } from '../engine/effects';
import type { Keyword, Player, Tribe, Unit, CombatFrameUnit } from '../engine/types';
import { unitCounter } from '../engine/fx';

export const BASE = import.meta.env.BASE_URL;
export const art = (path: string) => (path.startsWith('data:') ? path : BASE + path);
/**
 * Art style: "illustrated" (Keith's art from Spellstorm, Gem Wizards Tactics and Dragon Bridge, public/art/v2,
 * built by tools/build_art.py) or "classic" (the original generated placeholder art, public/art/cards|heroes).
 */
/** 'retro' (the default): 2-3 colour pixel art on a dark background; 'illustrated': the full-colour art; 'classic': the first art */
export type ArtStyle = 'retro' | 'illustrated' | 'classic';
let artStyle: ArtStyle = 'retro';
export const getArtStyle = () => artStyle;
/** read the setting (startup, and after a cloud save) */
// (the Card art option is gone: always the retro art)
export function reloadArtStyle() { artStyle = 'retro'; }
reloadArtStyle();
export function setArtStyle(s: ArtStyle) {
  artStyle = s;
  store.set('torrekin-art', s);
}
const V2 = artV2 as Record<string, string>;
const RETRO = artRetro as Record<string, string>;
/** the full-colour art whatever the setting (the tribe icons use it) */
export const cardArtIllustrated = (id: string) => art(V2[`card:${id}`] ?? `art/cards/${id}.svg`);
export const cardArt = (id: string) => art((artStyle === 'retro' && RETRO[`card:${id}`]) || (artStyle !== 'classic' && V2[`card:${id}`]) || ((artManifest as Record<string, string>)[id] ?? `art/cards/${id}.svg`));
// (hero portraits stay illustrated for now: the retro ones are in tools/art_retro/heroes for Keith to rework)
export const heroArt = (id: string | undefined) => art((artStyle !== 'classic' && id && V2[`hero:${id}`]) || `art/heroes/${id ?? 'unknown'}.svg`);

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const KW_ICON: Record<Keyword, [string, string]> = {
  taunt: ['🛡', 'Taunt'],
  divineShield: ['✦', 'Bubble'],
  reborn: ['☥', 'Reborn'],
  venomous: ['☠', 'Doomstrike'],
  windfury: ['〰', 'Flurry'],
  resilient: ['◈', 'Resilient'],
};

export const KEYWORD_HELP: Record<string, string> = {
  Taunt: 'Enemies must attack this first.',
  'Bubble': 'The first damage this takes is ignored.',
  Reborn: 'Comes back with 1 Health the first time it dies.',
  Doomstrike: 'Destroys any unit it damages (once).',
  Flurry: 'Attacks twice.',
  Resilient: 'Takes half damage (rounded down).',
  Mission: "This unit's own goal: when it's reached, the reward happens once, and the card says Done!",
  Arrive: 'Happens when you play it from your hand.',
  Deathrattle: 'Happens when it dies.',
  Rally: 'Happens whenever this attacks.',
  Activate: 'Once per turn in the Shop, click this unit and pay the Gold shown to do it.',
  Avenge: 'Happens after the given number of friendly units die.',
  'Start of Combat': 'Happens before the first attack.',
  Discover: 'Choose one of three cards.',
  Merge: 'Drop it into the gap on the left of an Alcove unit (even with a full army): that unit gets its stats, keywords and abilities.',
  Mergeable: 'Can Merge with an Alcove unit: drop it into the gap on the left of one (even with a full army), and that unit gets its stats, keywords and abilities.',
  'End of Turn': 'Happens when you end your turn in the Shop.',
  'Start of Turn': 'Happens when your turn in the Shop begins.',
  Quest: 'Do what it asks, and get the reward when you finish.',
  Spell: "Play it from your hand for its effect, then it's gone. There's one in the Shop after every Refresh.",
};

/**
 * The keywords on a card, in the order they first appear: from its text (Arrive, Avenge, Bubble...) and from the
 * keywords the unit actually has right now (a Gem's Reborn, a gained Taunt...). For the panels beside a zoomed card.
 */
export function cardKeywords(u: { cardId: string; golden: boolean; kw?: Keyword[] }): string[] {
  const d = def(u.cardId);
  const text = (u.golden ? d.goldenText : d.text) || '';
  const found: [number, string][] = [];
  for (const k of Object.keys(KEYWORD_HELP)) {
    const m = new RegExp(`\\b${k}\\b`).exec(text);
    if (m) found.push([m.index, k]);
  }
  const out = found.sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  if (d.spell) out.unshift('Spell');
  for (const k of u.kw ?? []) { const n = KW_ICON[k]?.[1]; if (n && !out.includes(n)) out.push(n); }
  return out;
}

/**
 * Where a unit's gains came from (like Hearthstone Battlegrounds' enchantments under a card): what was given to it, by
 * whom, and the "your X units have +N" bonuses it gets (wherever it is). Empty if nothing.
 */
export function enchRows(p: Player | undefined, u: Unit, zone?: string): string[] {
  if (isSpell(u)) return [];
  const amt = (a: number, h: number) => (a && h ? `+${a}/+${h}` : a ? `+${a} Attack` : h ? `+${h} Health` : '');
  const rows: string[] = u.golden ? ['<b>Golden version</b>'] : [];
  for (const e of u.ench ?? []) {
    const kws = (e.k ?? []).filter((k) => u.kw.includes(k as Keyword)).map((k) => KW_ICON[k as Keyword]?.[1] ?? k);
    const what = [amt(e.a, e.h), ...kws].filter(Boolean).join(', ');
    if (what) rows.push(`<b>${esc(e.s)}:</b> ${esc(what)}`);
  }
  if (p) for (const x of ownerBonusParts(p, u)) {
    const what = amt(x.a, x.h);
    if (what) rows.push(`<b>${esc(x.s)}:</b> ${esc(what)}${x.everywhere ? ' <i>(wherever they are)</i>' : ''}`);
  }
  const aura = p && zone === 'shop' ? tavernAura(p, u) : 0;
  if (aura) rows.push(`<b>Dwelling:</b> ${esc(amt(aura, aura))}`);
  return rows;
}
export function enchPanelHtml(p: Player | undefined, u: Unit, zone?: string): string {
  const rows = enchRows(p, u, zone);
  return rows.length ? `<div class="ench-panel"><div class="ench-title">Enchantments</div>${rows.map((r) => `<div class="ench-row">${r}</div>`).join('')}</div>` : '';
}

/** one panel per keyword on the card, explaining it */
export function keywordPanelsHtml(u: { cardId: string; golden: boolean; kw?: Keyword[] }): string {
  return cardKeywords(u).map((k) => `<div class="kw-panel"><b>${esc(k)}</b><span>${esc(KEYWORD_HELP[k])}</span></div>`).join('');
}

export function abilityTags(cardId: string): string[] {
  const e = EFFECTS[cardId];
  const d = def(cardId);
  const tags: string[] = [];
  if (d.spell) return []; // (the plate already says Spell)
  if (!e) return tags;
  if (e.battlecry) tags.push('Arrive');
  if (e.deathrattle) tags.push('Deathrattle');
  if (e.rally) tags.push('Rally');
  if (e.activate) tags.push('Activate');
  if (e.avenge) tags.push('Avenge');
  if (e.soc) tags.push('Start');
  if (e.endTurn) tags.push('End');
  if (e.startTurn) tags.push('Turn');
  if (e.onSell) tags.push('Sell');
  if (e.target === undefined && e.onPlay) tags.push('Play');
  if (e.target === 'alcove') tags.push('Merge');
  if (!tags.length && d.text && !/^((Taunt|Bubble|Reborn|Doomstrike|Resilient|Flurry|Mergeable)[.,]?\s*)+$/i.test(d.text)) tags.push('Passive');
  return tags;
}

/** short tribe names for the plate at the bottom of each card */
export const TRIBE_SHORT: Record<string, string> = {
  neverending: 'Neverending', azure: 'Azure', kindred: 'Kindred', brambor: 'Brambor', cloister: 'Cloister', alcove: 'Alcove', demons: 'Demons', dragons: 'Dragons', monsters: 'Monsters', neutral: 'Neutral',
};

export interface CardViewOpts {
  /** extra markup placed inside the card (e.g. a hint badge) */
  badge?: string;
  zone: string;
  idx: number;
  x: number;
  y: number;
  small?: boolean;
  large?: boolean;
  extraClass?: string;
  atk?: number;
  hp?: number;
  kw?: Keyword[];
  id?: number | string;
  /** a Spell in the Shop: what it costs you now (Platinum makes it cheaper), if not its printed cost */
  price?: number;
}

/** a card's tier stars: one row up to Tier 4; from Tier 5, two staggered rows (5: 3 over 2, 6: 3 over 3, 7: 4 over 3) */
const STAR_ROWS: Record<number, [number, number]> = { 5: [3, 2], 6: [3, 3], 7: [4, 3] };
function tierStars(tier: number, titled = false): string {
  const t = titled ? ` title="Tier ${tier}"` : '';
  const rows = STAR_ROWS[tier];
  if (!rows) return `<div class="tier"${t}>${'<i></i>'.repeat(tier)}</div>`;
  return `<div class="tier two"${t}>${rows.map((n) => `<b class="tr">${'<i></i>'.repeat(n)}</b>`).join('')}</div>`;
}

export function cardHtml(u: { cardId: string; golden: boolean; atk: number; hp: number; kw: Keyword[]; mem?: Record<string, number> }, o: CardViewOpts): string {
  const d = def(u.cardId);
  const atk = o.atk ?? u.atk;
  const hp = o.hp ?? u.hp;
  const kw = o.kw ?? u.kw;
  const cls = ['card', d.spell ? 't-spell spell' : `t-${d.tribe}`, d.allTribes ? 't-all' : '', u.golden ? 'golden' : '', o.small ? 'small' : '', o.large ? 'large' : '', ...kw.map((k) => `kw-${k}`), u.mem?.locked ? 'locked' : '', o.extraClass ?? ''].join(' ');
  const baseAtk = d.atk * (u.golden ? 2 : 1);
  const baseHp = d.hp * (u.golden ? 2 : 1);
  const icons = kw.filter((k) => k !== 'taunt' && k !== 'divineShield' && k !== 'resilient' && KW_ICON[k]).map((k) => `<span class="kw-ico kw-${k}" title="${KW_ICON[k][1]}"></span>`).join(''); // (an unknown keyword, e.g. a retired one in an old save, is skipped)
  // Golden cards say so (a gold chip beside the first ability tag)
  const tags = (u.golden ? '<i class="gold">Golden</i>' : '') + [...new Set([...abilityTags(u.cardId), ...mergedIn(u).flatMap((x) => abilityTags(x.id)).filter((t) => t === 'Deathrattle' || t === 'End')])].slice(0, u.golden ? 1 : 2).map((t) => `<i>${t}</i>`).join('');
  return `<div class="${cls}" data-zone="${o.zone}" data-idx="${o.idx}" ${o.id !== undefined ? `data-id="${o.id}"` : ''} style="left:${o.x}px;top:${o.y}px">
  <div class="face"></div>
  <div class="art" style="background-image:url('${cardArt(u.cardId)}')"></div>
  <div class="chrome"></div>
  ${tierStars(d.tier)}
  <div class="kws">${icons}</div>
  <div class="abil">${tags}</div>
  <div class="name">${esc(d.name)}</div>
  ${d.tribe === 'neutral' && !d.allTribes && !d.spell ? '' /* Neutral isn't a faction: no banner */ : `<div class="tribe-plate ${(TRIBE_SHORT[d.tribe] ?? d.tribe).length > 8 && !d.allTribes && !d.spell ? 'long' : ''}">${d.spell ? 'Spell' : d.allTribes ? 'All Types' : TRIBE_SHORT[d.tribe] ?? d.tribe}</div>`}${o.badge ?? ''}
  ${(u as { avenge?: string }).avenge ? `<div class="avenge-count" title="Avenge: friendly units died / needed">${(u as { avenge?: string }).avenge}</div>` : ''}
  ${(() => { const c = (u as { note?: string }).note ?? (u.mem && (o.zone === "board" || o.zone === "combat" || o.zone === "hand") ? unitCounter(u as Unit) : null); return c ? `<div class="counter">${c}</div>` : ''; })()}
  ${d.spell ? spellCost(d, o.price) : `<div class="stat atk ${atk !== baseAtk ? 'buffed' : ''}" data-base="${baseAtk}" data-v="${atk}" ${statInner(atk)}</div>
  <div class="stat hp ${hp > baseHp ? 'buffed' : hp < baseHp ? 'hurt' : ''}" data-base="${baseHp}" data-v="${hp}" ${statInner(hp)}</div>`}
</div>`;
}

/** a Spell's price badge (a gold coin; a red orb for one paid with Health) */
function spellCost(d: { cost?: number; healthCost?: boolean }, price?: number) {
  const n = d.healthCost || price === undefined ? d.cost ?? 0 : price;
  return `<div class="spell-cost ${d.healthCost ? 'in-hp' : ''} ${n < (d.cost ?? 0) ? 'cheaper' : ''}" title="Costs ${n} ${d.healthCost ? 'Health' : 'Gold'}"><span>${n}</span></div>`;
}

/** a stat as shown on a card: up to 999 as is, then 1.2k / 12.9k (rounded down, so it never overstates), 123k, 1.2M */
export function fmtStat(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  if (a < 1000) return String(n);
  const short = (v: number, unit: string) => sign + (v < 100 ? String(Math.floor(v * 10) / 10) : String(Math.floor(v))) + unit;
  return a < 1e6 ? short(a / 1000, 'k') : short(a / 1e6, 'M');
}

/** the end of a stat badge's opening tag and its number; longer numbers (data-n) are drawn smaller to fit the badge
 *  (data-whole: 128k, wider than 1.5k) */
function statInner(v: number) {
  const t = fmtStat(v);
  return `data-n="${t.length}"${Math.abs(v) >= 100 ? ' data-big="1"' : ''}${t.length === 4 && !t.includes('.') ? ' data-whole="1"' : ''}><span>${t}</span>`;
}

/** change a card's shown stat (keeps the exact number in data-v for later arithmetic) */
export function setStat(el: Element, v: number) {
  const t = fmtStat(v);
  (el as HTMLElement).dataset.v = String(v);
  (el as HTMLElement).dataset.n = String(t.length);
  if (Math.abs(v) >= 100) (el as HTMLElement).dataset.big = '1'; else delete (el as HTMLElement).dataset.big;
  el.innerHTML = `<span>${t}</span>`;
}
export const statOf = (el: Element) => Number((el as HTMLElement).dataset.v ?? el.textContent);

export function formatText(text: string): string {
  let t = esc(text);
  // a number that's no longer its printed value (an improved Gem, Privateer's buff): green, like a buffed stat
  t = showMods(t);
  // (a plural is marked whole, its ending too: "Arrives", "Deathrattles", "Rallies")
  t = t.replace(/(Arrives?|Spells?\b|Deathrattles?|Rall(?:y|ies)|Avenge ?\(\d+\)|Start of (Combat|Turn)|End of Turn|Bubbles?|Taunt|Reborn|Doomstrikes?|Discovers?|Quests?|Missions?|Flurry|Resilient|Mergeable|Merge)/g, '<b>$1</b>');
  return t.replace(/\n/g, '<br>');
}

// ---- cards a card's text names (Bulldozer → Red Gem): shown beside it when it's zoomed in ----
const NAME_ID = new Map<string, string>();
let NAME_RE: RegExp | null = null;
/** cards whose text names another card without saying its name exactly */
const ALSO: Record<string, string[]> = { left_twinbot: ['right_twinbot'], right_twinbot: ['left_twinbot'] };

/** the cards this card's text refers to (at most 2), e.g. Bulldozer → Red Gem, Planter → Potato Gem */
export function relatedCards(cardId: string): string[] {
  if (!NAME_RE) {
    for (const c of CARDS) NAME_ID.set(c.name.toLowerCase(), c.id);
    const names = [...NAME_ID.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    NAME_RE = new RegExp(`\\b(${names.join('|')})(s|es)?\\b`, 'gi');
  }
  const d = def(cardId);
  // keyword phrases first ("Bubble" is not the Shield card)
  const text = `${d.text} ${d.goldenText}`.replace(/Bubble/gi, '');
  const out: string[] = [...(ALSO[cardId] ?? [])];
  for (const m of text.matchAll(NAME_RE)) {
    const id = NAME_ID.get(m[1].toLowerCase());
    if (id && id !== cardId && !out.includes(id)) out.push(id);
  }
  return out.slice(0, 2);
}

/**
 * What a piece of text (a Hero Power, a Trinket) needs explained: the keywords it uses, the cards it names, and the
 * keywords those cards have (Robot Boy's Orbo Pet → Doomstrike).
 */
export function textInfo(text: string): { kws: string[]; cards: string[] } {
  relatedCards('skel'); // (builds the name list)
  const cards: string[] = [];
  for (const m of text.replace(/Bubble/gi, '').matchAll(NAME_RE!)) {
    if (m[1][0] !== m[1][0].toUpperCase()) continue; // ("a plain copy" isn't a card's name)
    const id = NAME_ID.get(m[1].toLowerCase());
    if (id && !cards.includes(id)) cards.push(id);
  }
  const found: [number, string][] = [];
  for (const k of Object.keys(KEYWORD_HELP)) {
    // ("Your Deathrattles", "friendly Rallies" too)
    const m = new RegExp(`\\b(${k}s?|${k.replace(/y$/, 'ies')})\\b`).exec(text);
    if (m) found.push([m.index, k]);
  }
  const kws = found.sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  for (const id of cards) for (const k of cardKeywords({ cardId: id, golden: false, kw: [...def(id).keywords] })) if (!kws.includes(k)) kws.push(k);
  return { kws, cards: cards.slice(0, 2) };
}

/**
 * What a Trinket needs explained, beyond textInfo: what the text leaves out (what the Gems are, what "improve" means), and
 * which units in your army it works with right now.
 */
export function trinketInfo(id: string, p: Player): { kws: string[]; cards: string[]; notes: [string, string][] } {
  const t = trinketDef(id);
  const info = textInfo(t.text);
  const notes: [string, string][] = [];
  if (/random Gems/.test(t.text)) for (const g of GEMS) notes.push([def(g).name, gemText(p, g, false, def(g).text).replace(/<[^>]*>/g, '')]);
  if (id === 'monster_kibble') notes.push(['Improve', `It gives +1 more Attack after each attack, for the rest of the game. (Now: ${t.progress!(p)}.)`]);
  if (/\bGolden\b/.test(t.text)) notes.push(['Golden', 'Double the base stats, and a stronger ability.']);
  // who in your army it works with
  const own = (what: string, ok: (u: Unit) => unknown) => {
    const n = new Map<string, number>();
    for (const u of p.board) if (ok(u)) n.set(def(u.cardId).name, (n.get(def(u.cardId).name) ?? 0) + 1);
    notes.push([`Your ${what}`, n.size ? `${[...n].map(([name, k]) => (k > 1 ? `${name} x${k}` : name)).join(', ')}.` : 'None in your army right now.']);
  };
  if (/Your Deathrattles/.test(t.text)) own('Deathrattle units', (u) => EFFECTS[u.cardId]?.deathrattle);
  if (/Your Arrive|unit's Arrive/.test(t.text)) own('Arrive units', (u) => EFFECTS[u.cardId]?.battlecry);
  if (/friendly Rallies/.test(t.text)) own('Rally units', (u) => EFFECTS[u.cardId]?.rally);
  for (const tribe of Object.keys(TRIBE_NAMES)) {
    const name = tribe[0].toUpperCase() + tribe.slice(1); // (as the texts say it: "Neverending units", "a friendly Dragon")
    if (new RegExp(`\\b(your|friendly) (left-most and right-most )?${name.replace(/s$/, '')}(s| units?)?\\b`, 'i').test(t.text)) own(`${name}${/s$/.test(name) ? '' : ' units'}`, (u) => isTribe(u, tribe as Tribe));
  }
  // (a card it names being a Spell can be seen on the card)
  return { kws: info.kws.filter((k) => k !== 'Spell' || /\bSpell/.test(t.text)), cards: info.cards, notes };
}

/** a related card, as shown beside a zoomed one (its base stats) */
/**
 * A card named by another card's text, as that card makes it: Golden when the (Golden) card's text says
 * "Golden <name>" (Golden Owl Summoner → Golden Owl).
 */
/**
 * A card you're being offered (a Discover, a unit a card would give you), with the stats it will have once it's yours:
 * its base stats plus what your game so far adds (War Mech's Deathrattles, Owls summoned, faction Attack buffs, ...).
 */
export function offeredUnit(id: string, golden: boolean, p?: Player) {
  const d = def(id);
  const m = golden ? 2 : 1;
  const u = { uid: -1, cardId: id, golden, atk: d.atk * m, hp: d.hp * m, kw: [...d.keywords], mem: {} };
  if (!p) return u;
  const st = effStats(p, u, 'hand');
  return { ...u, atk: st.atk, hp: st.hp, kw: st.kw };
}

export function relatedCardHtml(id: string, p?: Player, from?: { cardId: string; golden: boolean }): string {
  const d = def(id);
  const golden = !!from?.golden && new RegExp(`\\bGolden ${d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(def(from.cardId).goldenText);
  return bigCardHtml(offeredUnit(id, golden, p), '', p);
}

export function bigCardHtml(u: { cardId: string; golden: boolean; atk: number; hp: number; kw: Keyword[]; tmp?: Keyword[]; mem?: Record<string, number> }, extra = '', p?: Player): string {
  const d = def(u.cardId);
  let text = u.golden ? d.goldenText : d.text;
  if (p) text = gemText(p, u.cardId, u.golden, text);
  // Aerial Drone says what it gives now
  if (p?.mergesGame && u.cardId === 'aerial_drone') { const n = 4 * (u.golden ? 2 : 1) * p.mergesGame; text += ` ${mod(`(+${n}/+${n})`)}`; }
  // Privateer says what it gives now (+1/+1, improved by each Azure unit you've played)
  if (p && u.cardId === 'privateer') {
    const n = privateerN(p) * (u.golden ? 2 : 1), base = u.golden ? 2 : 1;
    text = text.replace(/\+\d+\/\+\d+/, n === base ? `+${n}/+${n}` : mod(`+${n}/+${n}`));
  }
  // the Beetles it summons, as yours are now (Yip Kite, Desert Peeper, Beetle Ghost, Beetle Boost make them bigger): "37/37 Beetle"
  if (p && (p.beetleAtk || p.beetleHp)) {
    const b = def('beetle');
    text = text.replace(new RegExp(`\\b${b.atk}/${b.hp}( Beetles?)`, 'g'), (_m, rest) => `${mod(`${b.atk + (p.beetleAtk ?? 0)}/${b.hp + (p.beetleHp ?? 0)}`)}${rest}`);
  }
  // the Pumpkin lists the Deathrattles it has collected
  const gained = Object.entries(u.mem ?? {}).filter(([k]) => k.startsWith('dr_')).map(([k, n]) => `${def(k.slice(3)).name}${n > 1 ? ` x${n}` : ''}`);
  if (gained.length) text += ` Deathrattles: ${gained.join(', ')}.`;
  // abilities it got from units Merged into it
  for (const x of mergedIn(u)) text += ` ${(x.m > 1 ? def(x.id).goldenText : def(x.id).text).replace(/^.*?Mergeable\.\s*/, '')}${x.n > 1 ? ` (x${x.n})` : ''}`;
  if (u.cardId === 'scout' && (u.mem?.age ?? 0) > 0) text = text.replace(/Tier 1 unit/, `Tier ${scoutTier(u)} unit`);
  if (u.cardId === 'larva' && u.mem?.done) text += ' (Done!)';
  if (u.cardId === 'lake' && u.mem?.lakeBubbled) text += ' (Done!)';
  if (u.cardId === 'mausoleum' && u.golden && u.mem?.deaths) text += ' (Done!)';
  if (u.mem?.mDone) text += ' (Done!)';
  // Treasure: whether it sells for more right now (not lost: greyed out)
  const off = u.cardId === 'treasure' && p?.lostLast === false;
  if (u.cardId === 'treasure' && p?.lostLast) text += ' (You lost your last battle.)';
  text += usedNote(p, u.cardId); // Julia, once this turn's first Gem is played
  if (u.cardId === 'intern') text += ` (Sells for ${1 + (u.mem?.sellBonus ?? 0)} Gold)`;
  // keywords added to it: the lasting ones in the text's color, then the ones that wear off (a Gem's) in blue
  const wearsOff = (k: Keyword) => (u.tmp ? u.tmp.includes(k) : tempKw(u, k));
  const added = u.kw.filter((k) => !d.keywords.includes(k) && KW_ICON[k]);
  const kwExtra = added.map((k) => KW_ICON[k][1]);
  const kwLine = [...added.filter((k) => !wearsOff(k)).map((k) => KW_ICON[k][1]), ...added.filter(wearsOff).map((k) => `<span class="kw-temp">${KW_ICON[k][1]}</span>`)].join(', ');
  const bA = d.atk * (u.golden ? 2 : 1), bH = d.hp * (u.golden ? 2 : 1);
  return `<div class="bigcard ${d.spell ? 't-spell spell' : `t-${d.tribe}`} ${d.allTribes ? 't-all' : ''} ${u.golden ? 'golden' : ''} ${extra}">
  ${tierStars(d.tier, true)}
  <div class="name ${d.name.length > 15 ? 'long' : ''}"${d.name.length > 15 ? ` style="--nl:${d.name.length}"` : ''}>${esc(d.name)}</div>
  <div class="art-wrap"><div class="art" style="background-image:url('${cardArt(u.cardId)}')"></div></div>
  <div class="text ${off ? 'off ' : ''}${((n) => n > 100 ? 'dense xdense' : n > 78 ? 'dense' : '')((text?.length ?? 0) + kwExtra.join(', ').length)}"><div>${text ? formatText(text) : kwExtra.length ? '' : '<i>No ability.</i>'}${kwExtra.length ? `${text ? '<br>' : ''}<i class="kw-extra">${kwLine}</i>` : ''}</div></div>
  <div class="foot">
  ${d.spell ? spellCost(d) : `<div class="stat atk ${u.atk !== bA ? 'buffed' : ''}" ${statInner(u.atk)}</div>`}
  <div class="tribe">${d.tribe === 'neutral' && !d.allTribes && !d.spell ? '' : `<span>${d.spell ? 'Spell' : d.allTribes ? 'All Types' : esc(TRIBE_SHORT[d.tribe] ?? d.tribe)}</span>`}</div>
  ${d.spell ? '<div class="stat-gap"></div>' : `<div class="stat hp ${u.hp > bH ? 'buffed' : u.hp < bH ? 'hurt' : ''}" ${statInner(u.hp)}</div>`}
  </div>
</div>`;
}

export function unitView(p: Player, u: Unit, zone: 'board' | 'hand' | 'shop', i: number) {
  const st = effStats(p, u, zone);
  return { ...u, atk: st.atk, hp: st.hp, kw: st.kw, note: gemNote(p, u) };
}

/** an improved Gem's ability text, with the numbers it gives now */
/** what a Gem gives right now, [Attack, Health]: its improvements, Golden, and the Spell bonus
 *  from Seance, Ghostmage, Academic. One source for the label over the card and the card's text, so they always agree. */
function gemGives(p: Player, cardId: string, golden: boolean): [number, number] | undefined {
  const l = gemLevel(p, cardId);
  const m = golden ? 2 : 1;
  const base: Record<string, [number, number]> = {
    purple_gem: [(2 + l) * m, (2 + l) * m], tourmaline: [(1 + l) * m, (1 + l) * m], pink_gem: [0, (3 + 2 * l) * m],
    green_gem: [(3 + l) * m, 0], white_gem: [(6 + l) * m, (6 + l) * m], red_gem: [(1 + l) * m, 0],
    ancient_name_brambor: [0, (2 + l) * m],
  };
  const b = base[cardId];
  if (!b) return undefined;
  return [b[0] + (p.spellAtk ?? 0), b[1] + (p.spellHp ?? 0)];
}
/** the stat Spells that aren't Gems: what each gives before bonuses */
const SPELL_BASE: Record<string, [number, number]> = { sword: [4, 0], shield_neutral: [0, 3], blessin: [2, 2], this_glow: [1, 1], favor: [3, 3] };
/** what one of those (or a Crystal Egg) gives now, when that's more than its card says; undefined otherwise. Every unit a
 *  Spell gives stats to gets the whole Spell bonus (withSpellBonus), so a Sword with an Academic out gives Health too. */
function spellGives(p: Player, cardId: string): [number, number] | undefined {
  const base = cardId === 'crystal_egg' ? [1, 1] : SPELL_BASE[cardId];
  if (!base) return undefined;
  const [a0, h0] = cardId === 'crystal_egg' ? eggGives(p) : base;
  const a = a0 + (p.spellAtk ?? 0), h = h0 + (p.spellHp ?? 0);
  return a === base[0] && h === base[1] ? undefined : [a, h];
}
const gemStr = ([a, h]: [number, number], words: boolean) => a && h ? `+${a}/+${h}` : a ? `+${a} ${words ? 'Attack' : 'Atk'}` : `+${h} Health`;
/** marks a changed number in card text: formatText shows it green */
const mod = (s: string) => `\u2045${s}\u2046`;
function showMods(html: string) { return html.replace(/\u2045([^\u2046]*)\u2046/g, '<span class="mod-num">$1</span>'); }
/** one explaining panel: a title and its text (changed numbers in green) */
export const infoPanelHtml = (title: string, text: string) => `<div class="kw-panel"><b>${esc(title)}</b><span>${showMods(esc(text))}</span></div>`;

export function gemText(p: Player, cardId: string, golden: boolean, text: string): string {
  // other stat Spells (Sword, Shield, Blessin', Crystal Egg) say what they give now: the Spell bonus (Ghostmage, Academic, Seance)
  const sg = spellGives(p, cardId);
  if (sg) return text.replace(/\+\d+\/\+\d+|\+\d+ (?:Attack|Health)/g, mod(gemStr(sg, true)));
  if (!GEMS.includes(cardId)) return text;
  const l = gemLevel(p, cardId);
  const bonus = (p.spellAtk ?? 0) || (p.spellHp ?? 0);
  const g = gemGives(p, cardId, golden);
  if (!g || (!l && !bonus)) return text;
  const t = text.replace(/\+\d+\/\+\d+|\+\d+ (?:Attack|Health)/, mod(gemStr(g, true)));
  return l ? `${t} (Improved ${l === 1 ? 'once' : `${l} times`}.)` : t;
}

/** an improved Gem, or any Gem once your Spells give extra stats (Seance, Ghostmage, Academic), shows what it gives now */
function gemNote(p: Player, u: Unit): string | undefined {
  const sg = spellGives(p, u.cardId);
  if (sg) return gemStr(sg, false);
  if (!GEMS.includes(u.cardId)) return undefined;
  const l = gemLevel(p, u.cardId);
  const bonus = (p.spellAtk ?? 0) || (p.spellHp ?? 0);
  if (!l && !bonus) return undefined;
  const g = gemGives(p, u.cardId, u.golden);
  return g ? gemStr(g, false) : undefined;
}

export function frameUnitView(u: CombatFrameUnit) {
  const av = EFFECTS[u.cardId]?.avenge;
  return { cardId: u.cardId, golden: u.golden, atk: u.atk, hp: u.hp, kw: u.kw, ...(u.tmp ? { tmp: u.tmp } : {}), ...(av && u.avenge !== undefined ? { avenge: `${u.avenge}/${av[u.golden ? 1 : 0]}` } : {}), ...(u.rattle ? { note: 'Rattler' } : u.note ? { note: u.note } : {}), ...(u.sellBonus || u.drs ? { mem: { ...(u.sellBonus ? { sellBonus: u.sellBonus } : {}), ...(u.drs ?? {}) } } : {}) };
}

/**
 * Load every card and hero picture in the background from the title screen, so they're ready before a card
 * first appears (on itch.io pictures that only started loading when the card was drawn sometimes stayed blank).
 * Each picture gets a few tries; one that still fails is reported (DEBUG MODE shows it on screen).
 */
export function preloadArt() {
  if (typeof Image === 'undefined') return;
  const urls = [...new Set([...CARDS.filter((c) => !c.hidden).map((c) => cardArt(c.id)), ...Object.keys(V2).filter((k) => k.startsWith('hero:')).map((k) => heroArt(k.slice(5)))])];
  const keep: HTMLImageElement[] = []; // held so the browser keeps them decoded and cached
  let next = 0;
  const load = (url: string, tries: number) => new Promise<void>((done) => {
    const im = new Image();
    im.onload = () => { keep.push(im); done(); };
    im.onerror = () => {
      if (tries > 1) setTimeout(() => void load(url, tries - 1).then(done), 1500);
      else { console.error(`Card art failed to load: ${url.split('/').slice(-2).join('/')}`); done(); }
    };
    im.src = url;
  });
  const worker = async () => { while (next < urls.length) await load(urls[next++], 3); };
  for (let i = 0; i < 6; i++) void worker();
}
