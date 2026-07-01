// Node-runnable logic tests — no browser/canvas required.
// Loads the game's plain-<script> source files into a vm sandbox (they're
// not modules) and exercises the pure data/logic layer plus entity classes.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let pass = 0;
let fail = 0;
function ok(name, cond) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.error(`FAIL: ${name}`);
  }
}
function approx(a, b, eps = 1e-6) {
  return Math.abs(a - b) <= eps;
}

// A permissive canvas-2d-context stand-in: every property access and call
// returns the same no-op proxy, so arbitrary drawing-call chains used by
// game.js's render methods (fillRect, createLinearGradient().addColorStop(),
// etc.) work without throwing, without us having to enumerate the full
// CanvasRenderingContext2D surface.
function makeMockCtx() {
  const handler = {
    get(_target, prop) {
      if (prop === "canvas") return { width: 1280, height: 720 };
      // Real canvases return a TextMetrics object with a numeric width;
      // the generic proxy-returns-itself fallback below can't satisfy `>`
      // comparisons (no primitive conversion), which wrapText() relies on.
      if (prop === "measureText") return () => ({ width: 40 });
      return proxy;
    },
    set() {
      return true;
    },
    apply() {
      return proxy;
    },
  };
  const proxy = new Proxy(function mockCtxNode() {}, handler);
  return proxy;
}

function makeMockCanvas() {
  return {
    width: 1280,
    height: 720,
    getContext: () => makeMockCtx(),
    addEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
}

function makeMockLocalStorage() {
  const store = {};
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
}

const sandbox = {
  console,
  Math,
  Proxy,
  window: { addEventListener: () => {} },
  localStorage: makeMockLocalStorage(),
  SFX: {
    shoot() {}, milestone() {}, waveStart() {}, death() {}, lifeLost() {}, heal() {},
    upgrade() {}, sell() {}, place() {}, error() {}, setMuted() {}, isMuted() { return false; },
    gameOver() {}, unlock() {}, fireball() {}, levelUp() {}, retreat() {}, catchEnemy() {},
  },
};
vm.createContext(sandbox);

for (const file of ["js/utils.js", "js/progression.js", "js/data.js", "js/entities.js", "js/game.js"]) {
  const code = fs.readFileSync(path.join(__dirname, file), "utf8");
  vm.runInContext(code, sandbox, { filename: file });
}

// Top-level `const`/`class` bindings live in the context's lexical scope but
// aren't own-properties of the sandbox object — pull the ones we need onto
// it explicitly (this still runs inside the same shared top-level scope).
vm.runInContext(
  `Object.assign(globalThis, {
    TOWER_TYPES, TOWER_ORDER, TOWER_HOTKEYS, MAX_LEVEL, towerStatsAtLevel, towerUpgradeCost, towerTotalInvested,
    TOWER_ULTIMATE_NAMES,
    ENEMY_TYPES, SPECIAL_BOSS_ROTATION, generateWave, waveScaling,
    Enemy, Tower, Projectile, PoisonPool, FirePatch, Deflector, Game, MAPS, DIFFICULTIES, dist,
    PROGRESSION, BESTIARY, SKILL_NODES, SKILL_NODES_BY_ID, xpForKill, xpNeededForLevel, Progression, Bestiary,
  });`,
  sandbox
);

const {
  TOWER_TYPES, TOWER_ORDER, TOWER_HOTKEYS, MAX_LEVEL, towerStatsAtLevel, towerUpgradeCost, towerTotalInvested,
  TOWER_ULTIMATE_NAMES,
  ENEMY_TYPES, SPECIAL_BOSS_ROTATION, generateWave, waveScaling,
  Enemy, Tower, Projectile, PoisonPool, FirePatch, Deflector, Game,
  MAPS, DIFFICULTIES, dist,
  PROGRESSION, BESTIARY, SKILL_NODES, SKILL_NODES_BY_ID, xpForKill, xpNeededForLevel, Progression, Bestiary,
} = sandbox;

// Every test below that starts a game needs a core ability chosen first
// (mirrors the real first-run gate) — default to Fireball; individual
// sections switch to Vitality and back as needed via respec().
PROGRESSION.purchase("core_fireball");

// ---------------------------------------------------------------------------
// Level cap + core stat scaling
// ---------------------------------------------------------------------------
ok("MAX_LEVEL is 5", MAX_LEVEL === 5);
ok("6 towers in TOWER_ORDER", TOWER_ORDER.length === 6);
ok("6 hotkeys defined", TOWER_HOTKEYS.length === 6);

for (const key of TOWER_ORDER) {
  const levels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel(key, l));
  for (let i = 1; i < levels.length; i++) {
    ok(`${key} damage increases at level ${i + 1}`, levels[i].damage > levels[i - 1].damage);
    ok(`${key} fireRate decreases (faster) at level ${i + 1}`, levels[i].fireRate < levels[i - 1].fireRate);
    ok(`${key} range increases at level ${i + 1}`, levels[i].range >= levels[i - 1].range);
  }
}

// ---------------------------------------------------------------------------
// Per-tower special-ability scaling
// ---------------------------------------------------------------------------
{
  const teslaLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("tesla", l));
  ok("tesla chain @L1 is base (3)", teslaLevels[0].chain === 3);
  ok("tesla chain @L5 is much higher (>=7)", teslaLevels[4].chain >= 7);
  for (let i = 1; i < 5; i++) ok(`tesla chain non-decreasing @L${i + 1}`, teslaLevels[i].chain >= teslaLevels[i - 1].chain);
  for (let i = 1; i < 5; i++) ok(`tesla chainRange increases @L${i + 1}`, teslaLevels[i].chainRange > teslaLevels[i - 1].chainRange);
}
{
  const frostLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("frost", l));
  for (let i = 1; i < 5; i++) ok(`frost slowFactor strengthens (decreases) @L${i + 1}`, frostLevels[i].slowFactor < frostLevels[i - 1].slowFactor);
  for (let i = 1; i < 5; i++) ok(`frost slowDuration increases @L${i + 1}`, frostLevels[i].slowDuration > frostLevels[i - 1].slowDuration);
}
{
  const cannonLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("cannon", l));
  for (let i = 1; i < 5; i++) ok(`cannon splash radius increases @L${i + 1}`, cannonLevels[i].splash > cannonLevels[i - 1].splash);
  for (let i = 1; i < 5; i++) ok(`cannon splashFalloff increases @L${i + 1}`, cannonLevels[i].splashFalloff > cannonLevels[i - 1].splashFalloff);
  ok("cannon splashFalloff starts at 0.55", approx(cannonLevels[0].splashFalloff, 0.55));
}
{
  const sniperLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("sniper", l));
  const expected = [0, 0.18, 0.36, 0.54, 0.72];
  sniperLevels.forEach((s, i) => ok(`sniper armorPierce @L${i + 1} == ${expected[i]}`, approx(s.armorPierce, expected[i])));
}
{
  const poisonLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("poison", l));
  const expected = [0, 0, 10, 20, 34];
  poisonLevels.forEach((s, i) => ok(`poison poisonSpread @L${i + 1} == ${expected[i]}`, approx(s.poisonSpread, expected[i])));
  for (let i = 1; i < 5; i++) ok(`poison poisonDps increases @L${i + 1}`, poisonLevels[i].poisonDps > poisonLevels[i - 1].poisonDps);
}
{
  const archerLevels = [1, 2, 3, 4, 5].map((l) => towerStatsAtLevel("archer", l));
  const expected = [0, 0, 1, 1, 2];
  archerLevels.forEach((s, i) => ok(`archer multishot @L${i + 1} == ${expected[i]}`, s.multishot === expected[i]));
}

