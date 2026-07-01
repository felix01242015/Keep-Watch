# Keep Watch — Tower Defense

A beautiful, feature-rich tower defense game built with plain HTML5 Canvas and
JavaScript. No build step, no dependencies, no installation — just open it in
a browser and play.

Built with vanilla **HTML5 Canvas + JavaScript** because that's the best fit
for a self-contained, instantly-playable, cross-platform game: it runs in any
modern browser (desktop or mobile), needs no build tooling or package
manager, and can be shared as a single folder.

## How to Play

Open `index.html` in a modern browser (double-click it, or serve the folder
with any static file server for the best experience, e.g. `python3 -m
http.server` from inside this folder, then visit `http://localhost:8000`).

1. On the title screen, pick a **battlefield** (map) and a **difficulty**,
   then click **Start Defense**. The very first time you do this you'll be
   asked to permanently **Choose Your Power** — Fireball or Hardened
   Vitality (see **Progression** below). This choice can always be changed
   later via **Respec** in the Skill Tree.
2. Select a tower from the shop on the right (or press its hotkey), then
   click the battlefield to place it. Hold **Shift** while clicking to place
   several of the same tower in a row without reselecting it. Towers can't
   be placed on the road or too close to each other.
3. Click **Start Wave** (or press `Space`) to send enemies down the path.
   Hover the button first to preview exactly which enemies are coming.
   Waves also auto-start after a short countdown — starting early grants a
   small gold bonus.
4. Click a placed tower to see its stats, choose a **targeting mode**
   (First / Close / Strong / Weak — or cycle with `C`), upgrade it (`U`, up
   to level 5 — each upgrade visibly changes the tower's look, powers up its
   signature ability, and hitting level 5 unlocks a unique **ultimate
   ability** found on no other level), or sell it (`X`) for a partial refund.
5. Hover the mouse over any enemy on the field to see a tooltip with its HP,
   speed, armor (now shown as its own breakable bar once an enemy has one),
   reward, and active status effects (poisoned, slowed, frozen, shielded,
   enraged, hastened, retreating).
6. Survive as many waves as you can. Every 10th wave (10, 20, 30…) a
   **special boss** shows up with a unique mechanic — watch for the red
   warning banner and plan around it. Watch your lives counter too — it
   pulses red when you're down to your last few. Losing all your lives ends
   the run — your best score is saved locally, and your last-chosen map,
   difficulty, and mute setting are remembered for next time.
7. Every kill earns permanent **XP** (harder difficulties pay out more) —
   level up to earn skill points and spend them in the **Skill Tree** (menu
   button) for lasting account-wide power. Cast your core ability with `V`
   or the topbar button once you've picked Fireball. Check the **Enemy
   Index** (menu button) any time to see every enemy you've ever killed, how
   many, and what makes them tick. Once you've filled in the *entire* rest
   of the tree, an **ultimate node — Negotiator** — unlocks: it lets you
   click a fleeing Retreating Enemy to **catch** it instead of killing it,
   turning it into a **Deflector** ally that fights for you next wave (see
   **Progression** below).
8. Open **Settings** (menu button) any time to mute/unmute, or to wipe your
   skill progress, enemy index, or high scores if you ever want a clean
   slate — every destructive action requires a confirming second click, so
   nothing gets erased by accident.

### Controls

| Action | Input |
| --- | --- |
| Place / select towers | Mouse click |
| Quick-select tower type | `Q` `W` `E` `R` `T` `Y` (Archer, Cannon, Frost, Sniper, Tesla, Alchemist) |
| Keep placing the same tower | Hold `Shift` while clicking |
| Cycle selected tower's targeting mode | `C`, or click a mode button in the sidebar |
| Upgrade / sell selected tower | `U` / `X` (or Delete/Backspace to sell), or the sidebar buttons |
| Cancel placement / close selection | `Esc` or right-click |
| Start next wave early | `Space` |
| Pause / resume | `P` or the pause button |
| Game speed (1x / 2x / 3x) | `1` `2` `3` or the speed button |
| Toggle fullscreen | `F` (`Esc` to exit) |
| Mute / unmute | Speaker button (remembered next time you play) |
| Cast core ability (Fireball) | `V` or the topbar ability button, then click a spot on the field |
| Catch a fleeing Retreating Enemy (needs the Negotiator ultimate) | Click the glowing enemy while it's fleeing |

