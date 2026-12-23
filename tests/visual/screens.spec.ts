/**
 * Key screens, at three sizes (playwright.config.ts projects: pc, phone, phone-landscape).
 *
 * Every run is the same game: Math.random is replaced by a seeded generator before the page loads (the game's seed,
 * the opponents and every shuffle come from it) and the clock is fixed (the Daily Challenge, dates). Where the game
 * would show something that changes from run to run, the test sets it to fixed values through window.torrekin.
 */
import { test, expect, type Page } from '@playwright/test';

const FIXED_TIME = new Date('2026-12-15T12:00:00Z');

async function boot(page: Page) {
  await page.addInitScript(() => {
    // a seeded Math.random (mulberry32): the same game, opponents and art every run
    let s = 0x2f6b1d3;
    Math.random = () => {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      localStorage.setItem('torrekin-tutorial', 'seen');
      localStorage.setItem('torrekin-onboard', '{"n":10,"seen":10,"all":true}'); // (nothing locked: see onboarding.spec.ts)
      localStorage.setItem('torrekin-muted', '1');
      sessionStorage.setItem('torrekin-sideways', '1'); // (phones held sideways: no "turn your phone" prompt)
    } catch { /* ignore */ }
  });
  await page.clock.setFixedTime(FIXED_TIME);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { torrekin?: unknown }).torrekin);
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}

/** let the game's own timers (card dealing, announcements) finish */
const settle = (page: Page, ms = 900) => page.waitForTimeout(ms);

async function click(page: Page, text: string) {
  const btn = page.locator('button:visible', { hasText: new RegExp(`^\\s*${text}\\s*$`) }).first();
  await btn.click();
  await settle(page);
}

const app = (page: Page) => page.evaluate.bind(page);

/** a new game, through the factions and Choose Your Hero, to the Shop on turn 1 */
async function toShop(page: Page) {
  await click(page, 'New Game');
  await settle(page, 2500);
  // (an Anomaly, if this game has one, is announced first)
  for (let i = 0; i < 3 && !(await page.locator('[data-act="hero-pick"]').count()); i++) { await click(page, 'Choose Your Hero'); await settle(page, 1500); }
  await page.locator('[data-act="hero-pick"]').first().click();
  await settle(page, 2500);
  await page.evaluate(() => {
    const a = (window as any).torrekin;
    const me = a.g.players[0];
    me.discovers = []; me.trinketOffer = null;
    a.render();
  });
  await settle(page, 1500);
}

/** a mid-game Shop: Tier 4, turn 8, a full army (Taunt, Bubble, a Golden unit) and a hand */
async function midGame(page: Page) {
  await page.evaluate(() => {
    const a = (window as any).torrekin;
    const g = a.g, me = g.players[0];
    let uid = 90000;
    const U = (cardId: string, atk: number, hp: number, kw: string[] = [], golden = false) => ({ uid: uid++, cardId, golden, atk, hp, kw, mem: {} });
    g.round = 8;
    me.tier = 4; me.gold = 9; me.maxGold = 10; me.health = 31;
    me.board = [U('knight', 14, 12, ['taunt']), U('shield_azure', 6, 9, ['divineShield']), U('vampire', 12, 1), U('sapling', 8, 8, [], true),
      U('ash', 5, 7), U('owl', 9, 4), U('skel', 3, 3)];
    me.hand = [U('crystal_egg', 0, 0), U('librarian', 4, 6), U('pink_gem', 0, 0)];
    me.shop = [U('warmech', 8, 8), U('therapist', 5, 6), U('computer', 1, 1), U('bomb', 3, 3), U('restore', 2, 2)];
    me.record = { w: 4, l: 3, d: 0 };
    me.spellAtk = 2; me.eggAtk = 1;
    a.render();
  });
  await settle(page, 1200);
}