// ---------------------------------------------------------------------------
// Cost curve sanity for the new 5-level cap
// ---------------------------------------------------------------------------
for (const key of TOWER_ORDER) {
  let prevTotal = TOWER_TYPES[key].cost;
  for (let l = 1; l < MAX_LEVEL; l++) {
    const cost = towerUpgradeCost(key, l);
    ok(`${key} upgrade cost L${l}->${l + 1} is positive`, cost > 0);
    prevTotal += cost;
  }
  const total = towerTotalInvested(key, MAX_LEVEL);
  ok(`${key} total invested at max level matches manual sum`, total === prevTotal);
  ok(`${key} max-level investment is a meaningful multiple of base cost`, total >= TOWER_TYPES[key].cost * 3);
}

// ---------------------------------------------------------------------------
// Special boss enemy definitions
// ---------------------------------------------------------------------------
ok("warlord defined with aura", ENEMY_TYPES.warlord && ENEMY_TYPES.warlord.auraRadius > 0);
ok("behemoth defined with enrage", ENEMY_TYPES.behemoth && ENEMY_TYPES.behemoth.enrageThreshold > 0);
ok("revenant defined with shield", ENEMY_TYPES.revenant && ENEMY_TYPES.revenant.shieldOnDuration > 0);
for (const k of SPECIAL_BOSS_ROTATION) {
  ok(`${k} flagged isSpecialBoss`, ENEMY_TYPES[k].isSpecialBoss === true);
  ok(`${k} has 0 weight (never randomly picked)`, ENEMY_TYPES[k].weight === 0);
}

// ---------------------------------------------------------------------------
// Wave generation: special boss every 10th wave, rotating
// ---------------------------------------------------------------------------
function typesInWave(waveNum) {
  return generateWave(waveNum).map((e) => e.type);
}
for (let w = 1; w <= 9; w++) {
  if (w % 10 !== 0) ok(`wave ${w} has no special boss`, !typesInWave(w).some((t) => ENEMY_TYPES[t].isSpecialBoss));
}
ok("wave 10 has warlord", typesInWave(10).includes("warlord"));
ok("wave 20 has behemoth", typesInWave(20).includes("behemoth"));
ok("wave 30 has revenant", typesInWave(30).includes("revenant"));
ok("wave 10 still has a regular boss too (10 % 5 === 0)", typesInWave(10).includes("boss"));
ok("wave 15 (not %10) has no special boss but has regular boss", !typesInWave(15).some((t) => ENEMY_TYPES[t].isSpecialBoss) && typesInWave(15).includes("boss"));

// ---------------------------------------------------------------------------
// Entity mechanics: enrage, shield (blocks damage but not poison), aura speed
// ---------------------------------------------------------------------------
const straightPath = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
const pathLen = 1000;

{
  // Behemoth enrage triggers once HP drops under threshold and boosts speed.
  const b = new Enemy("behemoth", 1, 1, 1, 1, straightPath, pathLen);
  const baseSpeed = b.speed;
  ok("behemoth starts un-enraged", b.enraged === false);
  b.takeDamage(b.maxHp * 0.65); // leaves it at 35% hp, below the 40% threshold
  b.update(1 / 60);
  ok("behemoth enrages under 40% hp", b.enraged === true);
  ok("behemoth is faster while enraged", b.speed > baseSpeed);
}

{
  // Revenant shield blocks takeDamage, but poison DoT (applied in update) still works.
  const r = new Enemy("revenant", 1, 1, 1, 1, straightPath, pathLen);
  ok("revenant starts shielded", r.shielded === true);
  const hpBefore = r.hp;
  r.takeDamage(500);
  ok("shielded revenant takes no direct damage", r.hp === hpBefore);
  r.applyPoison(50, 2);
  r.update(1 / 60);
  ok("poison still ticks through the shield", r.hp < hpBefore);
  // Fast-forward past the shield-on duration so it flips to vulnerable.
  for (let i = 0; i < 200; i++) r.update(1 / 60);
  ok("revenant eventually drops its shield", r.shielded === false);
  // Revenant now carries a breakable armorMax pool underneath its shield —
  // a moderate hit is absorbed by armor first, a big one breaks through.
  const armorBefore = r.armorHp;
  r.takeDamage(100);
  ok("unshielded revenant's armor pool absorbs a moderate hit", r.armorHp < armorBefore);
  const hpBeforeBreak = r.hp;
  r.takeDamage(9999);
  ok("a big enough hit breaks the armor and reaches hp", r.armorHp === 0 && r.hp < hpBeforeBreak);
}

{
  // Warlord aura is applied by Game._applyAuras in the real sim; here we
  // directly verify the speed getter honors auraMult as the mechanism the
  // game relies on.
  const grunt = new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen);
  const base = grunt.speed;
  grunt.auraMult = ENEMY_TYPES.warlord.auraSpeedMult;
  ok("aura-buffed enemy moves faster", grunt.speed > base);
  ok("aura speed matches multiplier", approx(grunt.speed, base * ENEMY_TYPES.warlord.auraSpeedMult));
}

