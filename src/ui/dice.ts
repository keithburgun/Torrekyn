/**
 * Oren Bark's D6 Potion: a real 3D toss. The whole screen is a table seen from straight above; the die is thrown in
 * from beyond the bottom-right corner, a little above the table, falls onto it, bounces and tumbles under a physics
 * engine (cannon-es), and comes to rest near the middle. Then "+N Gold!" pops and it fades out quickly.
 *
 * The roll is decided by the game, not by the physics: the toss is simulated first (in a few milliseconds), the face
 * that ends up on top is found, and the model is turned (a cube symmetry, so the physics is unchanged) so that face
 * shows the rolled number. The finished path is then shifted on the table so the die stops in the middle, and played
 * back in real time.
 *
 * The die is a low-poly model ("Low poly dice (with LODs)", OpenGameArt, dicea_LOD1: ivory body, inset black pips)
 * drawn with a tiny WebGL renderer; where WebGL isn't available, a CSS 3D cube does a simpler canned toss.
 */
import { Body, Box, ContactMaterial, Material, Plane, Vec3, World } from 'cannon-es';
import { sfx } from './sfx';
import { DIE_DOT, DIE_IDX, DIE_NOR, DIE_POS } from './diceModel';

type M3 = number[]; // 3x3, row-major
const mul = (a: M3, b: M3): M3 => {
  const o: M3 = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return o;
};
const rot = (ax: number[], ang: number): M3 => {
  const l = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  const [x, y, z] = ax.map((v) => v / l);
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c];
};
type Q = [number, number, number, number];
const quatM = (x: number, y: number, z: number, w: number): M3 => [
  1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
  2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
// which face of the model carries which number: 1 on +Y, 2 on -X, 3 on +Z, 4 on -Z, 5 on +X, 6 on -Y
const FACE: Record<number, number[]> = { 1: [0, 1, 0], 2: [-1, 0, 0], 3: [0, 0, 1], 4: [0, 0, -1], 5: [1, 0, 0], 6: [0, -1, 0] };

// ---- the table, in die units (the die is 1 across); world y points up the screen, z up out of it ----
const PX = 118; // screen pixels per die unit, on the table
const CAM = 16; // the camera's height above the table (die units): a little perspective, so a die up high looks bigger
const G = 20; // gravity (low, so the whole toss plays slow and floaty)
const STEP = 1 / 240;

type Frame = { t: number; x: number; y: number; z: number; q: Q };
type Toss = { frames: Frame[]; hits: number[]; end: Frame };

/** simulate one toss from (x0, y0) aimed along (dx, dy); null if it hasn't come to rest in time */
function simulate(x0: number, y0: number, dx: number, dy: number, speed: number, spin: number[], tilt: number[]): Toss | null {
  const world = new World({ gravity: new Vec3(0, 0, -G) });
  world.allowSleep = true;
  const table = new Material('table'), dieM = new Material('die');
  world.addContactMaterial(new ContactMaterial(table, dieM, { friction: 0.12, restitution: 0.45 })); // low friction: an impact turns spin into roll instead of stopping it dead
  world.addBody(new Body({ mass: 0, material: table, shape: new Plane() }));
  const die = new Body({ mass: 1, material: dieM, shape: new Box(new Vec3(0.5, 0.5, 0.5)), linearDamping: 0.05, angularDamping: 0.12 });
  die.allowSleep = true; die.sleepSpeedLimit = 0.05; die.sleepTimeLimit = 0.3; // only once it has really stopped
  die.position.set(x0, y0, 7); // thrown from high above the table (close to the camera)
  die.quaternion.setFromEuler(tilt[0], tilt[1], tilt[2]);
  const l = Math.hypot(dx, dy);
  die.velocity.set(dx / l * speed, dy / l * speed, 1.5);
  die.angularVelocity.set(spin[0], spin[1], spin[2]);
  world.addBody(die);
  const hits: number[] = [];
  let t = 0;
  die.addEventListener('collide', (e: { contact: { getImpactVelocityAlongNormal(): number } }) => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 2.2 && (!hits.length || t - hits[hits.length - 1] > 0.12)) hits.push(t);
  });
  const frames: Frame[] = [];
  const rec = () => frames.push({ t, x: die.position.x, y: die.position.y, z: die.position.z, q: [die.quaternion.x, die.quaternion.y, die.quaternion.z, die.quaternion.w] });
  rec();
  for (let i = 0; i < 6 / STEP; i++) {
    world.step(STEP);
    t += STEP;
    if (i % 2) rec();
    if (die.sleepState === Body.SLEEPING) { rec(); return { frames, hits, end: frames[frames.length - 1] }; }
  }
  return null;
}

