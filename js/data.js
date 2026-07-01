// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------
const CANVAS_W = 1280;
const CANVAS_H = 720;
const TOPBAR_H = 56;
const SIDEBAR_W = 260;
const FIELD_X0 = 0;
const FIELD_Y0 = TOPBAR_H;
const FIELD_W = CANVAS_W - SIDEBAR_W;
const FIELD_H = CANVAS_H - TOPBAR_H;
const ROAD_WIDTH = 46;

// Maps: each defines a path in absolute canvas coordinates (already offset
// into the play field, below the top bar). A game instance selects one of
// these at start; PATH/PATH_LENGTH globals are gone in favor of per-game
// `this.path` / `this.pathLength` so multiple maps can coexist.
const MAPS = [
  {
    id: "winding",
    name: "Winding Valley",
    blurb: "A gentle S-curve. Balanced and forgiving.",
    accent: "#4ade80",
    path: [
      { x: -30, y: 166 },
      { x: 260, y: 166 },
      { x: 260, y: 356 },
      { x: 110, y: 356 },
      { x: 110, y: 526 },
      { x: 480, y: 526 },
      { x: 480, y: 246 },
      { x: 760, y: 246 },
      { x: 760, y: 616 },
      { x: 1000, y: 616 },
    ],
  },
  {
    id: "switchback",
    name: "Switchback Ridge",
    blurb: "Tight vertical switchbacks. Longer, more exposed.",
    accent: "#f97316",
    path: [
      { x: -30, y: 120 },
      { x: 200, y: 120 },
      { x: 200, y: 660 },
      { x: 420, y: 660 },
      { x: 420, y: 120 },
      { x: 640, y: 120 },
      { x: 640, y: 660 },
      { x: 860, y: 660 },
      { x: 860, y: 300 },
      { x: 1000, y: 300 },
    ],
  },
  {
    id: "spiral",
    name: "Spiral Fortress",
    blurb: "A spiral into the keep. Advanced, wide open core.",
    accent: "#a78bfa",
    path: [
      { x: -30, y: 110 },
      { x: 960, y: 110 },
      { x: 960, y: 650 },
      { x: 120, y: 650 },
      { x: 120, y: 230 },
      { x: 820, y: 230 },
      { x: 820, y: 530 },
      { x: 300, y: 530 },
      { x: 300, y: 350 },
      { x: 620, y: 350 },
    ],
  },
];
const DEFAULT_MAP_ID = MAPS[0].id;

function getMap(mapId) {
  return MAPS.find((m) => m.id === mapId) || MAPS[0];
}

// ---------------------------------------------------------------------------
// Tower definitions
// ---------------------------------------------------------------------------
const TOWER_TYPES = {
  archer: {
    key: "archer",
    name: "Archer",
    cost: 50,
    damage: 9,
    range: 135,
    fireRate: 0.55,
    projectileSpeed: 620,
    color: "#4ade80",
    dark: "#166534",
    projectile: "arrow",
    multishot: 0,
    desc: "Fast, cheap. Gains extra arrows.",
  },
  cannon: {
    key: "cannon",
    name: "Cannon",
    cost: 95,
    damage: 26,
    range: 115,
    fireRate: 1.25,
    projectileSpeed: 380,
    color: "#f97316",
    dark: "#7c2d12",
    projectile: "ball",
    splash: 55,
    desc: "Slow. Splash grows with level.",
  },
  frost: {
    key: "frost",
    name: "Frost",
    cost: 75,
    damage: 4,
    range: 105,
    fireRate: 0.85,
    projectileSpeed: 460,
    color: "#38bdf8",
    dark: "#0c4a6e",
    projectile: "shard",
    slowFactor: 0.45,
    slowDuration: 1.4,
    desc: "Chills enemies. Slow deepens with level.",
  },
  sniper: {
    key: "sniper",
    name: "Sniper",
    cost: 135,
    damage: 65,
    range: 230,
    fireRate: 2.1,
    projectileSpeed: 1000,
    color: "#a78bfa",
    dark: "#4c1d95",
    projectile: "bullet",
    armorPierce: 0,
    desc: "Huge range. Learns to pierce armor.",
  },
  tesla: {
    key: "tesla",
    name: "Tesla",
    cost: 150,
    damage: 13,
    range: 125,
    fireRate: 0.95,
    projectileSpeed: 0,
    color: "#facc15",
    dark: "#713f12",
    projectile: "lightning",
    chain: 3,
    chainRange: 95,
    desc: "Ricochets to more foes per level.",
  },
  poison: {
    key: "poison",
    name: "Alchemist",
    cost: 110,
    damage: 5,
    range: 118,
    fireRate: 1.05,
    projectileSpeed: 340,
    color: "#a3e635",
    dark: "#365314",
    projectile: "vial",
    poisonDps: 13,
    poisonDuration: 3,
    poisonSpread: 0,
    desc: "Bypasses armor. Poison spreads at 3+.",
  },
};
const TOWER_ORDER = ["archer", "cannon", "frost", "sniper", "tesla", "poison"];
const TOWER_HOTKEYS = ["Q", "W", "E", "R", "T", "Y"];

