# Torrekin: Design Notes and Rules Interpretations

When the card text was ambiguous, Hearthstone: Battlegrounds conventions were used. Everything below can be changed; tell Claude which ones to change.

## Core rules (src/engine/core.ts `CONFIG`)
- 6 players; each hero has its own starting Health around 40 (the default). Damage = 2 per surviving unit of the winner (whatever its tier), plus extras like Horseman's. No cap. A battle that times out with both armies standing is a stalemate: each player takes 2 per surviving enemy unit (so endless draws can't stall the game). Cards gained with a full hand wait (Player.overflow) and arrive when there's room. Locked units count toward triples; the Golden copy arrives unlocked.
- Tavern Tiers 1–5. Upgrade costs: Tier 2 = 5, Tier 3 = 8, Tier 4 = 10, Tier 5 = 13, each dropping by 1 every turn until bought (fastest possible: Tier 5 on turn 9).
- Shop size by tier: 3 / 4 / 4 / 5 / 5. Units cost 3, sell for 1, Refresh costs 1, Freeze is free.
- Gold: 3 on turn 1, +1 per turn, max 10 (plus Investor/trinket bonuses).
- Card pool copies per tier: 15 / 13 / 11 / 9 / 7 (scaled down from HS for 6 players).
- 3 of the 7 tribes are banned each game, so 4 are in play, picked at random (Neutral is always in). The game announces them at the start.
- Triples: 3 copies → Golden (double base stats + all buffs from the copies). Playing it lets you Discover a unit from Tavern Tier +1.
- Matchmaking avoids your last opponent where possible. With an odd number alive, one player fights the ghost of the most recently eliminated player.
- Board 7, hand 10.

## Army positions
- Your army has room for 7 units; they fill from the left. Since v0.10 positions have no bonuses (the old slot upgrades are gone; the cards and trinkets that used them were rewritten).
- "Locked permanently" = that unit can no longer be moved, sold, consumed or destroyed by your own effects, and can't be part of a triple. (No card locks any more; units locked in old saves stay locked.)
- Remember: the Azure units next to it when a battle starts keep the stats (gained, not counting damage) and any keywords they gained during that battle (Golden: double the stats).
- Devotion's Trinket is a free choice of Lesser Trinkets (a random one if a Trinket choice is already waiting).

## Keywords
- **Rally** = "whenever this attacks" (resolves before the hit, like HS Rally).
- **Avenge (N)** = triggers every N friendly deaths.
- **Doomstrike** works like HS Doomstrike (one use).
- **Stealth**: can't be attacked until it attacks; if every enemy is stealthed, stealth is removed.
- **Start of Battle** = Start of Combat.
- "Gains X" with no "permanently" = this combat only. "Permanently" changes the unit in your army.
- **Bonus Keywords** (Omni-Gem) = Taunt, Bubble, Reborn, Doomstrike, Stealth, Twinstrike.
- Arrive effects that are triggered during combat (Returner, Spoonful) give temporary stats. Discovers triggered in combat add a random option to your hand instead.

