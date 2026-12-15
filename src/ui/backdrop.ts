/** The gameplay background: Happy (Keith's sunset, the default) or Sad (the moonlit mountains). Saved per device. */
const KEY = 'torrekin-bg';
export function sadBg(): boolean {
  try { return localStorage.getItem(KEY) === 'sad'; } catch { return false; }
}
export function setSadBg(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'sad' : 'happy'); } catch { /* (private mode: just this session) */ }
  document.documentElement.classList.toggle('bg-sad', on);
}
/** at start-up: the saved choice */
export function applyBg() { document.documentElement.classList.toggle('bg-sad', sadBg()); }
