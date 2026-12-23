/** A new player's unlocks, through the real screens: a fresh save, a finished match, what it unlocked, Clear Data. */
import { test, expect, type Page } from '@playwright/test';

test.beforeEach(({ page: _p }, info) => { test.skip(info.project.name === 'phone-landscape', 'one wide and one tall size are enough'); });
type W = { torrekin: any };
const eva = <T,>(page: Page, f: (a: any) => T) => page.evaluate(`(${f.toString()})(window.torrekin)`) as Promise<T>;
const btn = (page: Page, t: string) => page.locator('button:visible', { hasText: new RegExp(`^\\s*${t}\\s*$`) }).first();
async function open(page: Page, init: Record<string, string> = {}) {
  await page.goto('/');
  await page.evaluate((o) => { localStorage.clear(); localStorage.setItem('torrekin-muted', '1'); for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, init);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as W).torrekin);
  await page.waitForTimeout(500);
}

test('a fresh save: Kerrick and five factions, then each finished match unlocks more', async ({ page }) => {
  await open(page);
  await expect(page.locator('.daily-btn')).toBeDisabled();
  await btn(page, 'New Game').click();
  await btn(page, 'Yes').click(); // (played before: no tutorial)
  await expect(page.locator('.an-label.out')).toHaveCount(0); // nothing banned: the others are locked
  await btn(page, 'Begin').click();
  expect(await eva(page, (a) => [a.screen, a.me.hero, a.g.noLesser, a.g.noGreater, a.g.anomaly ?? null, a.g.rating])).toEqual(['shop', 'kerrick', true, true, null, 800]);
  // finish it (last place: losing unlocks things too)
  await eva(page, (a) => { a.g.phase = 'over'; a.me.placement = 6; a.me.alive = false; a.screen = 'over'; a.gameEnded(a.g); a.commit(); });
  await btn(page, 'Play Again').click();
  await expect(page.locator('.unlock-screen')).toContainText('Choose Your Hero');
  await btn(page, 'Continue').click();
  await btn(page, 'Choose Your Hero').click();
  await expect(page.locator('[data-act="hero-pick"]')).toHaveCount(2);
});

test('closing the game on the results: the unlocks show next time, once', async ({ page }) => {
  await open(page, { 'torrekin-onboard': '{"n":3,"seen":2}', 'torrekin-tutorial': 'seen' });
  await expect(page.locator('.unlock-screen')).toContainText('Dragons');
  await btn(page, 'Continue').click();
  await expect(btn(page, 'New Game')).toBeVisible();
  await page.reload();
  await expect(btn(page, 'New Game')).toBeVisible();
});

test('a save from before unlocks existed has everything; Clear Data asks first, then starts over', async ({ page }) => {
  await open(page, { 'torrekin-rating': '{"rating":1400,"v":4,"games":30,"peak":1500,"history":[]}', 'torrekin-achievements': '{"unlocked":{"games1":5},"stats":{"games":30}}', 'torrekin-tutorial': 'seen', 'torrekin-audio': '{"sfxVol":30}' });
  await expect(page.locator('.daily-btn')).toBeEnabled();
  await page.locator('[data-act="options"]').click();
  await expect(page.locator('[data-act="unlock-all"]')).toHaveCount(0);
  await page.locator('[data-act="clear-data"]').click();
  await page.locator('[data-act="confirm-no"]').click();
  expect(await page.evaluate(() => localStorage.getItem('torrekin-rating'))).toContain('1400');
  await page.locator('[data-act="clear-data"]').click();
  await page.locator('[data-act="clear-yes"]').click();
  await expect(page.locator('.daily-btn')).toBeDisabled();
  await expect(page.locator('.rating-badge:visible').first()).toContainText('800');
  expect(await page.evaluate(() => [localStorage.getItem('torrekin-rating'), localStorage.getItem('torrekin-achievements'), localStorage.getItem('torrekin-audio')])).toEqual([null, null, '{"sfxVol":30}']);
});

test('Unlock Everything', async ({ page }) => {
  await open(page);
  await page.locator('[data-act="options"]').click();
  await page.locator('[data-act="unlock-all"]').click();
  await page.locator('[data-act="unlock-yes"]').click();
  await page.locator('[data-act="close-options"]').click();
  await expect(page.locator('.daily-btn')).toBeEnabled();
});
