import { test, expect } from '@playwright/test';

test('the player list shows what each army is mostly made of, fought or not', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-landscape', 'the game asks to turn the phone upright');
  await page.addInitScript(() => { localStorage.setItem('torrekin-onboard', JSON.stringify({ n: 10, seen: 10, all: true })); localStorage.setItem('torrekin-tutorial', 'seen'); });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => { const a = (window as any).torrekin; a.newGame(); a.screen = 'hero'; a.me.heroOffer = ['zara']; a.render(); });
  await page.locator('[data-act="hero-pick"]').first().click();
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const a = (window as any).torrekin; let n = 9000;
    const U = (cardId: string) => ({ uid: n++, cardId, golden: false, atk: 3, hp: 4, kw: [], mem: {} });
    a.g.players.forEach((p: any, i: number) => { p.board = (i === 2 ? ['warlock', 'ash'] : ['ash', 'lich', 'warlock']).map(U); });
    a.render();
  });
  const pc = info.project.name === 'pc', row = (id: number) => page.locator(`${pc ? '.leader .row' : '.pchip'}[data-id="${id}"]`);
  await expect(row(1).locator('.fac')).toHaveAttribute('aria-label', 'Playing: Neverending Party');
  await expect(row(2).locator('.fac.mixed svg')).toBeVisible();
  if (pc) {
    await row(1).locator('.fac').hover();
    await expect(row(1).locator('.fac .tip')).toBeVisible();
    await expect(row(1).locator('.fac .tip')).toHaveText('Playing: Neverending Party');
  }
  await row(2).click();
  await expect(page.locator('.ip-fac')).toContainText('Playing: Mixed Units');
});
