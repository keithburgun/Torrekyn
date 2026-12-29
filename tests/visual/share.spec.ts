/** Share on the results screen: a full HD picture even from a small window, then a window you close with OK. */
import { test, expect } from '@playwright/test';

for (const [name, w, h] of [['landscape', 800, 450], ['portrait', 320, 640]] as const) {
  test(`Share copies a full HD ${name} screenshot and says so`, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'pc', 'sizes are set here');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: w, height: h });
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
      me.board = [[48, 15], [1500, 9900], [7, 128]].map(([atk, hp], i) => ({ uid: 9000 + i, cardId: ['lich', 'returner', 'poison'][i], golden: i === 1, atk, hp, kw: [], mem: {} }));
      me.placement = 1; a.g.phase = 'over'; a.screen = 'over'; a.render();
    });
    await page.waitForTimeout(1500);
    await page.locator('[data-act="share-shot"]').click();
    const box = page.locator('.confirm-box');
    await expect(box).toContainText('Screenshot copied to clipboard!', { timeout: 30000 });
    const { size, stage, b64 } = await page.evaluate(async () => {
      const blob = await (await navigator.clipboard.read())[0].getType('image/png');
      const bmp = await createImageBitmap(blob), st = document.querySelector('#stage') as HTMLElement;
      const b64 = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(blob); });
      return { size: [bmp.width, bmp.height], stage: [st.offsetWidth, st.offsetHeight], b64 };
    });
    await info.attach(`${name}.png`, { body: Buffer.from(b64.split(',')[1], 'base64'), contentType: 'image/png' });
    expect(Math.min(...size)).toBeGreaterThanOrEqual(1079);
    expect(size[0] / size[1]).toBeCloseTo(stage[0] / stage[1], 2);
    await box.getByText('OK', { exact: true }).click();
    await expect(box).toHaveCount(0);
  });
}
