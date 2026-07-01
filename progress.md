Original prompt: Create an Folder with an game in it. It should be an Beatiful, Feature-rich Tower-Defense game, just take the best coding language

Follow-up prompt 1: Wow, this is really good! Make it so the upgrades mke the towers look different, not just dots. Also, add an Beatiful Main menu, add more enemies. And add some maps.

Follow-up prompt 2: add QoL like turret targeting, fix any bugs. And add more stuff

Follow-up prompt 3: make it so upgrading special towers boost their special abilities, for example tesla will richoet off more enemies and all that. add 5 max levels. Also add this: Every 10 Wave An Special Boss comes, that have special abilities Also make an new github Repo called "Keep Watch!" with this new content.

## Status: Complete and verified (four passes)

Built "Keep Watch", a single-page HTML5 Canvas + vanilla JS tower defense
game (no build step, no dependencies). Now pushed to its own GitHub repo
(named `Keep-Watch` — GitHub repo names can't contain spaces or `!`).

## Pass 4 additions (this session)

1. **5 max levels (up from 3).** Bumped `MAX_LEVEL` to 5 and retuned
   `LEVEL_MULT` (damage 1.45x, range 1.1x, fire-rate 0.88x per level) so the
   longer curve still feels smooth rather than exploding in power by level 5
   (~7.4x dps at max level vs. the old ~3.3x at the old level cap).
2. **Upgrading now boosts each tower's *signature ability*, not just raw
   numbers** (`towerStatsAtLevel` in `js/data.js`, wired through
   `Tower`/`Projectile`/`Enemy` in `js/entities.js`):
   - **Tesla** — `chain` count grows from 3 to 8 and `chainRange` widens
     ~9%/level, so it ricochets to visibly more enemies over a wider area.
   - **Frost** — `slowFactor` gets multiplicatively stronger (deeper slow,
     floored at 0.16) and `slowDuration` grows, instead of a flat slow at
     every level.
   - **Cannon** — new `splashFalloff` stat (secondary-target damage %) rises
     from 55% to 81% alongside the existing growing splash radius.
   - **Sniper** — new `armorPierce` stat (0% → 72% in even 18% steps) that
     `Enemy.takeDamage(amount, armorPierce)` uses to reduce effective armor,
     turning a maxed Sniper into a hard counter for Armored/Juggernaut units.
   - **Alchemist (poison)** — new `poisonSpread` stat unlocks at level 3
     (radius 10 → 34 at level 5); `Projectile.hit` now also poisons other
     enemies within that radius of the impact (at 70% potency) and spawns a
     small green cloud-particle burst (`Game.spawnPoisonCloud`).
   - **Archer** — new `multishot` stat unlocks at level 3 (+1 target) and
     level 5 (+2); `Tower.findExtraTargets` picks additional distinct
     targets (respecting the tower's current targeting mode) and
     `Tower.fire` spawns an extra arrow at each.
   - The "Selected Tower" sidebar panel shows a live ability line for
     whichever stat applies (e.g. `Armor Pierce: 54%`, `Multishot: +1 extra
     target`), including a hint for when it's still locked at low levels.
3. **Level 4/5 tower visuals**, on top of the existing level 1-3 designs:
   cannon now grows one barrel per level (5 at max, computed
   programmatically instead of a fixed 1/2/3 tier); tesla's coil count now
   equals its level (5 arcing coils at max instead of capping at 3); frost's
   crystal cluster keeps growing (up to 6 shards); the archer visibly nocks
   extra arrows once multishot unlocks; the sniper gains a second bipod
   strut and a glowing armor-piercing energy core visible through its
   barrel at level 5; the Alchemist gains a second, taller pair of side
   vials and a soft outer cloud glow at level 5. Every tower also gets a
   shared "maxed out" tell at level 5: a slow-spinning dashed gold halo
   ring and an extra-bright base glow, plus level pips are now centered
   under the tower regardless of how many there are (previously hard-coded
   for 3).
4. **Special bosses — one every 10th wave, rotating through 3 unique
   mechanics** (`ENEMY_TYPES` in `js/data.js`, `SPECIAL_BOSS_ROTATION`,
   wired into `generateWave`):
   - **Warlord** — projects a continuous speed-boosting aura
     (`auraRadius`/`auraSpeedMult`) to nearby enemies, recomputed every
     simulation tick by a new `Game._applyAuras()` pass (not a timed buff —
     allies only benefit while actually standing in range). Rendered with a
     crown that stays upright regardless of body rotation and a dashed red
     aura-radius ring.
   - **Behemoth** — self-enrages permanently once its hp drops under 40%
     (`enrageThreshold`/`enrageSpeedMult`, checked in `Enemy.update`),
     surging to 2x speed with a red glow and a spiky silhouette that turns
     red.
   - **Revenant** — cycles between shielded and vulnerable phases
     (`shieldOnDuration`/`shieldOffDuration`); `Enemy.takeDamage` returns
     immediately (no damage) while shielded, deliberately *not* blocking
     poison ticks (which apply directly in `Enemy.update`) — giving the
     Alchemist tower a unique counter role against it. Rendered
     semi-transparent with a glowing shield-bubble ring while shielded,
     solid when not.
   - Special bosses appear in addition to the regular 5th-wave Boss (wave 10
     still has both), use ~15% extra hp on top of normal wave scaling, and
     rotate in a fixed order (Warlord → Behemoth → Revenant → repeat) so
     which one shows up next is predictable once you've seen the cycle.
5. **Special-boss-wave callouts.** `startNextWave` now detects a special
   boss in the upcoming spawn queue and shows a large red pulsing
   `⚠ {Name} approaches! ⚠` banner (vs. the plain "Wave N" banner) instead of
   the usual wave banner; the hover-preview tooltip over "Start Wave"
   similarly turns red and reads `⚠ Wave N: Special Boss!` when applicable.

## Testing performed (pass 4)

- `node --check` on all JS files after every edit.
- Rewrote `test_logic.js` (kept in the repo as a permanent, dependency-free
  regression check — loads the plain-`<script>` source files into a Node
  `vm` sandbox): 194 assertions covering level-1-5 stat monotonicity for all
  6 towers, exact special-ability progressions (tesla chain/chainRange,
  frost slowFactor/slowDuration, cannon splash/splashFalloff, sniper
  armorPierce steps, poison poisonSpread steps, archer multishot steps),
  upgrade/total-invested cost sanity at the new 5-level cap, special-boss
  enemy definitions (aura/enrage/shield fields present, zero spawn weight),
  `generateWave` special-boss rotation at waves 10/20/30/40 (and *not*
  appearing on non-multiples-of-10), Behemoth enrage triggering and
  speeding it up, Revenant shield blocking `takeDamage` while still letting
  poison through and eventually dropping, Warlord aura multiplier applying
  via the `speed` getter, armor-pierce measurably increasing damage vs. an
  Armored enemy, and Archer `findExtraTargets` finding the correct number of
  distinct extra targets. All 194 passed.
- Playwright direct-API + real-click tests (run then removed), all passed:
  - Placed all 6 tower types, upgraded each to level 5 via real `U`
    keypresses, confirmed `level === 5` for all, and confirmed each type's
    ability stat via `selectedTower.stats` matches the expected max-level
    value (tesla chain ≥7, frost slowFactor <0.35, cannon splashFalloff
    >0.75, sniper armorPierce ===0.72, poison spread ≥34, archer multishot
    ===2). Screenshotted all 6 at level 5 together and individually
    (closeups) — visually confirmed each has a distinct, more elaborate
    silhouette than lower levels (5 cannon barrels, 5 tesla coils, extra
    nocked arrows, etc.) plus the shared gold halo ring.
  - Drove `startNextWave()` directly to waves 10/20/30 and confirmed the
    real spawn queue contains warlord/behemoth/revenant respectively, and
    the real `game.banner` text/danger flag names the correct boss.
  - Verified `Game._applyAuras()` boosts a nearby enemy's `auraMult`/`speed`
    but leaves a far-away enemy untouched.
  - Verified `Game.damageEnemy()` is fully ignored by a shielded Revenant.
  - Verified a Behemoth enrages and speeds up during a real `advanceTime`
    sim tick (not just the isolated unit test).
  - Ran a full special-boss wave (wave 10) for 15 simulated seconds with a
    maxed Tesla tower on the field — zero console/page errors.
  - Screenshotted the red "approaches" banner and the red "Special Boss!"
    wave-preview tooltip.
  - Screenshotted all 3 special bosses side by side, including a
    forced-enraged Behemoth (red glow) and both shield states of a Revenant
    (translucent+ring vs. solid) — all visually distinct as intended.
- Full regression pass (run then removed): cycling all 3 maps and all 3
  difficulties from the real menu buttons before starting; place/upgrade
  (to level 3)/sell an archer; pause/speed/mute toggles; targeting-mode
  cycle via `C`; forced game-over → "Play Again" → back to menu. Zero
  console/page errors across the whole pass.

## Pass 3 additions

1. **Bug fixes found during code review:**
   - The tower-shop hotkey lookup used the literal string `"qwera"` instead
     of `"qwerty"` — pressing `T` (the hotkey printed right on the Tesla
     button) did nothing, while the undocumented `A` key silently selected
     Tesla. Fixed the lookup string and it now also covers the new 6th
     tower's `Y` hotkey.
   - "Hold Shift to keep placing" was referenced (`!this._shiftHeld`) but
     `_shiftHeld` was never set anywhere, so it was always `undefined` and
     placement mode always cancelled after one tower regardless of Shift.
     Wired the real `e.shiftKey` from the canvas `mousedown` handler through
     `handleClick(x, y, shiftKey)` into a `_keepPlacing` flag that actually
     works now.
2. **Tower targeting modes (the main QoL ask).** Each `Tower` now has a
   `targetMode` (`first` / `close` / `strong` / `weak`), used by a rewritten
   `findTarget` that scores candidates by path progress / distance / hp
   instead of always preferring the furthest-along enemy. Exposed via 4
   compact buttons in the "Selected Tower" sidebar panel and a `C` hotkey
   that cycles the selected tower's mode (`Tower.cycleTargetMode`).
3. **More keyboard QoL:** `U` upgrades and `X` (or Delete/Backspace) sells
   the selected tower — mirrors the sidebar buttons, which now show their
   hotkeys inline (`Upgrade [U]`, `Sell [X]`).
4. **Accurate next-wave preview.** Waves are now pre-generated one ahead
   (`Game.upcomingWave`) instead of rolled at the moment they start, so a
   hover tooltip over the "Start Wave" button can show the *exact* upcoming
   enemy composition (icons + counts) with zero risk of it not matching what
   actually spawns.
5. **Low-lives pulse warning.** The lives counter in the top bar now glows
   and pulses red once lives drop to ≤20% (min 3) of the starting amount for
   the chosen difficulty.
6. **Persisted preferences.** Selected map, selected difficulty, and the
   mute toggle are now saved to `localStorage` and restored on next load, so
   returning players land back where they left off.
7. **6th tower type — the Alchemist.** A poison-flinging tower (`js/data.js`
   `TOWER_TYPES.poison`) whose vials apply a damage-over-time poison stack
   (`Enemy.applyPoison` / `poisonTimer` / `poisonDps`) that **bypasses armor
   entirely**, giving it a clear rock-paper-scissors role against the
   Armored/Juggernaut enemies added last pass. Has its own projectile
   ("vial"), a green tint + rising bubble visual on poisoned enemies, a
   bubbling-cauldron sprite that grows more elaborate per level
   (`_drawPoisonWeapon`, including extra bubble streams and flanking vials
   at level 3), and a dedicated two-tone "bloop" SFX.
8. **Sidebar shop redesigned to be compact.** With 6 towers instead of 5,
   the old tall per-tower cards no longer fit alongside the selected-tower
   panel. Reworked each shop row into a tighter two-line layout (icon, name +
   hotkey + cost on one line, description on the next) so all 6 towers plus
   the expanded selected-tower panel (stats, 4 targeting buttons, upgrade,
   sell) fit within the sidebar without scrolling or overlap.

## Pass 2 additions (this session)

1. **Distinct per-level tower visuals.** Replaced the old "circle + barrel +
   dots" rendering with a shared `_drawTowerSprite` (platform that grows and
   gains trim/studs/glow per level) plus five dedicated weapon renderers
   (`_drawArcherWeapon`, `_drawCannonWeapon`, `_drawFrostWeapon`,
   `_drawSniperWeapon`, `_drawTeslaWeapon`) in `js/game.js`. Each type has a
   clearly different silhouette at levels 1/2/3 (e.g. cannon: 1/2/3 barrels;
   tesla: 1/2/3 coils with arcing electricity; frost: crystal cluster that
   grows orbiting shards; sniper: rail gun with energy bands + bipod at max
   level; archer: recurve bow that gains a second limb and a gilded glow).
   Small level-pip dots are still drawn below each tower for an at-a-glance
   readout, but they're now a supplement, not the only signal.
2. **Beautiful main menu.** `_drawMenu`/`_drawMenuBackground` in `js/game.js`
   now render a fully custom animated scene instead of a dimmed gameplay
   frame: twinkling stars, drifting glowing embers, distant hill silhouettes,
   and a watchtower keep with a pulsing window at the bottom, framed by two
   level-3 showcase towers (sniper + tesla) that idle-sweep. The menu now
   also handles map + difficulty selection with mini live-rendered path
   previews per map card, and a glowing "Start Defense" button.
3. **3 selectable maps** (`MAPS` in `js/data.js`): Winding Valley (original
   S-curve), Switchback Ridge (long vertical switchbacks), Spiral Fortress
   (inward spiral, advanced). Refactored path handling from a single global
   `PATH`/`PATH_LENGTH` to per-game `this.path`/`this.pathLength` (set via
   `Game.setMap`), threaded through `Enemy` (constructor now takes
   `path`/`pathLength`/`startProgress`), decorations (regenerated per map
   with a seeded RNG keyed by map id so each map looks consistent across
   runs), and all path-distance checks (`canPlaceAt`, `_buildDecorations`).
4. **5 new enemy types** (`ENEMY_TYPES` in `js/data.js`, 10 total now):
   - `armored` (hex shape) — flat damage reduction via an `armor` stat
     (`Enemy.takeDamage` subtracts armor, floored at 20% of raw damage).
   - `splitter` (blob shape) — on death spawns 2 `splitling` children at the
     same path progress (`Game.spawnSplit`, hooked into the death-resolution
     loop in `_simTick`).
   - `healer` (circle + rotating dashed halo + cross) — periodically pulses
     and heals nearby allies (`Enemy.wantsHealPulse` flag set on a timer,
     consumed by `Game.applyHealPulse` which heals enemies in radius and
     spawns a particle ring).
   - `juggernaut` (spiked hexagon) — slow, high-hp, armored siege unit.
   - Wave composition is now weighted (`weightedPick` + per-type `weight` +
     `unlockWave` fields) instead of uniform-random, and a shared
     `waveScaling(waveNum)` helper keeps difficulty scaling consistent
     between normal wave spawns and splitter children.

## Testing performed (pass 2)

- `node --check` on all JS files after every major edit.
- Standalone Node/vm logic tests (`test_logic.js`, run then removed) covering:
  all 3 maps have sane lengths and in-bounds waypoints, `getMap` fallback,
  10 enemy types present, wave unlock thresholds for armored/splitter/healer/
  juggernaut (checked probabilistically across several draws to avoid
  flakiness from the new weighted RNG), boss still deterministic every 5th
  wave, splitlings never spawn directly from `generateWave`, `weightedPick`
  correctness, `waveScaling` monotonicity, and armor/split/heal config
  sanity — all passed.
- Playwright script-driven interactive test of the full menu → map card
  click → difficulty card click → Start Defense click → gameplay flow (real
  mouse coordinates against actual button hitboxes, not just direct API
  calls) — confirmed via `render_game_to_text` that difficulty/map/gold/
  lives all matched the clicked selections.
- Direct-API Playwright tests verifying: all 5 towers place and render at
  all 3 levels with visibly different sprites (screenshotted and visually
  reviewed), all 10 enemy shapes render distinctly (screenshotted), splitter
  death produces exactly 2 splitling children, a healer pulse actually raises
  a damaged ally's hp, armor measurably reduces damage taken vs. an
  unarmored enemy taking the same hit, and the Switchback/Spiral maps render
  correctly with towers placed on them (screenshotted).
- Full regression pass on previously-built features after the refactor:
  upgrade cost/level math, sell refund math, pause truly freezes simulation,
  speed/mute toggles, forced game-over → "Play Again" → menu (confirmed the
  menu retains the last-selected map/difficulty). No console/page errors in
  any run.

## Testing performed (pass 3)

- `node --check` on all JS files after every edit.
- Standalone Node/vm logic tests (`test_logic.js`, run then removed):
  6 tower types with 6 hotkeys, poison tower's poison stats present and
  scale with level, all towers' damage/range scale up with level, all 3
  maps still have sane path lengths, 10 enemy types present, wave-unlock
  behavior for armored/splitter/healer/juggernaut still correct, boss still
  deterministic on wave 5, wave 1 is grunts-only — all passed.
- Playwright direct-API + real-click tests (`test_qol.js`, run then
  removed), all passed:
  - Sidebar exposes exactly 6 shop buttons; screenshotted to confirm no
    layout overlap/clipping with the new compact rows.
  - Poison tower places and renders visibly differently at levels 1/2/3
    (screenshotted).
  - A poisoned Armored enemy loses exactly the full unmitigated poison
    amount over time (confirmed it bypasses the armor reduction that a
    normal hit would get).
  - `findTarget` with each of the 4 modes against a hand-placed group of
    enemies (near/far/high-hp/low-hp) picks the mathematically correct
    target every time; `cycleTargetMode` loops through all 4 modes in order;
    clicking a targeting button via real mouse coordinates and pressing `C`
    both update the tower's mode.
  - `U`/`X` keyboard shortcuts upgrade/sell the selected tower with correct
    gold math.
  - `T` now correctly arms Tesla, `Y` arms the new Alchemist, and the old
    phantom `A` mapping is gone.
  - Real shift-held mouse clicks (`keyboard.down('Shift')` +
    `mouse.click()`) place multiple towers without clearing placement mode;
    a plain click still clears it after one placement.
  - The wave-preview tooltip's enemy counts, captured before starting the
    wave, are byte-for-byte identical to what actually spawns.
  - Low-lives visual state screenshotted at 2/20 lives.
  - Reloading the page after setting map/difficulty/mute via localStorage
    restores all three correctly on the menu (screenshotted).
- Full regression pass (`test_regression2.js`, run then removed): upgrade
  math to level 3, sell refund math, pause truly freezes the simulation,
  speed/mute toggles, all 6 tower types placed and fired for several
  seconds of simulated combat on all 3 maps with zero console/page errors,
  forced game-over → "Play Again" → menu (menu still retains the
  last-selected map). All passed.

## Known limitations / ideas for a future pass

- Enemy mixes are weighted-random per wave; no per-wave hand-authored
  "scripted" waves (e.g. a themed all-splitter wave) yet.
- No mobile/touch input handling (mouse-only).
- No in-progress run save — only the high score persists, and it isn't
  tracked per-map/difficulty separately (one global high score).
- Tower weapon sprites originate their projectiles from the tower's center
  rather than the visual barrel tip — a minor cosmetic mismatch, most
  noticeable on the longer level-3 sniper barrel.
- Balancing is a reasonable first pass but not rigorously tuned, especially
  the new enemies' weights/unlock waves, the Spiral Fortress map's
  difficulty relative to the other two, and the new Alchemist tower's cost
  vs. its armor-piercing power.
- Targeting modes default to "First" for every newly-placed tower; there's
  no way to set a personal default mode for future placements yet.
- The wave-preview tooltip only appears while hovering the Start Wave
  button — there's no always-visible "next up" indicator for players who
  don't hover.
- The special-boss rotation order (Warlord → Behemoth → Revenant) is fixed
  rather than randomized, so it becomes fully predictable once you've seen
  one full cycle.
- Balancing for the 5-level tower curve and the special bosses' hp/rewards
  is a reasoned first pass, not rigorously simulated/tuned across many runs.
- Multishot (archer) and poison spread (alchemist) pick their extra targets
  independently each shot/impact — there's no cooldown or diminishing
  returns for hitting the exact same clustered group repeatedly.