const LEVEL_MULT = {
  damage: 1.45,
  range: 1.1,
  fireRate: 0.88, // multiplier applied to cooldown time (lower = faster)
};
const MAX_LEVEL = 5;
const UPGRADE_COST_MULT = 0.85;
const SELL_REFUND_RATIO = 0.7;

// Names shown in the sidebar for each tower's level-5-exclusive "ultimate"
// ability (see the flags computed at the bottom of towerStatsAtLevel).
const TOWER_ULTIMATE_NAMES = {
  archer: "Piercing Shot",
  cannon: "Concussion Blast",
  frost: "Deep Freeze",
  sniper: "Kill Shot",
  tesla: "Overcharged",
  poison: "Toxic Bloom",
};

// Special-ability progressions are expressed per-level (not per-lvlIdx) so
// they read naturally: level 1 is the base tower, level MAX_LEVEL is its
// fully evolved "signature" form.
function towerStatsAtLevel(typeKey, level) {
  const base = TOWER_TYPES[typeKey];
  const lvlIdx = level - 1;
  const maxed = level >= MAX_LEVEL;
  return {
    damage: base.damage * Math.pow(LEVEL_MULT.damage, lvlIdx),
    range: base.range * Math.pow(LEVEL_MULT.range, lvlIdx),
    fireRate: base.fireRate * Math.pow(LEVEL_MULT.fireRate, lvlIdx),
    // Cannon: splash radius AND the % damage dealt to secondary targets both grow.
    splash: base.splash ? base.splash * Math.pow(1.1, lvlIdx) : 0,
    splashFalloff: base.splash ? Math.min(0.85, 0.55 + lvlIdx * 0.065) : 0,
    // Frost: colder (lower factor = slower enemies) and longer-lasting with level.
    slowFactor: base.slowFactor ? Math.max(0.16, base.slowFactor * Math.pow(0.9, lvlIdx)) : 0,
    slowDuration: base.slowDuration ? base.slowDuration * Math.pow(1.12, lvlIdx) : 0,
    // Tesla: ricochets to more enemies, over a wider chain radius.
    chain: base.chain ? base.chain + Math.floor(lvlIdx * 1.25) : 0,
    chainRange: base.chainRange ? base.chainRange * Math.pow(1.09, lvlIdx) : 0,
    // Alchemist (poison): stronger, longer ticks, and spreads to nearby enemies at level 3+.
    poisonDps: base.poisonDps ? base.poisonDps * Math.pow(1.32, lvlIdx) : 0,
    poisonDuration: base.poisonDuration ? base.poisonDuration * Math.pow(1.1, lvlIdx) : 0,
    poisonSpread: base.poisonSpread !== undefined ? (level >= 4 ? 20 + (level - 4) * 14 : level >= 3 ? 10 : 0) : 0,
    // Sniper: learns to ignore a growing fraction of armor.
    armorPierce: base.armorPierce !== undefined ? clamp((level - 1) * 0.18, 0, 0.72) : 0,
    // Archer: fires extra simultaneous arrows at additional targets.
    multishot: base.multishot !== undefined ? (level >= 5 ? 2 : level >= 3 ? 1 : 0) : 0,

    // ---- Level-5-exclusive "ultimate" abilities — a capstone on top of the
    // continuous scaling above, only active once a tower is fully maxed. ----
    // Archer: arrows punch through their target to strike whoever's behind it.
    pierce: base.multishot !== undefined && maxed,
    // Cannon: splash also briefly stuns (fully halts) secondary targets.
    concussive: base.splash && maxed,
    concussiveStun: 0.5,
    // Frost: re-hitting an already-slowed target freezes it solid for a beat.
    deepFreeze: base.slowFactor !== undefined && maxed,
    deepFreezeDuration: 0.6,
    // Sniper: every 4th shot is a guaranteed critical hit.
    killShotEvery: base.armorPierce !== undefined && maxed ? 4 : 0,
    killShotMult: 2.5,
    // Tesla: chain damage no longer decays per jump.
    overcharged: base.chain !== undefined && maxed,
    // Alchemist: vials leave a lingering poison pool that keeps ticking
    // anyone standing in it (not just whoever was there on impact).
    poisonPool: base.poisonSpread !== undefined && maxed,
    poisonPoolRadius: 42,
    poisonPoolDuration: 3.2,
  };
}

