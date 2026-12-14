/**
 * Small synthesized sound effects (Web Audio, no files). Audio starts only after the player's
 * first tap/click, as browsers require. Mute is remembered per device.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
try { muted = localStorage.getItem('torrekin-muted') === '1'; } catch { /* storage unavailable */ }

const listeners = new Set<(m: boolean) => void>();
type AnyState = AudioContextState | 'interrupted';
/** for the Sound line in Options: what the sound engine is doing on this device */
const stats = { made: 0, played: 0, skipped: 0, errors: 0, lastError: '' };


function create() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try { void ctx?.close(); } catch { /* already closed */ }
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.32;
  master.connect(ctx.destination);
  noiseBuf = null; voiceEnds = [];
  stats.made++;
  // if the browser pauses it (another tab or app took the audio, the device changed), start it again at once
  const c = ctx;
  c.onstatechange = () => { if (c === ctx && !muted && !document.hidden && c.state !== 'running' && (c.state as AnyState) !== 'closed') void c.resume().catch(() => undefined); };
}

/** One shared 2-second noise buffer per context (noise sounds play a random slice of it) instead of a new
 *  buffer for every hit, and a cap on how many sounds play at once: a long battle used to pile up hundreds
 *  of short-lived nodes and buffers, more than slower machines' audio could keep up with. */
let noiseBuf: AudioBuffer | null = null;
/** when each playing sound ends (page time, ms): counted by the page's own clock, not from 'ended' events
 *  or the audio clock, so nothing a browser does can leave the count stuck full */
let voiceEnds: number[] = [];
const MAX_VOICES = 32;
function room() {
  const now = performance.now();
  voiceEnds = voiceEnds.filter((e) => e > now);
  if (voiceEnds.length < MAX_VOICES) return true;
  stats.skipped++;
  return false;
}
function getNoise(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
/** a finished sound's nodes are disconnected, so nothing lingers in the audio graph */
function track(src: AudioScheduledSourceNode, nodes: AudioNode[], secs: number) {
  voiceEnds.push(performance.now() + secs * 1000);
  stats.played++;
  src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } };
}

function ensure(): AudioContext | null {
  if (muted) return null;
  if (!ctx || (ctx.state as AnyState) === 'closed') create();
  if (!ctx) return null;
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  return ctx;
}

// (v0.16.72-81 also rebuilt the audio when its clock seemed to stop. If a browser's audio clock idles while
// nothing plays, that would tear the sound down over and over, and a rebuilt one can't start without a click:
// removed, as the likeliest cause of sound going silent in the Claude app.)

/** Browsers only let audio start (or start again, after it was suspended) inside a tap, click or key press,
 *  so every one of them checks that the sound is still running, not just the first. */
function wake() {
  if (muted) return;
  if (!ctx || (ctx.state as AnyState) === 'closed') create();
  if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
}
for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(ev, wake, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined); });

export function isMuted() { return muted; }
/** one line for Options: is sound working here, and if not, why */
export function soundStatus(): string {
  if (muted) return 'Off';
  if (!ctx) return 'Not started yet (click anywhere)';
  const st = ctx.state as string;
  let s = `${st} · clock ${ctx.currentTime.toFixed(1)}s · ${stats.played} played`;
  if (stats.skipped) s += ` · ${stats.skipped} skipped`;
  if (stats.made > 1) s += ` · restarted ${stats.made - 1}x`;
  if (stats.errors) s += ` · ${stats.errors} errors (${stats.lastError})`;
  return s;
}
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('torrekin-muted', m ? '1' : '0'); } catch { /* ignore */ }
  if (master) master.gain.value = m ? 0 : 0.32;
  if (!m) wake(); // unmuting is a click: start the sound here, where the browser allows it
  listeners.forEach((f) => f(m));
}
export function onMuteChange(f: (m: boolean) => void) { listeners.add(f); }

