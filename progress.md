Original prompt: Create an Folder with an game in it. It should be an Beatiful, Feature-rich Tower-Defense game, just take the best coding language

Follow-up prompt 1: Wow, this is really good! Make it so the upgrades mke the towers look different, not just dots. Also, add an Beatiful Main menu, add more enemies. And add some maps.

Follow-up prompt 2: add QoL like turret targeting, fix any bugs. And add more stuff

Follow-up prompt 3: make it so upgrading special towers boost their special abilities, for example tesla will richoet off more enemies and all that. add 5 max levels. Also add this: Every 10 Wave An Special Boss comes, that have special abilities Also make an new github Repo called "Keep Watch!" with this new content.

Follow-up prompt 4: Make it so upgrading towers give them special abilities (only at lvl 5) for exaple alchemist Poisen forming a bubble that staays there briefly. Add more special Bosses. Make the more clean and avoid overlap. Re-Push it to github (:< Also add a feature where you can hover over an enemy to see their stats

Follow-up prompt 5: add leveling syystem: Every kill you get XP (permanet stored using localstorage) and theres a skill tree unlocking Powers, make the skill tree as feature-rich, beTIFUL as possible, With 2 Core Abilities (You can Pick ONE when you join the game for the first time): Fireball (allows you to throw an fireball that damages anyone in range with a 40s cooldown), Hardened Vitality: (you get double health). So how it works is it has two types beside the primary ones: Secondary (adds abilities for example Fireball leaves fire) and thirdary which are just stat increases. make the skill tree layout similar to roblox entry point layout. add QoL. And Rework the armor system: Armor is now an secondary health bar, which can be pierced using sniper and stuff. This armor can break obviously. But in exchange for balance make all armored units health 20% less. Also Add the Retreating Enemy which is HEAVILIY armored, however on armor break will try to run away back to the entrance (unless the exit is more near). If they do that, they will return next wave. This. can stack infinitly. Add an Index Which shows every enemy youve ever killed, how many of them you killed, and what they do and their stats. Got it? Dont forget anything!

Follow-up prompt 5b: erm what did i say bout overlap (menu-screen level/XP progress display was visually colliding with the bar above it — fixed by splitting it into three clearly-separated rows).

Follow-up prompt 6: Just to make sure: Higher diffuculty= more XP. And also add the Ultimate Skill, unlocked after unlocking everything before it. It allows you to "Catch" Retreating enemies instead of killing them (with special annimation). Which will then come back next round from the end as deflectors (shown visually and when hovering over them) they fight for you until they die. Add an Progress reset button, settings and finally: Make sure no bugs and overlap adn add highscore for each difficulty. I trust you with this. The Skill should be Called "Negotiator"

## Status: Complete and verified (seven passes)

## Pass 5 additions (this session)

1. **Permanent player progression** (`js/progression.js`, new file):
   - `xpNeededForLevel(level)` / `xpForKill(def)` define the XP curve; kills
     grant XP scaled off an enemy's gold reward.
   - `Progression` class: tracks `totalXP` (→ level, via `_recompute()`),
     `skillPoints`/`spentPoints`, `coreAbility`, and a `purchased` Set of
     skill-node ids — all persisted to `localStorage` so it survives page
     reloads and new runs forever. Exposes `canPurchase`/`purchase`/
     `respec()` (full refund, including the core choice)/`hardReset()`
     (wipes everything), `statMult(stat)` (sums tertiary bonuses of a given
     kind), and `fireballFlags()`/`vitalityFlags()` (which secondary nodes
     are currently owned).
   - `Bestiary` class: a simple per-enemy-type kill counter, also
     `localStorage`-backed.
   - `SKILL_NODES`: the full tree data — a root, two core nodes (Fireball /
     Hardened Vitality), 4 secondary nodes per core (ability modifiers,
     each with its own prereq chain), and tertiary stat nodes on the two
     outer "wings" (cheaper towers, more gold, tower dmg/range/fire-rate
     multipliers, flat lives, etc.), each with an `(x, y)` position for the
     Entry-Point-style layout.
2. **Armor reworked as a second HP pool** (`js/data.js` + `Enemy.takeDamage`
   in `js/entities.js`): every enemy that used to have flat `armor` now has
   `armorMax` instead. Damage hits `armorHp` first; `armorPierce` (0..1, the
   Sniper's existing stat) lets a fraction of a hit skip straight to health.
   When `armorHp` hits 0 the armor **breaks** (`armorBroken = true`, a
   one-time SFX + `_onArmorBreak()` hook) and all further damage goes
   straight to hp. To compensate for having an extra pool to burn through,
   every previously-armored unit (`armored`, `juggernaut`, `revenant`) had
   its base hp cut by ~20%.
3. **New Retreating Enemy** (`retreater` in `ENEMY_TYPES`, `unlockWave: 8`):
   heavily armored (`armorMax: 130`, `retreats: true`). On armor break,
   `_onArmorBreak()` compares distance-to-entrance vs. distance-to-exit — if
   the exit is closer it pushes on as normal, otherwise it flips `retreating
   = true`, reverses its path progress (at a speed multiplier so it's
   visibly fleeing, with a flipped sprite angle and an orange aura + "↞
   FLEEING" chevron text), and if it reaches progress 0 it's marked
   `retreatEscaped = true` instead of a normal leak — no life lost, but
   `Game.returningRetreaters` is incremented and drained into the *next*
   wave's spawn queue in `startNextWave()`, so an escaped retreater always
   comes back (with full fresh armor) and this can stack indefinitely if you
   keep letting them go.
4. **Fireball core ability** (`Game.castFireball`, `js/entities.js`
   `FirePatch` class): click-to-target AoE damage in a radius around the
   click point, 40s cooldown (reducible via the `Quick Cast` secondary
   node), cast with `V` or a new topbar ability button (with a live
   countdown). Secondary nodes layer on: `Wildfire` (leaves a `FirePatch`
   that ticks damage over time), `Big Blast` (bigger radius), `Shrapnel`
   (extra splash). `FirePatch` mirrors the existing `PoisonPool` DoT
   pattern.
5. **Hardened Vitality core ability**: doubles starting lives outright
   (applied in `startGame()`), plus 4 secondary nodes wired into
   `Game._simTick`: `Regeneration` (slowly regens a lost life over time),
   `Fortress` (reduces every leak's life cost by 1, floored at 1),
   `Last Stand` (once per run, converts what would be a game-ending leak
   into a temporary invulnerability window instead), and `Vital Surge`
   (chance to heal a life on every kill while below max).
6. **New UI screens** (all in `js/game.js`, canvas-rendered, no DOM):
   - **Choose Your Power** — shown exactly once, the first time a player
     ever starts a game (gated in `startGame()` via
     `if (!PROGRESSION.coreAbility)`, remembering the pending
     difficulty/map in `this._pendingStart` and resuming automatically once
     a core is picked). Two big cards (Fireball / Hardened Vitality) with
     icon, blurb, and bullet list of what each core eventually unlocks.
   - **Skill Tree** — an Entry-Point-style branching layout: a root node in
     the center-bottom, two core nodes it splits into, secondary/ability
     nodes running up the center of whichever core you own, and tertiary
     stat nodes on the outer left/right wings, connected by glowing lines.
     Hover any node for a rich tooltip (description + why it's locked, if
     it is); click to purchase. Live level/points header, a legend
     explaining the layout, and a **Respec All** button.
   - **Enemy Index (Bestiary)** — a grid of cards, one per enemy type;
     killed-at-least-once enemies show name/description/stats/kill count,
     unencountered ones show a "???" silhouette. Total lifetime kill count
     up top.
   - Menu screen gained a compact level/XP progress bar and "Skill Tree" /
     "Enemy Index" nav buttons; the in-game topbar gained a compact
     Level/XP readout and (when Fireball is the active core) an ability
     button with a cooldown readout.
7. **Rendering**: armor bars (a second thin bar above the hp bar, grey when
   intact / red-tinted once broken) on any enemy that has one, a distinct
   pentagon-with-rivets shape + retreat aura/text for the Retreater, fire
   patches (`_drawFirePatches`), fireball targeting-radius preview while
   `abilityTargeting` is active, and the enemy hover tooltip extended with
   armor and retreating status.
8. **`renderGameToText()`** extended with `abilityTargeting`,
   `fireballCooldown`, `returningRetreaters`, `lastStandActive`, a full
   `progression` object (level/xp/points/core/purchased), `bestiary` kill
   counts, and per-enemy `armorHp`/`armorMax`/`armorBroken`/`retreating`.
9. **New SFX** (`js/audio.js`): `fireball()`, `levelUp()`, `retreat()`.
10. **Testing**:
    - `test_logic.js` extended with ~90 new assertions (312 total, all
      passing): the armor-pool rework (absorb → break → overflow), the
      Retreater's flee/return/re-queue behavior (including the
      exit-is-closer case where it does *not* flee), the full Progression
      class (XP curve, level-up, purchase/prereq/core-gating, `statMult`,
      `respec()`), the Bestiary, the Choose-Core gate (including that a
      pending `startGame()` call resumes automatically), Fireball
      (radius/cooldown/Wildfire/Big Blast/Quick Cast), and all 4 Hardened
      Vitality secondaries. Two pre-existing tests (`unshielded revenant
      takes direct damage`, the old flat-armor-pierce test) had to be
      rewritten for the new armor-pool model, since a single small hit no
      longer reaches hp at all once an enemy has spare armor left.
    - A gotcha hit while writing the new tests: `Progression`/`Bestiary`
      read/write the *same* mocked `localStorage` as the global
      `PROGRESSION`/`BESTIARY` singletons, so `new Progression()` in a test
      is **not** automatically a blank slate — every isolated instance test
      now explicitly calls `PROGRESSION.hardReset()` (or clears the
      relevant `localStorage` key) first.
    - A Playwright smoke pass (temporary script, run then removed) against
      the game loaded via `file://`, with zero console errors across the
      whole flow: fresh profile → menu → Start gates into Choose Your Power
      → pick Fireball → play a wave → hover an enemy tooltip → attempt a
      fireball cast → open the Skill Tree (branching layout renders
      correctly) → open the Enemy Index (empty state, then re-checked
      populated with real kill counts/stats after force-killing 40 grunts,
      which also correctly triggered a level-up banner) → force-spawned
      armored/retreater/juggernaut enemies to confirm the new armor bars
      render, then broke the retreater's armor in-place and confirmed the
      "Armor broken - fleeing!" banner and retreat visuals fire correctly.

Built "Keep Watch", a single-page HTML5 Canvas + vanilla JS tower defense
game (no build step, no dependencies). Pushed to its own GitHub repo (named
`Keep-Watch` — GitHub repo names can't contain spaces or `!`).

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

## Pass 5 additions (this session)

1. **Level-5-exclusive "ultimate" abilities.** On top of the existing
   continuous per-level scaling, hitting level 5 now flips on a one-off
   capstone flag per tower (`towerStatsAtLevel` in `js/data.js`, wired
   through `Tower`/`Projectile`/`Enemy` in `js/entities.js`), each with its
   own mechanic:
   - **Archer — Piercing Shot** (`pierce`): on impact, `Projectile.hit`
     searches ~60px past the primary target along the arrow's flight path
     and damages (60% dmg) whoever it finds there.
   - **Cannon — Concussion Blast** (`concussive` + `concussiveStun`):
     every secondary target caught in the splash also gets `applyFreeze()`'d
     for 0.5s (a full, zero-speed halt — new mechanic, separate from slow).
   - **Frost — Deep Freeze** (`deepFreeze` + `deepFreezeDuration`): if the
     projectile's target already has an active `slowTimer` from a prior
     hit, this hit calls `applyFreeze()` instead of/on top of re-slowing.
   - **Sniper — Kill Shot** (`killShotEvery` + `killShotMult`): `Tower`
     tracks a per-instance `shotCount`; every 4th shot at max level gets a
     one-off stat override (2.5x damage, `isKillShot` flag) applied in
     `Tower.fire` without mutating the shared `stats()` object. The
     projectile renders as a larger glowing gold round.
   - **Tesla — Overcharged** (`overcharged`): `Game.spawnLightning` skips
     the `dmg *= 0.72` per-jump decay when set, so every enemy in the chain
     takes full damage instead of a diminishing amount.
   - **Alchemist — Toxic Bloom** (`poisonPool` + `poisonPoolRadius/Duration`):
     `Projectile.hit` calls the new `Game.spawnPoisonPool`, which creates a
     `PoisonPool` entity (`js/entities.js`) — a ~3.2s lingering ground zone
     that re-applies poison every ~0.45s to *any* enemy currently standing
     in it (not just whoever was there at impact), rendered as a pulsing
     green pool with rising bubbles (`Game._drawPoisonPools`).
   - All flags are `false`/`0` below level 5 (verified in `test_logic.js`).
     The sidebar always reserves a line for this (`_towerUltimateLine`),
     showing a greyed-out "Ultimate: <name> (Lv.5)" hint before it unlocks
     and a glowing gold "★ <name>" once active — this keeps the panel's
     layout perfectly stable across upgrades instead of jumping around.
2. **2 more special bosses** (5 total now in `SPECIAL_BOSS_ROTATION`,
   still one every 10th wave, still rotating in a fixed order):
   - **Swarmcaller** — `summonInterval`/`summonType`/`summonCount` on the
     enemy def; `Enemy.update` sets `wantsSummon` on a timer, and
     `Game._simTick` calls the new `Game.spawnSummon`, which spawns a pair
     of Splitlings just behind it on the path. Rendered as a cyan hexagon
     with orbiting minion motes.
   - **Reaper** — `drainRadius`/`drainRatio` on the enemy def; the
     death-resolution loop in `Game._simTick` now also checks, for every
     enemy that just died, whether any living Reaper is within
     `drainRadius` and heals it for `drainRatio` of the victim's max hp.
     Rendered as a dark hexagon with glowing red eyes and a faint dashed
     drain-radius ring, so kill-order around it visibly matters.
3. **"Avoid overlap" / visual cleanup pass:**
   - **Lane offset** (`Enemy.laneOffset`, set once at construction, applied
     perpendicular to the path heading every `update()`): previously,
     Splitlings and (now) summoned minions spawned at nearly identical
     `progress` would render exactly on top of each other, since `x`/`y`
     are always recomputed from `progress` every tick (a manual x/y
     override after construction gets silently clobbered on the very next
     `update()` — this bit a test in this same session, see below). Each
     enemy now gets a small random perpendicular offset from the path
     centerline so clustered spawns visibly fan out instead of stacking.
   - **Sidebar layout locked to fixed offsets** regardless of whether the
     ultimate-ability line has real content yet, so upgrading a tower from
     level 4 to level 5 doesn't shift the targeting buttons / upgrade / sell
     buttons down and risk them jumping under the cursor mid-click.
   - New freeze/status rendering (icy spikes + tint) and the new boss
     drain-radius ring reuse the same dashed-circle language as the
     existing Warlord aura ring for visual consistency.
4. **Hover-to-inspect enemies.** `Game._drawEnemies` now does hover-hit
   testing against the mouse each frame (`this.hoverEnemy`), and the new
   `Game._drawEnemyTooltip` draws a small panel with HP, current effective
   speed, armor (if any), gold reward, and status badges (Poisoned / Slowed
   / Frozen / Shielded / Enraged / Hastened). The panel flips to the
   opposite side of the enemy and clamps vertically so it never runs off
   the field or under the sidebar; `renderGameToText` also exposes
   `hoverEnemy` for automated testing.

## Testing performed (pass 5)

- Extended `test_logic.js` (239 assertions total, all passing) to also load
  the full `js/game.js` `Game` class into the same Node `vm` sandbox (with a
  permissive `Proxy`-based mock `CanvasRenderingContext2D`, a mock
  `localStorage`, and `window`/`SFX` stubs) so the higher-level simulation
  can be exercised without a browser:
  - All 6 ultimate flags are confirmed `false`/`0` at level 4 and correctly
    flip on at level 5, with the right auxiliary values (`concussiveStun`,
    `deepFreezeDuration`, `killShotMult`, `poisonPoolRadius/Duration`).
  - Overcharged Tesla: chain damage confirmed equal across all 3 jumps
    (vs. decaying) via `Game.spawnLightning`.
  - Piercing Archer / Concussive Cannon / Deep-Freeze Frost: each verified
    directly through `Projectile.hit(game)` against hand-placed enemies.
  - Kill Shot Sniper: fired 8 shots through the real `Tower.fire`, confirmed
    exactly shots #4 and #8 carry `isKillShot`/boosted damage and the rest
    don't.
  - Toxic Bloom: confirmed a `PoisonPool` is created on impact and that
    ticking it for ~0.5s re-poisons an enemy standing in it.
  - Swarmcaller: `Game.spawnSummon` adds exactly `summonCount` new
    Splitlings of the configured type.
  - Reaper: a full `Game._simTick()` correctly heals a nearby Reaper when
    another enemy dies in the same tick (this test initially failed because
    it placed enemies via a post-construction `x`/`y` override, which
    `Enemy.update()` immediately overwrites from `progress` — fixed by
    constructing enemies with the right `startProgress` instead, see
    "Known limitations" below for the general gotcha).
  - Lane offset: 8 enemies constructed at identical `progress` produce at
    least 2 distinct positions.
  - A full `Game.render()` smoke test with a maxed tower, a special boss, an
    active poison pool, and a hovered-enemy tooltip all on screen at once,
    asserting it doesn't throw.
- Playwright end-to-end pass (temporary `test_pw_ultimates.js`, run then
  removed) against a live `python3 -m http.server` instance, 22/22 checks
  passed with **zero console errors**:
  - Started a real game, placed all 6 tower types (had to fund gold
    *before* placing all 6 — ran out mid-loop the first time since normal
    difficulty only starts with 160g), upgraded every one to level 5 via
    real button state, and confirmed `tower.stats()` reflects all 6
    ultimate flags.
  - Screenshotted the maxed sidebar — confirmed the "★ Piercing Shot" line,
    "Multishot: +2 extra targets", and "MAX LEVEL" button all render without
    any overlap.
  - Force-spawned and screenshotted all 5 special bosses one at a time
    (paused + rendered a single static frame, same trick as prior passes to
    avoid enemies drifting mid-capture) and confirmed hovering each one
    populates `renderGameToText().hoverEnemy` with the right type — visually
    confirmed Warlord's crown+aura, Behemoth's spikes, Revenant's shield
    bubble, Swarmcaller's orbiting motes, and Reaper's glowing eyes all
    render distinctly, plus the new hover tooltip panel next to each.
  - Screenshotted an active poison pool (dashed green ring around a Tank)
    and confirmed ticking it in-browser for 1.5s of simulated time reduces
    the standing enemy's hp.
  - Initial coordinate mistake: raw canvas-space pixel coordinates don't
    match page-space click coordinates once the canvas is CSS-scaled to fit
    the stage — fixed by mapping through the canvas's actual
    `getBoundingClientRect()` for every click.
- `node --check` on all 3 edited JS files; no linter errors reported.

## Pass 6 additions (this session)

1. **Difficulty-scaled XP** (`js/data.js`, `js/game.js`): each `DIFFICULTIES`
   entry gained an `xpMult` (Easy 0.75x, Normal 1x, Hard 1.5x). `startGame`
   stashes it as `game.difficultyXpMult`, and every XP award in `_simTick`
   multiplies through it — so, per the user's ask, pushing a harder
   difficulty is unambiguously the faster way to level up, on top of the
   tougher enemies already paying more gold.
2. **Per-difficulty high scores** (`js/game.js`): `highScore` (single number)
   became `highScores` (an object keyed by difficulty id), persisted under
   its own `localStorage` key with a one-time migration path that seeds the
   old single score into `"normal"` if present. `gameOver()` now compares
   against the score for whichever difficulty was just played and sets
   `isNewHighScore` when beaten; `_drawGameOver()` shows that difficulty's
   best plus a "★ NEW HIGH SCORE! ★" banner, and the main-menu footer lists
   all three difficulties' scores at once with the selected one highlighted.
3. **"Negotiator" ultimate skill node** (`js/progression.js`): a new `type:
   "ultimate"` tier sitting above the whole tree. `Progression.
   requirementsFor(node)` computes its gate dynamically — every secondary
   node for whichever core is active, plus both full tertiary wings — so
   `canPurchase` only allows it once literally everything else reachable is
   owned. Drawn larger and gold-accented (`_skillNodeRadius`, `_nodeAccent`)
   with dashed connector lines fanning out to both wings and the owned core,
   and its tooltip lists exactly how many secondary/tertiary nodes are still
   missing when locked.
4. **Catch → Deflector pipeline** (`js/game.js`, `js/entities.js`):
   - With Negotiator owned, a fleeing Retreating Enemy renders with an
     extra gold glow and a "click to catch!" label; clicking it in
     `handleClick` calls `game.catchEnemy(enemy)` instead of letting it
     die/despawn — this flags it `caught`, removes it from play with a
     starburst capture animation (`spawnCatchBurst`) and its own two-tone
     rising sound cue (`SFX.catchEnemy`), and increments
     `game.pendingDeflectors` instead of counting as a leak or a kill.
   - `startNextWave()` spawns one new `Deflector` per pending catch at the
     *far end* of the path (the exit), announced with a floating "Deflectors
     join the fight!" banner positioned safely below the main wave banner.
   - `Deflector` (new class in `entities.js`) walks backward toward the
     entrance every tick it isn't fighting; the moment a hostile enemy comes
     within melee range it locks on (`engaged = true`), trades real damage
     through `game.damageEnemy` (so kills still pay normal gold/XP/bestiary
     credit) and takes return damage scaled off the foe's own max HP, until
     it either falls (`spawnDeflectorFallen`) or reaches home
     (`spawnDeflectorHome`).
   - Rendered as a green pentagon ally with a shield glyph, a green health
     bar, and an "engaged!" label while fighting; hovering one shows a
     dedicated tooltip with its HP/damage and current engagement state.
5. **Settings screen** (`js/game.js`, new `"settings"` game state): mute
   toggle, and three independent danger buttons — reset skill
   progress/XP (`PROGRESSION.hardReset()`), reset the Enemy Index
   (`BESTIARY.hardReset()`), and reset high scores (`game.resetHighScores()`)
   — each gated behind a `_confirmAction` two-click "are you sure?" flow so
   a single stray click can never wipe a save. Reachable from a new third
   menu-nav button; the row (`SKILL TREE` / `ENEMY INDEX` / `SETTINGS`) was
   re-measured end-to-end so all three fit without crowding or overlap.
6. **Bug/overlap hardening this pass:**
   - Fixed a `totalW` variable collision in `_drawMenu()` (introduced while
     adding the high-score footer line) that threw a `SyntaxError` and broke
     the whole file — caught immediately by `node test_logic.js`.
   - Fixed the new "Deflectors join the fight!" floating text overlapping
     the wave-start banner by moving it to its own line beneath it.
   - Fixed a subtle test/engine gotcha: manually placing an enemy via
     `x`/`y` after construction gets silently overwritten by `Enemy.update()`
     recomputing position from `progress` — worked around (in tests) by
     setting `startProgress` directly and zeroing `baseSpeed`, matching the
     existing documented gotcha from Pass 5.
7. **Testing:** `test_logic.js` gained full coverage for all of the above —
   difficulty XP multipliers, high-score persistence/migration/reset,
   Negotiator's dynamic requirement gating and purchase logic, the full
   catch → pending → spawn → combat → payout Deflector lifecycle (including
   confirming a Deflector's kill still credits the Bestiary), and the
   Settings screen's mute toggle plus all three confirm-gated resets — plus
   new `render()` smoke tests for a live Deflector + catchable Retreating
   Enemy on the field, the ultimate node in the skill tree, and the Settings
   screen itself. Followed up with a live Playwright pass (temporary
   `/tmp/pw_smoke2.cjs`, run then discarded) against `python3 -m http.server`
   to visually confirm the gold catch glow, the capture animation, a
   Deflector actively engaged in combat, the settings screen's confirm
   flow, and the per-difficulty high-score footer, with zero console errors
   and no visual overlap.

## Known limitations / ideas for a future pass

- Skill tree respec is all-or-nothing (`Respec All`) — there's no way to
  refund a single node without resetting the entire build and core choice.
- The core-ability choice screen has no "are you sure?" confirmation beyond
  the respec safety net; a misclick still commits immediately (respec-able,
  but not undo-able in place).
- Tertiary stat nodes are a flat, non-scaling one-time bonus each — there's
  no way to invest multiple points into the same stat node for a bigger
  effect.
- The Retreating Enemy's "stacks infinitely" design means a player who
  never finishes one off can accumulate an ever-growing backlog of
  retreaters in later waves; there's no cap or escalating counter-pressure
  to force the issue, so extremely passive/defensive strategies could delay
  them indefinitely (by design, per the request, but worth watching).
- Bestiary cards show base stats only (from `ENEMY_TYPES`), not
  wave-scaled current-run stats.
- Enemy mixes are weighted-random per wave; no per-wave hand-authored
  "scripted" waves (e.g. a themed all-splitter wave) yet.
- No mobile/touch input handling (mouse-only).
- No in-progress run save — only high scores persist between sessions (now
  tracked per-difficulty, but still not per-map).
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
- The special-boss rotation order (Warlord → Behemoth → Revenant → Swarmcaller
  → Reaper) is fixed rather than randomized, so it becomes fully predictable
  once you've seen one full cycle.
- Balancing for the 5-level tower curve, the level-5 ultimates, and the
  special bosses' hp/rewards is a reasoned first pass, not rigorously
  simulated/tuned across many runs (e.g. Kill Shot's 4-shot cadence and
  2.5x multiplier, or Toxic Bloom's pool radius/duration, were chosen by
  feel rather than measured dps parity across towers).
- Multishot (archer), poison spread (alchemist), and the new pierce/
  concussive/poison-pool ultimates all pick/affect their extra targets
  independently each shot/impact — there's no cooldown or diminishing
  returns for hitting the exact same clustered group repeatedly.
- Gotcha for future test/tooling authors: `Enemy.x`/`Enemy.y` are always
  recomputed from `Enemy.progress` (plus the new `laneOffset`) inside
  `update()`. Setting `x`/`y` directly after construction only "sticks"
  until the next `update()` call — pass the desired `startProgress` to the
  constructor instead (or pause the game / skip calling `update()`) when
  you need a stable hand-placed position.
- A Deflector always targets the single nearest hostile enemy in melee
  range and fights it to the death (or until it dies first) — it can't be
  overwhelmed/focused by multiple attackers simultaneously beyond whatever
  the normal path funnel already causes, and there's no way to have more
  than one Deflector gang up on the same target on purpose.
- The Negotiator catch prompt only appears for enemies that are actively
  fleeing (post armor-break); there's no way to catch a Retreating Enemy
  before its armor has broken.
- Settings resets are independent and one-directional — there's no "undo"
  or export/backup of progression, bestiary, or high-score data before
  wiping it, beyond the confirm-click safety net.