function towerUpgradeCost(typeKey, currentLevel) {
  const base = TOWER_TYPES[typeKey].cost;
  return Math.round(base * UPGRADE_COST_MULT * currentLevel * 1.2);
}

function towerTotalInvested(typeKey, level) {
  const base = TOWER_TYPES[typeKey].cost;
  let total = base;
  for (let l = 1; l < level; l++) total += towerUpgradeCost(typeKey, l);
  return total;
}

// ---------------------------------------------------------------------------
// Enemy definitions
// ---------------------------------------------------------------------------
const ENEMY_TYPES = {
  grunt: {
    key: "grunt", name: "Grunt", hp: 42, speed: 62, reward: 8, radius: 14,
    color: "#ef4444", dark: "#7f1d1d", lifeCost: 1, shape: "round", weight: 3,
    unlockWave: 1, desc: "Basic marcher.",
  },
  runner: {
    key: "runner", name: "Runner", hp: 24, speed: 118, reward: 6, radius: 11,
    color: "#f59e0b", dark: "#78350f", lifeCost: 1, shape: "diamond", weight: 2.2,
    unlockWave: 2, desc: "Fast, fragile.",
  },
  tank: {
    key: "tank", name: "Tank", hp: 170, speed: 34, reward: 20, radius: 19,
    color: "#78716c", dark: "#292524", lifeCost: 2, shape: "square", weight: 1.4,
    unlockWave: 4, desc: "Slow, tough.",
  },
  flyer: {
    key: "flyer", name: "Flyer", hp: 38, speed: 84, reward: 11, radius: 12,
    color: "#22d3ee", dark: "#164e63", lifeCost: 1, shape: "wing", flying: true, weight: 1.6,
    unlockWave: 6, desc: "Swift and airborne.",
  },
  armored: {
    key: "armored", name: "Armored", hp: 104, speed: 46, reward: 16, radius: 16,
    color: "#94a3b8", dark: "#1e293b", lifeCost: 2, shape: "hex", weight: 1.2,
    unlockWave: 3, armorMax: 55, desc: "Carries a breakable armor plating (health reduced 20% to compensate).",
  },
  retreater: {
    key: "retreater", name: "Retreater", hp: 120, speed: 42, reward: 24, radius: 17,
    color: "#64748b", dark: "#0f172a", lifeCost: 2, shape: "retreater", weight: 0.9,
    unlockWave: 8, armorMax: 130, retreats: true,
    desc: "Heavily armored. Once its armor breaks it flees back toward the entrance — if it escapes, it returns (fresh) next wave.",
  },
  splitter: {
    key: "splitter", name: "Splitter", hp: 70, speed: 56, reward: 10, radius: 16,
    color: "#84cc16", dark: "#365314", lifeCost: 1, shape: "blob", weight: 1,
    unlockWave: 5, splitsInto: "splitling", splitCount: 2, desc: "Divides when killed.",
  },
  splitling: {
    key: "splitling", name: "Splitling", hp: 16, speed: 70, reward: 3, radius: 9,
    color: "#a3e635", dark: "#365314", lifeCost: 1, shape: "blob", weight: 0,
    unlockWave: 99, desc: "Spawned by a Splitter.",
  },
  healer: {
    key: "healer", name: "Healer", hp: 60, speed: 50, reward: 14, radius: 14,
    color: "#f9a8d4", dark: "#831843", lifeCost: 1, shape: "healer", weight: 0.7,
    unlockWave: 7, healRadius: 110, healAmount: 18, healInterval: 2.2,
    desc: "Mends nearby allies — kill it first.",
  },
  juggernaut: {
    key: "juggernaut", name: "Juggernaut", hp: 336, speed: 28, reward: 45, radius: 24,
    color: "#7c2d12", dark: "#292524", lifeCost: 3, shape: "juggernaut", weight: 0.6,
    unlockWave: 9, armorMax: 160, desc: "A slow siege wall with heavy breakable armor plating.",
  },
  boss: {
    key: "boss", name: "Boss", hp: 950, speed: 38, reward: 130, radius: 27,
    color: "#a855f7", dark: "#4c1d95", lifeCost: 5, shape: "boss", weight: 0,
    unlockWave: 5, desc: "A wave-ending heavyweight.",
  },
  // ---- Special bosses: one arrives every 10th wave, rotating through the
  // three below, each with a unique mechanic beyond just "more hp". ----
  warlord: {
    key: "warlord", name: "Warlord", hp: 1900, speed: 34, reward: 240, radius: 30,
    color: "#f43f5e", dark: "#4c0519", lifeCost: 6, shape: "warlord", weight: 0,
    unlockWave: 10, isSpecialBoss: true, auraRadius: 130, auraSpeedMult: 1.6,
    desc: "Commands nearby foes with a speed-boosting aura.",
  },
  behemoth: {
    key: "behemoth", name: "Behemoth", hp: 2400, speed: 26, reward: 240, radius: 32,
    color: "#b45309", dark: "#451a03", lifeCost: 6, shape: "behemoth", weight: 0,
    unlockWave: 10, isSpecialBoss: true, enrageThreshold: 0.4, enrageSpeedMult: 2.0,
    desc: "Enrages and surges forward when badly hurt.",
  },
  revenant: {
    key: "revenant", name: "Revenant", hp: 1360, speed: 36, reward: 240, radius: 29,
    color: "#8b5cf6", dark: "#2e1065", lifeCost: 6, shape: "revenant", weight: 0,
    unlockWave: 10, isSpecialBoss: true, armorMax: 120, shieldOnDuration: 1.6, shieldOffDuration: 2.6,
    desc: "Phases in and out of an invulnerable shield, with breakable armor underneath.",
  },
  swarmcaller: {
    key: "swarmcaller", name: "Swarmcaller", hp: 1600, speed: 32, reward: 240, radius: 29,
    color: "#0ea5e9", dark: "#082f49", lifeCost: 6, shape: "swarmcaller", weight: 0,
    unlockWave: 10, isSpecialBoss: true, summonInterval: 3.2, summonType: "splitling", summonCount: 2,
    desc: "Summons a pair of minions every few seconds.",
  },
  reaper: {
    key: "reaper", name: "Reaper", hp: 1800, speed: 34, reward: 240, radius: 29,
    color: "#1e293b", dark: "#020617", lifeCost: 6, shape: "reaper", weight: 0,
    unlockWave: 10, isSpecialBoss: true, drainRadius: 150, drainRatio: 0.12,
    desc: "Drains life from any enemy that dies nearby.",
  },
};
const SPECIAL_BOSS_ROTATION = ["warlord", "behemoth", "revenant", "swarmcaller", "reaper"];

