import spriteIndex from './sfx-sprite.json';
/**
 * Sound: recorded effects (public/sfx, .mp3) with small synthesized ones (Web Audio) where there's no recording,
 * and music (public/music). Audio starts only after the player's first tap/click, as browsers require.
 * Mute (the corner button), and Sound Effects and Music each on/off with their own volume, are remembered per device.
 *
 *   speakers <- out (mute) <- sfxBus (effects volume) <- synth, samples
 *                          <- musicBus (music volume) <- the music
 */
let ctx: AudioContext | null = null;
/** the synthesized sounds' level (into the effects bus) */
let master: GainNode | null = null;
let out: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let sampleBus: GainNode | null = null;
let muted = false;
try { muted = localStorage.getItem('torrekin-muted') === '1'; } catch { /* storage unavailable */ }

/** Options: Sound Effects and Music, each on/off and a volume (0-100) */
export interface AudioPrefs { sfxOn: boolean; sfxVol: number; musicOn: boolean; musicVol: number }
let prefs: AudioPrefs = { sfxOn: true, sfxVol: 80, musicOn: true, musicVol: 60 };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem('torrekin-audio') ?? '{}') }; } catch { /* default */ }
export const audioPrefs = () => ({ ...prefs });
export function setAudioPrefs(p: Partial<AudioPrefs>) {
  prefs = { ...prefs, ...p };
  prefs.sfxVol = Math.max(0, Math.min(100, Math.round(prefs.sfxVol)));
  prefs.musicVol = Math.max(0, Math.min(100, Math.round(prefs.musicVol)));
  try { localStorage.setItem('torrekin-audio', JSON.stringify(prefs)); } catch { /* ignore */ }
  applyLevels();
  if (!muted) wake();
  syncMusic();
}
/** volume as heard: a curve, so the low end of the scale isn't all near-silent */
const level = (v: number) => (v / 100) ** 1.6;
function applyLevels() {
  if (!ctx) return;
  const at = ctx.currentTime;
  out?.gain.setTargetAtTime(muted ? 0 : 1, at, 0.02);
  sfxBus?.gain.setTargetAtTime(prefs.sfxOn ? level(prefs.sfxVol) : 0, at, 0.02);
  musicBus?.gain.setTargetAtTime(prefs.musicOn ? level(prefs.musicVol) * 0.7 : 0, at, 0.05);
}

const listeners = new Set<(m: boolean) => void>();
type AnyState = AudioContextState | 'interrupted';
/** for the Sound line in Options: what the sound engine is doing on this device */
const stats = { made: 0, played: 0, skipped: 0, errors: 0, lastError: '' };


function create() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try { void ctx?.close(); } catch { /* already closed */ }
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 1;
  out.connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = prefs.sfxOn ? level(prefs.sfxVol) : 0;
  sfxBus.connect(out);
  musicBus = ctx.createGain();
  musicBus.gain.value = prefs.musicOn ? level(prefs.musicVol) * 0.7 : 0;
  musicBus.connect(out);
  master = ctx.createGain();
  master.gain.value = 0.32;
  master.connect(sfxBus);
  sampleBus = ctx.createGain();
  sampleBus.gain.value = 0.55;
  sampleBus.connect(sfxBus);
  noiseBuf = null; voiceEnds = [];
  buffers.clear(); music = null; musicSrc = null;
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
  if (ctx && !preloaded) { preloaded = true; void load('sprite'); }
  syncMusic();
}
for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(ev, wake, { capture: true, passive: true });
// Try to start right away, so the title music plays without a click wherever that's allowed (the desktop and
// Android apps, and browsers that allow this site to play sound). If the browser says no, that try is thrown
// away and the first tap or key press starts the sound as before (a context made inside the tap: the surest
// way on iPhones).
let musicBytes: Promise<ArrayBuffer> | null = null;
function fetchMusic() {
  return (musicBytes ??= fetch(`${base()}music/title.mp3`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .catch((e) => { musicBytes = null; throw e; }));
}
if (typeof window !== 'undefined' && !muted) {
  setTimeout(() => {
    if (ctx || muted) return;
    if (prefs.musicOn) void fetchMusic().catch(() => undefined);
    create();
    const c = ctx as AudioContext | null;
    if (!c) return;
    void c.resume().catch(() => undefined);
    setTimeout(() => {
      if (c !== ctx) return;
      if (c.state === 'running') { if (!preloaded) { preloaded = true; void load('sprite'); } syncMusic(); return; }
      c.onstatechange = null;
      ctx = null; buffers.clear(); music = null; musicSrc = null;
      try { void c.close(); } catch { /* gone */ }
    }, 400);
  }, 0);
}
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
  applyLevels();
  if (!m) wake();
  syncMusic(); // unmuting is a click: start the sound here, where the browser allows it
  listeners.forEach((f) => f(m));
}
export function onMuteChange(f: (m: boolean) => void) { listeners.add(f); }

