/** Back in the Shop after a battle, stats gained in it are simply there: no gain animation. */
import { test, expect } from '@playwright/test';

test('stats kept from the battle show no gain animation in the next Shop', async ({ page }) => {
  await page.addInitScript(() => {
    // the same match every run (its first opponent has a unit)
    let s = 7;
    Math.random = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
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
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    const a = (window as any).torrekin, me = a.g.players[0];
    me.hero = 'kerrick'; me.powers = ['kerrick'];
    me.discovers = []; me.trinketOffer = null; me.hand = [];
    const U = (uid: number, cardId: string, atk: number, hp: number, kw: string[] = []) => ({ uid, cardId, golden: false, atk, hp, kw, mem: {} });
    // Swordsman keeps the Attack it gains when attacked; Turtlepult grows because of it
    me.board = [U(90001, 'swordsman', 1, 900, ['taunt']), U(90002, 'peebnup_bubber', 1, 900)];
    // every rival has a unit to attack with, whatever its own turn did (none of them play this turn)
    for (const o of a.g.players.slice(1)) { o.powers = []; o.hero = 'kerrick'; o.gold = 0; o.board = [U(91000 + o.id, 'skel', 3, 30)]; }
    a.commit();
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const w = window as any; w.gains = [];
    new MutationObserver((ms) => {
      if (w.torrekin.screen !== 'shop' || w.torrekin.g.round < 2) return;
      for (const m of ms) {
        if (m.type === 'attributes') { const e = m.target as HTMLElement; if (e.classList.contains('buff-flash') && e.dataset.id) w.gains.push(`flash ${e.dataset.id}`); }
        m.addedNodes.forEach((n) => { if (n instanceof HTMLElement && /float-num|fx-label|fx-orb/.test(n.className)) w.gains.push(`${n.className}: ${n.textContent}`); });
      }
    }).observe(document.querySelector('#stage')!, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    w.torrekin.endTurn();
  });
  const skip = page.locator('button:visible', { hasText: /^\s*Skip\s*$/ }).first();
  await skip.waitFor({ timeout: 15000 });
  await skip.click();
  await page.locator('.result-banner button').click({ timeout: 15000 });
  await page.waitForFunction(() => { const a = (window as any).torrekin; return a.screen === 'shop' && !a.combat; }, undefined, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const now = await page.evaluate(() => (window as any).torrekin.g.players[0].board.map((u: any) => [u.atk, u.hp]));
  expect(now[0][0]).toBeGreaterThan(1); // (it did gain)
  const shown = await page.evaluate(() => Number(document.querySelector('.card[data-id="90001"] .stat.atk')!.textContent));
  expect(shown).toBe(now[0][0]);
  expect(await page.evaluate(() => (window as any).gains)).toEqual([]);
});
