/**
 * The Log (Options > Log, during a match): exactly what happened, turn by turn. What you did in the Shop, and what each
 * effect did, comes from the engine as it happens (`say` in core.ts); your battles are written out here from their
 * recorded frames, by comparing each one with the frame before it.
 */
import { def, isSpell } from '../engine/core';
import type { CombatFrame, CombatFrameUnit, CombatResult, Keyword } from '../engine/types';
import { KW_ICON, esc } from './view';

export interface LogBattle { r: CombatResult; meSide: 0 | 1; opp: string; /** your Health after it */ health?: number }

const kwName = (k: Keyword) => KW_ICON[k]?.[1] ?? k;
const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);
const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** a battle, line by line */
export function battleLines({ r, meSide, opp, health }: LogBattle): string[] {
  const out: string[] = [];
  const foe = `${opp}${r.b === -1 ? "'s ghost" : ''}`;
  const whose = (side: number) => (side === meSide ? 'Your' : `${foe}'s`);
  const card = (u: { cardId: string; golden: boolean }) => `${u.golden ? 'Golden ' : ''}${def(u.cardId).name}`;
  /** a unit's name in a frame; with its place in the army when there's another just like it */
  const namer = (f: CombatFrame) => {
    const m = new Map<number, { side: number; name: string; u: CombatFrameUnit }>();
    f.sides.forEach((us, side) => us.forEach((u, i) => {
      const twin = us.some((x) => x !== u && x.cardId === u.cardId && x.golden === u.golden);
      m.set(u.id, { side, name: `${whose(side)} ${card(u).replace(/^The /, '')}${twin ? ` (place ${i + 1})` : ''}`, u });
    }));
    return m;
  };
  const army = (us: CombatFrameUnit[]) => us.map((u) => `${card(u)} ${u.atk}/${u.hp}${u.kw.length ? ` (${u.kw.map(kwName).join(', ')})` : ''}`).join(', ') || 'no units';
  let prev: CombatFrame | undefined, was: ReturnType<typeof namer> = new Map();
  for (const f of r.frames) {
    const now = namer(f);
    const nm = (id: number) => now.get(id)?.name ?? was.get(id)?.name ?? 'A unit';
    if (!prev) {
      out.push(`# Battle against ${foe}`, `Your army: ${army(f.sides[meSide])}.`, `${foe}'s army: ${army(f.sides[1 - meSide])}.`);
      prev = f; was = now;
      continue;
    }
    if (f.kind === 'attack' && f.attacker !== undefined && f.target !== undefined) {
      const st = (id: number) => { const u = (now.get(id) ?? was.get(id))?.u; return u ? ` ${u.atk}/${u.hp}` : ''; };
      out.push(`> ${nm(f.attacker)}${st(f.attacker)} attacks ${nm(f.target)}${st(f.target)}.`);
    }
    if (f.note && f.note !== 'Start of Combat') out.push(`${f.source !== undefined ? `${whose((now.get(f.source) ?? was.get(f.source))?.side ?? meSide)} ` : f.noteSide !== undefined ? `${whose(f.noteSide)} ` : ''}${f.note.replace(/\.$/, '')}.`);
    else if (f.note) out.push('Start of Combat.');
    // (a "whenever" ability, unless the note already names it)
    for (const id of f.flash ?? []) if (id !== f.source && now.has(id) && !f.note?.includes(def(now.get(id)!.u.cardId).name)) out.push(`${nm(id)}'s ability goes off.`);
    const shots = (f.fx ?? []).filter((x) => (x.k === 'hit' || x.k === 'kill') && x.from !== undefined);
    const gains = new Map<string, string[]>();
    for (const [id, { u, name }] of now) {
      const old = was.get(id)?.u;
      if (!old) {
        const back = (f.fx ?? []).some((x) => x.k === 'reborn' && x.to === id);
        out.push(`${name} ${back ? 'is Reborn' : 'joins'} as ${u.atk}/${u.hp}${u.kw.length ? ` with ${and(u.kw.map(kwName))}` : ''}.`);
        continue;
      }
      const lost = old.kw.filter((k) => !u.kw.includes(k)), got = u.kw.filter((k) => !old.kw.includes(k));
      const dmg = old.hp - u.hp + (u.over ?? 0) - (old.over ?? 0);
      const by = shots.filter((x) => x.to === id).map((x) => nm(x.from!));
      if (dmg > 0) out.push(`${name} takes ${dmg} damage${by.length ? ` from ${and([...new Set(by)])}` : ''}${u.dead ? '' : ` (${u.hp} Health left)`}.`);
      const a = u.atk - old.atk, h = dmg > 0 ? 0 : u.hp - old.hp;
      const what = [a || h ? `${signed(a)}/${signed(h)}` : '', ...got.map(kwName)].filter(Boolean);
      if (what.length) { const k = and(what); gains.set(k, [...(gains.get(k) ?? []), `${name} (now ${u.atk}/${u.hp})`]); }
      if (lost.length && !u.dead) out.push(`${name} loses ${and(lost.map(kwName))}.`);
      if (u.dead && !old.dead) out.push(`${name} dies.`);
    }
    for (const [k, who] of gains) out.push(`${k} to ${who.join(', ')}.`);
    // (one that went without a frame showing it at 0 Health)
    for (const [id, { name, u }] of was) if (!now.has(id) && !u.dead) out.push(`${name} is gone.`);
    // your hand: cards the battle gave you, buffs, and cards summoned from it
    if (f.hand && prev.hand) for (const c of f.hand) {
      const old = prev.hand.find((x) => x.uid === c.uid);
      const st = isSpell(c.cardId) ? '' : ` ${c.atk}/${c.hp}`;
      if (!old) out.push(`You got ${card(c)}${st}.`);
      else {
        if (c.atk !== old.atk || c.hp !== old.hp) out.push(`${signed(c.atk - old.atk)}/${signed(c.hp - old.hp)} to ${card(c)} in your hand (now${st}).`);
        if (c.golden && !old.golden) out.push(`${card({ ...c, golden: false })} in your hand became Golden.`);
        if (c.used && !old.used) out.push(`${card(c)} was summoned from your hand (it's locked for the rest of the battle).`);
      }
    }
    prev = f; was = now;
  }
  const lossTo = r.stalemate?.[meSide];
  out.push(r.winner === -1 ? `> A draw.${lossTo ? ` Time ran out: you took ${lossTo} damage.` : ''}` : r.winner === meSide ? `> You won and dealt ${r.damage} damage.` : `> You lost and took ${r.damage} damage.`);
  if (health !== undefined) out.push(`Your Health: ${Math.max(0, health)}.`);
  return out;
}