{
  // Armor is now a secondary, breakable HP pool: damage hits it first and
  // only spills into hp once it's exhausted. armorPierce (0..1) is the
  // fraction of a hit that skips the pool entirely and goes straight to hp.
  const armored = new Enemy("armored", 1, 1, 1, 1, straightPath, pathLen);
  ok("armored enemy starts with a full armor pool matching armorMax (55)", armored.armorHp === armored.armorMax && armored.armorMax === 55);
  const hpBefore = armored.hp;
  armored.takeDamage(20, 0);
  ok("hp untouched while armor absorbs the full hit", armored.hp === hpBefore);
  ok("armor pool drained by the hit amount", approx(armored.armorHp, 55 - 20));

  const pierced = new Enemy("armored", 1, 1, 1, 1, straightPath, pathLen);
  const hpBeforePierce = pierced.hp;
  pierced.takeDamage(20, 0.5); // half the hit (10) bypasses armor straight to hp
  ok("armor pierce lets part of the hit bypass the pool", pierced.hp < hpBeforePierce);
  ok("pierced portion matches 0.5 * 20 = 10 to hp", approx(hpBeforePierce - pierced.hp, 10));
  ok("remaining (non-pierced) portion still hit the armor pool", approx(pierced.armorHp, 55 - 10));

  const broken = new Enemy("armored", 1, 1, 1, 1, straightPath, pathLen);
  const hpBeforeBreak = broken.hp;
  ok("armor starts unbroken", broken.armorBroken === false);
  broken.takeDamage(1000, 0);
  ok("a big hit breaks the armor and overflow damage spills into hp", broken.armorHp === 0 && broken.armorBroken === true && broken.hp < hpBeforeBreak);

  ok("juggernaut hp reduced ~20% and carries heavy armorMax", ENEMY_TYPES.juggernaut.hp === 336 && ENEMY_TYPES.juggernaut.armorMax === 160);
  ok("revenant hp reduced ~20% and carries an armorMax pool", ENEMY_TYPES.revenant.hp === 1360 && ENEMY_TYPES.revenant.armorMax === 120);
}

{
  // Archer multishot finds additional distinct targets within range.
  const tower = new Tower("archer", 100, 100);
  tower.level = 5; // multishot = 2
  const stats = tower.stats();
  ok("archer @L5 has multishot 2", stats.multishot === 2);
  const enemies = [
    Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 110, y: 100, id: 1 }),
    Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 120, y: 100, id: 2 }),
    Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 130, y: 100, id: 3 }),
  ];
  const extras = tower.findExtraTargets(enemies, 1, stats.multishot);
  ok("multishot finds 2 extra distinct targets", extras.length === 2 && !extras.some((e) => e.id === 1));
}

// ---------------------------------------------------------------------------
// Level-5-exclusive "ultimate" ability flags (data layer)
// ---------------------------------------------------------------------------
for (const key of TOWER_ORDER) {
  ok(`${key} has an ultimate name registered`, typeof TOWER_ULTIMATE_NAMES[key] === "string");
  const below = towerStatsAtLevel(key, 4);
  const maxed = towerStatsAtLevel(key, 5);
  ok(`${key} ultimate flag(s) inactive below Lv.5`, !below.pierce && !below.concussive && !below.deepFreeze && !below.overcharged && !below.poisonPool && below.killShotEvery === 0);
}
{
  const s = towerStatsAtLevel("archer", 5);
  ok("archer @L5 gains pierce", s.pierce === true);
}
{
  const s = towerStatsAtLevel("cannon", 5);
  ok("cannon @L5 gains concussive", s.concussive === true && s.concussiveStun > 0);
}
{
  const s = towerStatsAtLevel("frost", 5);
  ok("frost @L5 gains deepFreeze", s.deepFreeze === true && s.deepFreezeDuration > 0);
}
{
  const s = towerStatsAtLevel("sniper", 5);
  ok("sniper @L5 gains killShotEvery=4", s.killShotEvery === 4 && s.killShotMult > 1);
}
{
  const s = towerStatsAtLevel("tesla", 5);
  ok("tesla @L5 gains overcharged", s.overcharged === true);
}
{
  const s = towerStatsAtLevel("poison", 5);
  ok("poison @L5 gains poisonPool", s.poisonPool === true && s.poisonPoolRadius > 0 && s.poisonPoolDuration > 0);
}

// ---------------------------------------------------------------------------
// Two more special bosses: Swarmcaller (summon) and Reaper (lifedrain)
// ---------------------------------------------------------------------------
ok("5 special bosses in rotation now", SPECIAL_BOSS_ROTATION.length === 5);
ok("swarmcaller defined with summon fields", ENEMY_TYPES.swarmcaller && ENEMY_TYPES.swarmcaller.summonInterval > 0 && ENEMY_TYPES.swarmcaller.summonType && ENEMY_TYPES.swarmcaller.summonCount > 0);
ok("reaper defined with drain fields", ENEMY_TYPES.reaper && ENEMY_TYPES.reaper.drainRadius > 0 && ENEMY_TYPES.reaper.drainRatio > 0);
ok("wave 40 has swarmcaller", typesInWave(40).includes("swarmcaller"));
ok("wave 50 has reaper", typesInWave(50).includes("reaper"));
ok("wave 60 cycles back to warlord (5-boss rotation)", typesInWave(60).includes("warlord"));

// ---------------------------------------------------------------------------
// Enemy mechanics: freeze (full stop), lane offset separation
// ---------------------------------------------------------------------------
{
  const e = new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen);
  ok("freezeTimer starts at 0", e.freezeTimer === 0);
  e.applyFreeze(0.5);
  ok("applyFreeze halts movement entirely", e.speed === 0);
  e.update(1 / 60);
  ok("freezeTimer ticks down", e.freezeTimer < 0.5 && e.freezeTimer > 0);
}
{
  // Two enemies spawned at the exact same progress (e.g. simultaneous
  // splitlings/summons) should not render on the exact same pixel thanks to
  // each getting its own random lane offset.
  let anyDifferent = false;
  for (let i = 0; i < 10; i++) {
    const a = new Enemy("splitling", 1, 1, 1, 1, straightPath, pathLen, 200);
    const b = new Enemy("splitling", 1, 1, 1, 1, straightPath, pathLen, 200);
    if (a.y !== b.y) anyDifferent = true;
  }
  ok("lane offset spreads out enemies sharing identical progress", anyDifferent);
}