interface Tone { f: number; f2?: number; t?: number; d: number; type?: OscillatorType; v?: number; a?: number }

function tone(o: Tone) { try { toneRaw(o); } catch (e) { stats.errors++; stats.lastError = String((e as Error)?.message ?? e).slice(0, 80); } }
function toneRaw({ f, f2, t = 0, d, type = 'triangle', v = 0.5, a = 0.008 }: Tone) {
  if (!prefs.sfxOn) return;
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
  if (!prefs.sfxOn) return;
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

// ---------------- recorded sounds ----------------

/** the recordings: all in one file, public/sfx/sprite.mp3, at the times in sfx-sprite.json (tools/build_sfx.py makes both) */
export const SAMPLES = ['click', 'buy', 'sell', 'deploy', 'refresh', 'upgrade', 'power', 'hero_fx', 'deal', 'battle', 'to_shop', 'summon',
  'panel_open', 'panel_close', 'menu_go', 'reveal', 'achievement', 'win', 'lose', 'triple', 'ban', 'anomaly', 'hit', 'destroy', 'zap',
  'shield_break', 'taunt', 'reborn', 'gem', 'gem_land', 'frog_jump', 'tank', 'slash', 'slash2', 'bulldoze', 'mech_hit', 'robot', 'rev',
  'engine', 'bite', 'metal_whack', 'smash', 'whack', 'laser', 'arrow', 'catapult', 'throw', 'fire', 'chain', 'explosion', 'bomb', 'hack',
  'hack2', 'tech', 'soda', 'oil', 'heal', 'chest', 'door', 'scary', 'scary_face', 'skeleton', 'dark', 'phoenix', 'energy_shield', 'hammer',
  'till', 'winchip', 'eat', 'water', 'water_force', 'rain', 'servo', 'teleport', 'weird', 'weird2', 'weird3', 'caravan', 'drill', 'bounce',
  'fork', 'bump', 'stat_up', 'coin', 'fail', 'fanfare', 'laugh', 'barrier', 'gale', 'earthquake', 'slime', 'squid', 'squid_pop', 'roast',
  'lich_sap', 'chill', 'ice_wall', 'ice', 'scream', 'learn_spell', 'orb', 'back', 'brute', 'troggle', 'bomb_lay', 'blazing', 'bat', 'crush',
  'rush', 'guardian', 'kiss', 'rocket', 'rune', 'curse', 'abomination', 'current', 'ninja_jump', 'howl', 'note_a', 'note_b', 'note_c', 'note_d', 'note_e', 'note_f', 'note_g', 'octave'] as const;
export type SampleName = (typeof SAMPLES)[number];
const SPRITE = spriteIndex as unknown as Record<SampleName, [number, number]>;
/** some recordings are louder or quieter than the rest */
const SAMPLE_VOL: Partial<Record<SampleName, number>> = { deploy: 0.5, deal: 0.35, click: 0.8, hit: 0.8, battle: 0.9, win: 0.9, lose: 0.9, refresh: 0.7, gem_land: 0.7 };
const buffers = new Map<string, AudioBuffer | 'loading' | 'failed'>();
let preloaded = false;
const base = () => (import.meta.env.BASE_URL ?? './');
async function load(name: string) {
  const c = ctx;
  if (!c || buffers.has(name)) return;
  buffers.set(name, 'loading');
  try {
    const data = await (await fetch(`${base()}sfx/${name}.mp3`)).arrayBuffer();
    const buf = await new Promise<AudioBuffer>((res, rej) => { const r = c.decodeAudioData(data, res, rej); if (r && typeof (r as Promise<AudioBuffer>).then === 'function') (r as Promise<AudioBuffer>).then(res, rej); });
    if (c === ctx) buffers.set(name, buf);
  } catch { if (c === ctx) buffers.set(name, 'failed'); }
}

/** the same recording isn't started again within this long (so ten hits at once are one sound, not a roar) */
const SAME_SOUND_GAP = 100;
const sampleLast: Record<string, number> = {};
/** play a recording; false if it isn't loaded (yet) or effects are off, so the caller can fall back to a synth sound */
export function play(name: SampleName, o: { v?: number; rate?: number; t?: number } = {}): boolean {
  if (!prefs.sfxOn) return true; // (off: nothing plays, and nothing falls back either)
  const c = ensure();
  if (!c || !sampleBus) return false;
  const b = buffers.get('sprite');
  if (!b) { void load('sprite'); return false; }
  if (b === 'loading' || b === 'failed') return false;
  const now = performance.now();
  if (now - (sampleLast[name] ?? -1e9) < SAME_SOUND_GAP) return true;
  if (!room()) return true;
  sampleLast[name] = now;
  try {
    const [at, len] = SPRITE[name];
    const dur = len + 0.06; // (a little past its end: the gap after it is silent, and decoders may shift it a few ms)
    const src = c.createBufferSource();
    src.buffer = b;
    if (o.rate) src.playbackRate.value = o.rate;
    const g = c.createGain();
    g.gain.value = (o.v ?? 1) * (SAMPLE_VOL[name] ?? 1);
    src.connect(g).connect(sampleBus);
    track(src, [src, g], dur / (o.rate ?? 1) + (o.t ?? 0));
    src.start(c.currentTime + 0.005 + (o.t ?? 0), at, dur);
  } catch (e) { stats.errors++; stats.lastError = String((e as Error)?.message ?? e).slice(0, 80); }
  return true;
}

// ---------------- music ----------------

let music: AudioBuffer | 'loading' | 'failed' | null = null;
let musicSrc: AudioBufferSourceNode | null = null;
let musicGain: GainNode | null = null;
/** what should be playing now (set by the screens): the title theme, or nothing */
let musicWanted: 'title' | null = null;
export function setMusic(m: 'title' | null) {
  if (musicWanted === m) return;
  musicWanted = m;
  syncMusic();
}
function syncMusic() {
  const c = ctx;
  const want = musicWanted && !muted && prefs.musicOn;
  if (!want) {
    if (musicSrc && musicGain && c) {
      const s = musicSrc, g = musicGain;
      g.gain.setTargetAtTime(0, c.currentTime, 0.25);
      setTimeout(() => { try { s.stop(); s.disconnect(); g.disconnect(); } catch { /* gone */ } }, 1500);
    }
    musicSrc = null; musicGain = null;
    return;
  }
  if (!c || !musicBus || musicSrc) return;
  if (music === null) {
    music = 'loading';
    void (async () => {
      try {
        const data = (await fetchMusic()).slice(0);
        const buf = await new Promise<AudioBuffer>((res, rej) => { const r = c.decodeAudioData(data, res, rej); if (r && typeof (r as Promise<AudioBuffer>).then === 'function') (r as Promise<AudioBuffer>).then(res, rej); });
        if (c !== ctx) return;
        music = buf;
        syncMusic();
      } catch { if (c === ctx) music = 'failed'; }
    })();
    return;
  }
  if (music === 'loading' || music === 'failed') return;
  const src = c.createBufferSource();
  src.buffer = music;
  src.loop = true;
  const g = c.createGain();
  g.gain.setValueAtTime(0, c.currentTime);
  g.gain.setTargetAtTime(1, c.currentTime, 0.4);
  src.connect(g).connect(musicBus);
  src.start();
  musicSrc = src; musicGain = g;
}

let lastPlayed: Record<string, number> = {};
/** avoid stacking the same sound many times in one instant */
function throttle(name: string, ms: number) {
  const now = performance.now();
  if (now - (lastPlayed[name] ?? 0) < ms) return false;
  lastPlayed[name] = now;
  return true;
}

const synth = {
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
  /** a little white dot hops from a card to the one it gives something */
  dot() {
    tone({ f: 880, f2: 1320, d: 0.09, type: 'triangle', v: 0.16 });
    tone({ f: 1760, t: 0.05, d: 0.07, type: 'sine', v: 0.07 });
  },
  /** the whole Shop glows: something changed for everything in it */
  shopGlow() {
    [392, 587, 784, 1175].forEach((f, i) => tone({ f, t: i * 0.05, d: 0.45, type: 'sine', v: 0.13, a: 0.03 }));
    noise({ d: 0.5, v: 0.05, lp: 9000, hp: 3000 });
  },
  /** free Refreshes: a gust of air */
  /** something big and soft arriving (each Trinket offered): a low, quiet rush that sinks; `n`: a little higher each time */
  shoom(n = 0) {
    noise({ d: 0.3, v: 0.13, lp: 1500 + n * 250, hp: 60 });
    tone({ f: 190 + n * 22, f2: 62, d: 0.28, type: 'sine', v: 0.16, a: 0.05 });
  },
  gust() {
    noise({ d: 0.55, v: 0.32, lp: 7000, hp: 500 });
    noise({ t: 0.12, d: 0.4, v: 0.18, lp: 3000, hp: 250 });
    tone({ f: 300, f2: 900, d: 0.35, type: 'sine', v: 0.08 });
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

/** each sound's recording (a synthesized one plays until it has loaded, or if there's none) */
const USE: Partial<Record<keyof typeof synth, SampleName>> = {
  deploy: 'deploy', puff: 'summon', battle: 'battle', whoosh: 'to_shop', buy: 'buy', sell: 'sell', click: 'click', refresh: 'refresh',
  upgrade: 'upgrade', power: 'power', frogJump: 'frog_jump', deal: 'deal', heroFx: 'hero_fx', destroy: 'destroy', hit: 'hit', zap: 'zap',
  shieldBreak: 'shield_break', lightning: 'anomaly', reborn: 'reborn', triple: 'triple', achievement: 'achievement', ban: 'ban',
  reveal: 'reveal', win: 'win', lose: 'lose',
};
const callLast: Record<string, number> = {};
type Synth = typeof synth;
/** every sound: its recording if there is one (else the synthesized one), and never the same sound twice within 0.1 s */
export const sfx = Object.fromEntries(Object.entries(synth).map(([k, fn]) => [k, (...a: unknown[]) => {
  const now = performance.now();
  if (now - (callLast[k] ?? -1e9) < SAME_SOUND_GAP) return;
  callLast[k] = now;
  if (k === 'slam' && play('taunt', { t: (a[0] as number) ?? 0 })) return;
  const rec = USE[k as keyof Synth];
  if (rec && play(rec)) return;
  (fn as (...x: unknown[]) => void)(...a);
}])) as Synth;

// ---------------- units' own sounds ----------------

/** a unit's attack (otherwise the usual hit) */
const ATTACK: Record<string, SampleName> = {
  tank: 'tank', igloo_tank: 'tank', omar_evans: 'slash', assassin: 'slash', sickle: 'slash2',
  warmech: 'mech_hit', robo: 'robot', robolo: 'robot', robot_boy: 'robot', robot_boy_buddy: 'robot', left_twinbot: 'robot', right_twinbot: 'robot',
  mining_robot: 'robot', biker: 'rev', miner: 'rev', rumbler: 'engine', t_rex: 'brute', pit_dog: 'bite', growl: 'brute', howler: 'bite', spider: 'bite',
  assassin_bug: 'bite', razorfin: 'squid', devilsaur: 'brute', beetle: 'troggle', amalgam: 'abomination', miniboss: 'abomination', knight: 'metal_whack', royal_guard: 'metal_whack',
  bully: 'smash', bonker: 'whack',
};
/** a unit's shot at an enemy (otherwise the usual zap) */
const SHOT: Record<string, SampleName> = {
  sniper: 'laser', longbow: 'arrow', catapult: 'catapult', peebnup_bubber: 'throw', pyro: 'fire', hunter: 'chain', poison: 'explosion', bomb: 'bomb',
};
/** a unit's ability going off (in battle, or in the Shop) */
const ABILITY: Record<string, SampleName> = {
  poison: 'explosion', bomb: 'bomb', hack_factory: 'hack', stat_hacker: 'hack2', virus: 'hack2', exploit: 'hack2', computer: 'tech',
  scientist: 'tech', shopkeep: 'soda', scope: 'soda', strike_oil: 'oil', heal_up: 'heal', medic: 'heal', restore: 'heal', treasure: 'chest',
  item_shop: 'chest', trapdoor: 'door', mausoleum: 'door', ambush: 'scary', grover: 'scary_face', skeleton: 'skeleton', necromancer: 'dark',
  lich: 'lich_sap', witch: 'dark', phoenix: 'phoenix', shield_azure: 'guardian', shield_neutral: 'energy_shield', jeweler: 'hammer',
  builder: 'hammer', architect: 'hammer', the_mayor: 'till', bill_milton: 'till', investor: 'till', invest: 'till',
  free_marketeer: 'till', coin: 'coin', front_and_center: 'winchip', devour: 'eat', pepper: 'eat', wyvern: 'roast', splashmaster: 'water', lake: 'water',
  red_sea_snake: 'water_force', frost_beast: 'chill', igloo_tank: 'ice_wall', blue_dragon: 'ice', ocean_sky: 'rain', secret: 'teleport', paradox: 'weird',
  chaos: 'weird', mod: 'weird2', oddity: 'weird3', abandon: 'caravan', drill_sgt: 'drill', ballooneer: 'bounce', potato_lord: 'fork',
  ancient_name_brambor: 'fork', dj: 'octave', tom_judith: 'octave', warmech: 'mech_hit', miner: 'rev', catapult: 'catapult',
  sniper: 'laser', hunter: 'chain', pyro: 'fire', rumbler: 'earthquake', yip_kite: 'gale', larva: 'slime', avenger: 'squid_pop',
  howler: 'abomination', librarian: 'learn_spell', teacher: 'learn_spell', academic: 'learn_spell', orbo_pet: 'orb', bonker: 'bomb_lay',
  crystal_egg: 'bomb_lay', ash: 'blazing', vampire: 'bat', owl_summoner: 'bat', thicket: 'crush', haste: 'rush', royal_guard: 'guardian',
  roll_guard: 'guardian', hug: 'kiss', romance: 'kiss', aerial_drone: 'rocket', chosen_name: 'rune', ancient_name_neverending: 'rune',
  blessin: 'rune', this_glow: 'rune', cursed_vines: 'curse', vulnerability: 'curse', buzz_boink: 'current', archnode: 'current',
};
/** a hero's own power sound (otherwise the usual) */
const HERO_POWER: Record<string, SampleName> = { locas_clare: 'laugh' };
const NOTES: SampleName[] = ['note_c', 'note_d', 'note_e', 'note_f', 'note_g', 'note_a', 'note_b'];
const unitLast: Record<string, number> = {};
const gap = (k: string) => { const now = performance.now(); if (now - (unitLast[k] ?? -1e9) < SAME_SOUND_GAP) return false; unitLast[k] = now; return true; };
export const unitSfx = {
  /** an attack lands: units bump (and this unit's own sound, if it has one) */
  attack(cardId: string | undefined) { const s = cardId ? ATTACK[cardId] : undefined; if (s) play(s); if (!play('bump')) sfx.hit(); },
  /** a shot fired: true if this unit has its own sound (played) */
  shot(cardId: string | undefined) { const s = cardId ? SHOT[cardId] : undefined; return !!s && play(s); },
  /** an ability goes off: true if this unit has its own sound (played) */
  ability(cardId: string | undefined) {
    if (!cardId || !gap(`a:${cardId}`)) return false;
    // Band Leader: a note
    if (cardId === 'songstress') return play(NOTES[Math.floor(Math.random() * NOTES.length)]);
    const s = ABILITY[cardId];
    return !!s && play(s);
  },
  /** Green Ninja jumps into the battle */
  ninjaJump() { play('ninja_jump'); },
  /** you Discover a card: the activate sound */
  discover() { if (!play('power')) sfx.power(); },
  /** a UI button: a quiet click */
  uiClick() { if (!play('click', { v: 0.5 })) tone({ f: 1800, d: 0.03, type: 'sine', v: 0.06 }); },
  /** a hero power used */
  heroPower(id: string | undefined) { const s = id ? HERO_POWER[id] : undefined; if (s && play(s)) return; sfx.power(); },
  /** a Spell cast: its own sound (Coin, Soda...), else Orb when it's cast on a unit, else Learn_Spell */
  cast(cardId: string, onUnit = false) { if (!this.ability(cardId) && !play(onUnit ? 'orb' : 'learn_spell')) sfx.power(); },
  /** something you tried can't be done (not enough Gold...) */
  fail() { play('fail'); },
  /** a unit gains Bubble */
  bubble() { play('barrier'); },
  /** first place! */
  fanfare() { play('fanfare'); },
  /** you get a Spell */
  spell() { play('gem'); },
  /** stats go up (from a Spell or an effect): Quest's jingle, at most every 0.4 s */
  statUp() { if (gap('statUp400') ) { unitLast.statUp400 = performance.now() + 300; play('stat_up'); } },
  /** a Gem flies to its unit, and lands */
  gem() { if (!play('gem')) sfx.buy(); },
  gemLand() { play('gem_land'); },
  /** menus */
  panelOpen() { play('panel_open'); },
  panelClose() { if (!play('back')) play('panel_close'); },
  menuGo() { if (!play('menu_go')) sfx.click(); },
};

/** (for checking the sound from the browser console) */
(window as unknown as { torrekinSound: unknown }).torrekinSound = { play, setMusic, soundStatus, prefs: audioPrefs, loaded: () => [...buffers.entries()].map(([k, v]) => `${k}:${typeof v === 'string' ? v : 'ok'}`), music: () => (music && typeof music !== 'string' ? 'ok' : music) + (musicSrc ? ' playing' : '') };
