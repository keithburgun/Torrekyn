/** Builder at End of Turn: each Gem that hops out of it stays on screen as the next one comes. */
import { test, expect } from '@playwright/test';

test('Builder: the first Gem does not vanish when the second one comes out', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
  await page.waitForTimeout(500);
  await page.locator('[data-act="hero-pick"]').first().click();
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0], w = window as any;
    me.hero = 'kerrick'; me.powers = ['kerrick']; me.discovers = []; me.trinketOffer = null;
    const U = (uid: number, cardId: string, golden = false) => ({ uid, cardId, golden, atk: 1, hp: 50, kw: [], mem: {} });
    me.board = [U(90001, 'builder', true)]; // (Golden: 4 Gems)
    me.hand = [U(90002, 'skel')];
    a.commit();
    // every frame until the battle: how many new cards can be seen
    w.seen = [];
    const look = () => {
      if (a.screen !== 'shop') return;
      const news = me.hand.filter((u: any) => u.uid !== 90002).length;
      if (news) w.seen.push([...document.querySelectorAll<HTMLElement>('#stage .fx-gain-fly, #stage .card.in-hand')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.dataset.id !== '90002' && !e.classList.contains('ghost')).length);
      requestAnimationFrame(look);
    };
    a.endTurn();
    look();
  });
  await page.waitForFunction(() => (window as any).torrekin.screen !== 'shop', undefined, { timeout: 20000 });
  const seen: number[] = await page.evaluate(() => (window as any).seen);
  expect(Math.max(...seen)).toBe(4);
  for (let i = 1; i < seen.length; i++) expect(seen[i], `frame ${i} of ${seen.join('')}`).toBeGreaterThanOrEqual(seen[i - 1]);
});