interface Tone { f: number; f2?: number; t?: number; d: number; type?: OscillatorType; v?: number; a?: number }

function tone(o: Tone) { try { toneRaw(o); } catch (e) { stats.errors++; stats.lastError = String((e as Error)?.message ?? e).slice(0, 80); } }
function toneRaw({ f, f2, t = 0, d, type = 'triangle', v = 0.5, a = 0.008 }: Tone) {
  const c = ensure();
  if (!c || !master || !room()) return;
  const now = c.currentTime + 0.01 + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + d);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(v, now + a);
  g.gain.exponentialRampToValueAtTime(0.0001, now + d);
  o.connect(g).connect(master);
  track(o, [o, g], t + d + 0.05);
  o.start(now);
  o.stop(now + d + 0.05);
}

type Noise = { t?: number; d: number; v?: number; lp?: number; hp?: number };
function noise(o: Noise) { try { noiseRaw(o); } catch (e) { stats.errors++; stats.lastError = String((e as Error)?.message ?? e).slice(0, 80); } }
function noiseRaw({ t = 0, d, v = 0.4, lp = 2000, hp = 0 }: Noise) {
  const c = ensure();
  if (!c || !master || !room()) return;
  const now = c.currentTime + 0.01 + t;
  const src = c.createBufferSource();
  src.buffer = getNoise(c);
  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.setValueAtTime(lp, now);
  low.frequency.exponentialRampToValueAtTime(Math.max(80, lp / 6), now + d);
  const high = c.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = Math.max(10, hp);
  const g = c.createGain();
  g.gain.setValueAtTime(v, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + d);
  src.connect(low).connect(high).connect(g).connect(master);
  track(src, [src, low, high, g], t + d + 0.02);
  src.start(now, Math.random() * Math.max(0, 2 - d - 0.05), d + 0.02);
}

let lastPlayed: Record<string, number> = {};
/** avoid stacking the same sound many times in one instant */
function throttle(name: string, ms: number) {
  const now = performance.now();
  if (now - (lastPlayed[name] ?? 0) < ms) return false;
  lastPlayed[name] = now;
  return true;
}

