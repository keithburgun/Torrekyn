/**
 * Keyboard hotkeys, mouse buttons and game controllers (0.16.393).
 *
 * Every action can be bound to one keyboard key or extra mouse button, and to one controller button (Options > Controls).
 * The controller (and the arrow keys) move a highlight between the things on screen you can press; Select presses it.
 * The left stick moves the highlight too, always.
 */

export type Action =
  | 'select' | 'back' | 'up' | 'down' | 'left' | 'right'
  | 'primary' | 'refresh' | 'upgrade' | 'freeze' | 'undo'
  | 'options' | 'cards' | 'pause' | 'skip' | 'speed';

export type Device = 'kb' | 'pad';

/** the actions in the order Options > Controls lists them */
export const ACTIONS: { id: Action; label: string; kb: string; pad: number | null }[] = [
  { id: 'primary', label: 'Continue / Begin Battle', kb: 'Space', pad: 3 },
  { id: 'refresh', label: 'Refresh the Shop', kb: 'KeyR', pad: 2 },
  { id: 'upgrade', label: 'Upgrade the Shop', kb: 'KeyU', pad: 4 },
  { id: 'freeze', label: 'Freeze the Shop', kb: 'KeyF', pad: 5 },
  { id: 'undo', label: 'Undo', kb: 'Backspace', pad: 6 },
  { id: 'select', label: 'Select (the highlighted thing)', kb: 'Enter', pad: 0 },
  { id: 'back', label: 'Back / Close', kb: 'Escape', pad: 1 },
  { id: 'up', label: 'Move up', kb: 'ArrowUp', pad: 12 },
  { id: 'down', label: 'Move down', kb: 'ArrowDown', pad: 13 },
  { id: 'left', label: 'Move left', kb: 'ArrowLeft', pad: 14 },
  { id: 'right', label: 'Move right', kb: 'ArrowRight', pad: 15 },
  { id: 'options', label: 'Options', kb: 'KeyO', pad: 9 },
  { id: 'cards', label: 'Card Viewer', kb: 'KeyC', pad: 8 },
  { id: 'skip', label: 'Skip the battle', kb: 'KeyS', pad: 7 },
  { id: 'pause', label: 'Pause the battle', kb: 'KeyP', pad: 11 },
  { id: 'speed', label: 'Battle speed', kb: 'KeyB', pad: null },
];

/** the standard controller layout's buttons, by index (Xbox names; PlayStation in brackets) */
const PAD_NAMES = ['A (Cross)', 'B (Circle)', 'X (Square)', 'Y (Triangle)', 'LB (L1)', 'RB (R1)', 'LT (L2)', 'RT (R2)', 'View (Share)', 'Menu (Options)',
  'Left Stick', 'Right Stick', 'D-pad Up', 'D-pad Down', 'D-pad Left', 'D-pad Right', 'Home'];
export const padName = (i: number | null) => (i === null ? '—' : PAD_NAMES[i] ?? `Button ${i + 1}`);

const MOUSE_NAMES: Record<string, string> = { Mouse1: 'Middle Click', Mouse2: 'Right Click', Mouse3: 'Mouse Back', Mouse4: 'Mouse Forward' };
/** a key's name as the player knows it ("KeyR" → "R") */
export function keyName(code: string | null) {
  if (!code) return '—';
  if (MOUSE_NAMES[code]) return MOUSE_NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  const named: Record<string, string> = { Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', Minus: '-', Equal: '=',
    BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
  return named[code] ?? code;
}

type Binds = { kb: Partial<Record<Action, string | null>>; pad: Partial<Record<Action, number | null>> };
const KEY = 'torrekin-binds';
let binds: Binds = { kb: {}, pad: {} };
try { const s = localStorage.getItem(KEY); if (s) binds = { kb: {}, pad: {}, ...JSON.parse(s) }; } catch { /* no storage */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(binds)); } catch { /* no storage */ } };