export interface LogTurn { round: number; lines: string[] }
/**
 * The match's Log by turn. `battle(n)`: turn n's battle, if it's known. `playing`: the battle on screen right now: nothing
 * past its start is told yet.
 */
export function logTurns(log: string[], battle: (round: number) => LogBattle | undefined, playing: number | null): LogTurn[] {
  const turns: LogTurn[] = [];
  const cur = () => turns[turns.length - 1] ?? (turns.push({ round: 1, lines: [] }), turns[0]);
  for (const line of log) {
    const t = /^# Turn (\d+)$/.exec(line);
    if (t) { turns.push({ round: Number(t[1]), lines: [] }); continue; }
    const b = /^@(\d+)$/.exec(line);
    if (!b) { cur().lines.push(line); continue; }
    if (Number(b[1]) === playing) { cur().lines.push('# Battle', 'The battle is written down here once it is over.'); return turns; }
    const rec = battle(Number(b[1]));
    cur().lines.push(...(rec ? battleLines(rec) : ['# Battle', "This battle wasn't recorded."]), '# After the battle');
  }
  return turns;
}

/** plain text, for Copy */
export const logText = (t: LogTurn) => [`Turn ${t.round}`, ...t.lines.map((l) => (l.startsWith('# ') ? `\n${l.slice(2)}` : l.startsWith('> ') ? l.slice(2) : `    ${l}`))].join('\n');

export function logHtml(turns: LogTurn[], at: number, copied: boolean): string {
  const t = turns[at];
  const line = (l: string) => (l.startsWith('# ') ? `<h3>${esc(l.slice(2))}</h3>` : l.startsWith('> ') ? `<p class="lg-act">${esc(l.slice(2))}</p>` : `<p>${esc(l)}</p>`);
  return `<div class="modal" style="z-index:80"><div class="panel options match-log">
      <h2>Log</h2>
      <div class="lg-nav">
        <button class="btn" data-act="log-turn" data-d="-1" ${at <= 0 ? 'disabled' : ''}>Previous</button>
        <b>Turn ${t?.round ?? 1}</b>
        <button class="btn" data-act="log-turn" data-d="1" ${at >= turns.length - 1 ? 'disabled' : ''}>Next</button>
      </div>
      <div class="lg-lines">${t?.lines.map(line).join('') || '<p>Nothing has happened yet.</p>'}</div>
      <div class="opt-actions">
        <button class="btn" data-act="log-copy">${copied ? 'Copied!' : 'Copy This Turn'}</button>
        <button class="btn primary" data-act="log-close">Done</button>
      </div>
    </div></div>`;
}
