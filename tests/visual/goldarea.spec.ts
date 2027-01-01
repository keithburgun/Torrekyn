/** Phones: Gold, the quest box and the faction colours under it never overlap; next turn's Gold is on the Match screen. */
import { test, expect } from '@playwright/test';

test('phone: nothing overlaps under your Gold', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone');
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
  });
  for (const [width, height] of [[393, 852], [390, 664], [360, 640], [412, 915]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.waitForFunction(() => !!(window as any).torrekin);
    await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.render(); });
    await page.waitForSelector('[data-act="hero-pick"]'); // (once the dealt cards have covered the title)
    await page.waitForTimeout(400);
    await page.evaluate(() => (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click());
    await page.waitForTimeout(1200);
    const boxes = await page.evaluate(() => {
      const a = (window as any).torrekin, m = a.me;
      m.gold = 7; m.goldNextTurn = 1; m.discovers = []; m.trinketOffer = null;
      m.quests = [{ kind: 'bill', have: 3, need: 8, reward: 12 }, { kind: 'devotion', have: 1, need: 10, reward: 0 }, { kind: 'bill', have: 1, need: 8, reward: 12 }];
      a.render();
      return ['.gold-bar', '.quest-chip', '.tribes-chip:not(.anomaly-chip)', '.zone-plate.hand'].map((s) => { const r = document.querySelector(`#stage ${s}`)!.getBoundingClientRect(); return [r.top, r.bottom]; });
    });
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `${width}x${height}, box ${i}`).toBeGreaterThanOrEqual(boxes[i - 1][1]);
    expect(await page.locator('.gold-bar').textContent()).not.toContain('next turn');
    await page.evaluate(() => { const a = (window as any).torrekin; a.matchInfo = true; a.render(); });
    await expect(page.locator('.match-panel')).toContainText('+1 Gold next turn');
  }
});
