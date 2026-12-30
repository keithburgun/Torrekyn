/**
 * Things an effect gives you that no card on screen shows by itself: free Refreshes, a cheaper upgrade, better Gems, bonuses
 * for everything in the Shop... Compared before and after each effect (fx.ts in the Shop, combat.ts in battle), so any card
 * that does one of these has it shown: words float up, the Refresh button flashes, the whole Shop glows white.
 */
import type { Player, Tribe } from './types';
import { TRIBE_NAMES, def } from './core';
import { GEMS } from './effects';

/** at: where it shows (the Refresh or Upgrade button, the whole Shop, or the card that did it) */
export interface Boon { text: string; at: 'refresh' | 'upgrade' | 'shop' | 'src' }
type Snap = Map<string, [number, number]>;

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const stats = (a: number, h: number) => (a && h ? `${sign(a)}/${sign(h)}` : a ? `${sign(a)} Attack` : `${sign(h)} Health`);
const fac = (t: string) => TRIBE_NAMES[t as Tribe] ?? t;

export function boonSnap(p: Player): Snap {
  const m: Snap = new Map();
  const put = (k: string, a = 0, h = 0) => { if (a || h) { const o = m.get(k) ?? [0, 0]; m.set(k, [o[0] + a, o[1] + h]); } };
  put('refresh', p.freeRerolls);
  put(`upgrade:${p.tier}`, p.upgradeCost);
  put('maxgold', p.maxGoldBonus);
  put('goldnext', p.goldNextTurn);
  put('spells', p.spellAtk, p.spellHp);
  put('eggs', p.eggAtk, p.eggHp);
  put('beetles', p.beetleAtk, p.beetleHp);
  put('twins', p.twinBonus, p.twinBonus);
  for (const [t, n] of Object.entries(p.tribeAtk ?? {})) put(`have:${t}`, n, 0);
  for (const [t, n] of Object.entries(p.tribeHp ?? {})) put(`have:${t}`, 0, n);
  put('have:alcove', p.alcoveAtkThisTier);
  put('shop:alcove', p.tinkerThisTier, p.tinkerThisTier);
  put('shop:kindred', p.stuffieBonus, p.stuffieBonus);
  for (const b of Array.isArray(p.shopBuff) ? p.shopBuff : []) put(`shop:${b.key}`, b.a, b.h);
  put('root', p.rootRefresh);
  put('discount', p.shopDiscount);
  for (const [id, n] of Object.entries(p.gemBonus ?? {})) put(`gem:${id}`, n);
  put('gem:red_gem', p.redGemBonus);
  return m;
}

/** what got better from one moment to the next, in words (a cost: when it went down) */
export function boonDiff(a: Snap, b: Snap): Boon[] {
  const out: Boon[] = [];
  // every Gem at once (Omni-Gem): one line, not seven
  const gems = GEMS.map((id) => (b.get(`gem:${id}`)?.[0] ?? 0) - (a.get(`gem:${id}`)?.[0] ?? 0));
  const least = Math.min(...gems), all = least > 0 && gems.every((n) => n === least);
  if (all) out.push({ at: 'src', text: `All Gems improved${least > 1 ? ` x${least}` : ''}!` });
  for (const [k, now] of b) {
    const was = a.get(k) ?? [0, 0], x = now[0] - was[0], y = now[1] - was[1];
    const [kind, id] = k.split(':');
    if (kind === 'upgrade') { if (a.has(k) && x < 0) out.push({ at: 'upgrade', text: `Upgrade costs ${-x} less` }); continue; }
    if (x <= 0 && y <= 0) continue;
    if (kind === 'refresh') out.push({ at: 'refresh', text: `+${x} Free Refresh${x === 1 ? '' : 'es'}` });
    else if (kind === 'maxgold') out.push({ at: 'src', text: `+${x} maximum Gold` });
    else if (kind === 'goldnext') out.push({ at: 'src', text: `+${x} Gold next turn` });
    else if (kind === 'spells') out.push({ at: 'src', text: `Your Spells: ${stats(x, y)}` });
    else if (kind === 'eggs') out.push({ at: 'src', text: `Crystal Eggs: ${stats(x, y)}` });
    else if (kind === 'beetles') out.push({ at: 'src', text: `Your Beetles: ${stats(x, y)}` });
    else if (kind === 'twins') out.push({ at: 'src', text: `Your Twinbots: ${stats(x, y)}` });
    else if (kind === 'have') out.push({ at: 'src', text: `Your ${fac(id)} units: ${stats(x, y)}` });
    else if (kind === 'shop') out.push({ at: 'shop', text: `${id === 'all' ? 'Shop units' : `${fac(id)} units in the Shop`}: ${stats(x, y)}` });
    else if (kind === 'root') out.push({ at: 'shop', text: `Each Refresh: ${stats(6 * x, 6 * x)}` });
    else if (kind === 'discount') out.push({ at: 'shop', text: `Shop cards cost ${x} less` });
    else if (kind === 'gem' && !all) out.push({ at: 'src', text: `${def(id).name} improved${x > 1 ? ` x${x}` : ''}` });
  }
  // (an upgrade that became free leaves the list: its cost was put as 0)
  for (const [k, was] of a) if (k.startsWith('upgrade:') && !b.has(k) && ![...b.keys()].some((x) => x.startsWith('upgrade:'))) out.push({ at: 'upgrade', text: `Upgrade costs ${was[0]} less` });
  return out;
}