/** a full-screen WebGL canvas that draws the die at a place and turn (null where WebGL isn't available) */
function glScene(W: number, H: number, bw = false) {
  try {
    const pr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * pr); canvas.height = Math.round(H * pr);
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true }) as WebGLRenderingContext | null;
    if (!gl) return null;
    // cam = (screen middle x, y on the table, camera height, half the table width seen); a point on the table maps
    // exactly onto its screen pixel, a point above it moves out from the middle and grows
    const VS = `
      attribute vec3 p; attribute vec3 n; attribute float d;
      uniform mat3 m; uniform vec3 at; uniform vec4 cam; varying vec3 vn; varying float vd;
      void main() {
        vec3 w = m * p + at; vn = m * n; vd = d;
        vec2 c = w.xy - cam.xy; float dist = cam.z - w.z;
        gl_Position = vec4(c.x / cam.w * cam.z, c.y / (cam.w * ${(H / W).toFixed(6)}) * cam.z, (dist / cam.z - 1.0) * dist, dist);
      }`;
    const FS = `
      precision mediump float; varying vec3 vn; varying float vd;
      void main() {
        vec3 N = normalize(vn); vec3 L = normalize(vec3(-0.35, 0.45, 0.9)); vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        vec3 base = mix(${bw ? 'vec3(0.95, 0.94, 0.91), vec3(0.06, 0.06, 0.07)' : 'vec3(0.98, 0.80, 0.18), vec3(0.10, 0.22, 0.72)'}, vd); // yellow body, blue pips (Gambler's: white, black pips)
        float dif = max(dot(N, L), 0.0);
        float spec = pow(max(dot(N, H), 0.0), mix(60.0, 30.0, vd)) * mix(0.35, 0.25, vd);
        gl_FragColor = vec4(base * (0.42 + 0.62 * dif) + spec, 1.0);
      }`;
    const sh = (type: number, src: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const attr = (data: number[], name: string, size: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(DIE_POS, 'p', 3); attr(DIE_NOR, 'n', 3); attr(DIE_DOT, 'd', 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(DIE_IDX), gl.STATIC_DRAW);
    const um = gl.getUniformLocation(prog, 'm'), ua = gl.getUniformLocation(prog, 'at'), uc = gl.getUniformLocation(prog, 'cam');
    gl.uniform4f(uc, W / PX / 2, H / PX / 2, CAM, W / PX / 2);
    gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0);
    return {
      canvas,
      draw(m: M3, x: number, y: number, z: number) {
        // GLSL's mat3 is column-major: hand over the transpose of our row-major matrix
        gl.uniformMatrix3fv(um, false, new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]));
        gl.uniform3f(ua, x, y, z);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, DIE_IDX.length, gl.UNSIGNED_SHORT, 0);
      },
    };
  } catch { return null; }
}

/** throw it: a few quick simulated tries, tuning the speed until one comes to rest about in the middle */
function toss(W: number, H: number): Toss | null {
  const Wd = W / PX, Hd = H / PX, cx = Wd / 2, cy = Hd / 2;
  const x0 = Wd + 0.9, y0 = -0.9; // just beyond the bottom-right corner
  const rnd = Math.random;
  let best: Toss | null = null, bestErr = Infinity;
  for (let attempt = 0; attempt < 6 && bestErr > 1.2; attempt++) {
    const dx = cx - x0 + (rnd() - 0.5) * 1.5, dy = cy - y0 + (rnd() - 0.5) * 1.0;
    const l = Math.hypot(dx, dy);
    // spin mostly forward, the way a thrown die rolls along its path, plus some random tumble
    const s = 6 + rnd() * 4;
    const spin = [-dy / l * s + (rnd() - 0.5) * 6, dx / l * s + (rnd() - 0.5) * 6, (rnd() - 0.5) * 8];
    const tilt = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
    let speed = 4;
    for (let k = 0; k < 4; k++) {
      const r = simulate(x0, y0, dx, dy, speed, spin, tilt);
      if (!r) break;
      const err = Math.hypot(r.end.x - cx, r.end.y - cy);
      if (err < bestErr && r.end.t < 5) { best = r; bestErr = err; }
      if (err < 1.2) break;
      const went = Math.hypot(r.end.x - x0, r.end.y - y0);
      speed *= Math.min(1.6, Math.max(0.6, Math.hypot(cx - x0, cy - y0) / Math.max(0.5, went)));
    }
  }
  return best;
}

