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
   then click **Start Defense**.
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
   to level 5 — each upgrade visibly changes the tower's look *and* powers up
   its signature ability, not just raw damage), or sell it (`X`) for a
   partial refund.
5. Survive as many waves as you can. Every 10th wave (10, 20, 30…) a
   **special boss** shows up with a unique mechanic — watch for the red
   warning banner and plan around it. Watch your lives counter too — it
   pulses red when you're down to your last few. Losing all your lives ends
   the run — your best score is saved locally, and your last-chosen map,
   difficulty, and mute setting are remembered for next time.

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
- **Per-tower targeting modes** — set each tower to focus the enemy that's
  **First** along the path, **Closest** to the tower, **Strongest**
  (highest hp), or **Weakest** (lowest hp), from the sidebar or with `C`.
  Lets you fine-tune your defense, e.g. Alchemists on "Strong" to poison
  tanks while Snipers finish off weakened stragglers.
- **10 regular enemy types** — Grunts, fast Runners, tanky Tanks, airborne
  Flyers, armored units that shrug off flat damage (countered by poison
  or a high-level Sniper's armor pierce), Splitters that divide into
  Splitlings on death, Healers that mend nearby allies (kill them first!),
  hulking Juggernauts, and heavyweight Bosses (every 5th wave) — with stats
  that scale as waves progress.
- **3 special bosses, one every 10th wave** — a red warning banner announces
  which one is coming, and they rotate in order:
  - **Warlord** — projects a speed-boosting aura that empowers every enemy
    marching near it (visualized with a dashed red aura ring).
  - **Behemoth** — enrages once it drops below 40% hp, surging forward at
    2x speed with a fiery red glow.
  - **Revenant** — phases in and out of an invulnerable shield that blocks
    direct hits entirely; poison damage-over-time is the one thing that
    still gets through, giving the Alchemist a unique counter role.
- **Endless, procedurally-generated waves** with weighted enemy mixes that
  unlock over time, an accurate **next-wave preview** (hover the Start Wave
  button to see exactly what's coming — special boss waves are highlighted
  in red), an early-start gold bonus, and milestone banners every 5 waves.
- **Quality-of-life throughout** — shift-click to place several of the same
  tower in a row, full keyboard shortcuts for upgrading/selling/re-targeting,
  a pulsing low-lives warning, and your last-chosen map, difficulty, and
  mute setting are remembered between visits (`localStorage`).
- **Polished visuals** — a hand-painted-style battlefield with decorative
  trees/rocks/bushes, a textured road, glowing range indicators, particle
  bursts on hits/kills, animated projectiles and chain-lightning bolts,
  screen shake on leaks, and floating gold popups.
- **Procedural sound effects** — every shot, hit, kill, heal, upgrade, sale,
  wave start, and game over has a small synthesized sound generated with the
  Web Audio API (no audio files needed). Fully mutable.
- **Game-speed control, pause, fullscreen, and a persistent high score**
  (via `localStorage`).
- Runs entirely client-side from a single `index.html` — nothing to install.

## Project Structure

```
tower-defense/
├── index.html        Entry point, canvas + script includes
├── style.css          Page chrome and canvas centering
└── js/
    ├── utils.js       Math/geometry helpers (path following, collisions)
    ├── audio.js       Procedural WebAudio sound effects
    ├── data.js         Tower/enemy definitions, maps, wave generator
    ├── entities.js     Enemy, Tower, Projectile, Lightning, Particle classes
    ├── game.js         Game state machine, update loop, rendering, UI, input
    └── main.js         Bootstrap: canvas sizing, animation loop
```

## Testing

`test_logic.js` is a small dependency-free Node script that loads the plain
`<script>` source files into a `vm` sandbox and asserts on the pure data/logic
layer (level scaling, special-ability curves, wave generation, boss
mechanics) without needing a browser. Run it with:

```
node test_logic.js
```