// ---------------------------------------------------------------------------
// Full Game class: overcharged chain, pierce, concussive, deep freeze,
// kill shot, poison pool, summon, lifedrain, and a render() smoke test.
// All exercised through the real Game/Enemy/Tower/Projectile classes with a
// mocked canvas context (no browser required).
// ---------------------------------------------------------------------------
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("tesla", 100, 100);
  tower.level = 5;
  const stats = tower.stats();
  const mk = (x) => Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x, y: 100, hp: 1e6, maxHp: 1e6 });
  const e1 = mk(120);
  const e2 = mk(150);
  const e3 = mk(180);
  game.enemies = [e1, e2, e3];
  const before = [e1.hp, e2.hp, e3.hp];
  game.spawnLightning(tower, e1, stats);
  const dmg = [before[0] - e1.hp, before[1] - e2.hp, before[2] - e3.hp];
  ok("overcharged tesla chain damage does not decay per jump", approx(dmg[0], dmg[1], 0.05) && approx(dmg[1], dmg[2], 0.05));
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("archer", 100, 100);
  tower.level = 5;
  const stats = tower.stats();
  const primary = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 150, y: 100 });
  const behind = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 210, y: 100 });
  game.enemies = [primary, behind];
  const proj = new Projectile(tower, primary, stats);
  proj.x = primary.x;
  proj.y = primary.y;
  proj.angle = 0;
  const hpBefore = behind.hp;
  proj.hit(game);
  ok("archer piercing shot @L5 also damages an enemy behind the target", behind.hp < hpBefore);
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("cannon", 100, 100);
  tower.level = 5;
  const stats = tower.stats();
  const primary = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 150, y: 100 });
  const secondary = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 160, y: 100 });
  game.enemies = [primary, secondary];
  const proj = new Projectile(tower, primary, stats);
  proj.x = primary.x;
  proj.y = primary.y;
  proj.hit(game);
  ok("cannon concussive blast @L5 freezes secondary splash targets", secondary.freezeTimer > 0);
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("frost", 100, 100);
  tower.level = 5;
  const stats = tower.stats();
  const target = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 150, y: 100 });
  game.enemies = [target];
  const proj1 = new Projectile(tower, target, stats);
  proj1.x = target.x;
  proj1.y = target.y;
  proj1.hit(game);
  ok("first frost @L5 hit only slows (no freeze yet)", target.slowTimer > 0 && target.freezeTimer === 0);
  const proj2 = new Projectile(tower, target, stats);
  proj2.x = target.x;
  proj2.y = target.y;
  proj2.hit(game);
  ok("re-hitting an already-slowed target triggers deep freeze", target.freezeTimer > 0);
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("sniper", 100, 100);
  tower.level = 5;
  const target = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 150, y: 100, hp: 1e6, maxHp: 1e6 });
  game.enemies = [target];
  tower.target = target;
  const isKill = [];
  for (let i = 0; i < 8; i++) {
    game.projectiles = [];
    tower.fire(game, tower.stats());
    isKill.push(game.projectiles[0].isKillShot);
  }
  ok("sniper kill shot @L5 fires every 4th shot", isKill[3] === true && isKill[7] === true);
  ok("other sniper shots are not kill shots", [0, 1, 2, 4, 5, 6].every((i) => isKill[i] === false));
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("poison", 100, 100);
  tower.level = 5;
  const stats = tower.stats();
  const target = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 100, y: 100 });
  game.enemies = [target];
  const proj = new Projectile(tower, target, stats);
  proj.x = target.x;
  proj.y = target.y;
  proj.hit(game);
  ok("alchemist toxic bloom @L5 leaves a lingering poison pool", game.poisonPools.length === 1);
  target.poisonTimer = 0;
  target.poisonDps = 0;
  for (let i = 0; i < 30; i++) game.poisonPools.forEach((p) => p.update(1 / 60, game));
  ok("poison pool keeps re-poisoning an enemy standing in it", target.poisonTimer > 0);
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const boss = new Enemy("swarmcaller", 10, 1, 1, 1, game.path, game.pathLength, 200);
  game.enemies = [boss];
  game.wave = 10;
  game.spawnSummon(boss);
  ok("swarmcaller summon adds its full minion count", game.enemies.length === 1 + ENEMY_TYPES.swarmcaller.summonCount);
  ok("summoned minions match the configured summon type", game.enemies.slice(1).every((e) => e.type === ENEMY_TYPES.swarmcaller.summonType));
}
{
  // Note: Enemy.update() recomputes x/y from `progress` every tick, so
  // placement for a _simTick()-driven test must go through startProgress
  // rather than a post-construction x/y override (which would just get
  // clobbered on the very first update).
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.waveActive = true;
  game.spawnQueue = [];
  const midProgress = game.pathLength / 2;
  const reaper = Object.assign(new Enemy("reaper", 10, 1, 1, 1, game.path, game.pathLength, midProgress), { hp: 1700 });
  const victim = Object.assign(new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength, midProgress + 5), { hp: 0, dead: true });
  game.enemies = [reaper, victim];
  ok("reaper and victim actually start within drain range for this test", dist(reaper.x, reaper.y, victim.x, victim.y) <= ENEMY_TYPES.reaper.drainRadius);
  const hpBefore = reaper.hp;
  game._simTick(1 / 60);
  ok("reaper heals when a nearby enemy dies", reaper.hp > hpBefore);
}
// ---------------------------------------------------------------------------
// Retreating Enemy: heavily armored, flees to the entrance on armor break
// (unless already closer to the exit), and returns next wave if it escapes.
// ---------------------------------------------------------------------------
{
  ok("retreater is heavily armored and flagged to retreat", ENEMY_TYPES.retreater.armorMax === 130 && ENEMY_TYPES.retreater.retreats === true);

  // Near the start of the path (closer to the entrance) — should flee.
  // (140 dmg vs a 130 armorMax pool breaks the armor with only a little
  // overflow into hp — enough to break it without also killing the enemy.)
  const early = new Enemy("retreater", 1, 1, 1, 1, straightPath, pathLen, 100);
  ok("retreater not retreating before its armor breaks", early.retreating === false);
  early.takeDamage(140, 0);
  ok("armor breaks after a big hit", early.armorBroken === true);
  ok("the retreater survives the armor-breaking hit", early.dead === false);
  ok("retreater near the entrance flees backward", early.retreating === true);
  const progressBefore = early.progress;
  early.update(1 / 60);
  ok("fleeing retreater's progress decreases (moving backward)", early.progress < progressBefore);
  ok("fleeing retreater faces backward (angle flipped)", approx(Math.abs(early.angle), Math.PI, 1e-3));

  // Force it all the way back to the entrance.
  for (let i = 0; i < 600 && !early.reachedEnd; i++) early.update(1 / 10);
  ok("retreater reaching progress 0 sets reachedEnd", early.reachedEnd === true);
  ok("...and is tagged as a retreat-escape, not a normal leak", early.retreatEscaped === true);

  // Near the end of the path (closer to the exit) — should NOT retreat.
  const late = new Enemy("retreater", 1, 1, 1, 1, straightPath, pathLen, pathLen - 50);
  late.takeDamage(140, 0);
  ok("retreater already close to the exit pushes on instead of fleeing", late.retreating === false && late.reachedEnd === false);
}
{
  // End-to-end via Game._simTick: an escaping retreater costs no lives, is
  // queued into `returningRetreaters`, and startNextWave() requeues it.
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const livesBefore = game.lives;
  const fleeing = new Enemy("retreater", 1, 1, 1, 1, game.path, game.pathLength, 0);
  fleeing.retreating = true;
  fleeing.progress = 0;
  fleeing.reachedEnd = true;
  fleeing.retreatEscaped = true;
  game.enemies = [fleeing];
  game._simTick(1 / 60);
  ok("an escaped retreater costs no lives", game.lives === livesBefore);
  ok("Game tallies the escape into returningRetreaters", game.returningRetreaters === 1);
  ok("the escaped enemy is removed from the active list", game.enemies.length === 0);

  game.waveActive = false;
  game.wave = 1;
  game.upcomingWave = generateWave(2);
  game.startNextWave();
  ok("startNextWave() requeues the returned retreater", game.spawnQueue.some((s) => s.type === "retreater"));
  ok("returningRetreaters resets after being drained into the queue", game.returningRetreaters === 0);
}

