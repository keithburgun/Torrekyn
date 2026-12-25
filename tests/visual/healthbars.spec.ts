/** The player list's Health bars share one scale: the more Health, the longer the bar, whatever the hero started with. */
import { test, expect } from '@playwright/test';

test('Health bars get shorter down the player list', async ({ page }) => {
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
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const a = (window as any).torrekin, ps = a.g.players;
    [[99, 47], [60, 44], [60, 56], [50, 38], [50, 21], [58, 19]].forEach(([max, hp], i) => { if (ps[i]) { ps[i].maxHealth = max; ps[i].health = hp; } });
    a.render();
  });
  const w = await page.evaluate(() => [...document.querySelectorAll('.leader .hpbar div, .pstrip .hpbar div')].map((e) => parseFloat((e as HTMLElement).style.width)));
  expect(w.map((x) => Math.round(x * 0.99))).toEqual([56, 47, 44, 38, 21, 19]);
});