function weightedPick(rng, options) {
  const total = options.reduce((s, o) => s + o.weight, 0);
  let r = rng() * total;
  for (const o of options) {
    r -= o.weight;
    if (r <= 0) return o.key;
  }
  return options[options.length - 1].key;
}

function waveScaling(waveNum) {
  return {
    hpMult: 1 + (waveNum - 1) * 0.16,
    speedMult: 1 + (waveNum - 1) * 0.012,
    rewardMult: 1 + (waveNum - 1) * 0.04,
  };
}

function generateWave(waveNum) {
  const rng = Math.random;
  const entries = [];
  const { hpMult, speedMult, rewardMult } = waveScaling(waveNum);

  const spawnable = ["grunt", "runner", "tank", "flyer", "armored", "splitter", "healer", "juggernaut", "retreater"];
  const available = spawnable.map((k) => ENEMY_TYPES[k]).filter((def) => waveNum >= def.unlockWave);

  const count = Math.min(8 + Math.floor(waveNum * 1.7), 42);
  let delayAcc = 0;
  const baseDelay = clamp(0.75 - waveNum * 0.012, 0.28, 0.75);

  for (let i = 0; i < count; i++) {
    const type = weightedPick(rng, available);
    delayAcc += baseDelay * (0.85 + rng() * 0.3);
    entries.push({ type, delay: delayAcc, hpMult, speedMult, rewardMult });
  }

  if (waveNum % 5 === 0) {
    const bossCount = 1 + Math.floor(waveNum / 15);
    for (let i = 0; i < bossCount; i++) {
      delayAcc += 1.6;
      entries.push({ type: "boss", delay: delayAcc, hpMult, speedMult, rewardMult });
    }
  }

  if (waveNum % 10 === 0) {
    const specialType = SPECIAL_BOSS_ROTATION[Math.floor(waveNum / 10 - 1) % SPECIAL_BOSS_ROTATION.length];
    delayAcc += 2.2;
    entries.push({ type: specialType, delay: delayAcc, hpMult: hpMult * 1.15, speedMult, rewardMult });
  }

  return entries;
}

// `xpMult` scales every kill's XP award — higher difficulty means tougher
// enemies (via enemyHpMult) AND a meaningfully faster climb up the skill
// tree, so pushing a harder game is always the better way to level up.
const DIFFICULTIES = {
  easy: { label: "Easy", startGold: 220, startLives: 30, enemyHpMult: 0.8, xpMult: 0.75 },
  normal: { label: "Normal", startGold: 160, startLives: 20, enemyHpMult: 1, xpMult: 1 },
  hard: { label: "Hard", startGold: 120, startLives: 12, enemyHpMult: 1.35, xpMult: 1.5 },
};
