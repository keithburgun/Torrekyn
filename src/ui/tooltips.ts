/**
 * Every hover tooltip in the game's own style (the boxed panel the Base Damage explanation uses), instead of the
 * browser's native ones. Anything rendered with a `title` attribute keeps working: the first time the pointer
 * reaches it, the title moves to `data-tip` (so the browser no longer shows its own box) and our tip shows instead.
 * One shared tip element lives on the stage, placed above the hovered thing (below it when there's no room), kept
 * inside the stage.
 */
export function installTooltips(stage: HTMLElement) {
  let tip: HTMLElement | null = null;
  let on: HTMLElement | null = null;
  let timer = 0;

  const hide = () => {
    clearTimeout(timer);
    on = null;
    if (tip) tip.style.display = 'none';
  };

  const show = (el: HTMLElement) => {
    const text = el.dataset.tip;
    if (!text || !el.isConnected) return;
    if (!tip || !tip.isConnected) {
      tip = document.createElement('div');
      tip.className = 'tip gtip';
      stage.appendChild(tip);
    }
    tip.textContent = text;
    tip.style.display = 'block';
    // stage coordinates (the stage is scaled to fit the window)
    const st = stage.getBoundingClientRect();
    const k = st.width / stage.offsetWidth || 1;
    const r = el.getBoundingClientRect();
    const cx = (r.left + r.width / 2 - st.left) / k;
    const top = (r.top - st.top) / k, bottom = (r.bottom - st.top) / k;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const gap = 8;
    let y = top - h - gap;
    if (y < 4) y = bottom + gap;
    const x = Math.max(4, Math.min(stage.offsetWidth - w - 4, cx - w / 2));
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.min(y, stage.offsetHeight - h - 4)}px`;
  };

  // titles become data-tip as soon as they're rendered, so the browser never shows its own box (even on an element
  // redrawn under a resting pointer)
  const strip = (root: Element) => {
    const all = root.matches('[title]') ? [root, ...root.querySelectorAll('[title]')] : [...root.querySelectorAll('[title]')];
    for (const el of all) { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) (el as HTMLElement).dataset.tip = t; }
  };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'attributes' && m.target instanceof Element) strip(m.target);
      for (const n of m.addedNodes) if (n instanceof Element) strip(n);
    }
    if (on && !on.isConnected) hide();
  }).observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
  strip(stage);

  stage.addEventListener('pointerover', (e) => {
    if ((e as PointerEvent).pointerType === 'touch') return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[title], [data-tip]');
    if (!el || !stage.contains(el)) { if (on) hide(); return; }
    if (el.hasAttribute('title')) {
      const t = el.getAttribute('title') ?? '';
      el.removeAttribute('title');
      if (t) el.dataset.tip = t;
    }
    if (el === on) return;
    hide();
    on = el;
    timer = window.setTimeout(() => show(el), 350);
  });
  stage.addEventListener('pointerout', (e) => {
    if (!on) return;
    const to = (e as PointerEvent).relatedTarget as Node | null;
    if (to && on.contains(to)) return;
    hide();
  });
  stage.addEventListener('pointerdown', hide, true);
  window.addEventListener('blur', hide);
}