## Progression: XP, Leveling & the Skill Tree

Every enemy you kill grants **XP**, permanently saved via `localStorage` —
it carries over between runs and even between browser sessions. **Higher
difficulty means more XP per kill** (Easy ×0.75, Normal ×1, Hard ×1.5), so
pushing a harder game is always the better way to climb the tree. Leveling
up grants a **skill point** to spend in the **Skill Tree**, opened from the
main menu.

- **Choose Your Power (once, permanently)** — the very first time you start
  a game you pick one of two **Core Abilities**:
  - **🔥 Fireball** — throw a fireball that damages every enemy caught in
    its blast radius, on a 40-second cooldown (cast with `V` or the topbar
    button, then click the field).
  - **❤️ Hardened Vitality** — permanently doubles your starting lives, no
    cooldown, always on.
  You can always change your mind later via **Respec All** in the Skill
  Tree, which fully refunds every spent point (and your core choice) so you
  can rebuild from scratch.
- **A Roblox-Entry-Point-style tree layout** — a root **Awakening** node
  branches into your two possible cores; whichever one you own lights up and
  connects to two more branch types:
  - **Secondary nodes** (center branch) — add new behavior to your core
    ability. Fireball can pick up **Wildfire** (leaves a burning patch of
    ground), **Big Blast** (bigger radius), **Shrapnel** (bonus splash), and
    **Quick Cast** (shorter cooldown). Hardened Vitality can pick up
    **Regeneration** (slowly heals lost lives over time), **Fortress**
    (reduces the life cost of every leak), **Last Stand** (once per run,
    survive a killing blow instead of losing), and **Vital Surge** (chance
    to heal a life on every kill).
  - **Tertiary nodes** (left/right wings) — pure stat boosts that apply no
    matter which core you picked: cheaper towers, more starting/early gold,
    tower damage/range/fire-rate multipliers, flat bonus starting lives, and
    more.
- **Quality-of-life** — hover any node for a tooltip explaining exactly what
  it does and why it's locked (if it is), a live points-available/spent
  counter, and glowing connector lines that show your build's shape at a
  glance.