## Card-specific calls
| Card | Interpretation |
|---|---|
| Skeleton | Golden spawns 4 Skels, as written in the spreadsheet. Skel and Rootling are tokens; Phoenix is a token. |
| Bramble / Locas / Funeral | Count units on **both** sides (the text doesn't say "friendly"). |
| Horseman | Extra damage only applies if you win. Still subject to the 15 cap. |
| Sickle / Gelf Lanz | "Adjacent units" = the units next to the attack target (cleave). |
| Necromancer | Spawns the Skeleton card (which has its own Deathrattle). |
| Ashlie / Romance | Like HS Undead: all your Neverending units, including ones you get later. |
| Ocean Sky | Only your own units benefit. |
| Commitment | Counts Azure units in your army, itself included. |
| Pink Gem / Doctor | Summon a fresh copy (start-of-combat stats) of a friendly unit that died this combat. Pink Gem can't summon another Pink Gem. |
| Therapist / Organizer / Exploit | Targeted Arrive effects (you pick the unit). |
| Honeysuckle (Kindred) / Ambush | The card summoned from hand is a temporary combat copy; it stays in your hand. |
| Devotion | The quest starts when you play it (counts Kindred bought afterwards). |
| Honeysuckle (Brambor) / Root | "Random Brambor" = up to your current Tavern Tier. |
| Andromeda Robin | Damage starts at 3 and goes up by 1 each time it fires (permanently). |
| Green Gem | +3/+3 (the "+3" was read as +3/+3), permanent, to your army and hand; then Green Gem is removed from your army. |
| Larva | Counts turns at the start of each of your turns while in hand; then it turns into a random Golden Tier 5 Cloister unit. |
| Tinker / Scientist | Last until you upgrade your Tavern. Tinker's bonus sticks to Alcove units you buy. |
| Chaos | "Each Arrive you played this turn" = last turn's count, since it fires at the start of the turn. |
| Computer | Tech up = free Tavern upgrade after combat. |
| Virus | A Tier 5 Alcove Spell. It goes off after hero powers and Trinkets, before units' Start of Combat; several pick different units. |
| Merge | The target gets the unit's stats as shown ("your Alcove units have +N" included, so it counts for both), keywords, Deathrattle, End of Turn, and anything already Merged into it. |
| Golden Light | "Deathrattle. You take 1 damage." = when it dies, you lose 1 Health. |
| Pickaxe | A passive end-of-turn effect: +1 gold next turn, every turn. |
| Scout | Discover tier = 1 + turns it has been in your army (max 5). |
| Banners | Both Banners share one "improve" counter (+1 to future Banner amounts per play). |
| Grief | The amount wasn't given; it reduces the upgrade cost by 3. |
| Broken Land | Sells (gold + sell effects) your left-most other unit. |
| Red Gem | Each of the 3 units gets the bonus on a random stat (rolled per unit). |
| Gem Wizard | Red Gems trigger 2× (Golden: 3×). |
| Bill Milton | The 12 gold arrives immediately when the quest completes. |
| Duplicate names | Two cards each are named **Shield**, **Ancient Name** and **Honeysuckle**, in different tribes. They're separate cards (ids `shield_azure` / `shield_neutral`, etc.). |
| Memory / Storyteller | Identical text in different tribes; kept as-is. |

## Golden versions
Golden text was written for every card (see the updated spreadsheet's Golden Ability column and `tools/import_cards.py`). The convention: double stats and double the effect's numbers. "Trigger twice" is used where doubling a number doesn't make sense, and "Avenge (N)" is halved for some keyword-granting effects. Tribe-wide auras like Sarinee, Tom Judith and Gem Wizard go from 2× to 3×.

## Heroes
Fourteen Torrekin champions; you choose 1 of 4 at the start. Heroes tied to a tribe (Gelf: Azure, Bunny: Kindred, Omar: Cloister, Bill: Business Demons) are not offered when that tribe is banned, as in Battlegrounds. Active powers cost gold and work once per turn.

| Hero | Power | Type | How it plays |
|---|---|---|---|
| Andromeda Robin | Pumpkin Buddy | Passive | Start with a 1/1 **Pumpkin** in hand. It counts as every tribe. Whenever any other unit with a Deathrattle dies in combat (either side), the Pumpkin gains that Deathrattle for the rest of that battle (each once; Golden gives the Golden version). |
| Gelf Lanz | Inspire | Passive | Once you've bought an Azure unit, your next Azure unit costs 1 less, and that re-arms with every Azure buy (so Azure units cost 2 from then on). |
| Derby Pocket | Coffee Run | Passive | After you play 5 Arrive units, your Arrive effects trigger an extra time for the rest of the game. |
| Bunny Wizard | New Friends | 1 gold | Discover a Kindred unit (your Tier or lower). Unlocks at Tavern Tier 4. |
| Croh Vosh | Abyssal Sweep | Passive | Units summoned for you during combat get +1/+2 (Reborn isn't a summon). |
| May Danaris | Root Access | 2 gold | Discover a unit (base stats) from the army of the last player you fought. |
| Locas Clare | Five-Finger Discount | 10 gold, −1 per turn | Move every unit in the Tavern to your hand (as many as fit). The cost then goes back to 10 next turn. The sheet lists it as Passive; it is played as an active power because it has a cost. |
| Venice Gorn | Sow Seeds | 2 gold | Plant a seed; in 2 turns it sprouts into a random unit from 1 Tier above your Tavern. |
| Omar Evans | Leaf Cloak | Passive | After you sell 5 units (any tribe), get a random Cloister unit of your Tier or lower. Repeats. |
| Eve Williams | Wild Card | 1 gold, target | Transform a friendly unit into a random unit of the same Tier, then +3/+3. |
| Abragail | Well-Studied | Passive | At the start of turn 4, Discover a Hero Power, then a second one; they replace Well-Studied and you keep both. |
| Bill Milton | Golden Parachute | Passive | Whenever you play a Business Demon, gain 1 gold. |
| Clover | Broodmother | Passive | Avenge (4): summon a 1/1 **Dragon** and improve this: each later Dragon is +1/+1 bigger, for the rest of the game. |
| Trevor L | Party All Night | Passive | Avenge (5): give a random friendly unit (without it) Reborn. |

Hero Avenge counts friendly deaths in each combat and starts over every combat.

In 800 games with the Expert bot in every seat (45 Health, 3 tribes banned), average placements ranged from 3.00 (May Danaris) and 3.11 (Abragail) to 4.10 (Locas Clare); 3.5 is even. Locas is the outlier. Run `BALANCE=1 npx vitest run tests/balance.test.ts` to re-check.

## Trinkets
The trinkets are still **placeholders**. A lesser trinket offer (4 options) arrives on turn 6 and a greater one on turn 9. You buy one with gold or skip.

## Bots and Elo
### How the bot plays (src/engine/ai.ts)
One bot brain with a profile: feature switches, evaluation noise, a blunder chance and tuning numbers. Every improvement was measured in the arena (`ARENA=1 npx vitest run tests/arena.test.ts`): lobbies split between two profiles, thousands of games, and the head-to-head record ("finished above") converted to an Elo gap. Kept:

| Feature | What it does | Measured |
|---|---|---|
| value | Unit worth includes each card's **measured ability value**: every card was played onto typical armies and fought thousands of battles against the same army with a plain stand-in of equal stats (`CARDVALUES=1 npx vitest run tests/cardvalues.test.ts` → `src/data/cardValues.json`) | +55 |
| reroll | Picky shopping: with gold to spare, rerolls instead of buying a unit below 1.3× the army's average | +53 |
| triples | Pairs and triple pieces weighted heavily; never sells half a triple | +20 |
| econ | Hand-set value for gold and card generation (Pickaxe, Librarian, Purveyor…), which battles can't measure | +21 |
| arrange | Positions the army by simulated battles against rivals' last-seen armies (7 candidate orders) | +21 |
| discover, freeze, tribe, hero, spend | Smarter Discovers, freezing triple pieces, re-evaluating its tribe, sensible Hero Power use, rerolling leftover gold | +5 to +12 each |

**v0.7.0 additions** (measured against the previous Expert, 600 to 1,000 games each):

| Feature | What it does | Measured |
|---|---|---|
| hand | With a full army, plays the *best* card in hand (it used to look only at the first one and give up, so strong cards sat in hand all game); spare Gems go through the freed slot and spent Gem bodies are sold once the army is 5+ | +74 |
| growth | Values units that grow every turn (Architect, The Mayor, Bill Milton, Aerial Drone…) for the turns they still have; Abandon is valued lower | +20 |
| place | Banners between two units, Green Gem on the hardest hitter, Purple Gem on the best unit without Reborn, Mod left of the hardest hitter, Abandon fed only the weakest unit of a full army | +17 |
| hold, smartsell | Keeps Larva and Green Ninja in hand, holds Scout until it Discovers a Tier above, sells Treasure after a loss and Message once the army is 4+ | +3 to +4 |
| level (retuned) | Faster curve: Tier 3 on turn 4, Tier 4 on turn 6, Tier 5 on turn 8 (2 + 2 per unit damage rewards tempo) | +11 to +24 |
| reroll (retuned) | Rerolls for anything below 1.15× the army average (was 1.3×) | +19 |

Card values (`cardValues.json`) were re-measured with Tier 6 included. **Result: the new Expert finishes above the previous one 64% of the time (+99 Elo) and wins 26% of mixed lobbies against its 7%.**

**0.16.446** (measured with `tests/knobs.test.ts`: every bot in every game gets a random mix of settings, so dozens are measured at once, about ±5 Elo in 5,000 games):

| Change | What it does | Measured |
|---|---|---|
| Trinkets | Each Trinket's worth measured by random picks (`tests/trinketworth.test.ts` → `tools/trinket_worth.py`), with more for an army it suits | +39 |
| Gold after leveling | Levels only with Gold left for a buy (unless well behind or cheap) | +8 to +24 |
| Sell first | A Gold short of a clearly better unit with a full army: sells the weakest unit first | +8 to +13 |
| Learned values | From Expert games with some variety (`LEARN_BOT`, `LEARN_EXPLORE`), blended with random buys (`tests/buyworth.test.ts` → `tools/buy_worth.py`); trusted twice as much | +12, +8, +13 |

All together: Expert +78 Elo against the previous one (800 games, equal stats); norikajims +84, mint +72 with their free stats. Refit in this order: `learn_values.py`, `trinket_worth.py`, `buy_worth.py`. Values learned from the mixed-skill rivals' games made Expert bots 32 Elo *worse*.

**0.16.478**: Tier 2 on turn 2 is worth 30 Elo over waiting a turn (5,000 games, `lvl2`). The planning bots did it only about 40% of the time (they look 2 turns ahead): the usual leveling now decides on turn 2 (`planCurve`), and the middle bots do it whatever their appetite for leveling (`tier2`, +3 to +14). Learned values refitted (+20), army judge retrained (+7), learned values trusted more (`learnK` 100, +7). Together: Expert +32 (1,500 games, no planning). `LEVELING=1 npx vitest run tests/leveling.test.ts` shows when each bot reaches each Tier.

**0.16.480**: choices made by coin toss and read off where those bots finished (`tests/choices.test.ts`, `BW_FEATS` in `tests/buyworth.test.ts`). Found: they Refreshed past clearly better units with a full army (`rrFull`, `rrOpen`: +8, +4); Tier 5 only needs 2 Gold left (`spare4` +6), Tier 6 whenever 8 is (`rich6` +2); hand-set economy and pair bonuses double-counted what's learned (`econK`, `trip1`: +3 each). Rivals from skill 0.39 up now have every lesson (they lacked Trinkets, Refreshing, Spells...): +47 to +187 against themselves (500 games each). The better rivals choose their hero from three. No gain: values by regression alone (`tools/learn_ridge.py`, -23), faction synergy (`learnSyn`), leveling late with a weak army (-52), playing out Discovers (`planDisc`).

**0.16.487: training by self-play.** `tools/es_train.ts` (evolution strategies): every seat plays the Expert with every card's worth nudged up or down at random, all at once; where the two halves finished is each card's gradient, and `tools/es_apply.py` moves the values (`es` in aiLearned.json). `tools/es_test.ts` compares versions head to head. Ten rounds, 134,000 games: +46 (rounds 1-2 +33, 3-5 +8, 6-8 +5), then Trinkets and in-faction worth (`id#`) +4 and triples (`trip2` 85) +7. The judge no longer adds anything to shopping (`judgeK` 0).

0.16.489: norikajims' second self-play run (7 rounds): +4.7 and +8.7 Elo in two tests (9,068 and 10,253 games, +/-6). Under the same tests: rerollGold -1 -20, rerollGold 2 -12, esK 1.3 -4, tierW 6 with rrFull 40 and learnK 120 +1 (all against the new values).

**0.16.490, whole-turn planning removed**: Expert with `planN` 8 against Expert without, mixed in the same games: -16 Elo (+/-12, 970 games, two runs: -14 and -18). It changed the move in about 1 in 5 of the choices it looked at. No persona has `planN` now; the code stays for tests. (An earlier test of `planN` with tools/es_test.ts had planning switched off and showed nothing: it needs `PLAN=1`.)

### Turn judge (0.16.494)

`src/engine/value.ts`: a network (1,296 inputs -> 320 -> 64 -> 1) that predicts a player's finishing place from everything they have at any moment of a turn: scalars (turn, Tier, Health, Gold, level cost, army size and stats on a log scale, pairs, hand, the others' Health/power/Tier, the "for the rest of the game" bonuses), keyword and faction counts, and one slot per card for each of army (count), army (stats), hand and Shop, plus hero and Trinkets. The army judge (`judge.ts`) sees the army only.

**How it's used** (`ai.ts valueStep`, knobs `vOn`, `vHyb` 2, `vEdge`): at each step of a judged bot's turn, the usual bot's own next move is made on a copy of the game, and so is every other move (each affordable buy, each sell, level, Refresh averaged over `vRR` 3 copies; stopping is judged as the turn being over). Another move is taken only when the judge puts it ahead of the usual one by `vEdge` places. The best persona has `vEdge` 0.12; the others with skill >= 0.5 need more (`0.12 + (1 - skill) * 0.6`), which keeps them apart. A buy of a card the judge was never trained on stands (it can't weigh it); new cards, heroes and Trinkets don't invalidate the file, a new faction or scalar does (tests/turn_judge.test.ts says so).

**What was measured** (norikajims against itself without the judge, mixed in the same games):
- The judge choosing every move outright: -248 Elo. Its estimates are right in broad strokes but not to the 0.03 places that separate close moves, and with 15 moves to pick from it picks its own errors (it sold units for nothing).
- Overruling "carrying on as usual" (the value of the position before the move, `vHyb` 1) by a margin: -131 at 0, -97 at 0.05, -35 at 0.15, +10 at 0.3.
- Overruling the usual bot's actual move (`vHyb` 2), first judge (64,500 games, taught from the final place and from its own estimates of the moments that follow, `--td --lam 0.7`): -18 at 0.08, +30 and +39 at 0.16 (two tests), +35 at 0.24, +26 at 0.34.
- Second judge (149,600 games): +30 over the first at 0.16, the same at 0.10, with the unjudged bot 30 below the first (5,093 games, +/-8). So about +60, and more games are what made it better.
- Third judge (0.16.498, 261,900 games, 3 passes, taught from the second's estimates): +17 over the second at 0.12 and +16 at 0.07 (4,634 games, +/-7). In the 5,000-game ladder norikajims stayed at 1968, but that has an error of about 20 a rival.
- Fourth judge (0.16.502, 318,050 games, first layer 320 instead of 192, `--hidden 320,64`): +11 over the third at 0.12 (5,360 games, +/-5 at 95%), no slower a turn (17 ms of work on a PC), 610 KB instead of 375 (387 zipped instead of 238). Each step up has brought less (+30, +17, +11): a fifth of the same kind isn't worth another half day.
- The judge choosing Discovers (`vDisc`): +6 (+/-12), not used.

**Training it again** (after many card changes; about 4 hours on 2 cores):
1. `bash vg.sh` style: bundle `tools/v_gen.ts` with esbuild and run `node g.cjs out 6600 seed '{"vRand":0.1}'` on each core. Every seat is the Expert with 1 move in 10 made at random (and a wanted level sometimes put off): without that the judge only ever sees the usual choices. About 8 games a second a core, 37 KB a game.
2. `python3 tools/v_train.py m_a.json out0 out1 ...` (final places), then `python3 tools/v_train.py m_b.json out0 out1 ... --td m_a.json --lam 0.7`. Nothing else should be running: it takes several times longer when the cores are shared.
3. Test with `ALTV=m_b.json` and `tools/es_test.ts` against `{}`: `'[{},{"vOn":1,"altValue":1,"vHyb":2,"vEdge":0.12}]'`. `tools/v_look.ts` prints what the judge makes of every move of one seat.
4. `python3 tools/v_train.py --ship m_b.json` writes `src/data/aiValue.json` (8 bits a weight, a scale per row: 0.008 places of error). Then the ratings: `CALIBRATE=1 GAMES=5000 npx vitest run tests/calibrate.test.ts` (23 minutes with judged rivals).

Ratings after (measured ones, before the stretch to 500-2000): norikajims 1967 (+59), sturmJurglers 1862, UrchidScrawley 1809, mint 1776, jjessica_sax 1643; no gap above 140. With the best further ahead, the shown ladder had only one rival within 100 of 1250: chocadillydoo was moved up into that hole (skill 0.31, bonus 3: 1118 to 1191).

Tried and dropped (no gain): more practice battles for positioning, the judge picking Discovers, Refreshing with the last 3 Gold (−12), freezing any good Shop (−16), leveling on a whim (−4 to −13), learned Spell values (−6). Also slower leveling curves, simulation-tested buying (−10 and 5× slower), using Hero Powers before shopping, deeper positioning search.

**Result: the Expert bot finishes above the original bot 77% of the time (+210 Elo) and wins 27% of mixed lobbies against its 6%.**

### Skill levels and personas (src/engine/personas.ts)
`profileForSkill(0…1)` switches the Expert's habits on as skill rises (most valuable last), and below that adds evaluation noise, blunders, lazy shopping (ending a turn with gold unspent), holding weak units, and late leveling. Fifteen personas sit on that dial, some with quirks (always Kindred, always Neverending, triple-hungry, reroll-happy, fast leveler). Each new game seats 5 of them, chosen by matchmaking (below), each playing a random champion.

### Elo
Ratings are standard Elo (400 points = 10:1 odds) applied to Battlegrounds-style results: each rival in the lobby counts as a head-to-head match, won if you finished above them. **Persona ratings are measured, not assigned**: 2,400 lobbies of randomly chosen personas, fitted with Bradley-Terry maximum likelihood (`CALIBRATE=1 npx vitest run tests/calibrate.test.ts` → `src/data/personaElo.json`), anchored so the **Expert bot = 1500**. The weakest bot lands at **1000**; the original bot would sit at 1281.

| Persona | Skill | Elo |
|---|---|---|
| norikajims (Expert) | 1.00 | 1500 |
| sturmJurglers | 0.85 | 1474 |
| mint | 0.70 | 1424 |
| robodavids_ | 0.62 | 1367 |
| UrchidScrawley | 0.56 | 1309 |
| jjessica_sax | 0.50 | 1297 |
| D.brenners | 0.45 | 1272 |
| Rothazar08 | 0.40 | 1219 |
| BOGMAN_ | 0.35 | 1149 |
| dirch-gavels-dds | 0.30 | 1124 |
| f.howitt | 0.25 | 1116 |
| orbath | 0.20 | 1070 |
| chocadillydoo | 0.15 | 1051 |
| vivi_001 | 0.10 | 1007 |
| mintyclyve | 0.05 | 1005 |
| bunnihooligan (weakest) | 0.00 | 987 |

The spread (500 points) is narrower than chess because a 6-player autobattler has a lot of luck: even so, the Expert finishes above the weakest bot about 95% of the time.

**Your rating** (src/ui/rating.ts, stored in the browser) starts at 1000, level with the weakest bot. After each game: change = K × Σ(result − expected) / 5 over the five rivals, K = 48 (96 for your first 10 "provisional" games). Winning a lobby of equal-rated players gains about +24; finishing last loses about −24; beating a strong lobby gains more, losing to a weak one costs more. Shown on the title screen and at game over.

**Matchmaking:** each new game draws your 5 rivals with a strong preference for personas near your rating (the chance falls off with distance, roughly halving every 90 points, with a small floor so lobbies still vary). `matchPersonas` in personas.ts.


## Hero starting Health
Heroes start with different Health to even out their power: stronger heroes start lower. Measured with the Expert
bot in every seat (docs/balance.md): at 45 Health each, average placement ranged from 2.99 (May Danaris, Clover,
Abragail) to 4.14 (Locas Clare). 10 Health is worth about 0.55 places, so each hero's Health was moved by
(placement − 3.5) / 0.055. Afterwards every hero averages 3.44–3.59. Health is set per hero in `heroes.ts`
(`health`), shown on the hero choice, and CONFIG.startHealth (40) is the default; all values were scaled by 40/45 when the base dropped from 45.

## Maximum Gold cap
Investor and Warlord's Horn raise maximum Gold permanently; that used to have no ceiling (Investors kept on the
board, especially Golden or with Sarinee, could reach 50 Gold a turn). Maximum Gold now stops at 20.

## Sapling and Farmer swapped jobs (0.16.501)
Sapling took over Farmer's "Arrive: Gain a Potato Gem", so the bots' learned values for Farmer moved to Sapling (aiLearned,
aiJudge, aiValue, cardValues) and Farmer counts as a new card until the next training. Networks trained on games from
before this still know the old cards: ship them with `v_train.py --ship model.json --as sapling=farmer`.
0.16.504: the old Quill and Incubator are `quill_old` and `incubator_old` (0.16.505: `cfo_old`; 0.16.507: `bartender_old`; 0.16.509: `aerial_drone_old`) in aiJudge and aiValue (both cards count as new); in aiLearned Quill starts from Bristleback's values (same ability) and Incubator from its ECON value.
0.16.518: Missions removed; `crypt_drake_old`, `corn_snail_old`, `devilsaur_old`, `planner_old`, `bristleback_old` and `white_worm_old` in aiJudge and aiValue, and no values in aiLearned (all six count as new cards until the next training).