// ---------------------------------------------------------------------------
// Player progression: XP curve, leveling, skill tree purchases, respec
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset(); // Progression reads/writes shared localStorage — wipe it for a truly clean instance.
  const p = new Progression();
  ok("fresh progression starts at level 1 with 0 XP", p.level === 1 && p.totalXP === 0);
  ok("fresh progression has no core ability chosen", p.coreAbility === null);
  const needed = xpNeededForLevel(1);
  const res = p.addXP(needed);
  ok("gaining exactly the level-1 threshold levels up once", res.leveledUp === true && res.level === 2 && p.level === 2);
  ok("totalSkillPoints tracks level-1 (one point earned)", p.totalSkillPoints === 1 && p.availablePoints === 1);
}
{
  PROGRESSION.hardReset();
  const p = new Progression();
  ok("cannot purchase a secondary before choosing its core", p.canPurchase("fb_wildfire") === false);
  p.purchase("core_fireball");
  ok("core ability is now fireball", p.coreAbility === "fireball");
  ok("choosing a core costs no skill points", p.spentPoints === 0);
  ok("the other core is no longer purchasable", p.canPurchase("core_vitality") === false);
  // Grant enough XP for several skill points.
  let xp = 0;
  for (let lvl = 1; lvl <= 6; lvl++) xp += xpNeededForLevel(lvl);
  p.addXP(xp);
  ok("6 levels of XP grants 6 skill points", p.totalSkillPoints === 6);
  ok("fb_shrapnel is locked until its prereq (fb_wildfire) is owned", p.canPurchase("fb_shrapnel") === false);
  ok("purchasing fb_wildfire succeeds", p.purchase("fb_wildfire") === true);
  ok("fb_shrapnel now purchasable now that its prereq is owned", p.canPurchase("fb_shrapnel") === true);
  ok("purchasing fb_shrapnel succeeds and spends 2 points", p.purchase("fb_shrapnel") === true && p.spentPoints === 3);
  ok("fireballFlags reflects owned nodes", p.fireballFlags().leavesFire === true && p.fireballFlags().shrapnel === true && p.fireballFlags().bigBlast === false);
  ok("vitalityFlags are all false on the fireball path", Object.values(p.vitalityFlags()).every((v) => v === false));

  p.purchase("eco1");
  ok("tertiary stat node grants its statMult", approx(p.statMult("goldMult"), 0.10));
  ok("un-owned tertiary stat contributes 0", approx(p.statMult("rangeMult"), 0));

  p.respec();
  ok("respec clears the core ability", p.coreAbility === null);
  ok("respec refunds every spent point", p.spentPoints === 0 && p.availablePoints === p.totalSkillPoints);
  ok("respec'd secondary nodes are no longer owned", p.isOwned("fb_wildfire") === false);
}
{
  // vitalityFlags()/fireballFlags() are mutually exclusive per core choice.
  PROGRESSION.hardReset();
  const p = new Progression();
  p.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 8; lvl++) xp += xpNeededForLevel(lvl);
  p.addXP(xp);
  p.purchase("vt_regen");
  p.purchase("vt_fortress");
  ok("vitalityFlags reflects owned nodes", p.vitalityFlags().regen === true && p.vitalityFlags().fortress === true && p.vitalityFlags().lastStand === false);
  ok("fireballFlags are all false on the vitality path", Object.values(p.fireballFlags()).every((v) => v === false));
}

// ---------------------------------------------------------------------------
// Bestiary: permanent per-type kill counts
// ---------------------------------------------------------------------------
{
  sandbox.localStorage.setItem("td_bestiary", "{}"); // isolate from kills recorded by other tests sharing localStorage
  const b = new Bestiary();
  ok("bestiary starts with no recorded kills", b.getCount("grunt") === 0);
  b.recordKill("grunt");
  b.recordKill("grunt");
  b.recordKill("armored");
  ok("bestiary tallies kills per enemy type", b.getCount("grunt") === 2 && b.getCount("armored") === 1);
}
{
  // End-to-end: killing an enemy through Game._simTick awards XP, records
  // the kill in the bestiary, and (on level-up) raises a banner.
  PROGRESSION.respec();
  PROGRESSION.purchase("core_fireball");
  const beforeXP = PROGRESSION.totalXP;
  const beforeKills = BESTIARY.getCount("grunt");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const victim = new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength);
  victim.hp = 0;
  victim.dead = true;
  game.enemies = [victim];
  game._simTick(1 / 60);
  ok("killing an enemy awards XP via PROGRESSION", PROGRESSION.totalXP > beforeXP);
  ok("killing an enemy records it in the bestiary", BESTIARY.getCount("grunt") === beforeKills + 1);
}

