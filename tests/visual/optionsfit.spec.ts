/** Options fit on the screen: every button in it can be reached, whatever the screen's shape. */
import { test, expect } from '@playwright/test';

for (const [w, h] of [[390, 664], [360, 640], [375, 553], [430, 932], [820, 1180], [1024, 1366], [844, 390], [1366, 768]]) {
  test(`Options fit at ${w}x${h}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'pc', 'sizes are set here');
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await page.waitForFunction(() => !!(window as any).torrekin);
    await page.evaluate(() => { const a = (window as any).torrekin; a.options = true; a.render(); });
    await page.waitForTimeout(300);
    const out = await page.evaluate(() => [...document.querySelectorAll('.options h2, .options .btn')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth;
    }).map((e) => e.textContent));
    expect(out).toEqual([]);
  });
}
