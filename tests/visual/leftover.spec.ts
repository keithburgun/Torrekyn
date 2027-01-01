/** Leaving a finished game for a new one. What the last battle of a finished game gave you must not pop up in the next game ("Shop units: +3 Health" on turn 1). */
import { test, expect } from '@playwright/test';

test('a new game shows nothing from the one before', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  const start = async () => {
    await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
    await page.waitForSelector('[data-act="hero-pick"]', { state: 'attached' });
    await page.waitForTimeout(300);
    await page.evaluate(() => (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click());
    await page.waitForFunction(() => (window as any).torrekin.screen === 'shop');
    await page.waitForTimeout(1500);
  };
  await start();
  // the last battle: Cursed Vines plays a Potato Gem, and you lose
  // (Continue is pressed twice: the match must still end only once)
  const ended = await page.evaluate(async () => {
    const a = (window as any).torrekin, me = a.g.players[0];
    const U = (uid: number, cardId: string, atk: number, hp: number) => ({ uid, cardId, golden: false, atk, hp, kw: [], mem: {} });
    me.board = [U(90001, 'cursed_vines', 1, 30)];
    me.gemBonus = { ancient_name_brambor: 1 };
    me.health = 1;
    for (const o of a.g.players.slice(1)) { o.board = [U(91000 + o.id, 'skel', 9, 900)]; }
    me.discovers = []; me.trinketOffer = null; me.trinkets = []; me.powers = [];
    a.runEndTurn();
    let ends = 0; const end = a.gameEnded.bind(a); a.gameEnded = (g: unknown) => { ends++; end(g); };
    const t0 = performance.now();
    while (a.screen !== 'over' && performance.now() - t0 < 40_000) { if (a.combat) a.combat.skip = true; const b = document.querySelector('.result-banner button') as HTMLElement | null; b?.click(); b?.click(); await new Promise((r) => setTimeout(r, 100)); }
    await new Promise((r) => setTimeout(r, 600));
    return { ends, screen: a.screen, health: me.health, gem: (me.shopBuff ?? []).length };
  });
  expect(ended).toEqual({ ends: 1, screen: 'over', gem: 1, health: expect.any(Number) });
  await page.evaluate(() => {
    (window as any).pops = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if ((n as HTMLElement).classList?.contains('float-num')) (window as any).pops.push(n.textContent); })
      .observe(document.body, { childList: true, subtree: true });
  });
  await start();
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => (window as any).pops)).toEqual([]);
});