// ---------------------------------------------------------------------------
// Choose-Core gating: the very first game start must go through the
// permanent core-ability choice before actually starting.
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset();
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  ok("starting a game with no core ability chosen opens the chooseCore screen", game.state === "chooseCore");
  ok("the requested start is remembered for after the choice", game._pendingStart && game._pendingStart.difficulty === "normal");
  game.render(); // populates game.buttons.core_vitality with its on-screen rect
  const vBtn = game.buttons.core_vitality;
  game._handleChooseCoreClick(vBtn.x + 5, vBtn.y + 5);
  ok("choosing a core commits it permanently", PROGRESSION.coreAbility === "vitality");
  ok("the pending game then actually starts", game.state === "playing");
  ok("Hardened Vitality doubles starting lives", game.lives === DIFFICULTIES.normal.startLives * 2);
}
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 12; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("cmb1");
  PROGRESSION.purchase("cmb2");
  PROGRESSION.purchase("cmb3");
  PROGRESSION.purchase("cmb4"); // Iron Will: +3 flat starting lives
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  ok("Vitality doubling + Iron Will flat bonus both apply to starting lives", game.lives === DIFFICULTIES.normal.startLives * 2 + 3);
  const towerDmgBase = towerStatsAtLevel("archer", 1).damage;
  const tower = new Tower("archer", 100, 100);
  ok("Sharpshooter's global damage bonus is reflected in Tower.stats()", tower.stats().damage > towerDmgBase);
}

// ---------------------------------------------------------------------------
// Fireball core ability: damage-in-radius, cooldown, and secondary effects
// ---------------------------------------------------------------------------
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_fireball");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const inRange = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 110, y: 100, hp: 1e6, maxHp: 1e6 });
  const outOfRange = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 500, y: 100, hp: 1e6, maxHp: 1e6 });
  game.enemies = [inRange, outOfRange];
  const cast = game.castFireball(100, 100);
  ok("fireball cast succeeds off cooldown", cast === true);
  ok("fireball damages enemies within its blast radius", inRange.hp < 1e6);
  ok("fireball does not reach enemies far outside the blast", outOfRange.hp === 1e6);
  ok("casting starts the 40s cooldown", game.fireballCooldown > 30);
  ok("cannot cast again while on cooldown", game.castFireball(100, 100) === false);
}
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_fireball");
  let xp = 0;
  for (let lvl = 1; lvl <= 4; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("fb_wildfire");
  PROGRESSION.purchase("fb_bigblast");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.castFireball(100, 100);
  ok("Wildfire leaves a lingering FirePatch behind", game.firePatches.length === 1);
  const patchVictim = Object.assign(new Enemy("grunt", 1, 1, 1, 1, straightPath, pathLen), { x: 100, y: 100, hp: 1e6, maxHp: 1e6 });
  game.enemies = [patchVictim];
  for (let i = 0; i < 30; i++) game.firePatches.forEach((fp) => fp.update(1 / 60, game));
  ok("the fire patch damages anyone standing in it over time", patchVictim.hp < 1e6);
  ok("Quick Cast is not owned so cooldown stays at the full 40s", approx(game.fireballBaseCooldown(), 40));
  PROGRESSION.purchase("fb_quickcast");
  ok("Quick Cast reduces the base cooldown to 32s", approx(game.fireballBaseCooldown(), 32));
}

// ---------------------------------------------------------------------------
// Hardened Vitality secondaries: regen, fortress, last stand, vital surge
// ---------------------------------------------------------------------------
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 6; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("vt_regen");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.nextWaveTimer = 9999; // isolate this test from auto wave-start/spawns
  game.lives = game.startLives - 3;
  const before = game.lives;
  for (let i = 0; i < 46; i++) game._simTick(1); // 46 simulated seconds
  ok("Regeneration restores 1 life after 45s below max", game.lives === before + 1);
}
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 6; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("vt_fortress");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.nextWaveTimer = 9999;
  game.lives = 10;
  const leaker = new Enemy("tank", 1, 1, 1, 1, game.path, game.pathLength); // lifeCost 2, so the -1 reduction is actually visible
  leaker.reachedEnd = true;
  game.enemies = [leaker];
  game._simTick(1 / 60);
  ok("Fortress reduces the life cost of a leak by 1", game.lives === 10 - Math.max(1, ENEMY_TYPES.tank.lifeCost - 1));
}
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 8; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("vt_regen");
  PROGRESSION.purchase("vt_laststand");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.lives = 1;
  const leaker = new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength);
  leaker.reachedEnd = true;
  game.enemies = [leaker];
  game._simTick(1 / 60);
  ok("Last Stand triggers instead of losing the final life", game.lives >= 1 && game.state !== "gameover");
  ok("Last Stand's invulnerability window is now active", game.lastStandActive === true);
  ok("Last Stand can only be used once per run", game.lastStandUsedThisRun === true);
}
{
  PROGRESSION.respec();
  PROGRESSION.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 8; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  PROGRESSION.purchase("vt_fortress");
  PROGRESSION.purchase("vt_surge");
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  game.lives = game.startLives - 2;
  const before = game.lives;
  const originalRandom = Math.random;
  try {
    Math.random = () => 0; // guarantee the 8% Vital Surge proc
    const victim = new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength);
    victim.hp = 0;
    victim.dead = true;
    game.enemies = [victim];
    game._simTick(1 / 60);
  } finally {
    Math.random = originalRandom;
  }
  ok("Vital Surge restores a life on a guaranteed proc", game.lives === before + 1);
}
// ---------------------------------------------------------------------------
// Difficulty-scaled XP: harder difficulties award proportionally more XP.
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset();
  PROGRESSION.purchase("core_fireball"); // startGame() gates on a chosen core first
  const killOnDifficulty = (difficulty) => {
    const game = new Game(makeMockCanvas());
    game.startGame(difficulty, "winding");
    ok(`difficultyXpMult matches DIFFICULTIES.${difficulty}.xpMult`, approx(game.difficultyXpMult, DIFFICULTIES[difficulty].xpMult));
    const victim = new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength);
    victim.hp = 0;
    victim.dead = true;
    game.enemies = [victim];
    const before = PROGRESSION.totalXP;
    game._simTick(1 / 60);
    return PROGRESSION.totalXP - before;
  };
  const easyXP = killOnDifficulty("easy");
  const normalXP = killOnDifficulty("normal");
  const hardXP = killOnDifficulty("hard");
  ok("Hard difficulty grants more XP per kill than Normal", hardXP > normalXP);
  ok("Normal difficulty grants more XP per kill than Easy", normalXP > easyXP);
}