/** how a roll is shown: Oren Bark's (yellow, "+N Gold!") or another's (Gambler: black and white, its own words) */
export interface DieLook { bw?: boolean; label?: string; jackpot?: boolean }

/** pixel-art confetti over the whole screen (a Gambler's JACKPOT) */
export function confetti(stage: HTMLElement, W: number, H: number) {
  const box = document.createElement('div');
  box.className = 'confetti';
  const cols = ['#e0441c', '#f2c419', '#2f7d4a', '#2c4fb8', '#f07cc4', '#f4f1e8', '#8a4fd6'];
  for (let i = 0; i < 140; i++) {
    const c = document.createElement('i');
    const s = 8 + 4 * Math.floor(Math.random() * 3);
    c.style.cssText = `left:${Math.random() * W}px;top:${-12 - Math.random() * H * 0.25}px;width:${s}px;height:${Math.round(s * (Math.random() < 0.5 ? 1 : 0.5))}px;background:${cols[i % cols.length]}`;
    box.appendChild(c);
    const dur = 1600 + Math.random() * 1400, drift = (Math.random() - 0.5) * 160;
    c.animate([{ transform: 'translate(0,0) rotate(0deg)' }, { transform: `translate(${drift}px, ${H + 80}px) rotate(${Math.random() < 0.5 ? 360 : -360}deg)` }],
      { duration: dur, delay: Math.random() * 500, easing: 'steps(24, end)', fill: 'forwards' });
  }
  stage.appendChild(box);
  window.setTimeout(() => box.remove(), 3600);
}

/** play the roll over the stage; `land` runs when the die settles (then the Gold goes in); resolves when it's gone */
export function rollDie(stage: HTMLElement, n: number, W: number, H: number, land: () => void, look: DieLook = {}): Promise<void> {
  const scene = glScene(W, H, look.bw);
  const best = scene ? toss(W, H) : null;
  if (!scene || !best) return cssRoll(stage, n, W, H, land, look);
  const { frames, hits, end } = best;
  const ox = W / PX / 2 - end.x, oy = H / PX / 2 - end.y; // the nudge onto the middle
  // which face of the die ended up on top, and the turn of the model that puts the rolled number there
  const E = quatM(...end.q);
  const upLocal = [E[6], E[7], E[8]]; // the table's up in the die's own frame
  const ai = [0, 1, 2].reduce((b, i) => (Math.abs(upLocal[i]) > Math.abs(upLocal[b]) ? i : b), 0);
  const up = [0, 0, 0]; up[ai] = Math.sign(upLocal[ai]);
  const f = FACE[n];
  const dot = f[0] * up[0] + f[1] * up[1] + f[2] * up[2];
  const R0: M3 = dot > 0.5 ? [1, 0, 0, 0, 1, 0, 0, 0, 1]
    : dot < -0.5 ? rot(f[0] ? [0, 1, 0] : [1, 0, 0], Math.PI)
      : rot([f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], Math.PI / 2);

  const wrap = document.createElement('div');
  wrap.className = 'd6-scene';
  const shadow = document.createElement('div');
  shadow.className = 'd6-shadow';
  shadow.style.width = shadow.style.height = `${PX}px`;
  scene.canvas.className = 'd6-gl';
  wrap.append(shadow, scene.canvas);
  stage.appendChild(wrap);

  for (const h of hits) window.setTimeout(() => sfx.deal(), h * 1000);
  let fi = 0;
  const at = (t: number): Frame => {
    while (fi < frames.length - 2 && frames[fi + 1].t <= t) fi++;
    const a = frames[fi], b = frames[fi + 1] ?? a;
    const u = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    let [bx, by, bz, bw] = b.q; // nlerp the turn (frames are 1/120 s apart)
    if (a.q[0] * bx + a.q[1] * by + a.q[2] * bz + a.q[3] * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const q: Q = [a.q[0] + (bx - a.q[0]) * u, a.q[1] + (by - a.q[1]) * u, a.q[2] + (bz - a.q[2]) * u, a.q[3] + (bw - a.q[3]) * u];
    const ql = Math.hypot(...q);
    return { t, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, q: [q[0] / ql, q[1] / ql, q[2] / ql, q[3] / ql] };
  };
  const show = (fr: Frame) => {
    const x = fr.x + ox, y = fr.y + oy;
    scene.draw(mul(quatM(...fr.q), R0), x, y, fr.z);
    // its shadow on the table: under it, pushed away from the light, bigger and fainter the higher it is
    const h = Math.max(0, fr.z - 0.5) * 0.7;
    shadow.style.transform = `translate(${x * PX - PX / 2 + h * 22}px, ${H - y * PX - PX / 2 + h * 26}px) scale(${1 + h * 0.12})`;
    shadow.style.opacity = String(Math.max(0.08, 0.34 - h * 0.08));
  };
  return new Promise((resolve) => {
    const t0 = performance.now();
    const frame = () => {
      if (!wrap.isConnected) { resolve(); return; }
      const t = (performance.now() - t0) / 1000;
      show(at(Math.min(t, end.t)));
      if (t < end.t) { requestAnimationFrame(frame); return; }
      // at rest: "+N Gold!" pops above it, the Gold goes in, and it fades out quickly
      const fl = document.createElement('div');
      fl.className = `float-num fx-float d6-gold ${look.bw ? 'd6-bw' : 'gold'}`;
      fl.textContent = look.label ?? `+${n} Gold!`;
      fl.style.left = `${W / 2}px`;
      fl.style.top = `${H / 2 - PX * 0.9}px`;
      stage.appendChild(fl);
      window.setTimeout(() => fl.remove(), 1600);
      sfx.buy();
      if (look.jackpot) confetti(stage, W, H);
      land();
      window.setTimeout(() => {
        wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }).finished
          .then(() => { wrap.remove(); resolve(); }).catch(() => { wrap.remove(); resolve(); });
      }, 650);
    };
    frame();
  });
}