export const sfx = {
  /** a card lands on the board */
  deploy() {
    if (!throttle('deploy', 60)) return;
    tone({ f: 523, d: 0.12, type: 'triangle', v: 0.45 });
    tone({ f: 784, t: 0.07, d: 0.18, type: 'triangle', v: 0.4 });
    tone({ f: 1568, t: 0.12, d: 0.22, type: 'sine', v: 0.18 });
    noise({ d: 0.08, v: 0.12, lp: 3000, hp: 800 });
  },
  /** a unit appears in a puff of smoke */
  puff() {
    if (!throttle('puff', 70)) return;
    noise({ d: 0.22, v: 0.22, lp: 2600, hp: 300 });
    tone({ f: 300, f2: 900, d: 0.16, type: 'sine', v: 0.18 });
    tone({ f: 1320, t: 0.08, d: 0.18, type: 'triangle', v: 0.12 });
  },
  /** shop -> battle: whoosh, then a big hit */
  battle() {
    noise({ d: 0.42, v: 0.22, lp: 7000, hp: 600 });
    tone({ f: 180, f2: 720, d: 0.4, type: 'sawtooth', v: 0.05 });
    noise({ t: 0.42, d: 0.5, v: 0.45, lp: 1400 });
    tone({ t: 0.42, f: 120, f2: 38, d: 0.7, type: 'sine', v: 0.9 });
    [262, 330, 392, 523].forEach((f) => tone({ t: 0.44, f, d: 0.9, type: 'sawtooth', v: 0.05, a: 0.01 }));
    [523, 659, 784].forEach((f, i) => tone({ t: 0.5 + i * 0.07, f, d: 0.5, type: 'triangle', v: 0.16 }));
  },
  /** battle -> shop */
  whoosh() {
    noise({ d: 0.38, v: 0.2, lp: 5000, hp: 400 });
    tone({ f: 660, f2: 990, d: 0.3, type: 'sine', v: 0.1 });
  },
  buy() {
    tone({ f: 988, d: 0.08, type: 'square', v: 0.16 });
    tone({ f: 1319, t: 0.06, d: 0.2, type: 'square', v: 0.14 });
  },
  sell() {
    tone({ f: 1319, d: 0.08, type: 'square', v: 0.14 });
    tone({ f: 988, t: 0.06, d: 0.1, type: 'square', v: 0.13 });
    tone({ f: 659, t: 0.12, d: 0.2, type: 'triangle', v: 0.25 });
  },
  click() {
    tone({ f: 660, f2: 880, d: 0.06, type: 'sine', v: 0.2 });
  },
  refresh() {
    tone({ f: 400, f2: 900, d: 0.16, type: 'sawtooth', v: 0.08 });
    noise({ d: 0.18, v: 0.12, lp: 5000, hp: 1500 });
  },
  upgrade() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: i * 0.07, d: 0.25, type: 'triangle', v: 0.35 }));
  },
  power() {
    tone({ f: 330, f2: 990, d: 0.25, type: 'sine', v: 0.35 });
    tone({ f: 1320, t: 0.12, d: 0.3, type: 'triangle', v: 0.15 });
  },
  /** a frog takes off (Airfrog): a quick rising boing */
  frogJump() {
    if (!throttle('frogJump', 60)) return;
    tone({ f: 260, f2: 820, d: 0.14, type: 'sine', v: 0.3 });
    tone({ f: 520, f2: 1300, d: 0.1, type: 'triangle', v: 0.08 });
  },
  /** a frog lands (Airfrog): a croaky two-note ribbit */
  ribbit() {
    if (!throttle('ribbit', 60)) return;
    [0, 0.11].forEach((t, i) => {
      tone({ f: 150 + i * 30, f2: 95 + i * 20, t, d: 0.075, type: 'sawtooth', v: 0.2, a: 0.004 });
      tone({ f: 300 + i * 60, f2: 190 + i * 40, t, d: 0.06, type: 'square', v: 0.07, a: 0.004 });
      noise({ t, d: 0.05, v: 0.12, lp: 900, hp: 150 });
    });
  },
  /** a gunshot (Longbow, Sniper) */
  shot() {
    noise({ d: 0.09, v: 0.35, lp: 3000, hp: 600 });
    tone({ f: 180, f2: 60, d: 0.1, type: 'square', v: 0.18 });
  },
  /** a card dealt into the Tavern: a soft flick */
  deal() {
    tone({ f: 1400, f2: 700, d: 0.05, type: 'triangle', v: 0.1 });
  },
  /** a hero power goes off by itself: a bright rising chime */
  heroFx() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: i * 0.07, d: 0.32, type: 'triangle', v: 0.22 }));
    tone({ f: 262, f2: 524, d: 0.4, type: 'sine', v: 0.25 });
  },
  /** a unit is destroyed */
  destroy() {
    if (!throttle('destroy', 90)) return;
    tone({ f: 420, f2: 70, d: 0.35, type: 'sawtooth', v: 0.18 });
    noise({ d: 0.3, v: 0.35, lp: 1800 });
  },
  hit() {
    if (!throttle('hit', 50)) return;
    tone({ f: 160, f2: 60, d: 0.14, type: 'sine', v: 0.6 });
    tone({ f: 420, f2: 140, d: 0.09, type: 'square', v: 0.12 });
    noise({ d: 0.08, v: 0.32, lp: 3200, hp: 300 });
  },
  zap() {
    if (!throttle('zap', 50)) return;
    tone({ f: 1400, f2: 300, d: 0.2, type: 'square', v: 0.14 });
  },
  shieldBreak() {
    if (!throttle('shield', 60)) return;
    [2093, 2637, 3136].forEach((f, i) => tone({ f, t: i * 0.025, d: 0.35, type: 'triangle', v: 0.16 }));
    noise({ d: 0.25, v: 0.25, lp: 9000, hp: 3000 });
  },
  /** a unit gains Taunt: a shield slammed down (a deep thud, a short metal clank) */
  slam(delay = 0) {
    tone({ f: 120, f2: 42, t: delay, d: 0.26, type: 'sine', v: 0.75, a: 0.003 });
    tone({ f: 240, f2: 90, t: delay, d: 0.12, type: 'square', v: 0.14, a: 0.002 });
    noise({ t: delay, d: 0.14, v: 0.45, lp: 1600, hp: 60 });
    [740, 1110, 1660].forEach((f, i) => tone({ f, t: delay + 0.005, d: 0.22 - i * 0.04, type: 'triangle', v: 0.07 }));
  },
  /** an Anomaly: a crack of lightning, then rolling thunder */
  lightning() {
    noise({ d: 0.18, v: 0.9, lp: 12000, hp: 1500 });
    noise({ t: 0.05, d: 0.12, v: 0.6, lp: 9000, hp: 800 });
    tone({ f: 1800, f2: 200, d: 0.15, type: 'sawtooth', v: 0.12, a: 0.002 });
    noise({ t: 0.12, d: 1.6, v: 0.55, lp: 400, hp: 20 });
    tone({ f: 70, f2: 38, t: 0.12, d: 1.4, type: 'sine', v: 0.5, a: 0.04 });
  },
  reborn() {
    [392, 523, 659, 784, 1047].forEach((f, i) => tone({ f, t: i * 0.06, d: 0.4, type: 'sine', v: 0.18 }));
  },
  /** three copies rushing together */
  tripleCharge() {
    tone({ f: 220, f2: 880, d: 0.65, type: 'sawtooth', v: 0.07 });
    tone({ f: 330, f2: 1320, d: 0.65, type: 'triangle', v: 0.16 });
    noise({ d: 0.6, v: 0.1, lp: 6000, hp: 2000 });
  },
  /** the golden reveal */
  triple() {
    noise({ d: 0.35, v: 0.35, lp: 4000 });
    tone({ f: 110, f2: 55, d: 0.5, type: 'sine', v: 0.7 });
    [523, 659, 784].forEach((f) => tone({ f, d: 1.3, type: 'triangle', v: 0.22, a: 0.02 }));
    [1047, 1319, 1568, 2093].forEach((f, i) => tone({ f, t: 0.12 + i * 0.08, d: 0.6, type: 'sine', v: 0.14 }));
    [2637, 3136, 3951].forEach((f, i) => tone({ f, t: 0.5 + i * 0.07, d: 0.4, type: 'sine', v: 0.08 }));
  },
  achievement() {
    tone({ f: 1175, d: 0.18, type: 'triangle', v: 0.3 });
    tone({ f: 1568, t: 0.1, d: 0.35, type: 'triangle', v: 0.3 });
    tone({ f: 2349, t: 0.18, d: 0.4, type: 'sine', v: 0.12 });
  },
  /** a banned tribe gets stamped */
  ban() {
    tone({ f: 140, f2: 50, d: 0.25, type: 'square', v: 0.18 });
    noise({ d: 0.15, v: 0.3, lp: 900 });
  },
  reveal() {
    tone({ f: 784, d: 0.15, type: 'triangle', v: 0.25 });
    tone({ f: 1175, t: 0.06, d: 0.25, type: 'sine', v: 0.18 });
  },
  win() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, t: i * 0.09, d: 0.35, type: 'triangle', v: 0.3 }));
  },
  lose() {
    [392, 330, 262, 196].forEach((f, i) => tone({ f, t: i * 0.12, d: 0.4, type: 'triangle', v: 0.25 }));
  },
};
