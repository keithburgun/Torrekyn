# Testing Torrekin

Three kinds of automated tests run on every push to `main` (`.github/workflows/ci.yml`). A failure blocks nothing by
itself, but it shows up as a red cross on the commit and in the Actions tab.

## 1. Rules tests — `npm test`

About 390 Vitest tests in `tests/*.test.ts`, covering the game engine: cards, combat, heroes, trinkets, anomalies,
the Daily Challenge, ratings and bots. Two of them sweep every card at once:

- `abilities.test.ts`: every card with ability text really does something, in the Shop and in battle, normal and Golden.
- `dec16.test.ts` ("every card: ..."): every card's data is well-formed — a known faction, a tier from 1 to 7, whole
  non-negative stats, its starting keywords written in its text, no two cards with the same name.

**Tests check behaviour, not exact numbers.** A test asks "does Courier gain +3/+1 when it should?", not "is Courier
2/4?". Balance changes are free to move stats and tiers without breaking tests.

**Every reported bug gets a test that fails before the fix** and passes after, so it can't quietly come back.

## 2. Fuzzers — `npm run test:fuzz`

`tests/fuzz.test.ts` plays random bot games and thousands of random battles between armies of every card (Golden
too), checking after every round that the rules hold:

- no impossible stats (fractions, negatives, a unit with no Health in play), no unknown cards or keywords;
- no unit in two places at once; armies and hands within their limits;
- the Shop's pool never below zero or above its starting copies;
- no crash, and every game ends.

The push runs a small batch (15 games, 3,000 battles, about 15 seconds). A longer hunt:
`FUZZ=150 FUZZC=20000 npx vitest run tests/fuzz.test.ts --testTimeout=0`.

## 3. Screenshots — `npm run test:visual`

`tests/visual/screens.spec.ts` (Playwright) drives the game to 13 key screens and compares each with a saved picture
in `tests/visual/__screens__/`, at three sizes: PC (1366×768), phone (iPhone 13 portrait) and phone held sideways.
Every run is the same game (seeded randomness, a fixed clock); the version number is hidden.

- A change bigger than a tiny tolerance fails: the report shows the saved picture, the new one and the difference.
  On GitHub, the failed run keeps them as a download (`visual-differences`).
- **When the change was meant** (a new layout, a new colour): on GitHub, Actions > **Update screenshots** > Run
  workflow. It retakes the pictures on GitHub's own machines and commits them; look at them in that commit — that's
  the review. (Every machine draws fonts a little differently, so the committed pictures always come from GitHub.)
- On your own machine, `npm run test:visual:update` once makes local pictures (in `__screens__-local`, not
  committed); after that `npm run test:visual` compares against them.
- New screens: add a `test(...)` to `screens.spec.ts`, run the update once, check the pictures.

Locally, Playwright needs Chromium: `npx playwright install chromium` (once).