test.describe('screens', () => {
  test.beforeEach(async ({ page }) => { await boot(page); });

  test('title', async ({ page }) => {
    await expect(page).toHaveScreenshot('title.png');
  });

  test('factions and Choose Your Hero', async ({ page }) => {
    await click(page, 'New Game');
    await settle(page, 3500);
    await expect(page).toHaveScreenshot('factions.png');
    for (let i = 0; i < 3 && !(await page.locator('[data-act="hero-pick"]').count()); i++) { await click(page, 'Choose Your Hero'); await settle(page, 1500); }
    await expect(page).toHaveScreenshot('hero-select.png');
  });

  test('keyboard: Space presses the screen\'s main button, the arrows and Enter move and press the highlight', async ({ page }) => {
    await page.keyboard.press('Space'); // New Game
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { torrekin: { screen: string } }).torrekin.screen)).toBe('tribes');
    await page.keyboard.press('ArrowDown'); // shows the highlight (on Choose Your Hero)
    expect(await page.locator('.pad-focus').count()).toBe(1);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { torrekin: { screen: string } }).torrekin.screen)).not.toBe('tribes');
  });

  test('This Match reveals the factions one by one', async ({ page }) => {
    // (a bug in 0.16.386 showed them all at once)
    await page.locator('button:visible', { hasText: /^\s*New Game\s*$/ }).first().click();
    await page.waitForTimeout(150);
    const op = () => page.evaluate(() => [...document.querySelectorAll('.tribe-badge')].map((e) => Number(getComputedStyle(e).opacity)));
    const early = await op();
    expect(early.length).toBe(9);
    expect(early[early.length - 1]).toBeLessThan(0.5); // the last banned faction hasn't appeared yet
    await page.waitForTimeout(3500);
    expect((await op()).every((o) => o === 1)).toBe(true); // and in the end, every one is shown
  });

  test('Shop, turn 1', async ({ page }) => {
    await toShop(page);
    await expect(page).toHaveScreenshot('shop-turn1.png');
  });

  test('Shop, mid-game', async ({ page }) => {
    await toShop(page);
    await midGame(page);
    await expect(page).toHaveScreenshot('shop-midgame.png');
  });

  test('Match screen', async ({ page }) => {
    await toShop(page);
    await midGame(page);
    await page.locator('[data-act="match-info"]').click();
    await settle(page);
    await expect(page).toHaveScreenshot('match.png');
  });

  test('Card viewer', async ({ page }) => {
    await toShop(page);
    await page.locator('[data-act="cards"]').first().click();
    await settle(page);
    await expect(page).toHaveScreenshot('cards.png');
  });

  test('Options', async ({ page }) => {
    await toShop(page);
    await page.locator('[data-act="options"]').first().click();
    await settle(page);
    await expect(page).toHaveScreenshot('options.png');
  });

  test('the army you last fought', async ({ page }) => {
    await toShop(page);
    await page.evaluate(() => {
      const a = (window as any).torrekin;
      a.seenBoards.set(1, [
        { id: 1, cardId: 'knight', golden: false, atk: 9, hp: 9, kw: ['taunt'] },
        { id: 2, cardId: 'ash', golden: false, atk: 4, hp: 5, kw: [] },
        { id: 3, cardId: 'owl', golden: true, atk: 12, hp: 8, kw: ['divineShield'] },
      ]);
      a.inspect = 1;
      a.render();
    });
    await settle(page);
    await expect(page).toHaveScreenshot('opponent.png');
  });

  test('battle (paused at the start)', async ({ page }) => {
    await toShop(page);
    await midGame(page);
    await click(page, 'Begin Battle');
    await page.locator('button:visible', { hasText: /^\s*Pause\s*$/ }).first().click();
    await settle(page, 600);
    await expect(page).toHaveScreenshot('battle.png', { maxDiffPixelRatio: 0.02 });
  });

  test('Stats and Achievements', async ({ page }) => {
    await page.locator('[data-act="stats"]').first().click();
    await settle(page);
    await expect(page).toHaveScreenshot('stats.png');
    await page.locator('[data-act="stats-tab"][data-v="achievements"]').click();
    await settle(page);
    await expect(page).toHaveScreenshot('achievements.png');
  });

  test('Daily Challenge', async ({ page }) => {
    await page.locator('[data-act="daily"]').first().click();
    await settle(page, 1200);
    await expect(page).toHaveScreenshot('daily.png');
  });

  // bug (phones): a zoomed card stayed on top of Options. Opening a full-screen panel puts the zoomed card away.
  test('a zoomed card closes when Options opens', async ({ page }) => {
    await toShop(page);
    await midGame(page);
    await page.locator('.card[data-zone="shop"][data-idx="0"]').click(); // WARMECH: keywords, so on phones the panels sit beside it
    await settle(page);
    await expect(page.locator('#stage .popover')).toHaveCount(1);
    await page.locator('[data-act="options"]').first().click();
    await settle(page);
    await expect(page.locator('#stage .popover')).toHaveCount(0);
    await expect(page).toHaveScreenshot('options-after-zoom.png');
  });
});
