/**
 * Oren Bark's D6 Potion: a 3D die bounces in from the bottom-right corner, tumbles, lands showing the roll,
 * "+N Gold!" floats up from it, and it fades out. The die is a low-poly model ("Low poly dice (with LODs)",
 * OpenGameArt, dicea_LOD1: ivory body, inset black pips) drawn with a tiny WebGL renderer; where WebGL isn't
 * available it falls back to a CSS 3D cube.
 */
import { sfx } from './sfx';
import { DIE_DOT, DIE_IDX, DIE_NOR, DIE_POS } from './diceModel';

type M3 = number[]; // 3x3, row-major
const mul = (a: M3, b: M3): M3 => {
  const o: M3 = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return o;
};
const rot = (ax: number[], ang: number): M3 => {
  const l = Math.hypot(ax[0], ax[1], ax[2]);
  const [x, y, z] = ax.map((v) => v / l);
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c];
};
const deg = Math.PI / 180;
// the turn that brings each number's face toward the viewer (+Z); the model has 1 on +Y, 2 on -X, 3 on +Z,
// 4 on -Z, 5 on +X, 6 on -Y
const FACE_UP: Record<number, M3> = {
  1: rot([1, 0, 0], 90 * deg), 6: rot([1, 0, 0], -90 * deg), 3: rot([0, 0, 1], 0), 4: rot([0, 1, 0], 180 * deg),
  5: rot([0, 1, 0], -90 * deg), 2: rot([0, 1, 0], 90 * deg),
};
// seen a little from the front and side, so its edges and two more faces show (like the model's own preview)
const VIEW = mul(rot([1, 0, 0], 24 * deg), mul(rot([0, 1, 0], -20 * deg), rot([0, 0, 1], -12 * deg)));

const VS = `
attribute vec3 p; attribute vec3 n; attribute float d; uniform mat3 m; varying vec3 vn; varying float vd;
void main() { vec3 q = m * p; vn = m * n; vd = d; gl_Position = vec4(q.xy * 1.08, -q.z * 0.5, 1.0 - q.z * 0.14); }`;
const FS = `
precision mediump float; varying vec3 vn; varying float vd;
void main() {
  vec3 N = normalize(vn); vec3 L = normalize(vec3(-0.35, 0.45, 0.9)); vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  vec3 base = mix(vec3(0.95, 0.93, 0.87), vec3(0.04, 0.04, 0.05), vd);
  float dif = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), mix(60.0, 30.0, vd)) * mix(0.35, 0.25, vd);
  gl_FragColor = vec4(base * (0.42 + 0.62 * dif) + spec, 1.0);
}`;

/** a WebGL canvas drawing the die; draw(m) renders it turned by m (null where WebGL isn't available) */
function glDie(px: number): { canvas: HTMLCanvasElement; draw: (m: M3) => void } | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true }) as WebGLRenderingContext | null;
    if (!gl) return null;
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
    const um = gl.getUniformLocation(prog, 'm');
    gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, px, px); gl.clearColor(0, 0, 0, 0);
    return {
      canvas,
      draw(m) {
        // GLSL's mat3 is column-major: hand over the transpose of our row-major matrix
        gl.uniformMatrix3fv(um, false, new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]));
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, DIE_IDX.length, gl.UNSIGNED_SHORT, 0);
      },
    };
  } catch { return null; }
}

