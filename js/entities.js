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
    this.poisonTimer = 0;
    this.poisonDps = 0;
    this.dead = false;
    this.reachedEnd = false;
    this.hitFlash = 0;
    this.wobble = Math.random() * TAU;
    this.healTimer = def.healInterval ? def.healInterval * (0.4 + Math.random() * 0.4) : 0;
    this.wantsHealPulse = false;
    // Special-boss mechanics (only meaningful for enemy types that define them).
    this.auraMult = 1;
    this.enraged = false;
    this.shielded = !!def.shieldOnDuration;
    this.shieldPhaseTimer = def.shieldOnDuration || 0;
  }

  get speed() {
    const enrageMult = this.enraged ? this.def.enrageSpeedMult : 1;
    return this.baseSpeed * (this.slowTimer > 0 ? this.slowFactor : 1) * this.auraMult * enrageMult;
  }

  takeDamage(amount, armorPierce = 0) {
    if (this.shielded) {
      // Revenant-style shield: deflects direct hits entirely (poison DoT
      // still applies separately in update(), bypassing the shield).
      this.hitFlash = 0.08;
      return;
    }
    const effectiveArmor = this.def.armor ? this.def.armor * (1 - armorPierce) : 0;
    const effective = effectiveArmor ? Math.max(amount - effectiveArmor, amount * 0.2) : amount;
    this.hp -= effective;
    this.hitFlash = 0.12;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
    }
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

  applyPoison(dps, duration) {
    this.poisonDps = Math.max(this.poisonDps, dps);
    this.poisonTimer = Math.max(this.poisonTimer, duration);
  }

  update(dt) {
    this.wantsHealPulse = false;
    if (this.dead || this.reachedEnd) return;
    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer < 0) this.slowTimer = 0;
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
    this.progress += this.speed * dt;
    if (this.progress >= this.pathLength) {
      this.progress = this.pathLength;
      this.reachedEnd = true;
    }
    const p = pointAtDistance(this.path, this.progress);
    this.x = p.x;
    this.y = p.y;
    this.angle = p.angle;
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
  }

  stats() {
    return towerStatsAtLevel(this.type, this.level);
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
      game.damageEnemy(this.target, this.damage, this, this.armorPierce);
      if (this.slowFactor) this.target.applySlow(this.slowFactor, this.slowDuration);
      if (this.poisonDps) this.target.applyPoison(this.poisonDps, this.poisonDuration);
    }
    if (this.splash) {
      for (const e of game.enemies) {
        if (e === this.target || e.dead || e.reachedEnd) continue;
        const d = dist(this.x, this.y, e.x, e.y);
        if (d <= this.splash) {
          game.damageEnemy(e, this.damage * this.splashFalloff, this);
        }
      }
      game.spawnExplosion(this.x, this.y, this.splash, this.def.dark);
    } else {
      game.spawnHitParticles(this.x, this.y, this.def.color);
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
