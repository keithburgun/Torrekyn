import { installTooltips } from './ui/tooltips';
import { applyCursor } from './ui/cursor';
import { applyBg } from './ui/backdrop';
import { buildChrome } from './ui/chrome';
import './ui/styles.css';
import './ui/theme.css';
import { installDebug } from './ui/debug';
import { App } from './ui/app';
import { preloadArt } from './ui/view';
import { initUpdates } from './ui/update';
import { currentLayout, getMode, onLayoutChange, room } from './ui/layout';
import type { GameState } from './engine/types';

declare const __NO_UPDATES__: boolean;

interface Hot {
  ready?: (start: (data: { g?: GameState; screen?: string }) => void) => void;
  data?: { g?: GameState; screen?: string };
  snapshot?: (fn: () => unknown) => void;
}
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

installDebug();

const stage = document.getElementById('stage')!;
installTooltips(stage); // every hover tip in the game's own style (ui/tooltips.ts)
applyCursor(); // the pixel hand cursor, unless Options says Normal
applyBg(); // Options > Background: Happy (sunset) unless it says Sad
// the pressed-hand cursor while the left mouse button is down (theme.css html.pressing)
{
  const root = document.documentElement;
  const up = () => root.classList.remove('pressing');
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) root.classList.add('pressing'); }, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', up);
}

let lastSize: string | null = null;
/** the space inside the safe area (the viewport's padding keeps clear of notches and system bars) */
const viewport = document.getElementById('viewport')!;
function measure() {
  const cs = getComputedStyle(viewport);
  room.w = Math.max(1, viewport.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  room.h = Math.max(1, viewport.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
}
/** Inside another page's frame (itch.io), part of the frame can be off screen: iPads get itch's fixed-size desktop
 *  frame, wider than their screen. The game keeps to the part that can be seen. The browser says which part that is
 *  even when the other page is a different site. (Height only on touch screens: with a mouse, scrolling the page
 *  shouldn't resize the game.) */
if (window.parent !== window && 'IntersectionObserver' in window) {
  let timer = 0;
  let inset = '0px';
  let io: IntersectionObserver | undefined;
  const seen = (e: IntersectionObserverEntry) => {
    const W = window.innerWidth, H = window.innerHeight, r = e.intersectionRect;
    // mostly scrolled away (or hidden): leave the game as it is
    if (r.width < W * 0.35 || r.height < H * 0.35) return;
    const px = (n: number) => `${n < 2 ? 0 : Math.ceil(n)}px`;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const next = [touch ? px(r.top) : '0px', px(W - r.right), touch ? px(H - r.bottom) : '0px', px(r.left)].join(' ');
    if (next === inset) return;
    inset = next;
    viewport.style.inset = next;
    onResize();
  };
  const watch = () => {
    io?.disconnect();
    io = new IntersectionObserver((es) => {
      clearTimeout(timer);
      timer = window.setTimeout(() => seen(es[es.length - 1]), 150); // once the scrolling stops
    }, { threshold: Array.from({ length: 101 }, (_, i) => i / 100) });
    io.observe(document.documentElement);
  };
  watch();
  window.addEventListener('resize', watch);
}
function fit() {
  measure();
  const L = currentLayout();
  stage.style.width = `${L.W}px`;
  stage.style.height = `${L.H}px`;
  const s = Math.min(room.w / L.W, room.h / L.H);
  stage.style.transform = `scale(${s})`;
  const size = `${L.W}x${L.H}`;
  const changed = lastSize !== null && lastSize !== size;
  lastSize = size;
  return changed;
}
// Phones are laid out for portrait. A phone held sideways gets a prompt to turn it (desktops and
// tablets are unaffected, and choosing a layout in Options turns the prompt off).
const rotate = document.createElement('div');
rotate.id = 'rotate-prompt';
rotate.innerHTML = `<div class="rp-icon">📱</div><div class="rp-title">Turn your phone upright</div>
  <div class="rp-text">Torrekin is laid out for portrait on phones, so everything is big enough to read and tap.</div>
  <button class="btn" type="button">Play sideways anyway</button>`;
document.body.appendChild(rotate);
let sidewaysOk = false;
try { sidewaysOk = sessionStorage.getItem('torrekin-sideways') === '1'; } catch { /* ignore */ }
rotate.querySelector('button')!.addEventListener('click', () => {
  sidewaysOk = true;
  try { sessionStorage.setItem('torrekin-sideways', '1'); } catch { /* ignore */ }
  checkRotate();
});
function checkRotate() {
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 520;
  rotate.classList.toggle('show', phone && window.innerWidth > window.innerHeight && getMode() === 'auto' && !sidewaysOk);
}
checkRotate();
/** Typing in a text box (the Card Viewer's search) on a phone opens the keyboard, which shrinks the window: that
 *  used to re-pick the layout (the shortened window looks sideways), redraw the screen and so throw the text box
 *  and its keyboard away at once. While a text box has focus, a resize changes nothing; the screen catches up
 *  when you leave the box. */
const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !['button', 'checkbox', 'radio', 'file', 'range'].includes((a as HTMLInputElement).type); };
let resizedWhileTyping = false;
function onResize() {
  if (typing()) { resizedWhileTyping = true; return; }
  checkRotate(); if (fit()) appRef?.render();
}
/** Turning a phone: its first resize event often comes before the screen has its new size, so the game measured the
 *  in-between size, scaled itself down to it and kept the black bars (even after turning back). So it measures again
 *  as things settle, and on the phone's own rotation and viewport events too. */
let settleTimers: number[] = [];
function onResizeSettling() {
  onResize();
  for (const t of settleTimers) clearTimeout(t);
  settleTimers = [80, 250, 600, 1200].map((ms) => window.setTimeout(onResize, ms));
}
window.addEventListener('resize', onResizeSettling);
window.addEventListener('orientationchange', onResizeSettling);
screen.orientation?.addEventListener?.('change', onResizeSettling);
window.visualViewport?.addEventListener('resize', onResizeSettling);
// (coming back to the tab after turning the phone while it was in the background)
document.addEventListener('visibilitychange', () => { if (!document.hidden) onResizeSettling(); });
document.addEventListener('focusout', () => {
  if (!resizedWhileTyping) return;
  // after the keyboard has gone away
  setTimeout(() => { if (typing()) return; resizedWhileTyping = false; checkRotate(); if (fit()) appRef?.render(); }, 300);
});
fit();
let appRef: App | null = null;
onLayoutChange(() => { checkRotate(); fit(); appRef?.render(); });

function start(data: { g?: GameState; screen?: string } = {}) {
  const app = new App(stage);
  appRef = app;
  (window as unknown as { torrekin: App }).torrekin = app;
  // card frames, Bubble and faction plates as one seamless picture per look (see ui/chrome.ts)
  void buildChrome().then((ok) => { if (ok) { stage.classList.add('chrome-on'); app.render(); } });
  // when the page is updated while open in Claude, keep the game going
  if (data.g) app.resume(data.g);
  hot?.snapshot?.(() => ({ g: app.g, screen: app.screen }));
  setTimeout(preloadArt, 400); // card and hero art, in the background
}

if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});

if (!__NO_UPDATES__) initUpdates();
