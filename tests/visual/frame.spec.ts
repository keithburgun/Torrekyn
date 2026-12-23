import { test, expect } from '@playwright/test';

/** itch.io shows the game in a fixed-size frame. iPads say they're a desktop Mac, so they get it too, larger than the
 *  part of the page on screen: the game must fit itself into the part of its frame that can be seen. */
test.use({ hasTouch: true, viewport: { width: 1180, height: 707 } });
for (const [name, w, h] of [['frame 1600x900', 1600, 900], ['frame 1210x720', 1210, 720]] as const) {
  test(`in a frame bigger than the tablet's screen, the whole game is visible (${name})`, async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== 'pc', 'sizes are set here');
    await page.route('http://localhost:5299/frame-test', (r) => r.fulfill({ contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;overflow-x:hidden;height:2000px"><div style="height:130px"></div><iframe src="${baseURL}" style="border:0;width:${w}px;height:${h}px"></iframe></body>` }));
    await page.goto('http://localhost:5299/frame-test');
    const stage = page.frameLocator('iframe').locator('#stage');
    await expect(stage).toBeVisible({ timeout: 20000 });
    const inView = async () => { const b = (await stage.boundingBox())!; return b.x >= -1 && b.y >= -1 && b.x + b.width <= 1181 && b.y + b.height <= 708 && b.width > 700; };
    await expect.poll(inView, { timeout: 8000 }).toBe(true);
    // scrolled down to the game: it still fits, and uses the extra room
    const before = (await stage.boundingBox())!.height;
    await page.evaluate(() => window.scrollTo(0, 130));
    await expect.poll(async () => (await inView()) && (await stage.boundingBox())!.height > before, { timeout: 8000 }).toBe(true);
  });
}
