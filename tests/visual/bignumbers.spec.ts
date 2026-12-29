/** Long stats (888, 1.5k, 12.8k, 128k) on the large cards stay inside the card and clear of the faction's name. */
import { test, expect } from '@playwright/test';

test('long stats fit their corners on the large cards', async ({ page }) => {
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
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.discovers = []; me.trinketOffer = null;
    me.board = [[888, 888], [1500, 9900], [12800, 15600], [888000, 128000], [1.5e6, 12.8e6]].map(([atk, hp], i) =>
      ({ uid: 9000 + i, cardId: i % 2 ? 'returner' : 'lich', golden: i % 2 === 1, atk, hp, kw: [], mem: {} }));
    me.place = 1; a.g.phase = 'over'; a.screen = 'over'; a.render();
  });
  await expect(page.locator('.over-card .bigcard')).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
  const bad = await page.evaluate(() => [...document.querySelectorAll('.over-card .bigcard')].flatMap((c) => {
    const ink = (s: string) => { const r = document.createRange(); r.selectNodeContents(c.querySelector(s)!); return r.getBoundingClientRect(); };
    const card = c.getBoundingClientRect(), name = c.querySelector('.tribe span')!.getBoundingClientRect(), a = ink('.stat.atk > span'), h = ink('.stat.hp > span');
    return a.left > card.left && a.right <= name.left + 1 && h.left >= name.right - 1 && h.right < card.right ? [] : [`${c.querySelector('.atk')!.textContent}/${c.querySelector('.hp')!.textContent}`];
  }));
  expect(bad).toEqual([]);
});
