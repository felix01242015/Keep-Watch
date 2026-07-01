// ---------------------------------------------------------------------------
// Enemy
// ---------------------------------------------------------------------------
class Enemy {
  constructor(typeKey, waveNum, hpMult, speedMult, rewardMult, path, pathLength, startProgress = 0) {
    const def = ENEMY_TYPES[typeKey];
    this.id = nextId();
    this.type = typeKey;
    this.def = def;
    this.maxHp = def.hp * hpMult;
    this.hp = this.maxHp;
    this.baseSpeed = def.speed * speedMult;
    this.reward = Math.round(def.reward * rewardMult);
    this.radius = def.radius;
    this.path = path;
    this.pathLength = pathLength;
    this.progress = startProgress;
    const p0 = pointAtDistance(path, startProgress);
    this.x = p0.x;
    this.y = p0.y;
    this.angle = p0.angle;
    this.slowTimer = 0;
    this.slowFactor = 1;
    this.freezeTimer = 0;
    this.poisonTimer = 0;
    this.poisonDps = 0;
    this.dead = false;
    this.reachedEnd = false;
    // Armor is now a secondary, breakable health pool: incoming damage is
    // absorbed by it first (see takeDamage below) before spilling into hp.
    this.armorMax = def.armorMax || 0;
    this.armorHp = this.armorMax;
    this.armorBroken = false;
    // Retreating Enemy: once its armor breaks it may flee backward toward
    // the entrance. `retreatEscaped` reuses the existing `reachedEnd` gate
    // (so every existing "is this enemy still alive on the field" check
    // keeps working unchanged) while flagging the *reason* for game.js so
    // it can skip the life-loss penalty and requeue the enemy instead.
    this.retreating = false;
    this.retreatEscaped = false;
    this.wantsArmorBreakFx = false;
    this.wantsRetreatAnnounce = false;
    this.hitFlash = 0;
    this.wobble = Math.random() * TAU;
    this.healTimer = def.healInterval ? def.healInterval * (0.4 + Math.random() * 0.4) : 0;
    this.wantsHealPulse = false;
    // A small, fixed perpendicular offset from the path centerline so that
    // enemies sharing near-identical progress (splitlings, summoned
    // minions) fan out visually instead of perfectly overlapping.
    this.laneOffset = (Math.random() - 0.5) * Math.min(16, this.radius * 1.1);
    // Special-boss mechanics (only meaningful for enemy types that define them).
    this.auraMult = 1;
    this.enraged = false;
    this.shielded = !!def.shieldOnDuration;
    this.shieldPhaseTimer = def.shieldOnDuration || 0;
    this.summonTimer = def.summonInterval || 0;
    this.wantsSummon = false;
    this._applyLaneOffset();
  }

  get speed() {
    if (this.freezeTimer > 0) return 0;
    const enrageMult = this.enraged ? this.def.enrageSpeedMult : 1;
    // Fleeing enemies are running scared — noticeably faster than their march in.
    const retreatMult = this.retreating ? 1.35 : 1;
    return this.baseSpeed * (this.slowTimer > 0 ? this.slowFactor : 1) * this.auraMult * enrageMult * retreatMult;
  }

  _applyLaneOffset() {
    if (!this.laneOffset) return;
    const perp = this.angle + Math.PI / 2;
    this.x += Math.cos(perp) * this.laneOffset;
    this.y += Math.sin(perp) * this.laneOffset;
  }