const def = (a: Action) => ACTIONS.find((x) => x.id === a)!;
export const kbBind = (a: Action): string | null => (a in binds.kb ? binds.kb[a] ?? null : def(a).kb);
export const padBind = (a: Action): number | null => (a in binds.pad ? binds.pad[a] ?? null : def(a).pad);

/** bind an action (a key or button another action had is taken from it: one thing does one thing) */
export function setBind(dev: Device, a: Action, v: string | number | null) {
  for (const x of ACTIONS) {
    if (x.id === a) continue;
    if (dev === 'kb' && v !== null && kbBind(x.id) === v) binds.kb[x.id] = null;
    if (dev === 'pad' && v !== null && padBind(x.id) === v) binds.pad[x.id] = null;
  }
  if (dev === 'kb') binds.kb[a] = v as string | null;
  else binds.pad[a] = v as number | null;
  save();
}
export function resetBinds() { binds = { kb: {}, pad: {} }; save(); }

// ---------------- listening ----------------
let handler: (a: Action, dev: Device) => void = () => undefined;
/** the next key / mouse button / controller button goes here instead (Options > Controls, rebinding) */
let capture: ((dev: Device, v: string | number) => void) | null = null;
export const onAction = (f: (a: Action, dev: Device) => void) => { handler = f; };
export const captureNext = (f: ((dev: Device, v: string | number) => void) | null) => { capture = f; };
export const capturing = () => !!capture;

const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable); };

export function startInput() {
  window.addEventListener('keydown', (e) => {
    if (typing(e.target)) return;
    if (capture) { e.preventDefault(); e.stopPropagation(); const c = capture; capture = null; c('kb', e.code); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // (Ctrl+Z and the browser's own shortcuts)
    const a = ACTIONS.find((x) => kbBind(x.id) === e.code);
    if (!a) return;
    e.preventDefault(); // (Space would scroll, or press a focused button a second time)
    e.stopImmediatePropagation();
    handler(a.id, 'kb');
  }, true);
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) return;
    const code = `Mouse${e.button}`;
    if (capture) { e.preventDefault(); const c = capture; capture = null; c('kb', code); return; }
    const a = ACTIONS.find((x) => kbBind(x.id) === code);
    if (a) { e.preventDefault(); handler(a.id, 'kb'); }
  }, true);
  // a bound right click doesn't also open the browser's menu
  window.addEventListener('contextmenu', (e) => { if (capture || ACTIONS.some((x) => kbBind(x.id) === 'Mouse2')) e.preventDefault(); });
  window.addEventListener('gamepadconnected', () => pollPads());
  pollPads();
}