// ---------------------------------------------------------------------------
// Per-difficulty high scores
// ---------------------------------------------------------------------------
{
  const game = new Game(makeMockCanvas());
  game.resetHighScores();
  ok("high scores start at zero for every difficulty", game.highScores.easy === 0 && game.highScores.normal === 0 && game.highScores.hard === 0);

  game.startGame("hard", "winding");
  game.score = 500;
  game.gameOver();
  ok("beating a difficulty's high score records it", game.highScores.hard === 500);
  ok("gameOver() flags a new high score", game.isNewHighScore === true);
  ok("other difficulties' high scores stay untouched", game.highScores.easy === 0 && game.highScores.normal === 0);

  game.state = "playing";
  game.score = 100;
  game.gameOver();
  ok("a lower score does not overwrite an existing high score", game.highScores.hard === 500);
  ok("gameOver() does not flag a new high score this time", game.isNewHighScore === false);

  game.resetHighScores();
  ok("resetHighScores() wipes every difficulty back to zero", game.highScores.hard === 0);
}

// ---------------------------------------------------------------------------
// Negotiator ultimate: gated on owning EVERY other node (both tertiary
// wings + all of the active core's secondaries), regardless of which core.
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset();
  const p = new Progression();
  p.purchase("core_fireball");
  let xp = 0;
  for (let lvl = 1; lvl <= 30; lvl++) xp += xpNeededForLevel(lvl);
  p.addXP(xp);
  ok("negotiator cannot be purchased before the rest of the tree is filled in", p.canPurchase("negotiator") === false);
  for (const id of ["fb_wildfire", "fb_bigblast", "fb_shrapnel", "fb_quickcast", "eco1", "eco2", "eco3", "eco4", "cmb1", "cmb2", "cmb3", "cmb4"]) {
    ok(`prereq purchase of ${id} succeeds`, p.purchase(id) === true);
  }
  ok("negotiator becomes purchasable once everything else is owned", p.canPurchase("negotiator") === true);
  ok("purchasing negotiator succeeds", p.purchase("negotiator") === true);
  ok("negotiator is now owned", p.isOwned("negotiator") === true);
}
{
  // The requirement list is core-specific: Vitality's secondaries gate it
  // instead of Fireball's — it's reachable from either path.
  PROGRESSION.hardReset();
  const p = new Progression();
  p.purchase("core_vitality");
  let xp = 0;
  for (let lvl = 1; lvl <= 30; lvl++) xp += xpNeededForLevel(lvl);
  p.addXP(xp);
  for (const id of ["vt_regen", "vt_fortress", "vt_laststand", "vt_surge", "eco1", "eco2", "eco3", "eco4", "cmb1", "cmb2", "cmb3", "cmb4"]) p.purchase(id);
  ok("negotiator is also reachable via the Vitality path", p.canPurchase("negotiator") === true);
}

// ---------------------------------------------------------------------------
// Negotiator ability: catching a fleeing Retreating Enemy queues a
// Deflector for next wave instead of a normal escape or leak.
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset();
  PROGRESSION.purchase("core_fireball");
  let xp = 0;
  for (let lvl = 1; lvl <= 30; lvl++) xp += xpNeededForLevel(lvl);
  PROGRESSION.addXP(xp);
  for (const id of ["fb_wildfire", "fb_bigblast", "fb_shrapnel", "fb_quickcast", "eco1", "eco2", "eco3", "eco4", "cmb1", "cmb2", "cmb3", "cmb4", "negotiator"]) PROGRESSION.purchase(id);
  ok("negotiator owned on the shared PROGRESSION singleton", PROGRESSION.isOwned("negotiator") === true);

  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const fleeing = new Enemy("retreater", 1, 1, 1, 1, game.path, game.pathLength, 100);
  fleeing.takeDamage(140, 0); // breaks its armor and starts the retreat
  ok("test fixture retreater is actually retreating", fleeing.retreating === true);
  const caught = game.catchEnemy(fleeing);
  ok("catchEnemy() succeeds on a fleeing enemy", caught === true);
  ok("a caught enemy is flagged and removed from the field like a retreat-escape", fleeing.caught === true && fleeing.reachedEnd === true);

  game.enemies = [fleeing];
  const livesBefore = game.lives;
  game._simTick(1 / 60);
  ok("catching an enemy costs no lives", game.lives === livesBefore);
  ok("catching does not also tally as a normal retreat-escape", game.returningRetreaters === 0);
  ok("catching queues a pending Deflector", game.pendingDeflectors === 1);

  game.waveActive = false;
  game.wave = 1;
  game.upcomingWave = generateWave(2);
  game.startNextWave();
  ok("starting the next wave spawns the pending Deflector", game.deflectors.length === 1);
  ok("pendingDeflectors resets after spawning", game.pendingDeflectors === 0);
  ok("a Deflector starts at the far end of the path", approx(game.deflectors[0].progress, game.pathLength));
}
{
  // catchEnemy() only works on enemies that are actually retreating.
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const notRetreating = new Enemy("retreater", 1, 1, 1, 1, game.path, game.pathLength, 100);
  ok("cannot catch an enemy that isn't retreating", game.catchEnemy(notRetreating) === false);
}