  // Armor is a secondary health bar: damage hits it first and only spills
  // over into hp once it's exhausted. `armorPierce` (0..1, from Sniper and
  // similar sources) is the fraction of a hit that skips the armor pool
  // entirely and goes straight to hp — a literal "piercing" of the plating.
  takeDamage(amount, armorPierce = 0) {
    if (this.shielded) {
      // Revenant-style shield: deflects direct hits entirely (poison DoT
      // still applies separately in update(), bypassing the shield).
      this.hitFlash = 0.08;
      return;
    }
    let toHealth = amount;
    if (this.armorHp > 0) {
      const bypass = amount * armorPierce;
      const toArmor = amount - bypass;
      const absorbed = Math.min(this.armorHp, toArmor);
      this.armorHp -= absorbed;
      const overflow = toArmor - absorbed;
      toHealth = bypass + overflow;
      if (this.armorHp <= 0) {
        this.armorHp = 0;
        if (!this.armorBroken) {
          this.armorBroken = true;
          this._onArmorBreak();
        }
      }
    }
    this.hp -= toHealth;
    this.hitFlash = 0.12;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
    }
  }

  // Fired once, the moment armor hits zero. Retreating Enemies decide here
  // whether fleeing is even worthwhile: if they're already closer to the
  // exit than the entrance, bolting backward would take longer than just
  // finishing the job, so they push on instead.
  _onArmorBreak() {
    this.wantsArmorBreakFx = true;
    if (!this.def.retreats || this.dead || this.reachedEnd) return;
    const distToEntrance = this.progress;
    const distToExit = this.pathLength - this.progress;
    if (distToExit < distToEntrance) return;
    this.retreating = true;
    this.wantsRetreatAnnounce = true;
  }

  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  applySlow(factor, duration) {
    if (this.slowTimer <= 0 || factor < this.slowFactor) {
      this.slowFactor = factor;
    }
    this.slowTimer = Math.max(this.slowTimer, duration);
  }

  // A full, brief halt — used by max-level Cannon (concussive splash) and
  // max-level Frost (finishing off an already-slowed target). Takes
  // priority over slow/aura/enrage in the speed getter above.
  applyFreeze(duration) {
    this.freezeTimer = Math.max(this.freezeTimer, duration);
  }

  applyPoison(dps, duration) {
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonTimer = Math.max(this.poisonTimer, duration);
  }

  update(dt) {
    this.wantsHealPulse = false;
    this.wantsSummon = false;
    // NOTE: wantsArmorBreakFx / wantsRetreatAnnounce are intentionally NOT
    // reset here — they're set by takeDamage() during projectile/lightning
    // resolution, which runs *before* this update() in the tick order.
    // game.js's per-tick consumer loop clears them once it has read them.
    if (this.dead || this.reachedEnd) return;
    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer < 0) this.slowTimer = 0;
    }
    if (this.freezeTimer > 0) {
      this.freezeTimer -= dt;
      if (this.freezeTimer < 0) this.freezeTimer = 0;
    }
    if (this.poisonTimer > 0) {
      // Poison bypasses armor entirely — ticks straight off current hp.
      this.hp -= this.poisonDps * dt;
      this.poisonTimer -= dt;
      if (this.poisonTimer <= 0) {
        this.poisonTimer = 0;
        this.poisonDps = 0;
      }
      if (this.hp <= 0 && !this.dead) this.dead = true;
    }
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.wobble += dt * 6;
    if (this.def.enrageThreshold && !this.enraged && this.hp / this.maxHp <= this.def.enrageThreshold) {
      this.enraged = true;
    }
    if (this.def.shieldOnDuration) {
      this.shieldPhaseTimer -= dt;
      if (this.shieldPhaseTimer <= 0) {
        this.shielded = !this.shielded;
        this.shieldPhaseTimer = this.shielded ? this.def.shieldOnDuration : this.def.shieldOffDuration;
      }
    }
    if (this.def.healInterval) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        this.wantsHealPulse = true;
        this.healTimer = this.def.healInterval;
      }
    }
    if (this.def.summonInterval) {
      this.summonTimer -= dt;
      if (this.summonTimer <= 0) {
        this.wantsSummon = true;
        this.summonTimer = this.def.summonInterval;
      }
    }
    if (this.retreating) {
      this.progress -= this.speed * dt;
      if (this.progress <= 0) {
        this.progress = 0;
        this.reachedEnd = true;
        this.retreatEscaped = true;
      }
    } else {
      this.progress += this.speed * dt;
      if (this.progress >= this.pathLength) {
        this.progress = this.pathLength;
        this.reachedEnd = true;
      }
    }
    const p = pointAtDistance(this.path, this.progress);
    this.x = p.x;
    this.y = p.y;
    this.angle = this.retreating ? p.angle + Math.PI : p.angle;
    this._applyLaneOffset();
  }
}

// ---------------------------------------------------------------------------
// Deflector — a captured Retreating Enemy fighting FOR the player. Spawned
// by the Negotiator ultimate at the far (exit) end of the path, it marches
// backward toward the entrance, brawling with any hostile enemy it comes
// within melee range of. It deals real damage through the normal combat
// pipeline (so kills still pay out gold/XP/bestiary like any other kill)
// and takes matching return damage until it either falls or reaches home.
// ---------------------------------------------------------------------------
class Deflector {
  constructor(path, pathLength, waveNum) {
    this.id = nextId();
    this.path = path;
    this.pathLength = pathLength;
    this.progress = pathLength;
    const p0 = pointAtDistance(path, this.progress);
    this.x = p0.x;
    this.y = p0.y;
    this.angle = p0.angle + Math.PI;
    this.maxHp = 190 + waveNum * 13;
    this.hp = this.maxHp;
    this.damage = 24 + waveNum * 1.8;
    this.attackRange = 46;
    this.attackInterval = 0.5;
    this.attackCooldown = 0;
    this.speed = 50;
    this.radius = 16;
    this.dead = false;
    this.reachedHome = false;
    this.hitFlash = 0;
    this.wobble = Math.random() * TAU;
    this.engaged = false;
  }