// ---------------- controllers ----------------
let polling = false;
const held = new Map<string, number>(); // button (or stick direction) → when it was pressed / last repeated
const REPEAT_AFTER = 380, REPEAT_EVERY = 120;
function pollPads() {
  if (polling) return;
  polling = true;
  const tick = () => {
    const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
    if (!pads.length) { polling = false; held.clear(); return; }
    const now = performance.now();
    const down = new Set<string>();
    for (const p of pads) {
      p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) down.add(`b${i}`); });
      const [x = 0, y = 0] = p.axes;
      if (x < -0.6) down.add('sl'); if (x > 0.6) down.add('sr'); if (y < -0.6) down.add('su'); if (y > 0.6) down.add('sd');
    }
    for (const k of [...held.keys()]) if (!down.has(k)) held.delete(k);
    for (const k of down) {
      const t = held.get(k);
      const fresh = t === undefined;
      // moving repeats while held (buttons don't)
      const moving = k[0] === 's' || ['b12', 'b13', 'b14', 'b15'].includes(k) || ACTIONS.some((x) => ['up', 'down', 'left', 'right'].includes(x.id) && `b${padBind(x.id)}` === k);
      if (fresh) held.set(k, now + REPEAT_AFTER - REPEAT_EVERY);
      else if (!moving || now - t! < REPEAT_EVERY) continue;
      else held.set(k, now);
      if (k[0] === 's') { if (!capture) handler(({ sl: 'left', sr: 'right', su: 'up', sd: 'down' } as Record<string, Action>)[k], 'pad'); continue; }
      const i = Number(k.slice(1));
      if (capture && fresh) { const c = capture; capture = null; c('pad', i); continue; }
      if (capture) continue;
      const a = ACTIONS.find((x) => padBind(x.id) === i);
      if (a) handler(a.id, 'pad');
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---------------- the highlight (moving around the screen) ----------------
const CLICKABLE = 'button, [data-act], [data-cact], .card[data-zone]:not(.ghost), .cv-cell';
let focused: HTMLElement | null = null;
let focusKey = '';
let lastPos: { x: number; y: number } | null = null;

const keyOf = (el: HTMLElement) => {
  const d = el.dataset;
  if (d.zone) return `z:${d.zone}:${d.idx}`;
  return `a:${d.act ?? d.cact ?? ''}:${d.idx ?? d.id ?? d.mode ?? d.v ?? d.d ?? ''}:${(el.textContent ?? '').trim().slice(0, 24)}`;
};
const center = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

/** what you can press now: visible, enabled, and not covered by something on top (a window over the Shop, say) */
export function candidates(root: HTMLElement) {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(CLICKABLE)) {
    if ((el as HTMLButtonElement).disabled) continue;
    if (el.parentElement?.closest(CLICKABLE) && !el.matches('button')) continue; // (the clickable thing around it is the one)
    const r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
    const c = center(el);
    const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, c.x)), Math.min(innerHeight - 1, Math.max(0, c.y)));
    if (!hit || (hit !== el && !el.contains(hit) && !hit.contains(el))) continue;
    out.push(el);
  }
  return out;
}

function setFocus(el: HTMLElement | null) {
  focused?.classList.remove('pad-focus');
  focused = el;
  if (!el) return;
  el.classList.add('pad-focus');
  focusKey = keyOf(el);
  lastPos = center(el);
}
export const focusedEl = () => (focused && focused.isConnected ? focused : null);
export function clearFocus() { setFocus(null); focusKey = ''; }

/** after a redraw: the highlight finds its way back to the same thing (or the nearest) */
export function restoreFocus(root: HTMLElement) {
  if (!focusKey) return;
  if (focused?.isConnected) { focused.classList.add('pad-focus'); return; }
  const cs = candidates(root);
  const same = cs.find((el) => keyOf(el) === focusKey);
  if (same) { setFocus(same); return; }
  if (!lastPos || !cs.length) { setFocus(null); return; }
  const p = lastPos;
  setFocus(cs.reduce((a, b) => (Math.hypot(center(a).x - p.x, center(a).y - p.y) <= Math.hypot(center(b).x - p.x, center(b).y - p.y) ? a : b)));
}

/** move the highlight; the first press just shows it (on the screen's main button, if there is one) */
export function moveFocus(root: HTMLElement, dir: 'up' | 'down' | 'left' | 'right', start?: HTMLElement | null) {
  const cs = candidates(root);
  if (!cs.length) return;
  const cur = focusedEl();
  if (!cur || !cs.includes(cur)) { setFocus(start && cs.includes(start) ? start : cs[0]); return; }
  const from = center(cur);
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  let best: HTMLElement | null = null, score = Infinity;
  for (const el of cs) {
    if (el === cur) continue;
    const c = center(el);
    const along = (c.x - from.x) * dx + (c.y - from.y) * dy;
    if (along <= 4) continue;
    const across = Math.abs((c.x - from.x) * dy) + Math.abs((c.y - from.y) * dx);
    const s = along + across * 2.5;
    if (s < score) { score = s; best = el; }
  }
  if (best) { setFocus(best); best.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
}