// CSS fallback: which face shows which number, and the cube's final turn that brings that face to the front
const FACES: { n: number; t: string }[] = [
  { n: 1, t: 'translateZ(var(--h))' },
  { n: 6, t: 'rotateY(180deg) translateZ(var(--h))' },
  { n: 3, t: 'rotateY(90deg) translateZ(var(--h))' },
  { n: 4, t: 'rotateY(-90deg) translateZ(var(--h))' },
  { n: 2, t: 'rotateX(90deg) translateZ(var(--h))' },
  { n: 5, t: 'rotateX(-90deg) translateZ(var(--h))' },
];
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
// pips on a 3x3 grid (index 0..8, reading order)
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** play the roll over the stage; `land` runs when the die settles (then the Gold goes in); resolves when it's gone */
export function rollDie(stage: HTMLElement, n: number, W: number, H: number, land: () => void): Promise<void> {
  const size = 208;
  const wrap = document.createElement('div');
  wrap.className = 'd6-wrap';
  wrap.style.setProperty('--s', `${size}px`);
  wrap.style.setProperty('--h', `${size / 2}px`);
  const gld = glDie(size * 2);
  if (gld) {
    wrap.innerHTML = '<div class="d6-shadow"></div>';
    gld.canvas.className = 'd6-gl';
    wrap.appendChild(gld.canvas);
  } else {
    wrap.innerHTML = `<div class="d6-shadow"></div><div class="d6">${FACES.map((f) => `<div class="d6-face" style="transform:${f.t}">${
      Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f.n].includes(i) ? 'pip' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
  }
  stage.appendChild(wrap);
  const shadow = wrap.firstElementChild as HTMLElement;
  const cube = wrap.lastElementChild as HTMLElement;
  // Seen from straight above a table: tossed in from the bottom-right corner (high up, so a little bigger), it
  // drops onto the table (10% smaller), bounces three times, each lower and shorter, and comes to rest in the middle.
  // Bigger = higher; it never leaves the screen.
  const m = size * 0.95; // keeps the whole die on screen at its biggest (a tumbling cube reaches past its square)
  const sx = W - m, sy = H - m;
  const ex = W * 0.5, ey = H * 0.47;
  const P = (f: number) => ({ x: sx + (ex - sx) * f, y: sy + (ey - sy) * f }); // how far along the throw
  // [time, distance along, height scale, easing into the next key]: falls (ease-in), rises (ease-out)
  const keys: [number, number, number, string][] = [
    [0.00, 0.00, 1.10, 'ease-in'], // in the air, coming down
    [0.34, 0.62, 1.00, 'ease-out'], // 1st hit
    [0.52, 0.80, 1.045, 'ease-in'],
    [0.68, 0.91, 1.00, 'ease-out'], // 2nd hit
    [0.78, 0.96, 1.015, 'ease-in'],
    [0.86, 0.99, 1.00, 'ease-out'], // 3rd hit
    [1.00, 1.00, 1.00, 'linear'], // slides to rest
  ];
  const dur = 2600;
  wrap.animate(keys.map(([t, f, k, e]) => {
    const p = P(f);
    return { offset: t, easing: e, transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(${k})` };
  }), { duration: dur, fill: 'forwards' });
  wrap.animate([{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1 }], { duration: dur, fill: 'forwards' });
  // its shadow: further off and fainter while it's up in the air
  shadow.animate(keys.map(([t, , k, e]) => {
    const up = (k - 1) * 10; // 0 on the table .. 1 at the start
    return { offset: t, easing: e, transform: `translate(${up * 26}px, ${up * 30}px)`, opacity: String(0.32 - up * 0.14) };
  }), { duration: dur, fill: 'forwards' });
  // it ends with the rolled number toward the viewer
  if (gld) {
    // one smooth roll: it turns forward along its path (from the bottom-right toward the middle), fast at first and
    // gently slowing to a stop just before it settles; the bounces only show in its height, not in jerks of the spin
    const left = (t: number) => Math.pow(Math.max(0, 1 - t / 0.92), 2.4); // share of the turn still to go
    const dx = (W * 0.5) - (W - m), dy = -((H * 0.47) - (H - m)); // the path on screen, y up
    const axis = [-dy, dx, 0.25 * (Math.random() - 0.5) * Math.hypot(dx, dy)]; // rolls forward, a slight sideways twist
    const turn = (2 + Math.random() * 0.5) * 2 * Math.PI;
    const yaw = (Math.random() < 0.5 ? -1 : 1) * 30 * deg;
    const t0 = performance.now();
    const frame = () => {
      const t = Math.min(1, (performance.now() - t0) / dur);
      const q = left(t);
      gld.draw(mul(rot(axis, -q * turn), mul(rot([0, 0, 1], q * yaw), mul(VIEW, FACE_UP[n]))));
      if (t < 1 && wrap.isConnected) requestAnimationFrame(frame);
    };
    frame();
  } else {
    const [rx, ry] = SHOW[n];
    cube.animate([
      { offset: 0, transform: `rotateX(${rx + 900 + 40}deg) rotateY(${ry + 540 + 30}deg) rotateZ(-160deg)` },
      { offset: 0.34, transform: `rotateX(${rx + 360 + 60}deg) rotateY(${ry + 180 + 25}deg) rotateZ(-40deg)` },
      { offset: 0.68, transform: `rotateX(${rx + 360 + 12}deg) rotateY(${ry + 360 - 8}deg) rotateZ(-8deg)` },
      { offset: 0.86, transform: `rotateX(${rx + 360 + 3}deg) rotateY(${ry + 360 - 2}deg) rotateZ(-2deg)` },
      { offset: 1, transform: `rotateX(${rx + 360}deg) rotateY(${ry + 360}deg) rotateZ(0deg)` },
    ], { duration: dur, easing: 'linear', fill: 'forwards' });
  }
  for (const t of [0.34, 0.68, 0.86]) window.setTimeout(() => sfx.deal(), dur * t);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      // landed: the number pops, "+N Gold!" floats up, the Gold goes in, then the die fades away
      wrap.classList.add('landed');
      const f = document.createElement('div');
      f.className = 'float-num fx-float gold d6-gold';
      f.textContent = `+${n} Gold!`;
      f.style.left = `${ex}px`;
      f.style.top = `${ey - size / 2 - 20}px`;
      stage.appendChild(f);
      window.setTimeout(() => f.remove(), 1600);
      sfx.buy();
      land();
      window.setTimeout(() => {
        wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }).finished.then(() => { wrap.remove(); resolve(); }).catch(() => { wrap.remove(); resolve(); });
      }, 1200);
    }, dur);
  });
}
