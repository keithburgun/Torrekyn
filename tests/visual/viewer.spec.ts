/** The Card Viewer keeps its place when a filter is pressed (the rows of buttons scroll sideways on phones). */
import { test, expect } from '@playwright/test';

test('Card Viewer: pressing a filter keeps every scroll position', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('torrekin-tutorial', 'seen');
    localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}');
    localStorage.setItem('torrekin-muted', '1');
    sessionStorage.setItem('torrekin-sideways', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).torrekin);
  await page.evaluate(() => {
    const a = (window as any).torrekin;
    a.viewer = { fromGame: false, onlyMatch: false, tribe: '', tier: 0, ability: '', golden: false, q: '' };
    a.render();
  });
  const at = () => page.evaluate(() => [...document.querySelectorAll('.panel.cv .cv-filters')].map((e) => Math.round(e.scrollLeft)).concat(Math.round(document.querySelector('#cv-grid')!.scrollTop)));
  // scroll the rows as far as they go (nothing to scroll on PC) and the cards a little
  await page.evaluate(() => { document.querySelectorAll('.panel.cv .cv-filters').forEach((e) => { e.scrollLeft = 200; }); document.querySelector('#cv-grid')!.scrollTop = 150; });
  const was = await at();
  expect(was[was.length - 1]).toBe(150);
  if (test.info().project.name === 'phone') expect(Math.max(...was.slice(0, -1))).toBeGreaterThan(0);
  const press = (act: string, v: string) => page.evaluate(([a, x]) => (document.querySelector(`.panel.cv [data-act="${a}"][data-v="${x}"]`) as HTMLElement).click(), [act, v]);
  await press('cv-tribe', 'cloister');
  expect(await page.evaluate(() => (window as any).torrekin.viewer.tribe)).toBe('cloister');
  expect(await at()).toEqual(was);
  await press('cv-tribe', '');
  expect(await at()).toEqual(was);
  // another tab is another list: it starts at the top
  await press('cv-tab', 'heroes');
  expect((await at()).pop()).toBe(0);
});