  update(dt, game) {
    if (this.dead || this.reachedHome) return;
    this.wobble += dt * 6;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    let target = null;
    let bestD = this.attackRange;
    for (const e of game.enemies) {
      if (e.dead || e.reachedEnd) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d <= bestD) {
        bestD = d;
        target = e;
      }
    }

    this.engaged = !!target;
    if (target) {
      if (this.attackCooldown <= 0) {
        this.attackCooldown = this.attackInterval;
        game.damageEnemy(target, this.damage, this, 0);
        game.spawnHitParticles(target.x, target.y, "#4ade80");
      }
      // Return damage scales off the foe's own power so tougher enemies
      // are a genuinely bigger threat to fight through, not a free kill.
      this.hp -= Math.max(3, target.maxHp * 0.016) * dt;
      if (this.hp <= 0) {
        this.hp = 0;
        this.dead = true;
        game.spawnDeflectorFallen(this);
      }
      return;
    }

    this.progress -= this.speed * dt;
    if (this.progress <= 0) {
      this.progress = 0;
      this.reachedHome = true;
      game.spawnDeflectorHome(this);
    }
    const p = pointAtDistance(this.path, this.progress);
    this.x = p.x;
    this.y = p.y;
    this.angle = p.angle + Math.PI;
  }
}

// ---------------------------------------------------------------------------
// Tower
// ---------------------------------------------------------------------------
const TARGET_MODES = ["first", "close", "strong", "weak"];
const TARGET_MODE_LABELS = { first: "First", close: "Close", strong: "Strong", weak: "Weak" };

class Tower {
  constructor(typeKey, x, y) {
    this.id = nextId();
    this.type = typeKey;
    this.def = TOWER_TYPES[typeKey];
    this.x = x;
    this.y = y;
    this.level = 1;
    this.cooldown = 0;
    this.angle = -Math.PI / 2;
    this.target = null;
    this.muzzleFlash = 0;
    this.recoil = 0;
    this.targetMode = "first";
    this.shotCount = 0;
  }

  // Base per-level stats, then layered with the player's permanent tertiary
  // skill-tree bonuses (global damage/range/fire-rate multipliers earned
  // outside of any single run).
  stats() {
    const s = towerStatsAtLevel(this.type, this.level);
    const dmgMult = 1 + PROGRESSION.statMult("damageMult");
    const rangeMult = 1 + PROGRESSION.statMult("rangeMult");
    const frMult = Math.max(0.4, 1 - PROGRESSION.statMult("fireRateMult"));
    s.damage *= dmgMult;
    s.range *= rangeMult;
    s.fireRate *= frMult;
    return s;
  }

  cycleTargetMode() {
    const idx = TARGET_MODES.indexOf(this.targetMode);
    this.targetMode = TARGET_MODES[(idx + 1) % TARGET_MODES.length];
    this.target = null;
  }

