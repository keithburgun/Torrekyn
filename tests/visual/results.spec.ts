/** 0.16.517: the results come in step by step: dark, hero, army and buttons; the word; the place; the rating; the stats. */
import { test, expect, type Page } from '@playwright/test';
test.use({ storageState: { cookies: [], origins: [] } });

async function end(page: Page, place: number, scenes = true) {
  await page.addInitScript((on) => { localStorage.setItem('torrekin-tutorial', 'seen'); localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}'); localStorage.setItem('torrekin-anomalies', 'off'); localStorage.setItem('torrekin-scenes', on ? 'on' : 'off'); sessionStorage.setItem('torrekin-sideways', '1'); }, scenes);
  await page.goto('/');
  await page.waitForSelector('#stage .logo');
  await page.evaluate((place) => {
    const w = window as any, a = w.torrekin;
    localStorage.setItem('torrekin-scenes', 'off'); a.newGame(); a.screen = 'hero'; a.render();
    (document.querySelector('[data-act="hero-pick"]') as HTMLElement).click();
    w.place = place;
  }, place);
  await page.waitForTimeout(900);
  await page.evaluate((on) => {
    localStorage.setItem('torrekin-scenes', on ? 'on' : 'off');
    const w = window as any, a = w.torrekin, me = a.me;
    me.discovers = []; me.trinketOffer = null; me.hand = []; me.placement = w.place; me.alive = w.place === 1; a.g.phase = 'over';
    me.record = { w: 5, l: 6, d: 1 };
    me.board = ['lich', 'returner', 'skel'].map((cardId, i) => ({ uid: 9000 + i, cardId, golden: false, atk: 5, hp: 6, kw: [], mem: {} }));
    a.showResults(a.g);
    w.first = {};
    const t0 = performance.now(), parts: Record<string, string> = { hero: '.over-hero', army: '.over-army-wrap', buttons: '.over-actions', word: '.over-res h2', place: '.over-place', rating: '.rating-change', s1: '.over-stat:nth-child(1)', s2: '.over-stat:nth-child(2)', s3: '.over-stat:nth-child(3)', s4: '.over-stat:nth-child(4)' };
    w.watch = setInterval(() => { for (const [k, q] of Object.entries(parts)) { const el = document.querySelector(q); if (!(k in w.first) && el && getComputedStyle(el).visibility === 'visible') w.first[k] = performance.now() - t0; } }, 8);
  }, scenes);
}

for (const [place, word] of [[5, 'Defeat'], [1, 'Victory!']] as const) {
  test(`${word}: in order, once, and a redraw in the middle carries on`, async ({ page }, info) => {
    await end(page, place);
    await page.waitForTimeout(1900);
    await page.evaluate(() => (window as any).torrekin.render());
    expect(await page.evaluate(() => Object.keys((window as any).first))).toEqual(['hero', 'army', 'buttons', 'word']);
    await expect(page.locator('.over-res h2')).toHaveText(word);
    await info.attach('word', { body: await page.screenshot(), contentType: 'image/png' });
    await page.waitForFunction(() => 's4' in (window as any).first);
    const f = await page.evaluate(() => (window as any).first);
    expect(Object.keys(f)).toEqual(['hero', 'army', 'buttons', 'word', 'place', 'rating', 's1', 's2', 's3', 's4']);
    expect(f.word - f.buttons).toBeGreaterThan(700);
    expect(f.place - f.word).toBeGreaterThan(400);
    expect(f.rating - f.place).toBeGreaterThan(400);
    await expect(page.locator('.over-modal.coming')).toHaveCount(0);
    // (and nothing moves again once it's all there)
    expect(await page.evaluate(() => document.querySelector('.over-modal')!.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length)).toBe(0);
    await page.evaluate(() => { const w = window as any; w.first = {}; w.torrekin.render(); });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => Object.keys((window as any).first).length)).toBe(10);
  });
}

test('Space or a tap shows the rest at once, without pressing Play Again; no steps with Transitions off', async ({ page }) => {
  await end(page, 5);
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => [(window as any).torrekin.screen, Object.keys((window as any).first).length])).toEqual(['over', 10]);
  await end(page, 5);
  await page.waitForTimeout(700);
  await page.locator('.over-hero').click();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => [(window as any).torrekin.screen, Object.keys((window as any).first).length])).toEqual(['over', 10]);
});

test('Transitions off: everything at once', async ({ page }) => {
  await end(page, 2, false);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => Object.keys((window as any).first).length)).toBe(10);
});
