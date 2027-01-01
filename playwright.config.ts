/**
 * Visual regression tests: tests/visual. Each test drives the game to a screen and compares a screenshot with the
 * saved one in tests/visual/__screens__/<size>/. A change bigger than a tiny tolerance fails the test, and the
 * report shows the saved picture, the new one and the difference.
 *
 *   npm run test:visual            compare (starts its own dev server)
 *   npm run test:visual:update     the change was meant: save the new pictures as the baseline (on this machine)
 *   GitHub, Actions > "Update screenshots" > Run workflow: remake the committed baselines on GitHub's machines
 *   npx playwright show-report     look at the last run's differences
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 5299;

export default defineConfig({
  testDir: 'tests/visual',
  // one baseline per size. The committed ones (__screens__) are made on GitHub's machines (the "Update screenshots"
  // workflow), since every machine draws fonts a little differently; runs anywhere else use __screens__-local
  // (not committed: npm run test:visual:update makes them there first)
  snapshotPathTemplate: `{testDir}/__screens__${process.env.CI ? '' : '-local'}/{projectName}/{arg}{ext}`,
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  expect: {
    toHaveScreenshot: {
      // a few pixels of anti-aliasing may differ between machines; a moved button or a changed colour won't pass
      maxDiffPixelRatio: 0.004,
      threshold: 0.15,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      stylePath: 'tests/visual/screenshot.css',
    },
  },
  use: {
    baseURL: `http://localhost:${PORT}/`, colorScheme: 'dark',
    // the big scenes (dealt cards, the title's entrance, the start of a match) are off, except in the tests about them
    // (deal.spec.ts, opening.spec.ts): everything else gets straight to its screen
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'torrekin-scenes', value: 'off' }] }] },
  },
  projects: [
    { name: 'pc', use: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 } },
    { name: 'phone', use: { ...devices['iPhone 13'], deviceScaleFactor: 1, defaultBrowserType: 'chromium' } },
    { name: 'phone-landscape', use: { ...devices['iPhone 13 landscape'], deviceScaleFactor: 1, defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