- **🤝 Negotiator — the ultimate node.** Perched above the whole tree, it
  only unlocks once you own *everything else* — both tertiary wings in
  full, and every secondary node of whichever core you picked (its tooltip
  tells you exactly how many nodes you still need). Owning it lets you
  **click a fleeing Retreating Enemy to catch it** instead of letting it
  die or escape (complete with a golden capture flash and its own sound
  cue) — catchable retreaters glow gold and prompt "click to catch!" so
  they're impossible to miss. Every enemy you catch comes back **next
  wave, from the far end of the path, as a Deflector**: a green ally that
  marches back toward the entrance, brawling with (and paying out normal
  gold/XP for) any hostile enemy it runs into, until it either falls in
  battle or reaches home. Hover a Deflector for its own tooltip (HP,
  damage, and whether it's currently engaged).

## Armor Rework & the Retreating Enemy

Armor is no longer flat damage reduction — it's a **second, breakable health
bar** rendered above an enemy's normal HP bar. Damage hits the armor pool
first; sniper shots (and other armor-piercing sources) punch a percentage of
their damage straight through to health underneath. Once the armor pool hits
zero it **breaks** (with its own sound cue and a screen callout), and the
enemy takes full damage from then on. To keep this balanced, every
previously-armored unit's health was reduced by ~20% to compensate for
having a separate pool to chew through first.

The **Retreating Enemy** is a new, heavily-armored unit: once its armor
breaks, it turns tail and flees back toward the entrance — unless it's
already closer to the exit, in which case it grits its teeth and pushes on
instead. If it successfully escapes off the start of the path, it costs you
no lives, but it comes back (with fresh armor) as an extra spawn in your
*next* wave — and this can stack indefinitely if you keep letting them
escape, so eventually you have to finish them off for good.

## Enemy Index (Bestiary)

Opened from the main menu, the Enemy Index remembers **every enemy type
you've ever killed**, across every run, forever (`localStorage`-backed).
Each card shows the enemy's name, a short description of what it does, its
base stats, and your all-time kill count for it — enemies you haven't
encountered yet are shown as a "???" silhouette to preserve a little
discovery.

## Features

- **A beautiful animated main menu** — twinkling stars, drifting embers, a
  distant hill silhouette, and a watchtower keep with a glowing window,
  flanked by two showcase level-3 towers. Pick your battlefield and
  difficulty right from the menu, with live mini-map previews of each map.
- **3 selectable maps** — Winding Valley (balanced S-curve), Switchback
  Ridge (long, tight vertical switchbacks), and Spiral Fortress (an advanced
  spiral into a wide-open core), each with its own layout and decorations.
- **6 unique tower types, 5 levels deep** — Archer (fast single-target),
  Cannon (splash damage), Frost (area slow), Sniper (long range, high
  damage), Tesla (chain lightning across multiple enemies), and the
  Alchemist (poison bolts that bypass armor and tick damage over time), each
  upgradeable to level 5 with a sell-back economy. **Upgrades visibly
  transform each tower** — bows gain extra limbs and a glowing gilded
  finish, cannons grow one extra barrel per level (five at max), frost
  towers grow an orbiting crystal cluster, snipers extend into energy-banded
  rail guns with glowing armor-piercing rounds, tesla coils multiply with
  arcing electricity (one coil per level), and the Alchemist's cauldron
  bubbles with more streams and side-vials — plus a golden "maxed out" halo
  at level 5.
- **Upgrading boosts each tower's signature ability, not just its numbers**:
  - **Tesla** ricochets to more enemies over a wider radius each level (3
    targets at level 1 up to 8 at level 5).
  - **Frost** chills deeper (a stronger slow) and for longer.
  - **Cannon** splash radius grows *and* the % damage dealt to secondary
    targets increases (55% → 81%).
  - **Sniper** learns to ignore a growing fraction of armor, up to 72% at
    max level — the answer to Armored units and Juggernauts.
  - **Alchemist** poison spreads to nearby enemies once it hits level 3+.
  - **Archer** fires extra simultaneous arrows at additional targets once it
    hits level 3+ (up to 3 arrows at once at max level).
  - The sidebar's "Selected Tower" panel shows this ability's current value
    live, e.g. `Chain: 8 enemies (r138)`.
- **Level-5-exclusive ultimate abilities** — a capstone power that only
  activates once a tower is fully maxed, shown as a dedicated glowing line in
  the sidebar (`★ Piercing Shot`) so it's always clear what a maxed tower
  does that a level-4 one doesn't:
  - **Archer — Piercing Shot**: arrows punch straight through their target
    to strike whoever's standing just behind it.
  - **Cannon — Concussion Blast**: everyone caught in the splash (besides
    the primary target) is fully halted for a moment, buying time for the
    rest of your defense.
  - **Frost — Deep Freeze**: hitting a target that's already chilled locks
    it completely in place for a beat instead of just slowing it further.
  - **Sniper — Kill Shot**: every 4th shot is a guaranteed, glowing
    critical hit for 2.5x damage.
  - **Tesla — Overcharged**: the chain lightning no longer weakens per
    jump — every enemy in the chain takes full damage.
  - **Alchemist — Toxic Bloom**: vials burst into a lingering poison pool
    that keeps ticking damage into anyone standing in it for a few seconds,
    instead of a one-off splash.
- **Per-tower targeting modes** — set each tower to focus the enemy that's
  **First** along the path, **Closest** to the tower, **Strongest**
  (highest hp), or **Weakest** (lowest hp), from the sidebar or with `C`.
  Lets you fine-tune your defense, e.g. Alchemists on "Strong" to poison
  tanks while Snipers finish off weakened stragglers.
- **11 regular enemy types** — Grunts, fast Runners, tanky Tanks, airborne
  Flyers, armored units with a breakable armor bar (countered by poison or a
  high-level Sniper's armor pierce), Splitters that divide into Splitlings
  on death, Healers that mend nearby allies (kill them first!), hulking
  Juggernauts, heavyweight Bosses (every 5th wave), and the heavily-armored
  **Retreater**, which flees back toward the entrance once its armor breaks
  and returns (stacking) next wave if it escapes — with stats that scale as
  waves progress.
- **5 special bosses, one every 10th wave** — a red warning banner announces
  which one is coming, and they rotate in order:
  - **Warlord** — projects a speed-boosting aura that empowers every enemy
    marching near it (visualized with a dashed red aura ring).
  - **Behemoth** — enrages once it drops below 40% hp, surging forward at
    2x speed with a fiery red glow.
  - **Revenant** — phases in and out of an invulnerable shield that blocks
    direct hits entirely; poison damage-over-time is the one thing that
    still gets through, giving the Alchemist a unique counter role.
  - **Swarmcaller** — calls in a pair of Splitling-style minions every few
    seconds as it marches, so ignoring it lets its escort snowball.
  - **Reaper** — silently drains life from any enemy that dies near it, so
    the kill order around it actually matters.
- **Hover-to-inspect enemies** — mouse over any enemy for an instant
  tooltip panel with its HP, current speed, armor, gold reward, and status
  badges (Poisoned / Slowed / Frozen / Shielded / Enraged / Hastened), auto
  positioned so it never runs off-screen or under the sidebar.
- **Endless, procedurally-generated waves** with weighted enemy mixes that
  unlock over time, an accurate **next-wave preview** (hover the Start Wave
  button to see exactly what's coming — special boss waves are highlighted
  in red), an early-start gold bonus, and milestone banners every 5 waves.
- **Quality-of-life throughout** — shift-click to place several of the same
  tower in a row, full keyboard shortcuts for upgrading/selling/re-targeting,
  a pulsing low-lives warning, a per-enemy "lane offset" so enemies spawned
  at the same instant (Splitlings, summoned minions) fan out instead of
  rendering exactly on top of each other, and your last-chosen map,
  difficulty, and mute setting are remembered between visits (`localStorage`).
- **Polished visuals** — a hand-painted-style battlefield with decorative
  trees/rocks/bushes, a textured road, glowing range indicators, particle
  bursts on hits/kills, animated projectiles and chain-lightning bolts,
  screen shake on leaks, and floating gold popups.
- **Procedural sound effects** — every shot, hit, kill, heal, upgrade, sale,
  wave start, and game over has a small synthesized sound generated with the
  Web Audio API (no audio files needed). Fully mutable.
- **Game-speed control, pause, fullscreen, and a persistent high score for
  each difficulty** (via `localStorage`) — the main menu footer shows all
  three at a glance, with the currently-selected one highlighted, and the
  game-over screen calls out a fresh **★ NEW HIGH SCORE! ★** the moment you
  beat one.
- **A Settings screen** (menu button) — toggle sound, or wipe your skill
  progress, enemy index, or high scores independently, each gated behind a
  confirming second click so a stray misclick can never nuke your save.
- Runs entirely client-side from a single `index.html` — nothing to install.

## Project Structure

```
tower-defense/
├── index.html        Entry point, canvas + script includes
├── style.css          Page chrome and canvas centering
└── js/
    ├── utils.js        Math/geometry helpers (path following, collisions)
    ├── audio.js        Procedural WebAudio sound effects
    ├── progression.js  XP/leveling, skill tree data + Progression class, Bestiary class
    ├── data.js         Tower/enemy definitions, maps, wave generator
    ├── entities.js     Enemy, Tower, Projectile, Lightning, Particle, FirePatch, Deflector classes
    ├── game.js         Game state machine, update loop, rendering, UI, input
    └── main.js         Bootstrap: canvas sizing, animation loop
```

## Testing

`test_logic.js` is a small dependency-free Node script that loads the plain
`<script>` source files (including the full `Game` class, driven with a
mocked canvas/localStorage) into a `vm` sandbox and asserts on both the pure
data/logic layer (level scaling, special-ability curves, wave generation,
boss mechanics) and the higher-level simulation (level-5 ultimate abilities,
special-boss summon/lifedrain mechanics, poison pools, lane-offset
separation, the breakable armor pool, the Retreating Enemy's flee/return
behavior, the full Progression/skill-tree system including the Negotiator
ultimate's "everything else owned" gating, the catch-a-retreater →
Deflector ally pipeline and its combat/reward payout, per-difficulty XP and
high scores, the Settings screen's confirm-gated resets, the Bestiary, both
core abilities and all their secondary upgrades, and a full `render()` smoke
test) without needing a browser. Run it with:

```
node test_logic.js
```
