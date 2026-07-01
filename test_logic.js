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

const sandbox = {
  console,
  Math,
  window: {},
  SFX: {
    shoot() {}, milestone() {}, waveStart() {}, death() {}, lifeLost() {}, heal() {},
    upgrade() {}, sell() {}, place() {}, error() {}, setMuted() {}, isMuted() { return false; },
  },
};
vm.createContext(sandbox);

for (const file of ["js/utils.js", "js/data.js", "js/entities.js"]) {
  const code = fs.readFileSync(path.join(__dirname, file), "utf8");
  vm.runInContext(code, sandbox, { filename: file });
}

// Top-level `const`/`class` bindings live in the context's lexical scope but
// aren't own-properties of the sandbox object — pull the ones we need onto
// it explicitly (this still runs inside the same shared top-level scope).
vm.runInContext(
  `Object.assign(globalThis, {
    TOWER_TYPES, TOWER_ORDER, TOWER_HOTKEYS, MAX_LEVEL, towerStatsAtLevel, towerUpgradeCost, towerTotalInvested,
    ENEMY_TYPES, SPECIAL_BOSS_ROTATION, generateWave, waveScaling,
    Enemy, Tower, Projectile, MAPS, DIFFICULTIES,
  });`,
  sandbox
);

const {
  TOWER_TYPES, TOWER_ORDER, TOWER_HOTKEYS, MAX_LEVEL, towerStatsAtLevel, towerUpgradeCost, towerTotalInvested,
  ENEMY_TYPES, SPECIAL_BOSS_ROTATION, generateWave, waveScaling,
  Enemy, Tower, Projectile,
  MAPS, DIFFICULTIES,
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
ok("wave 40 cycles back to warlord", typesInWave(40).includes("warlord"));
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
