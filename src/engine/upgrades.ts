import type { Player, Tribe } from './types';
import { TRIBE_NAMES, def } from './core';

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const stats = (a: number, h: number) => (a && h ? `${sign(a)}/${sign(h)}` : a ? `${sign(a)} Attack` : `${sign(h)} Health`);
const fac = (t: string) => (t === 'all' ? 'all' : TRIBE_NAMES[t as Tribe] ?? t);

/** Everything that's been upgraded for this player this game (shown when you hover your hero): Spells, Crystal Eggs,
 *  Beetles, faction bonuses, Shop bonuses, Root, Gems, Quests... One short line each. */
export function upgradeLines(p: Player): string[] {
  const out: string[] = [];
  if (p.spellAtk || p.spellHp) out.push(`Your Spells give ${stats(p.spellAtk ?? 0, p.spellHp ?? 0)} more`);
  if (p.eggAtk || p.eggHp) out.push(`Crystal Eggs give ${stats(1 + (p.eggAtk ?? 0), 1 + (p.eggHp ?? 0))} (${stats(p.eggAtk ?? 0, p.eggHp ?? 0)} from upgrades)`);
  if (p.beetleAtk || p.beetleHp) out.push(`Your Beetles have ${stats(p.beetleAtk ?? 0, p.beetleHp ?? 0)}`);
  const tribes = new Set([...Object.keys(p.tribeAtk ?? {}), ...Object.keys(p.tribeHp ?? {})]);
  for (const t of tribes) {
    const a = p.tribeAtk?.[t as Tribe] ?? 0, h = p.tribeHp?.[t as Tribe] ?? 0;
    if (a || h) out.push(`Your ${fac(t)} units have ${stats(a, h)}`);
  }
  if (p.alcoveAtkThisTier) out.push(`Your Alcove units have ${sign(p.alcoveAtkThisTier)} Attack`);
  if (p.tinkerThisTier) out.push(`Alcove units in the Shop have ${stats(p.tinkerThisTier, p.tinkerThisTier)}`);
  if (p.stuffieBonus) out.push(`Kindred units in the Shop have ${stats(p.stuffieBonus, p.stuffieBonus)}`);
  for (const b of Array.isArray(p.shopBuff) ? p.shopBuff : []) {
    if (b.a || b.h) out.push(`${b.key === 'all' ? 'Units' : `${fac(b.key)} units`} in the Shop have ${stats(b.a, b.h)} (${b.src})`);
  }
  if (p.rootRefresh) out.push(`Each Refresh: a random Shop unit gets ${stats(6 * p.rootRefresh, 6 * p.rootRefresh)} (Root)`);
  const gems = { ...(p.gemBonus ?? {}) } as Record<string, number>;
  if (p.redGemBonus) gems.red_gem = (gems.red_gem ?? 0) + p.redGemBonus;
  for (const [id, n] of Object.entries(gems)) if (n) out.push(`${def(id).name} improved ${n} time${n === 1 ? '' : 's'}`);
  if (p.freeRerolls) out.push(`${p.freeRerolls} free Refresh${p.freeRerolls === 1 ? '' : 'es'}`);
  if (p.virus) out.push(`Next combat: ${p.virus === 1 ? "a random enemy unit's Health becomes 1" : `${p.virus} random enemy units' Health becomes 1`} (Virus)`);
  if (p.mergesGame) out.push(`Merges this game: ${p.mergesGame}`);
  for (const q of p.quests ?? []) if (q.have < q.need) out.push(`Quest: buy ${q.need} ${q.kind === 'bill' ? 'Demons' : 'Kindred'} units (${q.have}/${q.need})`);
  return out;
}
