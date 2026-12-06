/** the game's pixel hand cursor (theme.css html.hand-cursor), or the system's normal one: an Options choice, kept per device */
const KEY = 'torrekin.cursor';
export function handCursor(): boolean {
  try { return localStorage.getItem(KEY) !== 'normal'; } catch { return true; }
}
export function setHandCursor(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'hand' : 'normal'); } catch { /* (private mode: just this session) */ }
  document.documentElement.classList.toggle('hand-cursor', on);
}
/** at start-up: the saved choice */
export function applyCursor() { document.documentElement.classList.toggle('hand-cursor', handCursor()); }