// ---- CSS fallback (no WebGL): a canned toss of a CSS cube ----
const CSS_FACES: { n: number; t: string }[] = [
  { n: 1, t: 'translateZ(var(--h))' },
  { n: 6, t: 'rotateY(180deg) translateZ(var(--h))' },
  { n: 3, t: 'rotateY(90deg) translateZ(var(--h))' },
  { n: 4, t: 'rotateY(-90deg) translateZ(var(--h))' },
  { n: 2, t: 'rotateX(90deg) translateZ(var(--h))' },
  { n: 5, t: 'rotateX(-90deg) translateZ(var(--h))' },
];
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function cssRoll(stage: HTMLElement, n: number, W: number, H: number, land: () => void, look: DieLook = {}): Promise<void> {
  const size = 150;
  const wrap = document.createElement('div');
  wrap.className = `d6-wrap${look.bw ? ' bw' : ''}`;
  wrap.style.setProperty('--s', `${size}px`);
  wrap.style.setProperty('--h', `${size / 2}px`);
  wrap.innerHTML = `<div class="d6-shadow"></div><div class="d6">${CSS_FACES.map((f) => `<div class="d6-face" style="transform:${f.t}">${
    Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f.n].includes(i) ? 'pip' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
  stage.appendChild(wrap);
  const cube = wrap.lastElementChild as HTMLElement;
  const sx = W - size, sy = H - size, ex = W * 0.5, ey = H * 0.47;
  const P = (k: number) => `translate(${sx + (ex - sx) * k - size / 2}px, ${sy + (ey - sy) * k - size / 2}px)`;
  const dur = 1600;
  wrap.animate([
    { offset: 0, easing: 'ease-in', transform: `${P(0)} scale(1.1)` },
    { offset: 0.45, easing: 'ease-out', transform: `${P(0.7)} scale(1)` },
    { offset: 0.65, easing: 'ease-in', transform: `${P(0.88)} scale(1.03)` },
    { offset: 0.85, easing: 'ease-out', transform: `${P(1)} scale(1)` },
    { offset: 1, transform: `${P(1)} scale(1)` },
  ], { duration: dur, fill: 'forwards' });
  const [rx, ry] = SHOW[n];
  cube.animate([
    { offset: 0, transform: `rotateX(${rx + 540 + 40}deg) rotateY(${ry + 360 + 30}deg)` },
    { offset: 1, transform: `rotateX(${rx}deg) rotateY(${ry}deg)` },
  ], { duration: dur * 0.85, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'forwards' });
  return new Promise((resolve) => {
    window.setTimeout(() => {
      const f = document.createElement('div');
      f.className = `float-num fx-float d6-gold ${look.bw ? 'd6-bw' : 'gold'}`;
      f.textContent = look.label ?? `+${n} Gold!`;
      if (look.jackpot) confetti(stage, W, H);
      f.style.left = `${ex}px`;
      f.style.top = `${ey - size / 2 - 20}px`;
      stage.appendChild(f);
      window.setTimeout(() => f.remove(), 1600);
      sfx.buy();
      land();
      window.setTimeout(() => {
        wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }).finished.then(() => { wrap.remove(); resolve(); }).catch(() => { wrap.remove(); resolve(); });
      }, 650);
    }, dur);
  });
}