  findTarget(enemies) {
    const stats = this.stats();
    let best = null;
    let bestScore = -Infinity;
    for (const e of enemies) {
      if (e.dead || e.reachedEnd) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > stats.range + e.radius) continue;
      let score;
      switch (this.targetMode) {
        case "close":
          score = -d;
          break;
        case "strong":
          score = e.hp;
          break;
        case "weak":
          score = -e.hp;
          break;
        case "first":
        default:
          score = e.progress;
          break;
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  // Additional targets for multishot towers — same scoring as findTarget,
  // excluding whatever is already being fired at.
  findExtraTargets(enemies, excludeId, count) {
    const stats = this.stats();
    const candidates = [];
    for (const e of enemies) {
      if (e.id === excludeId || e.dead || e.reachedEnd) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > stats.range + e.radius) continue;
      let score;
      switch (this.targetMode) {
        case "close": score = -d; break;
        case "strong": score = e.hp; break;
        case "weak": score = -e.hp; break;
        case "first":
        default: score = e.progress; break;
      }
      candidates.push({ e, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, count).map((c) => c.e);
  }

  update(dt, enemies, game) {
    const stats = this.stats();
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.muzzleFlash > 0) this.muzzleFlash -= dt;
    if (this.recoil > 0) this.recoil -= dt * 4;

    if (!this.target || this.target.dead || this.target.reachedEnd || dist(this.x, this.y, this.target.x, this.target.y) > stats.range + this.target.radius) {
      this.target = this.findTarget(enemies);
    }

    if (this.target) {
      const desired = Math.atan2(this.target.y - this.y, this.target.x - this.x);
      this.angle = angleLerp(this.angle, desired, 0.25);
      if (this.cooldown <= 0) {
        this.fire(game, stats);
        this.cooldown = stats.fireRate;
      }
    }
  }

  fire(game, stats) {
    this.muzzleFlash = 0.08;
    this.recoil = 1;
    this.shotCount++;

    // Sniper "Kill Shot" ultimate: every Nth shot at max level is a
    // guaranteed critical hit, applied as a one-off stat override so the
    // base stats() object (and the sidebar display) stay untouched.
    if (stats.killShotEvery > 0 && this.shotCount % stats.killShotEvery === 0) {
      stats = Object.assign({}, stats, { damage: stats.damage * stats.killShotMult, isKillShot: true });
    }

    SFX.shoot(this.def.projectile === "lightning" ? "tesla" : this.type);

    if (this.type === "tesla") {
      game.spawnLightning(this, this.target, stats);
      return;
    }

    game.spawnProjectile(this, this.target, stats);

    if (stats.multishot > 0) {
      const extras = this.findExtraTargets(game.enemies, this.target.id, stats.multishot);
      for (const extra of extras) game.spawnProjectile(this, extra, stats);
    }
  }
}

// ---------------------------------------------------------------------------
// Projectile
// ---------------------------------------------------------------------------
class Projectile {
  constructor(tower, target, stats) {
    this.id = nextId();
    this.type = tower.type;
    this.def = tower.def;
    this.x = tower.x;
    this.y = tower.y;
    this.target = target;
    this.speed = this.def.projectileSpeed;
    this.damage = stats.damage;
    this.splash = stats.splash;
    this.splashFalloff = stats.splashFalloff || 0.55;
    this.slowFactor = stats.slowFactor;
    this.slowDuration = stats.slowDuration;
    this.poisonDps = stats.poisonDps;
    this.poisonDuration = stats.poisonDuration;
    this.poisonSpread = stats.poisonSpread || 0;
    this.armorPierce = stats.armorPierce || 0;
    // Level-5-exclusive ultimates.
    this.pierce = !!stats.pierce;
    this.concussive = !!stats.concussive;
    this.concussiveStun = stats.concussiveStun || 0;
    this.deepFreeze = !!stats.deepFreeze;
    this.deepFreezeDuration = stats.deepFreezeDuration || 0;
    this.overcharged = !!stats.overcharged;
    this.poisonPool = !!stats.poisonPool;
    this.poisonPoolRadius = stats.poisonPoolRadius || 0;
    this.poisonPoolDuration = stats.poisonPoolDuration || 0;
    this.isKillShot = !!stats.isKillShot;
    this.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
    this.dead = false;
    this.trail = [];
  }

  update(dt, game) {
    if (this.dead) return;
    if (!this.target) {
      this.dead = true;
      return;
    }
    if (this.target.dead || this.target.reachedEnd) {
      // Target vanished before impact — fizzle out without dealing damage.
      this.dead = true;
      return;
    }

    this.angle = Math.atan2(this.target.y - this.y, this.target.x - this.x);

    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 5) this.trail.shift();

    const step = this.speed * dt;
    const d = dist(this.x, this.y, this.target.x, this.target.y);
    if (d <= step) {
      this.hit(game);
      this.dead = true;
      return;
    }
    this.x += Math.cos(this.angle) * step;
    this.y += Math.sin(this.angle) * step;
  }

  hit(game) {
    if (!this.target.dead) {
      // Frost "Deep Freeze": if this target is already chilled from a prior
      // hit, this shot finishes the job and locks it in place briefly.
      const alreadySlowed = this.deepFreeze && this.target.slowTimer > 0;
      game.damageEnemy(this.target, this.damage, this, this.armorPierce);
      if (this.slowFactor) this.target.applySlow(this.slowFactor, this.slowDuration);
      if (alreadySlowed) this.target.applyFreeze(this.deepFreezeDuration);
      if (this.poisonDps) this.target.applyPoison(this.poisonDps, this.poisonDuration);
    }
    // Archer "Piercing Shot": the arrow punches through and keeps going,
    // striking whoever is standing just beyond the impact point.
    if (this.pierce) {
      const fx = this.x + Math.cos(this.angle) * 60;
      const fy = this.y + Math.sin(this.angle) * 60;
      let best = null;
      let bestD = 40;
      for (const e of game.enemies) {
        if (e === this.target || e.dead || e.reachedEnd) continue;
        const d = dist(fx, fy, e.x, e.y);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (best) {
        game.damageEnemy(best, this.damage * 0.6, this, this.armorPierce);
        game.spawnHitParticles(best.x, best.y, this.def.color);
      }
    }
    if (this.splash) {
      for (const e of game.enemies) {
        if (e === this.target || e.dead || e.reachedEnd) continue;
        const d = dist(this.x, this.y, e.x, e.y);
        if (d <= this.splash) {
          game.damageEnemy(e, this.damage * this.splashFalloff, this);
          // Cannon "Concussion Blast": secondary targets caught in the blast
          // are fully halted for a moment.
          if (this.concussive) e.applyFreeze(this.concussiveStun);
        }
      }
      game.spawnExplosion(this.x, this.y, this.splash, this.def.dark);
    } else {
      game.spawnHitParticles(this.x, this.y, this.def.color, this.isKillShot);
    }
    if (this.poisonSpread) {
      for (const e of game.enemies) {
        if (e === this.target || e.dead || e.reachedEnd) continue;
        const d = dist(this.x, this.y, e.x, e.y);
        if (d <= this.poisonSpread) {
          e.applyPoison(this.poisonDps * 0.7, this.poisonDuration);
        }
      }
      game.spawnPoisonCloud(this.x, this.y, this.poisonSpread);
    }
    // Alchemist "Toxic Bloom": leaves a lingering pool that keeps poisoning
    // anyone standing in it, not just whoever was caught at impact.
    if (this.poisonPool) {
      game.spawnPoisonPool(this.x, this.y, this.poisonPoolRadius, this.poisonDps, this.poisonDuration);
    }
  }
}

// ---------------------------------------------------------------------------
// Poison pool — a lingering ground effect left by max-level Alchemist towers.
// Keeps reapplying poison to anyone standing inside it until it expires.
// ---------------------------------------------------------------------------
class PoisonPool {
  constructor(x, y, radius, dps, poisonDuration) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.dps = dps;
    this.poisonDuration = poisonDuration;
    this.life = 3.2;
    this.maxLife = 3.2;
    this.tickTimer = 0;
  }
  update(dt, game) {
    this.life -= dt;
    this.tickTimer -= dt;
    if (this.tickTimer <= 0) {
      this.tickTimer = 0.45;
      for (const e of game.enemies) {
        if (e.dead || e.reachedEnd) continue;
        if (dist(this.x, this.y, e.x, e.y) <= this.radius) {
          e.applyPoison(this.dps * 0.6, this.poisonDuration);
        }
      }
    }
  }
  get dead() {
    return this.life <= 0;
  }
}

// ---------------------------------------------------------------------------
// Fire patch — left behind by the Fireball core ability's "Wildfire" skill
// node. Scorches anyone standing in it, bypassing armor entirely (fire
// doesn't care about plating).
// ---------------------------------------------------------------------------
class FirePatch {
  constructor(x, y, radius, dps, duration) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.dps = dps;
    this.life = duration;
    this.maxLife = duration;
    this.tickTimer = 0;
  }
  update(dt, game) {
    this.life -= dt;
    this.tickTimer -= dt;
    if (this.tickTimer <= 0) {
      this.tickTimer = 0.25;
      for (const e of game.enemies) {
        if (e.dead || e.reachedEnd) continue;
        if (dist(this.x, this.y, e.x, e.y) <= this.radius) {
          e.hp -= this.dps * 0.25;
          if (e.hp <= 0 && !e.dead) e.dead = true;
        }
      }
    }
  }
  get dead() {
    return this.life <= 0;
  }
}

// ---------------------------------------------------------------------------
// Lightning bolt visual + chained damage (instant effect)
// ---------------------------------------------------------------------------
class Lightning {
  constructor(points, color) {
    this.points = points;
    this.color = color;
    this.life = 0.18;
    this.maxLife = 0.18;
  }
  update(dt) {
    this.life -= dt;
  }
  get dead() {
    return this.life <= 0;
  }
}

// ---------------------------------------------------------------------------
// Particle
// ---------------------------------------------------------------------------
class Particle {
  constructor(x, y, vx, vy, color, life, size) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.life = life;
    this.maxLife = life;
    this.size = size;
  }
  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= 0.92;
    this.vy *= 0.92;
    this.vy += 40 * dt;
    this.life -= dt;
  }
  get dead() {
    return this.life <= 0;
  }
}

class FloatingText {
  constructor(x, y, text, color, size = 15) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.life = 0.9;
    this.maxLife = 0.9;
    this.size = size;
  }
  update(dt) {
    this.y -= dt * 30;
    this.life -= dt;
  }
  get dead() {
    return this.life <= 0;
  }
}