// ---------------------------------------------------------------------------
// Deflector combat: engages nearby hostiles through the normal combat
// pipeline (so kills still pay out gold/XP/bestiary), takes return damage
// while engaged, and retires cleanly whether it wins, loses, or gets home.
// ---------------------------------------------------------------------------
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const deflector = new Deflector(game.path, game.pathLength, 1);
  const target = Object.assign(new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength), { x: deflector.x, y: deflector.y, hp: 1e6, maxHp: 1e6 });
  game.enemies = [target];
  game.deflectors = [deflector];
  for (let i = 0; i < 60; i++) deflector.update(1 / 60, game);
  ok("a Deflector engages a hostile enemy within range", deflector.engaged === true);
  ok("engaging deals damage through the normal combat pipeline", target.hp < 1e6);
  ok("a Deflector takes return damage while engaged", deflector.hp < deflector.maxHp);
}
{
  PROGRESSION.hardReset();
  PROGRESSION.purchase("core_fireball");
  BESTIARY.hardReset(); // clears the shared in-memory singleton, not just localStorage
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const deflector = new Deflector(game.path, game.pathLength, 1);
  const weakTarget = Object.assign(new Enemy("grunt", 1, 1, 1, 1, game.path, game.pathLength), { x: deflector.x, y: deflector.y, hp: 1, maxHp: 42 });
  game.enemies = [weakTarget];
  game.deflectors = [deflector];
  const goldBefore = game.gold;
  deflector.update(1 / 60, game);
  ok("a Deflector's attack can kill its target", weakTarget.dead === true);
  game._simTick(1 / 60);
  ok("a kill credited to a Deflector still awards gold", game.gold > goldBefore);
  ok("a kill credited to a Deflector still records a bestiary entry", BESTIARY.getCount("grunt") === 1);
}
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const deflector = new Deflector(game.path, game.pathLength, 1);
  game.enemies = [];
  game.deflectors = [deflector];
  for (let i = 0; i < 2000 && !deflector.reachedHome; i++) deflector.update(1 / 10, game);
  ok("an unopposed Deflector eventually marches home", deflector.reachedHome === true);
  game._simTick(1 / 60);
  ok("a Deflector that reached home is cleared from the active list", game.deflectors.length === 0);
}

// ---------------------------------------------------------------------------
// Settings screen: mute toggle + confirm-gated destructive actions.
// ---------------------------------------------------------------------------
{
  PROGRESSION.hardReset();
  PROGRESSION.purchase("core_fireball");
  PROGRESSION.addXP(xpNeededForLevel(1));
  PROGRESSION.purchase("fb_wildfire");
  sandbox.localStorage.setItem("td_bestiary", "{}");
  BESTIARY.recordKill("grunt");

  const game = new Game(makeMockCanvas());
  game.resetHighScores();
  game.highScores.hard = 999;
  game.state = "settings";
  game.render();

  const resetBtn = game.buttons.settings_resetProgress;
  ok("settings screen exposes a Reset Skill Progress button", !!resetBtn);
  game._handleSettingsClick(resetBtn.x + 5, resetBtn.y + 5);
  ok("first click arms confirmation instead of resetting immediately", game._confirmAction === "settings_resetProgress" && PROGRESSION.level > 1);
  game._handleSettingsClick(5, 5); // clicking elsewhere first should cancel it
  ok("clicking elsewhere cancels a pending confirmation", game._confirmAction === null && PROGRESSION.level > 1);
  game._handleSettingsClick(resetBtn.x + 5, resetBtn.y + 5);
  game._handleSettingsClick(resetBtn.x + 5, resetBtn.y + 5);
  ok("a confirmed second click actually performs the reset", PROGRESSION.level === 1 && PROGRESSION.coreAbility === null);
  ok("the confirmation clears after executing", game._confirmAction === null);

  game.render();
  const bstBtn = game.buttons.settings_resetBestiary;
  game._handleSettingsClick(bstBtn.x + 5, bstBtn.y + 5);
  game._handleSettingsClick(bstBtn.x + 5, bstBtn.y + 5);
  ok("Reset Enemy Index clears the bestiary", BESTIARY.getCount("grunt") === 0);

  game.render();
  const hsBtn = game.buttons.settings_resetHighScores;
  game._handleSettingsClick(hsBtn.x + 5, hsBtn.y + 5);
  game._handleSettingsClick(hsBtn.x + 5, hsBtn.y + 5);
  ok("Reset High Scores clears every difficulty", game.highScores.hard === 0);

  game.render();
  const muteBtn = game.buttons.settings_mute;
  game._handleSettingsClick(muteBtn.x + 5, muteBtn.y + 5);
  ok("the mute toggle is not a destructive action (no confirmation armed)", game._confirmAction === null);

  const backBtn = game.buttons.settings_back;
  game._handleSettingsClick(backBtn.x + 5, backBtn.y + 5);
  ok("the back button returns to the menu", game.state === "menu");
}

// ---------------------------------------------------------------------------
// Render smoke test for every new screen/entity: a live Deflector plus a
// catchable retreater on the field, the skill tree with the ultimate node,
// and the settings screen — none of these should throw.
// ---------------------------------------------------------------------------
{
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const retreater = new Enemy("retreater", 1, 1, 1, 1, game.path, game.pathLength, 100);
  retreater.takeDamage(140, 0);
  game.enemies = [retreater];
  game.deflectors = [new Deflector(game.path, game.pathLength, 1)];
  game.mouse = { x: retreater.x, y: retreater.y, inCanvas: true };
  let threw = null;
  try {
    game.render();
    game.state = "skilltree";
    game.mouse = { x: 640, y: 190, inCanvas: true }; // hover the ultimate node
    game.render();
    game.state = "settings";
    game.render();
  } catch (err) {
    threw = err;
  }
  ok("render() succeeds for playing (retreater+deflector), skilltree (ultimate), and settings screens", threw === null);
  if (threw) console.error(threw);
}

// Leave PROGRESSION on a known-good state (Fireball) for anything that runs after this file finishes.
PROGRESSION.respec();
PROGRESSION.purchase("core_fireball");

{
  // Render smoke test: a maxed tower, a special boss, an active poison pool,
  // and a hovered enemy tooltip should all draw without throwing.
  const game = new Game(makeMockCanvas());
  game.startGame("normal", "winding");
  const tower = new Tower("archer", 300, 300);
  tower.level = 5;
  game.towers.push(tower);
  game.selectedTower = tower;
  const boss = new Enemy("reaper", 20, 1, 1, 1, game.path, game.pathLength, 50);
  game.enemies.push(boss);
  game.poisonPools.push(new PoisonPool(400, 400, 42, 10, 3));
  game.mouse = { x: boss.x, y: boss.y, inCanvas: true };
  let threw = null;
  try {
    game.render();
  } catch (err) {
    threw = err;
  }
  ok("render() succeeds with maxed tower + special boss + poison pool + hover tooltip", threw === null);
  if (threw) console.error(threw);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
