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
    gameOver() {}, unlock() {},
  },
};
vm.createContext(sandbox);

for (const file of ["js/utils.js", "js/data.js", "js/entities.js", "js/game.js"]) {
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
    Enemy, Tower, Projectile, PoisonPool, Game, MAPS, DIFFICULTIES, dist,
  });`,
  sandbox
);

const {
  TOWER_TYPES, TOWER_ORDER, TOWER_HOTKEYS, MAX_LEVEL, towerStatsAtLevel, towerUpgradeCost, towerTotalInvested,
  TOWER_ULTIMATE_NAMES,
  ENEMY_TYPES, SPECIAL_BOSS_ROTATION, generateWave, waveScaling,
  Enemy, Tower, Projectile, PoisonPool, Game,
  MAPS, DIFFICULTIES, dist,
} = sandbox;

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
  const hpBeforeHit = r.hp;
  r.takeDamage(100);
  ok("unshielded revenant takes direct damage", r.hp < hpBeforeHit);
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
  // Armor pierce reduces effective armor mitigation.
  const armored = new Enemy("armored", 1, 1, 1, 1, straightPath, pathLen); // armor: 6
  const hpBefore = armored.hp;
  armored.takeDamage(20, 0); // no pierce: effective = max(20-6, 20*0.2) = 14
  const dmgNoPierce = hpBefore - armored.hp;
  const armored2 = new Enemy("armored", 1, 1, 1, 1, straightPath, pathLen);
  const hpBefore2 = armored2.hp;
  armored2.takeDamage(20, 0.72); // pierced armor = 6*0.28=1.68; effective = max(20-1.68,4)=18.32
  const dmgWithPierce = hpBefore2 - armored2.hp;
  ok("armor pierce increases effective damage vs armored enemies", dmgWithPierce > dmgNoPierce);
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
