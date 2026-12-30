import { test, expect } from '@playwright/test';

test('Achievements: "all heroes" and "all factions" show which ones remain', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-landscape', 'the game asks to turn the phone upright');
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-onboard', JSON.stringify({ n: 10, seen: 10, all: true }));
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-achievements', JSON.stringify({ unlocked: {}, stats: { 'heroWin:zara': 1, 'tribeWin:dragons': 1 } }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window as any).torrekin.openStats('achievements'));
  const touch = info.project.name !== 'pc';
  for (const [i, has, not] of [[0, 'Clover', 'Zara'], [1, 'Brambor', 'Dragons']] as const) {
    const tile = page.locator('.ach[data-left]').nth(i);
    await tile.scrollIntoViewIfNeeded();
    if (touch) await tile.tap(); else await tile.hover();
    const tip = page.locator('.ach-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(has);
    await expect(tip).not.toContainText(not);
    const b = (await tip.boundingBox())!, v = page.viewportSize()!;
    expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height).toBe(true);
  }
});
