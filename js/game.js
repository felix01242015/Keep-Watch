// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------
const TOWER_RADIUS = 20;
const MIN_TOWER_GAP = 42;
const MIN_PATH_GAP = ROAD_WIDTH / 2 + 24;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.state = "menu"; // menu | chooseCore | skilltree | bestiary | settings | playing | gameover
    this._pendingStart = null; // {difficulty, mapId} — used when gating the first game start on a core-ability choice
    this.paused = false;
    this.gameSpeed = 1;
    this.difficulty = "normal";
    this.path = null;
    this.pathLength = 0;
    this.selectedMapId = getMap(localStorage.getItem("td_selectedMap")).id;
    this.selectedDifficulty = DIFFICULTIES[localStorage.getItem("td_selectedDifficulty")] ? localStorage.getItem("td_selectedDifficulty") : "normal";
    this.mapId = this.selectedMapId;

    this.mouse = { x: -1, y: -1, inCanvas: false };
    this.placingType = null;
    this.selectedTower = null;
    this.hoverTower = null;
    this.hoverEnemy = null;

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.lightnings = [];
    this.particles = [];
    this.floatingTexts = [];
    this.poisonPools = [];
    this.firePatches = [];
    // Negotiator ultimate: captured Retreating Enemies come back as these
    // — live in their own array so towers (which only ever scan
    // `this.enemies`) never mistake them for hostiles.
    this.deflectors = [];
    this.pendingDeflectors = 0;

    // Fireball core ability
    this.fireballCooldown = 0;
    this.abilityTargeting = false;
    // Hardened Vitality secondaries
    this.lifeRegenTimer = 0;
    this.lastStandActive = false;
    this.lastStandTimer = 0;
    this.lastStandUsedThisRun = false;
    // Retreating Enemy — count of enemies that fled off the entrance this
    // run, injected into the *next* wave's spawn queue (can snowball
    // indefinitely if the player keeps letting them escape).
    this.returningRetreaters = 0;

    this.gold = 0;
    this.lives = 0;
    this.wave = 0;
    this.score = 0;
    this.kills = 0;

    this.waveActive = false;
    this.spawnQueue = [];
    this.spawnClock = 0;
    this.nextWaveTimer = 0;
    this.autoStartDelay = 9;

    this.banner = null; // {text, life, maxLife}
    this.shake = 0;
    this.time = 0;

    this.highScores = this._loadHighScores();

    this.buttons = {}; // key -> {x,y,w,h}
    // Two-step "are you sure?" gate for the Settings screen's destructive
    // buttons — holds the key of whichever one is awaiting a confirming
    // second click (cleared on any click elsewhere on that screen).
    this._confirmAction = null;
    this.decorations = [];
    this.setMap(this.mapId);

    this._menuStars = this._buildMenuStars();
    this._menuEmbers = this._buildMenuEmbers();

    this._bindInput();
  }

  _buildMenuStars() {
    const rng = mulberry32(99);
    const stars = [];
    for (let i = 0; i < 90; i++) {
      stars.push({
        x: rng() * CANVAS_W,
        y: rng() * CANVAS_H * 0.75,
        size: 0.6 + rng() * 1.6,
        phase: rng() * TAU,
        speed: 0.6 + rng() * 1.2,
      });
    }
    return stars;
  }

  _buildMenuEmbers() {
    const rng = mulberry32(4242);
    const embers = [];
    for (let i = 0; i < 28; i++) {
      embers.push({
        x: rng() * CANVAS_W,
        y0: CANVAS_H * (0.4 + rng() * 0.6),
        size: 1.5 + rng() * 2.5,
        speed: 8 + rng() * 14,
        drift: (rng() - 0.5) * 10,
        phase: rng() * TAU,
      });
    }
    return embers;
  }

  // -------------------------------------------------------------------
  // Setup helpers
  // -------------------------------------------------------------------
  setMap(mapId) {
    const map = getMap(mapId);
    this.mapId = map.id;
    this.path = map.path;
    this.pathLength = pathTotalLength(map.path);
    this.decorations = this._buildDecorations(map.id);
  }

  _buildDecorations(seedKey) {
    let seed = 1337;
    for (let i = 0; i < String(seedKey).length; i++) seed = (seed * 31 + String(seedKey).charCodeAt(i)) | 0;
    const rng = mulberry32(seed);
    const decos = [];
    let attempts = 0;
    while (decos.length < 46 && attempts < 2000) {
      attempts++;
      const x = FIELD_X0 + 20 + rng() * (FIELD_W - 40);
      const y = FIELD_Y0 + 20 + rng() * (FIELD_H - 40);
      if (distanceToPath(this.path, x, y) < MIN_PATH_GAP + 6) continue;
      let tooClose = false;
      for (const d of decos) {
        if (dist(d.x, d.y, x, y) < 34) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      const kind = rng() < 0.55 ? "tree" : rng() < 0.8 ? "rock" : "bush";
      decos.push({ x, y, kind, scale: 0.7 + rng() * 0.6, rot: rng() * TAU });
    }
    return decos;
  }

  _bindInput() {
    const c = this.canvas;
    c.addEventListener("mousemove", (e) => {
      const p = this._toCanvasCoords(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
      this.mouse.inCanvas = true;
    });
    c.addEventListener("mouseleave", () => {
      this.mouse.inCanvas = false;
    });
    c.addEventListener("mousedown", (e) => {
      SFX.unlock();
      const p = this._toCanvasCoords(e);
      if (e.button === 2) {
        this.cancelPlacing();
        return;
      }
      this.handleClick(p.x, p.y, e.shiftKey);
    });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => this.handleKeyDown(e));
  }

  _toCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  }

  // -------------------------------------------------------------------
  // High scores — tracked per difficulty so an Easy clear can't overwrite
  // a hard-earned Hard-mode record and vice versa. Transparently migrates
  // an old single `td_highscore` value (from before this feature existed)
  // into the Normal slot the first time it loads, so nobody's record gets
  // silently wiped by the upgrade.
  // -------------------------------------------------------------------
  _loadHighScores() {
    const scores = { easy: 0, normal: 0, hard: 0 };
    try {
      const raw = localStorage.getItem("td_highscores");
      if (raw) {
        Object.assign(scores, JSON.parse(raw));
      } else {
        const legacy = Number(localStorage.getItem("td_highscore") || 0);
        if (legacy > 0) scores.normal = legacy;
      }
    } catch (e) {
      /* ignore storage errors (e.g. private browsing) */
    }
    return scores;
  }

  _saveHighScores() {
    try {
      localStorage.setItem("td_highscores", JSON.stringify(this.highScores));
    } catch (e) {
      /* ignore storage errors */
    }
  }

  // Wipes every difficulty's high score — used by the Settings screen.
  resetHighScores() {
    this.highScores = { easy: 0, normal: 0, hard: 0 };
    this._saveHighScores();
  }

  // -------------------------------------------------------------------
  // Game lifecycle
  // -------------------------------------------------------------------
  startGame(difficulty, mapId) {
    // The two core abilities (Fireball / Hardened Vitality) are chosen once,
    // permanently, the first time the player ever starts a run. Gate here
    // rather than forcing it — if it's already been chosen this is a no-op.
    if (!PROGRESSION.coreAbility) {
      this._pendingStart = { difficulty, mapId };
      this.state = "chooseCore";
      return;
    }
    const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
    this.difficulty = difficulty;
    this.difficultyXpMult = diff.xpMult || 1;
    this.setMap(mapId || this.selectedMapId || DEFAULT_MAP_ID);
    this.gold = diff.startGold;
    let lives = diff.startLives;
    if (PROGRESSION.coreAbility === "vitality") lives *= 2;
    lives += PROGRESSION.statMult("livesFlat");
    this.lives = Math.round(lives);
    this.startLives = this.lives;
    this.enemyHpMult = diff.enemyHpMult;
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.lightnings = [];
    this.particles = [];
    this.floatingTexts = [];
    this.poisonPools = [];
    this.firePatches = [];
    this.deflectors = [];
    this.pendingDeflectors = 0;
    this.fireballCooldown = 0;
    this.abilityTargeting = false;
    this.lifeRegenTimer = 0;
    this.lastStandActive = false;
    this.lastStandTimer = 0;
    this.lastStandUsedThisRun = false;
    this.returningRetreaters = 0;
    this.selectedTower = null;
    this.placingType = null;
    this.waveActive = false;
    this.spawnQueue = [];
    this.nextWaveTimer = 2.5;
    this.paused = false;
    this.gameSpeed = 1;
    this.state = "playing";
    this.banner = { text: "Defend the path!", life: 2.2, maxLife: 2.2, big: false };
    this.upcomingWave = generateWave(1);
  }

  restart() {
    this.state = "menu";
    this.selectedTower = null;
    this.placingType = null;
  }

  gameOver() {
    this.state = "gameover";
    SFX.gameOver();
    this.isNewHighScore = false;
    const key = this.difficulty;
    if (this.score > (this.highScores[key] || 0)) {
      this.highScores[key] = this.score;
      this._saveHighScores();
      this.isNewHighScore = true;
    }
  }

  // -------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------
  step(dt) {
    this.time += dt;
    if (this.state !== "playing" || this.paused) return;
    for (let i = 0; i < this.gameSpeed; i++) this._simTick(dt);
  }

  _simTick(dt) {
    // Wave spawning
    if (this.waveActive) {
      this.spawnClock += dt;
      while (this.spawnQueue.length && this.spawnQueue[0].delay <= this.spawnClock) {
        const entry = this.spawnQueue.shift();
        const e = new Enemy(entry.type, this.wave, entry.hpMult * this.enemyHpMult, entry.speedMult, entry.rewardMult, this.path, this.pathLength);
        this.enemies.push(e);
      }
      if (!this.spawnQueue.length && this.enemies.every((e) => e.dead || e.reachedEnd)) {
        this.waveActive = false;
        this.nextWaveTimer = this.autoStartDelay;
        if (this.wave % 5 === 0) {
          this.banner = { text: `Wave ${this.wave} cleared!`, life: 2.4, maxLife: 2.4, big: true };
          SFX.milestone();
        }
      }
    } else if (this.state === "playing") {
      this.nextWaveTimer -= dt;
      if (this.nextWaveTimer <= 0) this.startNextWave();
    }

    for (const t of this.towers) t.update(dt, this.enemies, this);
    for (const p of this.projectiles) p.update(dt, this);
    for (const l of this.lightnings) l.update(dt);
    for (const p of this.poisonPools) p.update(dt, this);
    for (const p of this.firePatches) p.update(dt, this);
    this._applyAuras();
    for (const e of this.enemies) e.update(dt);
    for (const d of this.deflectors) d.update(dt, this);
    for (const p of this.particles) p.update(dt);
    for (const f of this.floatingTexts) f.update(dt);

    if (this.fireballCooldown > 0) this.fireballCooldown -= dt;
    const vitalityFlags = PROGRESSION.vitalityFlags();
    if (vitalityFlags.regen && this.lives < this.startLives) {
      this.lifeRegenTimer += dt;
      if (this.lifeRegenTimer >= 45) {
        this.lifeRegenTimer = 0;
        this.lives = Math.min(this.startLives, this.lives + 1);
        this.floatingTexts.push(new FloatingText(FIELD_W / 2, FIELD_Y0 + 40, "+1 life (Regeneration)", "#4ade80", 15));
        SFX.heal();
      }
    }
    if (this.lastStandActive) {
      this.lastStandTimer -= dt;
      if (this.lastStandTimer <= 0) this.lastStandActive = false;
    }

    for (const e of this.enemies) {
      if (e.wantsHealPulse && !e.dead && !e.reachedEnd) this.applyHealPulse(e);
      if (e.wantsSummon && !e.dead && !e.reachedEnd) this.spawnSummon(e);
      if (e.wantsArmorBreakFx) {
        e.wantsArmorBreakFx = false;
        this.spawnHitParticles(e.x, e.y, "#cbd5e1", true);
      }
      if (e.wantsRetreatAnnounce) {
        e.wantsRetreatAnnounce = false;
        this.floatingTexts.push(new FloatingText(e.x, e.y - e.radius - 16, "Armor broken — fleeing!", "#f97316", 13));
        SFX.retreat();
      }
    }

    if (this.shake > 0) this.shake -= dt * 3;
    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }

    // Resolve deaths / leaks
    for (const e of this.enemies) {
      if (e.dead && !e._counted) {
        e._counted = true;
        const goldGain = Math.round(e.reward * (1 + PROGRESSION.statMult("goldMult")));
        this.gold += goldGain;
        this.score += goldGain * 2;
        this.kills++;
        BESTIARY.recordKill(e.type);
        const xpResult = PROGRESSION.addXP(Math.round(xpForKill(e.def) * (this.difficultyXpMult || 1)));
        this.spawnDeathBurst(e);
        this.floatingTexts.push(new FloatingText(e.x, e.y - 10, `+${goldGain}`, "#facc15"));
        SFX.death();
        if (xpResult.leveledUp) {
          this.banner = { text: `\u2605 Level Up! You are now level ${xpResult.level} \u2605`, life: 2.6, maxLife: 2.6, big: true };
          SFX.levelUp();
        }
        if (e.def.splitsInto) this.spawnSplit(e);
        if (vitalityFlags.surge && this.lives < this.startLives && Math.random() < 0.08) {
          this.lives = Math.min(this.startLives, this.lives + 1);
          this.floatingTexts.push(new FloatingText(e.x, e.y - 24, "+1 life (Surge)", "#4ade80", 13));
        }
        // Reaper special boss: drains life from any enemy that dies nearby.
        for (const r of this.enemies) {
          if (r === e || r.dead || r.reachedEnd || !r.def.drainRadius) continue;
          if (dist(r.x, r.y, e.x, e.y) <= r.def.drainRadius) {
            r.heal(e.maxHp * r.def.drainRatio);
            this.spawnHitParticles(r.x, r.y, "#94a3b8");
          }
        }
      }
      if (e.reachedEnd && !e._counted) {
        e._counted = true;
        if (e.caught) {
          // Negotiator: this Retreating Enemy was captured mid-flight
          // rather than allowed to escape or die — it returns next wave
          // as an ally Deflector instead of a renewed threat.
          this.pendingDeflectors++;
          this.spawnCatchBurst(e.x, e.y);
          this.floatingTexts.push(new FloatingText(e.x, e.y - 10, `${e.def.name} recruited!`, "#facc15", 14));
          SFX.catchEnemy();
        } else if (e.retreatEscaped) {
          // Retreating Enemy successfully fled — no life lost, but it's
          // queued to return (fully refreshed) with the next wave. This can
          // stack indefinitely if repeat escapes keep happening.
          this.returningRetreaters++;
          this.spawnHitParticles(e.x, e.y, "#94a3b8");
          this.floatingTexts.push(new FloatingText(e.x, e.y - 10, `${e.def.name} escaped!`, "#f97316", 14));
        } else {
          let lifeCost = e.def.lifeCost;
          if (vitalityFlags.fortress) lifeCost = Math.max(1, lifeCost - 1);
          if (this.lastStandActive) {
            // Invulnerability window from Last Stand — leaks cost nothing.
          } else if (vitalityFlags.lastStand && !this.lastStandUsedThisRun && this.lives - lifeCost <= 0) {
            this.lastStandUsedThisRun = true;
            this.lastStandActive = true;
            this.lastStandTimer = 10;
            this.banner = { text: "\u2694 LAST STAND! 10s of invulnerability \u2694", life: 3, maxLife: 3, big: true, danger: true };
            SFX.milestone();
          } else {
            this.lives -= lifeCost;
          }
          this.shake = 1;
          this.spawnLeakBurst(e);
          SFX.lifeLost();
          if (this.lives <= 0) {
            this.lives = 0;
            this.gameOver();
          }
        }
      }
    }

    this.enemies = this.enemies.filter((e) => !e.dead && !e.reachedEnd);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.lightnings = this.lightnings.filter((l) => !l.dead);
    this.particles = this.particles.filter((p) => !p.dead);
    this.floatingTexts = this.floatingTexts.filter((f) => !f.dead);
    this.poisonPools = this.poisonPools.filter((p) => !p.dead);
    this.firePatches = this.firePatches.filter((p) => !p.dead);
    this.deflectors = this.deflectors.filter((d) => !d.dead && !d.reachedHome);

    if (this.selectedTower && !this.towers.includes(this.selectedTower)) {
      this.selectedTower = null;
    }
  }

  startNextWave(earlyBonus) {
    if (this.waveActive || this.state !== "playing") return;
    this.wave++;
    this.spawnQueue = this.upcomingWave || generateWave(this.wave);
    this.upcomingWave = generateWave(this.wave + 1);
    // Any Retreating Enemies that escaped off the entrance last wave come
    // back now, fully refreshed — tacked onto the end of the queue.
    if (this.returningRetreaters > 0) {
      const { hpMult, speedMult, rewardMult } = waveScaling(this.wave);
      let delayAcc = this.spawnQueue.length ? this.spawnQueue[this.spawnQueue.length - 1].delay : 0.5;
      for (let i = 0; i < this.returningRetreaters; i++) {
        delayAcc += 1.1;
        this.spawnQueue.push({ type: "retreater", delay: delayAcc, hpMult, speedMult, rewardMult });
      }
      this.returningRetreaters = 0;
    }
    // Any enemies caught by Negotiator last wave return now as allies,
    // marching in from the far end of the path.
    if (this.pendingDeflectors > 0) {
      for (let i = 0; i < this.pendingDeflectors; i++) {
        this.deflectors.push(new Deflector(this.path, this.pathLength, this.wave));
      }
      // Sits below the wave banner / early-bonus text (both of which claim
      // the FIELD_Y0+40..60 band) so the two never visually collide.
      this.floatingTexts.push(new FloatingText(FIELD_W / 2, FIELD_Y0 + 95, `${this.pendingDeflectors} Deflector${this.pendingDeflectors === 1 ? "" : "s"} join the fight!`, "#4ade80", 15));
      this.pendingDeflectors = 0;
    }
    this.spawnClock = 0;
    this.waveActive = true;
    if (earlyBonus) {
      const bonus = Math.round(earlyBonus * (1 + PROGRESSION.statMult("earlyBonusMult")));
      this.gold += bonus;
      this.floatingTexts.push(new FloatingText(FIELD_W / 2, FIELD_Y0 + 40, `Early bonus +${bonus}`, "#facc15", 18));
    }
    const specialBoss = this.spawnQueue.find((entry) => ENEMY_TYPES[entry.type].isSpecialBoss);
    if (specialBoss) {
      const name = ENEMY_TYPES[specialBoss.type].name;
      this.banner = { text: `\u26A0 ${name} approaches! \u26A0`, life: 3, maxLife: 3, big: true, danger: true };
      SFX.milestone();
    } else {
      this.banner = { text: `Wave ${this.wave}`, life: 1.6, maxLife: 1.6, big: false };
    }
    SFX.waveStart();
  }

  // -------------------------------------------------------------------
  // Combat helpers (called by entities)
  // -------------------------------------------------------------------
  damageEnemy(enemy, amount, source, armorPierce = 0) {
    enemy.takeDamage(amount, armorPierce);
  }

  spawnProjectile(tower, target, stats) {
    this.projectiles.push(new Projectile(tower, target, stats));
  }

  spawnLightning(tower, target, stats) {
    if (!target) return;
    const points = [{ x: tower.x, y: tower.y }];
    let current = target;
    let dmg = stats.damage;
    const hit = new Set();
    let chainsLeft = stats.chain;
    while (current && !hit.has(current.id)) {
      this.damageEnemy(current, dmg, tower);
      this.spawnHitParticles(current.x, current.y, tower.def.color);
      points.push({ x: current.x, y: current.y });
      hit.add(current.id);
      if (chainsLeft <= 0) break;
      chainsLeft--;
      // Tesla "Overcharged" ultimate: at max level the chain no longer
      // weakens per jump — every link hits just as hard as the first.
      if (!stats.overcharged) dmg *= 0.72;
      let next = null;
      let bestD = stats.chainRange;
      for (const e of this.enemies) {
        if (hit.has(e.id) || e.dead || e.reachedEnd) continue;
        const d = dist(current.x, current.y, e.x, e.y);
        if (d <= bestD) {
          bestD = d;
          next = e;
        }
      }
      current = next;
    }
    this.lightnings.push(new Lightning(points, tower.def.color));
  }

  // Special-boss "Warlord" aura: continuously re-computed each tick (not a
  // timed buff) so it only affects allies currently standing in range.
  _applyAuras() {
    let hasAuraSource = false;
    for (const e of this.enemies) {
      if (e.def.auraRadius && !e.dead && !e.reachedEnd) { hasAuraSource = true; break; }
    }
    if (!hasAuraSource) return;
    for (const e of this.enemies) e.auraMult = 1;
    for (const source of this.enemies) {
      if (!source.def.auraRadius || source.dead || source.reachedEnd) continue;
      for (const e of this.enemies) {
        if (e === source || e.dead || e.reachedEnd) continue;
        if (dist(source.x, source.y, e.x, e.y) <= source.def.auraRadius) {
          e.auraMult = Math.max(e.auraMult, source.def.auraSpeedMult);
        }
      }
    }
  }

  applyHealPulse(healer) {
    let healedAny = false;
    for (const e of this.enemies) {
      if (e === healer || e.dead || e.reachedEnd) continue;
      if (dist(healer.x, healer.y, e.x, e.y) <= healer.def.healRadius && e.hp < e.maxHp) {
        e.heal(healer.def.healAmount);
        healedAny = true;
      }
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const r = healer.def.healRadius;
      this.particles.push(new Particle(healer.x + Math.cos(a) * r, healer.y + Math.sin(a) * r, -Math.cos(a) * 20, -Math.sin(a) * 20, "#f9a8d4", 0.35, 3));
    }
    if (healedAny) SFX.heal();
  }

  spawnSplit(enemy) {
    const childDef = ENEMY_TYPES[enemy.def.splitsInto];
    if (!childDef) return;
    const count = enemy.def.splitCount || 2;
    const { hpMult, speedMult, rewardMult } = waveScaling(this.wave);
    for (let i = 0; i < count; i++) {
      const child = new Enemy(enemy.def.splitsInto, this.wave, hpMult * this.enemyHpMult, speedMult, rewardMult, this.path, this.pathLength, enemy.progress);
      child.x = enemy.x + (Math.random() - 0.5) * 16;
      child.y = enemy.y + (Math.random() - 0.5) * 16;
      this.enemies.push(child);
    }
  }

  spawnHitParticles(x, y, color, big = false) {
    const count = big ? 10 : 4;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = (big ? 70 : 40) + Math.random() * (big ? 100 : 60);
      this.particles.push(new Particle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, big ? "#fef08a" : color, (big ? 0.35 : 0.25) + Math.random() * 0.15, (big ? 3 : 2) + Math.random() * 2));
    }
  }

  spawnPoisonCloud(x, y, radius) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const r = Math.random() * radius;
      this.particles.push(new Particle(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.cos(a) * 12, Math.sin(a) * 12 - 15, "#a3e635", 0.4 + Math.random() * 0.3, 3 + Math.random() * 2));
    }
  }

  // Alchemist "Toxic Bloom" ultimate: a lingering ground pool that keeps
  // poisoning anyone standing in it until it fades.
  spawnPoisonPool(x, y, radius, dps, poisonDuration) {
    this.poisonPools.push(new PoisonPool(x, y, radius, dps, poisonDuration));
  }

  // Swarmcaller special boss: periodically calls in reinforcements just
  // behind itself on the path.
  spawnSummon(boss) {
    const childDef = ENEMY_TYPES[boss.def.summonType];
    if (!childDef) return;
    const { hpMult, speedMult, rewardMult } = waveScaling(this.wave);
    for (let i = 0; i < boss.def.summonCount; i++) {
      const startProgress = Math.max(0, boss.progress - 22 - i * 16);
      const child = new Enemy(boss.def.summonType, this.wave, hpMult * this.enemyHpMult, speedMult, rewardMult, this.path, this.pathLength, startProgress);
      this.enemies.push(child);
    }
    this.spawnHitParticles(boss.x, boss.y, boss.def.color, true);
  }

  spawnExplosion(x, y, radius, color) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      const spd = 60 + Math.random() * 120;
      this.particles.push(new Particle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, color, 0.3 + Math.random() * 0.25, 3 + Math.random() * 3));
    }
  }

  spawnDeathBurst(enemy) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const spd = 50 + Math.random() * 90;
      this.particles.push(new Particle(enemy.x, enemy.y, Math.cos(a) * spd, Math.sin(a) * spd, enemy.def.color, 0.35 + Math.random() * 0.2, 2.5 + Math.random() * 2.5));
    }
  }

  spawnLeakBurst(enemy) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const spd = 50 + Math.random() * 100;
      this.particles.push(new Particle(enemy.x, enemy.y, Math.cos(a) * spd, Math.sin(a) * spd, "#ef4444", 0.4 + Math.random() * 0.2, 3));
    }
  }

  // -------------------------------------------------------------------
  // Negotiator ultimate: "catch" a fleeing Retreating Enemy instead of
  // letting it die or escape. Only valid mid-flight (after its armor has
  // broken and it's actively retreating).
  // -------------------------------------------------------------------
  catchEnemy(enemy) {
    if (!enemy || enemy.dead || enemy.reachedEnd || !enemy.retreating || enemy.caught) return false;
    enemy.caught = true;
    enemy.reachedEnd = true;
    return true;
  }

  spawnCatchBurst(x, y) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      const spd = 40 + Math.random() * 90;
      this.particles.push(new Particle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, "#facc15", 0.4 + Math.random() * 0.25, 2.5 + Math.random() * 2.5));
    }
  }

  spawnDeflectorFallen(deflector) {
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * TAU;
      const spd = 45 + Math.random() * 80;
      this.particles.push(new Particle(deflector.x, deflector.y, Math.cos(a) * spd, Math.sin(a) * spd, "#94a3b8", 0.35 + Math.random() * 0.2, 2.5 + Math.random() * 2));
    }
    this.floatingTexts.push(new FloatingText(deflector.x, deflector.y - 10, "Deflector fell", "#94a3b8", 13));
  }

  spawnDeflectorHome(deflector) {
    this.spawnHitParticles(deflector.x, deflector.y, "#4ade80", true);
    this.floatingTexts.push(new FloatingText(deflector.x, deflector.y - 10, "Deflector returned home", "#4ade80", 13));
  }

  // -------------------------------------------------------------------
  // Fireball core ability (only usable if PROGRESSION.coreAbility === "fireball")
  // -------------------------------------------------------------------
  fireballBaseCooldown() {
    return PROGRESSION.fireballFlags().quickCast ? 32 : 40;
  }

  castFireball(x, y) {
    if (PROGRESSION.coreAbility !== "fireball" || this.fireballCooldown > 0) return false;
    const flags = PROGRESSION.fireballFlags();
    const radius = flags.bigBlast ? 126 : 90;
    const damage = 130 + this.wave * 5;
    const hitIds = new Set();
    for (const e of this.enemies) {
      if (e.dead || e.reachedEnd) continue;
      if (dist(x, y, e.x, e.y) <= radius) {
        this.damageEnemy(e, damage, null, 0.5);
        hitIds.add(e.id);
      }
    }
    if (flags.shrapnel) {
      // 6 fragments punch outward beyond the main blast, tagging a few more targets.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const fx = x + Math.cos(a) * radius * 1.6;
        const fy = y + Math.sin(a) * radius * 1.6;
        let best = null;
        let bestD = 50;
        for (const e of this.enemies) {
          if (hitIds.has(e.id) || e.dead || e.reachedEnd) continue;
          const d = dist(fx, fy, e.x, e.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          this.damageEnemy(best, damage * 0.45, null, 0.5);
          hitIds.add(best.id);
          this.spawnHitParticles(best.x, best.y, "#fb923c");
        }
        this.particles.push(new Particle(x, y, Math.cos(a) * 220, Math.sin(a) * 220, "#fb923c", 0.3, 3));
      }
    }
    if (flags.leavesFire) {
      this.firePatches.push(new FirePatch(x, y, radius * 0.75, damage * 0.12, 4));
    }
    this.spawnExplosion(x, y, radius, "#f97316");
    this.shake = Math.max(this.shake, 1.3);
    SFX.fireball();
    this.fireballCooldown = this.fireballBaseCooldown();
    return true;
  }

  // -------------------------------------------------------------------
  // Skill-tree-adjusted shop pricing
  // -------------------------------------------------------------------
  getTowerCost(typeKey) {
    const def = TOWER_TYPES[typeKey];
    return Math.max(1, Math.round(def.cost * (1 + PROGRESSION.statMult("buyCostMult"))));
  }

  getUpgradeCost(tower) {
    return Math.max(1, Math.round(towerUpgradeCost(tower.type, tower.level) * (1 + PROGRESSION.statMult("upgradeCostMult"))));
  }

  // -------------------------------------------------------------------
  // Tower placement
  // -------------------------------------------------------------------
  canPlaceAt(x, y) {
    if (x < FIELD_X0 + TOWER_RADIUS || x > FIELD_X0 + FIELD_W - TOWER_RADIUS) return false;
    if (y < FIELD_Y0 + TOWER_RADIUS || y > FIELD_Y0 + FIELD_H - TOWER_RADIUS) return false;
    if (distanceToPath(this.path, x, y) < MIN_PATH_GAP) return false;
    for (const t of this.towers) {
      if (dist(t.x, t.y, x, y) < MIN_TOWER_GAP) return false;
    }
    return true;
  }

  placeTower(typeKey, x, y) {
    const def = TOWER_TYPES[typeKey];
    const cost = this.getTowerCost(typeKey);
    if (!def || this.gold < cost) {
      SFX.error();
      return false;
    }
    if (!this.canPlaceAt(x, y)) {
      SFX.error();
      return false;
    }
    this.gold -= cost;
    const tower = new Tower(typeKey, x, y);
    this.towers.push(tower);
    SFX.place();
    return true;
  }

  upgradeTower(tower) {
    if (tower.level >= MAX_LEVEL) return false;
    const cost = this.getUpgradeCost(tower);
    if (this.gold < cost) {
      SFX.error();
      return false;
    }
    this.gold -= cost;
    tower.level++;
    SFX.upgrade();
    return true;
  }

  sellTower(tower) {
    const invested = towerTotalInvested(tower.type, tower.level);
    const refund = Math.round(invested * SELL_REFUND_RATIO);
    this.gold += refund;
    this.towers = this.towers.filter((t) => t !== tower);
    if (this.selectedTower === tower) this.selectedTower = null;
    SFX.sell();
  }

  cancelPlacing() {
    this.placingType = null;
    this.abilityTargeting = false;
  }

  // -------------------------------------------------------------------
  // Input handling
  // -------------------------------------------------------------------
  handleKeyDown(e) {
    if (e.key === "f" || e.key === "F") {
      this.toggleFullscreen();
      return;
    }
    if (e.key === "Escape") {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      this.cancelPlacing();
      this.selectedTower = null;
      return;
    }
    if (this.state !== "playing") return;
    if (e.key === "p" || e.key === "P") {
      this.paused = !this.paused;
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      if (!this.waveActive) this.startNextWave();
      return;
    }
    if (["1", "2", "3"].includes(e.key)) {
      this.gameSpeed = Number(e.key);
      return;
    }
    if (this.selectedTower) {
      if (e.key === "u" || e.key === "U") {
        this.upgradeTower(this.selectedTower);
        return;
      }
      if (e.key === "x" || e.key === "X" || e.key === "Delete" || e.key === "Backspace") {
        this.sellTower(this.selectedTower);
        return;
      }
      if (e.key === "c" || e.key === "C") {
        this.selectedTower.cycleTargetMode();
        return;
      }
    }
    if ((e.key === "v" || e.key === "V") && PROGRESSION.coreAbility === "fireball") {
      if (this.fireballCooldown <= 0) {
        this.abilityTargeting = !this.abilityTargeting;
        this.placingType = null;
      } else {
        SFX.error();
      }
      return;
    }
    const idx = "qwerty".indexOf(e.key.toLowerCase());
    if (idx >= 0 && idx < TOWER_ORDER.length) {
      this.placingType = this.placingType === TOWER_ORDER[idx] ? null : TOWER_ORDER[idx];
      this.selectedTower = null;
    }
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }

  handleClick(x, y, shiftKey = false) {
    this._keepPlacing = shiftKey;
    if (this.state === "menu") {
      this._handleMenuClick(x, y);
      return;
    }
    if (this.state === "chooseCore") {
      this._handleChooseCoreClick(x, y);
      return;
    }
    if (this.state === "skilltree") {
      this._handleSkillTreeClick(x, y);
      return;
    }
    if (this.state === "bestiary") {
      this._handleBestiaryClick(x, y);
      return;
    }
    if (this.state === "settings") {
      this._handleSettingsClick(x, y);
      return;
    }
    if (this.state === "gameover") {
      this._handleGameOverClick(x, y);
      return;
    }
    // Top bar buttons
    if (this._hitButton("pause", x, y)) {
      this.paused = !this.paused;
      return;
    }
    if (this._hitButton("speed", x, y)) {
      this.gameSpeed = this.gameSpeed >= 3 ? 1 : this.gameSpeed + 1;
      return;
    }
    if (this._hitButton("mute", x, y)) {
      SFX.setMuted(!SFX.isMuted());
      return;
    }
    if (this._hitButton("startWave", x, y)) {
      if (!this.waveActive) {
        const bonus = Math.round(this.nextWaveTimer * 3);
        this.startNextWave(bonus > 0 ? bonus : 0);
      }
      return;
    }
    if (this._hitButton("ability", x, y)) {
      if (this.fireballCooldown <= 0) {
        this.abilityTargeting = !this.abilityTargeting;
        this.placingType = null;
      } else {
        SFX.error();
      }
      return;
    }

    // Sidebar tower shop buttons
    for (const key of TOWER_ORDER) {
      if (this._hitButton("shop_" + key, x, y)) {
        this.placingType = this.placingType === key ? null : key;
        this.selectedTower = null;
        this.abilityTargeting = false;
        return;
      }
    }

    // Sidebar upgrade/sell/targeting buttons
    if (this.selectedTower) {
      if (this._hitButton("upgrade", x, y)) {
        this.upgradeTower(this.selectedTower);
        return;
      }
      if (this._hitButton("sell", x, y)) {
        this.sellTower(this.selectedTower);
        return;
      }
      for (const mode of TARGET_MODES) {
        if (this._hitButton("target_" + mode, x, y)) {
          this.selectedTower.targetMode = mode;
          this.selectedTower.target = null;
          return;
        }
      }
    }

    // Clicks inside the play field
    if (x < FIELD_W && y > FIELD_Y0) {
      if (this.abilityTargeting) {
        const cast = this.castFireball(x, y);
        if (cast) this.abilityTargeting = false;
        else SFX.error();
        return;
      }
      if (this.placingType) {
        const ok = this.placeTower(this.placingType, x, y);
        if (ok && !this._keepPlacing) this.placingType = null;
        return;
      }
      if (PROGRESSION.isOwned("negotiator")) {
        const fleeing = this.enemies.find((e) => e.retreating && !e.dead && !e.reachedEnd && dist(e.x, e.y, x, y) <= e.radius + 8);
        if (fleeing) {
          this.catchEnemy(fleeing);
          return;
        }
      }
      const clicked = this.towers.find((t) => dist(t.x, t.y, x, y) <= TOWER_RADIUS);
      this.selectedTower = clicked || null;
      return;
    }
  }

  _handleMenuClick(x, y) {
    for (const map of MAPS) {
      if (this._hitButton("map_" + map.id, x, y)) {
        this.selectedMapId = map.id;
        try { localStorage.setItem("td_selectedMap", map.id); } catch (e) { /* ignore */ }
        SFX.place();
        return;
      }
    }
    for (const key of Object.keys(DIFFICULTIES)) {
      if (this._hitButton("diff_" + key, x, y)) {
        this.selectedDifficulty = key;
        try { localStorage.setItem("td_selectedDifficulty", key); } catch (e) { /* ignore */ }
        SFX.place();
        return;
      }
    }
    if (this._hitButton("start", x, y)) {
      this.startGame(this.selectedDifficulty, this.selectedMapId);
      return;
    }
    if (this._hitButton("openSkillTree", x, y)) {
      this.state = "skilltree";
      SFX.place();
      return;
    }
    if (this._hitButton("openBestiary", x, y)) {
      this.state = "bestiary";
      SFX.place();
      return;
    }
    if (this._hitButton("openSettings", x, y)) {
      this.state = "settings";
      SFX.place();
      return;
    }
  }

  _handleChooseCoreClick(x, y) {
    if (this._hitButton("core_fireball", x, y)) {
      PROGRESSION.purchase("core_fireball");
      SFX.milestone();
      this._afterChooseCore();
      return;
    }
    if (this._hitButton("core_vitality", x, y)) {
      PROGRESSION.purchase("core_vitality");
      SFX.milestone();
      this._afterChooseCore();
      return;
    }
  }

  _afterChooseCore() {
    const pending = this._pendingStart;
    this._pendingStart = null;
    if (pending) {
      this.startGame(pending.difficulty, pending.mapId);
    } else {
      this.state = "menu";
    }
  }

  _handleSkillTreeClick(x, y) {
    if (this._hitButton("skilltree_back", x, y)) {
      this.state = "menu";
      return;
    }
    if (this._hitButton("skilltree_respec", x, y)) {
      PROGRESSION.respec();
      SFX.sell();
      return;
    }
    for (const node of SKILL_NODES) {
      if (node.type === "root") continue;
      if (this._hitButton("node_" + node.id, x, y)) {
        if (node.type === "core") {
          if (PROGRESSION.coreAbility === null) {
            PROGRESSION.purchase(node.id);
            SFX.milestone();
          }
        } else if (PROGRESSION.canPurchase(node.id)) {
          PROGRESSION.purchase(node.id);
          SFX.upgrade();
        } else {
          SFX.error();
        }
        return;
      }
    }
  }

  _handleBestiaryClick(x, y) {
    if (this._hitButton("bestiary_back", x, y)) {
      this.state = "menu";
      return;
    }
  }

  _handleSettingsClick(x, y) {
    if (this._hitButton("settings_back", x, y)) {
      this.state = "menu";
      this._confirmAction = null;
      return;
    }
    if (this._hitButton("settings_mute", x, y)) {
      SFX.setMuted(!SFX.isMuted());
      return;
    }
    const dangerActions = {
      settings_resetProgress: () => PROGRESSION.hardReset(),
      settings_resetBestiary: () => BESTIARY.hardReset(),
      settings_resetHighScores: () => this.resetHighScores(),
    };
    for (const key of Object.keys(dangerActions)) {
      if (this._hitButton(key, x, y)) {
        if (this._confirmAction === key) {
          dangerActions[key]();
          this._confirmAction = null;
          SFX.sell();
        } else {
          this._confirmAction = key;
          SFX.error();
        }
        return;
      }
    }
    // Clicking anywhere else on the screen cancels a pending confirmation
    // — a misclick should never be able to accidentally trigger a reset.
    this._confirmAction = null;
  }

  _handleGameOverClick(x, y) {
    if (this._hitButton("playAgain", x, y)) {
      this.restart();
    }
  }

  _hitButton(key, x, y) {
    const b = this.buttons[key];
    if (!b) return false;
    return pointInRect(x, y, b.x, b.y, b.w, b.h);
  }

  // -------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------
  render() {
    const ctx = this.ctx;

    if (this.state === "menu") {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._drawMenu();
      return;
    }
    if (this.state === "chooseCore") {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._drawChooseCore();
      return;
    }
    if (this.state === "skilltree") {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._drawSkillTree();
      return;
    }
    if (this.state === "bestiary") {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._drawBestiary();
      return;
    }
    if (this.state === "settings") {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      this._drawSettings();
      return;
    }

    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 6 * this.shake, (Math.random() - 0.5) * 6 * this.shake);
    }
    ctx.clearRect(-10, -10, CANVAS_W + 20, CANVAS_H + 20);

    this._drawField();
    this._drawDecorations();
    this._drawPath();
    this._drawPoisonPools();
    this._drawFirePatches();
    this._drawRangePreviews();
    this._drawTowers();
    this._drawDeflectors();
    this._drawEnemies();
    this._drawProjectiles();
    this._drawLightnings();
    this._drawParticles();
    this._drawPlacementPreview();
    this._drawFloatingTexts();

    this._drawTopBar();
    this._drawSidebar();
    this._drawBanner();
    this._drawWavePreview();
    this._drawEnemyTooltip();
    this._drawDeflectorTooltip();

    ctx.restore();

    if (this.state === "gameover") this._drawGameOver();
  }

  _drawField() {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, FIELD_Y0, 0, CANVAS_H);
    grad.addColorStop(0, "#2f5230");
    grad.addColorStop(1, "#233d24");
    ctx.fillStyle = grad;
    ctx.fillRect(FIELD_X0, FIELD_Y0, FIELD_W, FIELD_H);

    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    const tile = 40;
    for (let gx = FIELD_X0; gx < FIELD_X0 + FIELD_W; gx += tile) {
      ctx.beginPath();
      ctx.moveTo(gx, FIELD_Y0);
      ctx.lineTo(gx, FIELD_Y0 + FIELD_H);
      ctx.stroke();
    }
    for (let gy = FIELD_Y0; gy < FIELD_Y0 + FIELD_H; gy += tile) {
      ctx.beginPath();
      ctx.moveTo(FIELD_X0, gy);
      ctx.lineTo(FIELD_X0 + FIELD_W, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawDecorations() {
    const ctx = this.ctx;
    for (const d of this.decorations) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.scale(d.scale, d.scale);
      if (d.kind === "tree") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath();
        ctx.ellipse(2, 10, 12, 5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#5b3a21";
        ctx.fillRect(-3, -2, 6, 14);
        ctx.fillStyle = "#2f6b3a";
        ctx.beginPath();
        ctx.arc(0, -10, 13, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#3a8248";
        ctx.beginPath();
        ctx.arc(-4, -14, 9, 0, TAU);
        ctx.fill();
      } else if (d.kind === "rock") {
        ctx.fillStyle = "rgba(0,0,0,0.15)";
        ctx.beginPath();
        ctx.ellipse(1, 5, 10, 4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#7a7a72";
        ctx.beginPath();
        ctx.moveTo(-9, 4);
        ctx.lineTo(-5, -6);
        ctx.lineTo(5, -8);
        ctx.lineTo(9, 2);
        ctx.lineTo(3, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#93938a";
        ctx.beginPath();
        ctx.moveTo(-5, -6);
        ctx.lineTo(5, -8);
        ctx.lineTo(2, -2);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = "#3a7a44";
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 5, Math.sin(a) * 5, 6, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  _drawPath() {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = ROAD_WIDTH + 8;
    this._strokePath();
    ctx.strokeStyle = "#c9a876";
    ctx.lineWidth = ROAD_WIDTH;
    this._strokePath();
    ctx.strokeStyle = "rgba(120,90,50,0.35)";
    ctx.lineWidth = ROAD_WIDTH;
    ctx.setLineDash([2, 14]);
    this._strokePath();
    ctx.setLineDash([]);
    ctx.restore();

    // start/end markers
    const start = this.path[0];
    const end = this.path[this.path.length - 1];
    ctx.save();
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(Math.max(start.x, 6), start.y, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(Math.min(end.x, FIELD_W - 6), end.y, 10, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _strokePath() {
    const ctx = this.ctx;
    const path = this.path;
    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
    ctx.stroke();
  }

  // Ground-level lingering pools left by max-level Alchemist towers.
  _drawPoisonPools() {
    const ctx = this.ctx;
    for (const p of this.poisonPools) {
      const t = p.life / p.maxLife;
      const wob = 1 + Math.sin(this.time * 5 + p.x) * 0.04;
      ctx.save();
      ctx.globalAlpha = clamp(t * 1.3, 0, 0.55);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * wob);
      grad.addColorStop(0, "rgba(163,230,53,0.65)");
      grad.addColorStop(0.7, "rgba(101,163,13,0.4)");
      grad.addColorStop(1, "rgba(54,83,20,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * wob, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = clamp(t, 0, 0.8);
      ctx.strokeStyle = "#bef264";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * wob, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // A couple of slow bubbles rising out of the pool.
      for (let i = 0; i < 2; i++) {
        const bp = (this.time * 0.6 + i * 0.5 + p.x * 0.01) % 1;
        const bx = p.x + Math.sin(this.time * 2 + i * 3 + p.y) * p.radius * 0.4;
        const by = p.y - bp * 10;
        ctx.globalAlpha = clamp((1 - bp) * t, 0, 0.6);
        ctx.fillStyle = "#d9f99d";
        ctx.beginPath();
        ctx.arc(bx, by, 2 + bp * 2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawFirePatches() {
    const ctx = this.ctx;
    for (const p of this.firePatches) {
      const t = p.life / p.maxLife;
      const wob = 1 + Math.sin(this.time * 6 + p.x) * 0.05;
      ctx.save();
      ctx.globalAlpha = clamp(t * 1.2, 0, 0.6);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * wob);
      grad.addColorStop(0, "rgba(251,146,60,0.7)");
      grad.addColorStop(0.6, "rgba(234,88,12,0.45)");
      grad.addColorStop(1, "rgba(124,45,18,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * wob, 0, TAU);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const fp = (this.time * 1.4 + i * 0.4 + p.x * 0.01) % 1;
        const fx = p.x + Math.sin(this.time * 3 + i * 4 + p.y) * p.radius * 0.5;
        const fy = p.y - fp * 16;
        ctx.globalAlpha = clamp((1 - fp) * t, 0, 0.7);
        ctx.fillStyle = i % 2 === 0 ? "#fde68a" : "#fb923c";
        ctx.beginPath();
        ctx.arc(fx, fy, 2.5 + fp * 2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawRangePreviews() {
    const ctx = this.ctx;
    if (this.selectedTower) {
      const t = this.selectedTower;
      const stats = t.stats();
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, stats.range, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (this.hoverTower) {
      const t = this.hoverTower;
      const stats = t.stats();
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(t.x, t.y, stats.range, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawTowers() {
    const ctx = this.ctx;
    this.hoverTower = null;
    for (const t of this.towers) {
      if (this.mouse.inCanvas && !this.placingType && dist(t.x, t.y, this.mouse.x, this.mouse.y) <= TOWER_RADIUS) {
        this.hoverTower = t;
      }
      ctx.save();
      ctx.translate(t.x, t.y);
      this._drawTowerSprite(ctx, t, this.time);
      ctx.restore();

      // level pips, centered under the tower regardless of level count
      ctx.save();
      const pipStart = t.x - ((t.level - 1) * 8) / 2;
      for (let i = 0; i < t.level; i++) {
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(pipStart + i * 8, t.y + TOWER_RADIUS + 12, 3, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      if (this.selectedTower === t) {
        ctx.save();
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, TOWER_RADIUS + 8, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Draws one tower (or a decorative stand-in) centered at the current
  // translation origin. `t` needs {type, level, angle, muzzleFlash, recoil}.
  _drawTowerSprite(ctx, t, time) {
    const def = TOWER_TYPES[t.type];
    const level = t.level || 1;
    const platform = TOWER_RADIUS - 5 + level * 2.5;

    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(3, 6, platform * 0.95, platform * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Base platform — grows and gains trim with level.
    ctx.beginPath();
    ctx.arc(0, 0, platform, 0, TAU);
    ctx.fillStyle = def.dark;
    ctx.fill();
    if (level >= 3) {
      ctx.save();
      const glowR = level >= 5 ? platform + 20 : platform + 14;
      const glow = ctx.createRadialGradient(0, 0, platform * 0.5, 0, 0, glowR);
      glow.addColorStop(0, hexToRgba(def.color, level >= 5 ? 0.5 : 0.35));
      glow.addColorStop(1, hexToRgba(def.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    if (level >= 5) {
      // Max-level halo: a slow-spinning ring of gold pips marks a fully
      // evolved tower at a glance, on top of whatever the type itself does.
      ctx.save();
      ctx.rotate(time * 0.6);
      ctx.strokeStyle = hexToRgba("#fde68a", 0.6 + 0.25 * Math.sin(time * 3));
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, platform + 9, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, platform - 4, 0, TAU);
    ctx.fillStyle = def.color;
    ctx.fill();
    if (level >= 2) {
      ctx.strokeStyle = level >= 3 ? "#fde68a" : "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, platform - 4, 0, TAU);
      ctx.stroke();
      const studCount = level >= 5 ? 12 : level >= 3 ? 8 : 6;
      ctx.fillStyle = level >= 3 ? "#fde68a" : def.dark;
      for (let i = 0; i < studCount; i++) {
        const a = (i / studCount) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (platform - 4), Math.sin(a) * (platform - 4), 2, 0, TAU);
        ctx.fill();
      }
    }

    const recoilOffset = t.recoil * 4;
    const drawers = {
      archer: this._drawArcherWeapon,
      cannon: this._drawCannonWeapon,
      frost: this._drawFrostWeapon,
      sniper: this._drawSniperWeapon,
      tesla: this._drawTeslaWeapon,
      poison: this._drawPoisonWeapon,
    };
    const drawer = (drawers[t.type] || this._drawArcherWeapon).bind(this);
    drawer(ctx, level, t.angle || 0, recoilOffset, t.muzzleFlash || 0, time, platform, def);
  }

  _drawArcherWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    ctx.rotate(angle);
    const reach = platform + 2 - recoil;
    const limbSpan = 9 + level * 2.5;
    ctx.strokeStyle = def.dark;
    ctx.lineWidth = 2.5 + level * 0.4;
    ctx.beginPath();
    ctx.arc(reach - 3, 0, limbSpan, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = level >= 3 ? "#fef3c7" : "#e5e7eb";
    ctx.lineWidth = 1;
    if (level >= 3) {
      ctx.shadowColor = "#fde68a";
      ctx.shadowBlur = 6;
    }
    ctx.beginPath();
    ctx.moveTo(reach - 3 + Math.cos(-1.15) * limbSpan, Math.sin(-1.15) * limbSpan);
    ctx.lineTo(reach + 3, 0);
    ctx.lineTo(reach - 3 + Math.cos(1.15) * limbSpan, Math.sin(1.15) * limbSpan);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // nocked arrow(s) — extra shafts appear once multishot unlocks (level 3+).
    const extraArrows = level >= 5 ? 2 : level >= 3 ? 1 : 0;
    const arrowOffsets = [0];
    for (let i = 0; i < extraArrows; i++) arrowOffsets.push((i % 2 === 0 ? 1 : -1) * (4 + Math.floor(i / 2) * 4));
    ctx.fillStyle = level >= 3 ? "#fde68a" : def.dark;
    for (const off of arrowOffsets) {
      ctx.fillRect(reach - 6, off - 1.4, 14 + level * 2, 2.8);
      ctx.beginPath();
      ctx.moveTo(reach + 8 + level * 2, off - 3.5);
      ctx.lineTo(reach + 13 + level * 2, off);
      ctx.lineTo(reach + 8 + level * 2, off + 3.5);
      ctx.closePath();
      ctx.fill();
    }
    if (level >= 2) {
      // second limb offset slightly for a "double bow" look
      ctx.strokeStyle = def.dark;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(reach - 3, 0, limbSpan - 4, -1.0, 1.0);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (muzzleFlash > 0) {
      ctx.fillStyle = "rgba(255,240,150,0.9)";
      ctx.beginPath();
      ctx.arc(reach + 14 + level * 2, 0, 5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCannonWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    ctx.rotate(angle);
    const len = platform + 6 + level * 2;
    // One more barrel per level — a very literal read of "splash grows with level".
    const barrels = [];
    for (let i = 0; i < level; i++) barrels.push((i - (level - 1) / 2) * 6.5);
    if (level >= 2) {
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.arc(-2, 0, platform * 0.62, 0, TAU);
      ctx.fill();
    }
    for (const off of barrels) {
      ctx.save();
      ctx.translate(0, off);
      ctx.fillStyle = def.dark;
      ctx.fillRect(-recoil, -3.4, len, 6.8);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(len - 5 - recoil, -3, 6, 6);
      ctx.restore();
    }
    if (muzzleFlash > 0) {
      for (const off of barrels) {
        ctx.fillStyle = "rgba(255,200,120,0.9)";
        ctx.beginPath();
        ctx.arc(len + 3, off, 6, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawFrostWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    const spin = time * (0.6 + level * 0.15);
    const crystals = level >= 5 ? 6 : level >= 4 ? 5 : level >= 3 ? 4 : level >= 2 ? 2 : 0;
    if (level >= 2) {
      ctx.strokeStyle = hexToRgba("#bae6fd", 0.5 + 0.2 * Math.sin(time * 2));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, platform - 2, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < crystals; i++) {
      const a = spin + (i / crystals) * TAU;
      const r = platform * 0.65;
      ctx.save();
      ctx.translate(Math.cos(a) * r, Math.sin(a) * r);
      ctx.rotate(a);
      drawPolygon(ctx, 0, 0, 5, 4, 0);
      ctx.fillStyle = "#bae6fd";
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.rotate(spin * 0.4);
    const size = 8 + level * 2.5;
    drawPolygon(ctx, 0, -size * 0.15, size, 4, 0);
    const grad = ctx.createLinearGradient(0, -size, 0, size);
    grad.addColorStop(0, "#e0f2fe");
    grad.addColorStop(1, def.color);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = def.dark;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    if (level >= 3) {
      ctx.fillStyle = hexToRgba("#e0f2fe", 0.25 + 0.15 * Math.sin(time * 3));
      ctx.beginPath();
      ctx.arc(0, 0, platform + 8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSniperWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    ctx.rotate(angle);
    const len = platform + 14 + level * 8;
    if (level >= 3) {
      ctx.strokeStyle = def.dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(len * 0.35, 5);
      ctx.lineTo(len * 0.55, 13);
      ctx.moveTo(len * 0.35, -5);
      ctx.lineTo(len * 0.55, -13);
      ctx.stroke();
    }
    if (level >= 4) {
      ctx.strokeStyle = def.dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(len * 0.6, 5);
      ctx.lineTo(len * 0.75, 15);
      ctx.moveTo(len * 0.6, -5);
      ctx.lineTo(len * 0.75, -15);
      ctx.stroke();
    }
    ctx.fillStyle = def.dark;
    ctx.fillRect(-recoil, -2.6, len, 5.2);
    if (level >= 5) {
      // Armor-piercing rounds glow visibly through vented barrel slits.
      const corePulse = 0.55 + 0.45 * Math.sin(time * 8);
      ctx.fillStyle = hexToRgba("#f5f3ff", corePulse);
      ctx.shadowColor = "#c4b5fd";
      ctx.shadowBlur = 6;
      ctx.fillRect(len * 0.15 - recoil, -1, len * 0.55, 2);
      ctx.shadowBlur = 0;
    }
    if (level >= 3) {
      const bandCount = 4;
      for (let i = 0; i < bandCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? def.color : "#fde68a";
        ctx.fillRect((len * 0.2) + i * (len * 0.15) - recoil, -2.6, len * 0.07, 5.2);
      }
    }
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(len - 4 - recoil, -2.2, 5, 4.4);
    const scopeR = 4 + level * 1.3;
    ctx.beginPath();
    ctx.arc(platform * 0.25, -platform * 0.55, scopeR, 0, TAU);
    ctx.fillStyle = def.dark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(platform * 0.25, -platform * 0.55, scopeR * 0.5, 0, TAU);
    ctx.fillStyle = level >= 3 ? "#fde68a" : "#bae6fd";
    ctx.fill();
    if (level >= 5) {
      ctx.strokeStyle = "#f5f3ff";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(platform * 0.25 - scopeR, -platform * 0.55);
      ctx.lineTo(platform * 0.25 + scopeR, -platform * 0.55);
      ctx.moveTo(platform * 0.25, -platform * 0.55 - scopeR);
      ctx.lineTo(platform * 0.25, -platform * 0.55 + scopeR);
      ctx.stroke();
    }
    if (muzzleFlash > 0) {
      ctx.strokeStyle = "rgba(200,230,255,0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(len, 0);
      ctx.lineTo(len + 60, 0);
      ctx.stroke();
      ctx.fillStyle = "rgba(220,240,255,0.95)";
      ctx.beginPath();
      ctx.arc(len + 4, 0, 5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPoisonWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    const potR = 6 + level * 2.5;
    // Cauldron body
    ctx.fillStyle = def.dark;
    ctx.beginPath();
    ctx.moveTo(-potR, -2);
    ctx.quadraticCurveTo(0, potR + 3, potR, -2);
    ctx.lineTo(potR - 2, -4);
    ctx.quadraticCurveTo(0, potR - 3, -potR + 2, -4);
    ctx.closePath();
    ctx.fill();
    if (level >= 2) {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -3, potR - 1, 2.6, 0, 0, TAU);
      ctx.stroke();
    }
    // Glowing liquid surface
    const bubble = 0.5 + 0.5 * Math.sin(time * 4);
    ctx.fillStyle = hexToRgba(def.color, 0.85);
    ctx.beginPath();
    ctx.ellipse(0, -3.5, potR - 2.5, 2.2, 0, 0, TAU);
    ctx.fill();
    if (level >= 3) {
      ctx.fillStyle = hexToRgba("#ecfccb", 0.4 + bubble * 0.3);
      ctx.beginPath();
      ctx.arc(0, -3.5, potR + 6, 0, TAU);
      ctx.fill();
    }
    // Rising bubbles — more streams at higher levels
    const streams = Math.min(level, 4);
    for (let i = 0; i < streams; i++) {
      const bx = (i - (streams - 1) / 2) * (potR * 0.7);
      for (let j = 0; j < 2; j++) {
        const t2 = (time * 30 + i * 17 + j * 9) % 18;
        ctx.fillStyle = hexToRgba("#ecfccb", clamp(1 - t2 / 18, 0, 1) * 0.8);
        ctx.beginPath();
        ctx.arc(bx + Math.sin(time * 2 + i) * 2, -6 - t2, 1.6 - j * 0.4, 0, TAU);
        ctx.fill();
      }
    }
    if (level >= 3) {
      // small side vials flanking the main cauldron — a second, taller pair
      // joins at level 5 once poison fully "spreads" to a wide cloud.
      const vialSets = level >= 5 ? [5, 9] : [5];
      for (const dx of vialSets) {
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * (potR + dx), 2);
          ctx.fillStyle = def.dark;
          ctx.fillRect(-2.5, -6, 5, 8);
          ctx.fillStyle = hexToRgba(def.color, 0.9);
          ctx.fillRect(-2, -3, 4, 4);
          ctx.restore();
        }
      }
    }
    if (level >= 5) {
      ctx.fillStyle = hexToRgba("#ecfccb", 0.15 + 0.1 * Math.sin(time * 2));
      ctx.beginPath();
      ctx.arc(0, 0, potR + 22, 0, TAU);
      ctx.fill();
    }
    if (muzzleFlash > 0) {
      ctx.fillStyle = hexToRgba(def.color, 0.7);
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * (platform + 4), Math.sin(angle) * (platform + 4), 5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawTeslaWeapon(ctx, level, angle, recoil, muzzleFlash, time, platform, def) {
    ctx.save();
    // One coil per level — mirrors the chain stat literally ricocheting to more targets.
    const coilCount = level;
    const coilR = platform * 0.6;
    const coils = [];
    for (let i = 0; i < coilCount; i++) {
      const a = (i / coilCount) * TAU + Math.PI / 2 - (coilCount === 1 ? 0 : Math.PI / coilCount);
      const cx = coilCount === 1 ? 0 : Math.cos(a) * coilR;
      const cy = coilCount === 1 ? 0 : Math.sin(a) * coilR;
      coils.push({ x: cx, y: cy });
      ctx.strokeStyle = def.dark;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - (10 + level * 3));
      ctx.stroke();
      const pulse = 0.6 + 0.4 * Math.sin(time * 6 + i);
      ctx.beginPath();
      ctx.arc(cx, cy - (10 + level * 3), 3.5, 0, TAU);
      ctx.fillStyle = hexToRgba(def.color, pulse);
      ctx.shadowColor = def.color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    if (coils.length > 1 && Math.sin(time * 20) > -0.3) {
      ctx.strokeStyle = hexToRgba("#fef9c3", 0.85);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < coils.length; i++) {
        const a = coils[i];
        const b = coils[(i + 1) % coils.length];
        if (coils.length === 2 && i === 1) break;
        const midx = (a.x + b.x) / 2 + (Math.random() - 0.5) * 6;
        const midy = (a.y - (10 + level * 3) + b.y - (10 + level * 3)) / 2 + (Math.random() - 0.5) * 6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - (10 + level * 3));
        ctx.lineTo(midx, midy);
        ctx.lineTo(b.x, b.y - (10 + level * 3));
        ctx.stroke();
      }
    }
    if (muzzleFlash > 0) {
      ctx.fillStyle = hexToRgba(def.color, 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, platform + 6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- Deflectors: allies recruited via the Negotiator ultimate. Drawn
  // with a friendly green palette and a small heart badge so they're
  // instantly readable as "on your side" among a crowd of hostiles. ----
  _drawDeflectors() {
    const ctx = this.ctx;
    this.hoverDeflector = null;
    if (this.mouse.inCanvas && this.mouse.x < FIELD_W && this.mouse.y > FIELD_Y0 && !this.placingType) {
      let best = null;
      let bestD = Infinity;
      for (const d of this.deflectors) {
        const dd = dist(d.x, d.y, this.mouse.x, this.mouse.y);
        if (dd <= d.radius + 5 && dd < bestD) {
          bestD = dd;
          best = d;
        }
      }
      this.hoverDeflector = best;
    }
    for (const d of this.deflectors) {
      ctx.save();
      ctx.translate(d.x, d.y);

      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(2, d.radius * 0.6, d.radius * 0.9, d.radius * 0.35, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = `rgba(74,222,128,${d.engaged ? 0.32 + 0.14 * Math.sin(d.wobble * 4) : 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius + 6, 0, TAU);
      ctx.fill();

      if (this.hoverDeflector === d) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, d.radius + 9, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.rotate(d.angle);
      const flash = d.hitFlash > 0;
      ctx.fillStyle = flash ? "#ffffff" : "#4ade80";
      drawPolygon(ctx, 0, 0, d.radius, 5, Math.PI / 5);
      ctx.fill();
      ctx.strokeStyle = flash ? "#fff" : "#166534";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(d.x, d.y - d.radius - 10);
      ctx.fillStyle = "#052e16";
      ctx.beginPath();
      ctx.arc(0, -6, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#4ade80";
      ctx.font = "bold 10px Segoe UI, Arial";
      ctx.textAlign = "center";
      ctx.fillText("\u2665", 0, -2);
      ctx.restore();

      const w = d.radius * 2.2;
      const hpFrac = clamp(d.hp / d.maxHp, 0, 1);
      const barY = d.y - d.radius - 12;
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      roundRect(ctx, d.x - w / 2 - 1, barY - 1, w + 2, 5, 2);
      ctx.fill();
      ctx.fillStyle = hpFrac > 0.5 ? "#4ade80" : hpFrac > 0.25 ? "#facc15" : "#ef4444";
      roundRect(ctx, d.x - w / 2, barY, w * hpFrac, 3, 1.5);
      ctx.fill();
      ctx.restore();

      if (d.engaged) {
        ctx.save();
        ctx.translate(d.x, d.y - d.radius - 26);
        ctx.fillStyle = "#4ade80";
        ctx.font = "bold 10px Segoe UI, Arial";
        ctx.textAlign = "center";
        ctx.fillText("\u2694 ENGAGED", 0, 0);
        ctx.restore();
      }
    }
  }

  _drawEnemies() {
    const ctx = this.ctx;
    this.hoverEnemy = null;
    if (this.mouse.inCanvas && this.mouse.x < FIELD_W && this.mouse.y > FIELD_Y0 && !this.placingType) {
      let best = null;
      let bestD = Infinity;
      for (const e of this.enemies) {
        const d = dist(e.x, e.y, this.mouse.x, this.mouse.y);
        if (d <= e.radius + 5 && d < bestD) {
          bestD = d;
          best = e;
        }
      }
      this.hoverEnemy = best;
    }
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);

      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(2, e.radius * 0.6, e.radius * 0.9, e.radius * 0.35, 0, 0, TAU);
      ctx.fill();

      if (e.def.auraRadius) {
        ctx.save();
        ctx.strokeStyle = `rgba(244,63,94,${0.28 + 0.12 * Math.sin(e.wobble * 1.5)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, e.def.auraRadius, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      if (e.def.drainRadius) {
        ctx.save();
        ctx.strokeStyle = `rgba(30,41,59,${0.32 + 0.14 * Math.sin(e.wobble * 1.2)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, e.def.drainRadius, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      if (this.hoverEnemy === e) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 6, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.rotate(e.angle);
      const flash = e.hitFlash > 0;
      const bodyColor = flash ? "#ffffff" : e.def.color;
      ctx.fillStyle = bodyColor;

      if (e.def.shape === "diamond") {
        ctx.beginPath();
        ctx.moveTo(e.radius, 0);
        ctx.lineTo(0, e.radius);
        ctx.lineTo(-e.radius, 0);
        ctx.lineTo(0, -e.radius);
        ctx.closePath();
        ctx.fill();
      } else if (e.def.shape === "square") {
        ctx.fillRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2);
        ctx.strokeStyle = e.def.dark;
        ctx.lineWidth = 3;
        ctx.strokeRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2);
      } else if (e.def.shape === "wing") {
        const flap = Math.sin(e.wobble) * 6;
        ctx.beginPath();
        ctx.ellipse(0, 0, e.radius, e.radius * 0.7, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath();
        ctx.ellipse(-2, -flap, e.radius * 0.9, 4, 0.3, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-2, flap, e.radius * 0.9, 4, -0.3, 0, TAU);
        ctx.fill();
      } else if (e.def.shape === "hex") {
        drawPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.fillStyle = flash ? "#fff" : "rgba(255,255,255,0.5)";
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + Math.PI / 6;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * e.radius * 0.5, Math.sin(a) * e.radius * 0.5, 2, 0, TAU);
          ctx.fill();
        }
      } else if (e.def.shape === "blob") {
        const bob = Math.sin(e.wobble) * e.radius * 0.12;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + e.wobble * 0.3;
          const r = e.radius * 0.62;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5 + bob, e.radius * 0.62, 0, TAU);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, bob * 0.4, e.radius * 0.7, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (e.def.shape === "healer") {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.save();
        ctx.rotate(-e.angle + e.wobble * 0.4);
        ctx.strokeStyle = "rgba(255,255,255,0.8)";
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-e.radius * 0.4, 0);
        ctx.lineTo(e.radius * 0.4, 0);
        ctx.moveTo(0, -e.radius * 0.4);
        ctx.lineTo(0, e.radius * 0.4);
        ctx.stroke();
      } else if (e.def.shape === "juggernaut") {
        drawPolygon(ctx, 0, 0, e.radius, 6, e.wobble * 0.05);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = flash ? "#fff" : e.def.dark;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + Math.PI / 6 + e.wobble * 0.05;
          const bx = Math.cos(a) * e.radius;
          const by = Math.sin(a) * e.radius;
          const tx = Math.cos(a) * (e.radius + 7);
          const ty = Math.sin(a) * (e.radius + 7);
          const perpX = Math.cos(a + Math.PI / 2) * 4;
          const perpY = Math.sin(a + Math.PI / 2) * 4;
          ctx.beginPath();
          ctx.moveTo(bx + perpX, by + perpY);
          ctx.lineTo(bx - perpX, by - perpY);
          ctx.lineTo(tx, ty);
          ctx.closePath();
          ctx.fill();
        }
      } else if (e.def.shape === "boss") {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = flash ? "#eee" : "#c084fc";
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + e.wobble * 0.5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * (e.radius - 6), Math.sin(a) * (e.radius - 6), 4, 0, TAU);
          ctx.fill();
        }
      } else if (e.def.shape === "warlord") {
        drawPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        // Crown, always upright regardless of body rotation.
        ctx.save();
        ctx.rotate(-e.angle);
        ctx.fillStyle = flash ? "#fff" : "#fde68a";
        ctx.beginPath();
        ctx.moveTo(-e.radius * 0.55, -e.radius * 0.35);
        ctx.lineTo(-e.radius * 0.3, -e.radius * 0.9);
        ctx.lineTo(0, -e.radius * 0.5);
        ctx.lineTo(e.radius * 0.3, -e.radius * 0.9);
        ctx.lineTo(e.radius * 0.55, -e.radius * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (e.def.shape === "behemoth") {
        const spikes = 8;
        ctx.fillStyle = e.enraged ? (flash ? "#fff" : "#ef4444") : bodyColor;
        drawPolygon(ctx, 0, 0, e.radius, spikes, e.wobble * 0.04);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = flash ? "#fff" : e.def.dark;
        for (let i = 0; i < spikes; i++) {
          const a = (i / spikes) * TAU + e.wobble * 0.04;
          const bx = Math.cos(a) * e.radius;
          const by = Math.sin(a) * e.radius;
          const tx = Math.cos(a) * (e.radius + 8);
          const ty = Math.sin(a) * (e.radius + 8);
          const perpX = Math.cos(a + Math.PI / 2) * 3.5;
          const perpY = Math.sin(a + Math.PI / 2) * 3.5;
          ctx.beginPath();
          ctx.moveTo(bx + perpX, by + perpY);
          ctx.lineTo(bx - perpX, by - perpY);
          ctx.lineTo(tx, ty);
          ctx.closePath();
          ctx.fill();
        }
        if (e.enraged) {
          ctx.fillStyle = `rgba(239,68,68,${0.3 + 0.2 * Math.sin(e.wobble * 3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 10, 0, TAU);
          ctx.fill();
        }
      } else if (e.def.shape === "revenant") {
        drawPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6 + e.wobble * 0.06);
        ctx.globalAlpha = e.shielded ? 0.55 : 1;
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.shielded ? "#c4b5fd" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (e.shielded) {
          ctx.strokeStyle = `rgba(196,181,253,${0.5 + 0.3 * Math.sin(e.wobble * 4)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 6, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = "rgba(196,181,253,0.18)";
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 6, 0, TAU);
          ctx.fill();
        }
      } else if (e.def.shape === "swarmcaller") {
        drawPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 4;
        ctx.stroke();
        // Orbiting minion motes hint at the summoning mechanic.
        ctx.save();
        ctx.rotate(-e.angle);
        for (let i = 0; i < 3; i++) {
          const a = e.wobble * 1.4 + (i / 3) * TAU;
          const r = e.radius + 9;
          ctx.fillStyle = flash ? "#fff" : "#7dd3fc";
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3.5, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.def.shape === "reaper") {
        drawPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : "#020617";
        ctx.lineWidth = 4;
        ctx.stroke();
        // Glowing eyes, always upright regardless of body rotation.
        ctx.save();
        ctx.rotate(-e.angle);
        ctx.fillStyle = flash ? "#fff" : `rgba(239,68,68,${0.7 + 0.3 * Math.sin(e.wobble * 3)})`;
        ctx.beginPath();
        ctx.arc(-e.radius * 0.3, -e.radius * 0.1, 2.6, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(e.radius * 0.3, -e.radius * 0.1, 2.6, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (e.def.shape === "retreater") {
        drawPolygon(ctx, 0, 0, e.radius, 5, Math.PI / 5);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Riveted armor plates around the rim hint at the heavy plating.
        ctx.fillStyle = flash ? "#fff" : "#cbd5e1";
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + Math.PI / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * e.radius * 0.6, Math.sin(a) * e.radius * 0.6, 2, 0, TAU);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = flash ? "#fff" : e.def.dark;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (e.slowTimer > 0) {
        ctx.fillStyle = "rgba(125,211,252,0.35)";
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 3, 0, TAU);
        ctx.fill();
      }
      if (e.freezeTimer > 0) {
        ctx.strokeStyle = "rgba(224,242,254,0.9)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + e.wobble * 0.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * e.radius * 0.2, Math.sin(a) * e.radius * 0.2);
          ctx.lineTo(Math.cos(a) * (e.radius + 5), Math.sin(a) * (e.radius + 5));
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(224,242,254,0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 2, 0, TAU);
        ctx.fill();
      }
      if (e.poisonTimer > 0) {
        ctx.fillStyle = `rgba(163,230,53,${0.25 + 0.15 * Math.sin(e.wobble * 2)})`;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 4, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 2; i++) {
          const bx = Math.sin(e.wobble * 3 + i * 2) * e.radius * 0.5;
          const by = -e.radius - 2 - ((e.wobble * 20 + i * 10) % 14);
          ctx.fillStyle = "rgba(163,230,53,0.7)";
          ctx.beginPath();
          ctx.arc(bx, by, 1.6, 0, TAU);
          ctx.fill();
        }
      }
      if (e.retreating) {
        const catchable = PROGRESSION.isOwned("negotiator") && !e.caught;
        ctx.fillStyle = catchable
          ? `rgba(250,204,21,${0.24 + 0.14 * Math.sin(e.wobble * 3)})`
          : `rgba(249,115,22,${0.18 + 0.1 * Math.sin(e.wobble * 3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5, 0, TAU);
        ctx.fill();
        if (catchable) {
          ctx.strokeStyle = `rgba(250,204,21,${0.5 + 0.3 * Math.sin(e.wobble * 3)})`;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 9, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();

      if (e.retreating) {
        // Chevrons pointing back the way it came — impossible to miss.
        // Once Negotiator is unlocked this doubles as a click prompt.
        const catchable = PROGRESSION.isOwned("negotiator") && !e.caught;
        ctx.save();
        ctx.translate(e.x, e.y - e.radius - 22);
        ctx.fillStyle = catchable ? "#facc15" : "#fb923c";
        ctx.font = "bold 11px Segoe UI, Arial";
        ctx.textAlign = "center";
        ctx.fillText(catchable ? "\u00AB\u00AB FLEEING \u2014 click to catch!" : "\u00AB\u00AB FLEEING", 0, 0);
        ctx.restore();
      }

      // health bar
      const w = e.radius * 2.2;
      const hpFrac = clamp(e.hp / e.maxHp, 0, 1);
      const barY = e.y - e.radius - 12;
      ctx.save();
      if (e.armorMax > 0) {
        // Armor bar sits just above the health bar — a second, breakable
        // pool of hit points that damage must chew through first.
        const armorFrac = clamp(e.armorHp / e.armorMax, 0, 1);
        const abarY = barY - 7;
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        roundRect(ctx, e.x - w / 2 - 1, abarY - 1, w + 2, 5, 2);
        ctx.fill();
        if (armorFrac > 0) {
          ctx.fillStyle = "#94a3b8";
          roundRect(ctx, e.x - w / 2, abarY, w * armorFrac, 3, 2);
          ctx.fill();
        } else {
          // Broken armor: a thin cracked red sliver instead of the steel bar.
          ctx.fillStyle = "rgba(239,68,68,0.6)";
          roundRect(ctx, e.x - w / 2, abarY, w, 3, 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      roundRect(ctx, e.x - w / 2 - 1, barY - 1, w + 2, 6, 2);
      ctx.fill();
      ctx.fillStyle = hpFrac > 0.5 ? "#4ade80" : hpFrac > 0.25 ? "#facc15" : "#ef4444";
      roundRect(ctx, e.x - w / 2, barY, w * hpFrac, 4, 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawProjectiles() {
    const ctx = this.ctx;
    for (const p of this.projectiles) {
      ctx.save();
      for (let i = 0; i < p.trail.length; i++) {
        const t = p.trail[i];
        ctx.globalAlpha = (i / p.trail.length) * 0.35;
        ctx.fillStyle = p.def.color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 2.5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.def.color;
      if (p.def.projectile === "ball") {
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, TAU);
        ctx.fill();
      } else if (p.def.projectile === "arrow") {
        ctx.fillRect(-7, -1.5, 14, 3);
        ctx.beginPath();
        ctx.moveTo(7, -4);
        ctx.lineTo(11, 0);
        ctx.lineTo(7, 4);
        ctx.closePath();
        ctx.fill();
      } else if (p.def.projectile === "bullet") {
        if (p.isKillShot) {
          // Sniper "Kill Shot" ultimate: a bigger, glowing golden round.
          ctx.shadowColor = "#fde047";
          ctx.shadowBlur = 10;
          ctx.fillStyle = "#fde047";
          ctx.fillRect(-11, -2.2, 22, 4.4);
          ctx.shadowBlur = 0;
        } else {
          ctx.fillRect(-8, -1.5, 16, 3);
        }
      } else if (p.def.projectile === "vial") {
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(163,230,53,0.5)";
        ctx.beginPath();
        ctx.arc(-2, -2, 1.6, 0, TAU);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawLightnings() {
    const ctx = this.ctx;
    for (const l of this.lightnings) {
      const alpha = clamp(l.life / l.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 8;
      for (let i = 0; i < l.points.length - 1; i++) {
        const a = l.points[i];
        const b = l.points[i + 1];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        const mx = (a.x + b.x) / 2 + (Math.random() - 0.5) * 12;
        const my = (a.y + b.y) / 2 + (Math.random() - 0.5) * 12;
        ctx.lineTo(mx, my);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawFloatingTexts() {
    const ctx = this.ctx;
    for (const f of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.fillStyle = f.color;
      ctx.font = `bold ${f.size}px Segoe UI, Arial`;
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  _drawPlacementPreview() {
    if (this.abilityTargeting && this.mouse.inCanvas && this.mouse.x < FIELD_W) {
      const ctx = this.ctx;
      const flags = PROGRESSION.fireballFlags();
      const radius = flags.bigBlast ? 126 : 90;
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(this.mouse.x, this.mouse.y, radius, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(this.mouse.x, this.mouse.y, radius, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }
    if (!this.placingType || !this.mouse.inCanvas) return;
    if (this.mouse.x > FIELD_W) return;
    const ctx = this.ctx;
    const def = TOWER_TYPES[this.placingType];
    const ok = this.canPlaceAt(this.mouse.x, this.mouse.y);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = ok ? "#4ade80" : "#ef4444";
    ctx.beginPath();
    ctx.arc(this.mouse.x, this.mouse.y, def.range, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = ok ? "#4ade80" : "#ef4444";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.mouse.x, this.mouse.y, def.range, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(this.mouse.x, this.mouse.y, TOWER_RADIUS - 4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _drawBanner() {
    if (!this.banner) return;
    const ctx = this.ctx;
    const alpha = clamp(this.banner.life / Math.min(0.6, this.banner.maxLife), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.fillStyle = this.banner.danger ? "#f43f5e" : this.banner.big ? "#facc15" : "#ffffff";
    ctx.font = this.banner.big ? "bold 34px Segoe UI, Arial" : "bold 24px Segoe UI, Arial";
    ctx.shadowColor = this.banner.danger ? "rgba(244,63,94,0.85)" : "rgba(0,0,0,0.6)";
    ctx.shadowBlur = this.banner.danger ? 14 + Math.sin(this.time * 10) * 6 : 6;
    ctx.fillText(this.banner.text, FIELD_W / 2, FIELD_Y0 + 60);
    ctx.restore();
  }

  _button(key, x, y, w, h) {
    this.buttons[key] = { x, y, w, h };
    return this.buttons[key];
  }

  _drawWavePreview() {
    if (this.waveActive || !this.upcomingWave) return;
    const btn = this.buttons.startWave;
    if (!btn) return;
    const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
    if (!hovered) return;

    const counts = new Map();
    for (const entry of this.upcomingWave) counts.set(entry.type, (counts.get(entry.type) || 0) + 1);
    const kinds = [...counts.keys()];
    const hasSpecialBoss = kinds.some((k) => ENEMY_TYPES[k].isSpecialBoss);

    const ctx = this.ctx;
    const rowW = 96;
    const cols = Math.min(kinds.length, 5);
    const rows = Math.ceil(kinds.length / 5);
    const pw = Math.max(180, cols * rowW + 24);
    const ph = 34 + rows * 26 + 10;
    const px = clamp(btn.x + btn.w / 2 - pw / 2, 6, CANVAS_W - pw - 6);
    const py = btn.y + btn.h + 8;

    ctx.save();
    ctx.fillStyle = "rgba(10,14,20,0.95)";
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.fill();
    ctx.strokeStyle = hasSpecialBoss ? "rgba(244,63,94,0.6)" : "rgba(255,255,255,0.15)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = hasSpecialBoss ? "#f43f5e" : "#facc15";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.fillText(hasSpecialBoss ? `\u26A0 Wave ${this.wave + 1}: Special Boss!` : `Wave ${this.wave + 1} preview`, px + 12, py + 18);

    kinds.forEach((kind, i) => {
      const def = ENEMY_TYPES[kind];
      const col = i % 5;
      const row = Math.floor(i / 5);
      const cx = px + 22 + col * rowW;
      const cy = py + 42 + row * 26;
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#e5e7eb";
      ctx.font = "11px Segoe UI, Arial";
      ctx.fillText(`x${counts.get(kind)}`, cx + 12, cy + 4);
    });

    ctx.restore();
  }

  // Hover-over-enemy tooltip: quick stat + status readout, positioned to
  // avoid running off the play field or overlapping the sidebar.
  _drawEnemyTooltip() {
    const e = this.hoverEnemy;
    if (!e || this.placingType) return;
    const ctx = this.ctx;

    const statLines = [
      { text: `HP  ${Math.max(0, Math.ceil(e.hp))} / ${Math.round(e.maxHp)}`, color: "#e5e7eb" },
      { text: `Speed  ${Math.round(e.speed)} px/s`, color: "#e5e7eb" },
    ];
    if (e.armorMax > 0) statLines.push({ text: `Armor  ${Math.max(0, Math.ceil(e.armorHp))} / ${e.armorMax}${e.armorBroken ? " (broken)" : ""}`, color: e.armorBroken ? "#ef4444" : "#94a3b8" });
    statLines.push({ text: `Reward  ${e.reward}g`, color: "#facc15" });

    const statuses = [];
    if (e.shielded) statuses.push({ text: "\u25C8 Shielded", color: "#c4b5fd" });
    if (e.enraged) statuses.push({ text: "\u2668 Enraged", color: "#ef4444" });
    if (e.auraMult > 1) statuses.push({ text: "\u2192 Hastened", color: "#f43f5e" });
    if (e.freezeTimer > 0) statuses.push({ text: "\u2744 Frozen", color: "#e0f2fe" });
    else if (e.slowTimer > 0) statuses.push({ text: "\u2744 Slowed", color: "#7dd3fc" });
    if (e.poisonTimer > 0) statuses.push({ text: "\u2620 Poisoned", color: "#a3e635" });
    if (e.retreating) statuses.push({ text: "\u00AB Fleeing to entrance", color: "#fb923c" });

    const rowH = 15;
    const headerH = 22;
    const pad = 10;
    const pw = 168;
    const ph = headerH + statLines.length * rowH + (statuses.length ? statuses.length * rowH + 6 : 0) + pad;

    let px = e.x + e.radius + 14;
    if (px + pw + 6 > FIELD_W) px = e.x - e.radius - 14 - pw;
    px = clamp(px, 6, FIELD_W - pw - 6);
    let py = e.y - ph / 2;
    py = clamp(py, FIELD_Y0 + 6, CANVAS_H - ph - 6);

    ctx.save();
    ctx.fillStyle = "rgba(10,14,20,0.95)";
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(e.def.color, 0.7);
    ctx.lineWidth = 1.5;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = e.def.color;
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText(e.def.name, px + 12, py + 17);
    if (e.def.isSpecialBoss) {
      ctx.fillStyle = "#f43f5e";
      ctx.font = "9px Segoe UI, Arial";
      ctx.textAlign = "right";
      ctx.fillText("BOSS", px + pw - 10, py + 16);
      ctx.textAlign = "left";
    }

    ctx.font = "11px Segoe UI, Arial";
    let ly = py + headerH + 10;
    for (const line of statLines) {
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, px + 12, ly);
      ly += rowH;
    }
    if (statuses.length) {
      ly += 2;
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.moveTo(px + 10, ly - rowH + 5);
      ctx.lineTo(px + pw - 10, ly - rowH + 5);
      ctx.stroke();
      for (const s of statuses) {
        ctx.fillStyle = s.color;
        ctx.font = "bold 11px Segoe UI, Arial";
        ctx.fillText(s.text, px + 12, ly);
        ly += rowH;
      }
    }
    ctx.restore();
  }

  _drawDeflectorTooltip() {
    const d = this.hoverDeflector;
    if (!d || this.placingType || this.hoverEnemy) return;
    const ctx = this.ctx;

    const lines = [
      { text: `HP  ${Math.max(0, Math.ceil(d.hp))} / ${Math.round(d.maxHp)}`, color: "#e5e7eb" },
      { text: `Damage  ${Math.round(d.damage)}`, color: "#e5e7eb" },
      { text: d.engaged ? "\u2694 Engaged in combat" : "\u2192 Marching to the entrance", color: d.engaged ? "#facc15" : "#4ade80" },
    ];

    const rowH = 15;
    const headerH = 34;
    const pad = 10;
    const pw = 190;
    const ph = headerH + lines.length * rowH + pad;

    let px = d.x + d.radius + 14;
    if (px + pw + 6 > FIELD_W) px = d.x - d.radius - 14 - pw;
    px = clamp(px, 6, FIELD_W - pw - 6);
    let py = clamp(d.y - ph / 2, FIELD_Y0 + 6, CANVAS_H - ph - 6);

    ctx.save();
    ctx.fillStyle = "rgba(10,14,20,0.95)";
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(74,222,128,0.7)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#4ade80";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText("\u2665 Deflector (Ally)", px + 12, py + 17);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "9px Segoe UI, Arial";
    ctx.fillText("A captured foe, fighting for you", px + 12, py + 29);

    ctx.font = "11px Segoe UI, Arial";
    let ly = py + headerH + 8;
    for (const line of lines) {
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, px + 12, ly);
      ly += rowH;
    }
    ctx.restore();
  }

  _drawTopBar() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "#141b22";
    ctx.fillRect(0, 0, CANVAS_W, TOPBAR_H);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, TOPBAR_H - 3, CANVAS_W, 3);

    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 18px Segoe UI, Arial";
    ctx.fillText("KEEP WATCH", 16, 28);
    ctx.font = "10px Segoe UI, Arial";
    ctx.fillStyle = "#8aa0b4";
    ctx.fillText("TOWER DEFENSE", 16, 42);

    this._drawStat(190, "\u25CF", "#facc15", `${this.gold}`, "Gold");
    const lowLives = this.lives <= Math.max(3, Math.round((this.startLives || 20) * 0.2));
    this._drawStat(300, "\u2665", "#ef4444", `${this.lives}`, "Lives", lowLives);
    this._drawStat(410, "\u2691", "#38bdf8", `${this.wave}`, "Wave");
    this._drawStat(520, "\u2605", "#a78bfa", `${this.score}`, "Score");
    ctx.save();
    ctx.fillStyle = "#22d3ee";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.textAlign = "left";
    ctx.fillText(`\u2728 Lv.${PROGRESSION.level}`, 630, 22);
    ctx.fillStyle = "#5b6472";
    ctx.font = "9px Segoe UI, Arial";
    ctx.fillText("LEVEL", 630, 38);
    ctx.restore();

    // Fireball core ability button (only for players who picked that path)
    if (PROGRESSION.coreAbility === "fireball") {
      const abBtn = this._button("ability", 770, 10, 96, 36);
      const ready = this.fireballCooldown <= 0;
      ctx.fillStyle = this.abilityTargeting ? "#ea580c" : ready ? "#c2410c" : "#374151";
      roundRect(ctx, abBtn.x, abBtn.y, abBtn.w, abBtn.h, 6);
      ctx.fill();
      if (this.abilityTargeting) {
        ctx.strokeStyle = "#fdba74";
        ctx.lineWidth = 2;
        roundRect(ctx, abBtn.x, abBtn.y, abBtn.w, abBtn.h, 6);
        ctx.stroke();
      }
      ctx.font = "bold 11px Segoe UI, Arial";
      ctx.textAlign = "center";
      if (ready) {
        ctx.fillStyle = "#fff";
        ctx.fillText("\u{1F525} Fireball [V]", abBtn.x + abBtn.w / 2, abBtn.y + abBtn.h / 2 + 1);
      } else {
        ctx.fillStyle = "#9ca3af";
        ctx.fillText(`Fireball ${Math.ceil(this.fireballCooldown)}s`, abBtn.x + abBtn.w / 2, abBtn.y + abBtn.h / 2 + 1);
      }
    } else {
      delete this.buttons.ability;
    }

    // Start wave button
    const swBtn = this._button("startWave", 886, 10, 150, 36);
    const canStart = !this.waveActive;
    ctx.fillStyle = canStart ? "#16a34a" : "#374151";
    roundRect(ctx, swBtn.x, swBtn.y, swBtn.w, swBtn.h, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.textAlign = "center";
    if (canStart) {
      ctx.fillText(`Start Wave (${Math.max(0, Math.ceil(this.nextWaveTimer))}s)`, swBtn.x + swBtn.w / 2, swBtn.y + swBtn.h / 2 + 1);
    } else {
      ctx.fillStyle = "#9ca3af";
      ctx.fillText("Wave In Progress", swBtn.x + swBtn.w / 2, swBtn.y + swBtn.h / 2 + 1);
    }

    // Pause
    const pauseBtn = this._button("pause", 1046, 10, 56, 36);
    ctx.fillStyle = this.paused ? "#f59e0b" : "#1f2937";
    roundRect(ctx, pauseBtn.x, pauseBtn.y, pauseBtn.w, pauseBtn.h, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px Segoe UI, Arial";
    ctx.fillText(this.paused ? "\u25B6" : "\u2016", pauseBtn.x + pauseBtn.w / 2, pauseBtn.y + pauseBtn.h / 2 + 1);

    // Speed
    const speedBtn = this._button("speed", 1110, 10, 56, 36);
    ctx.fillStyle = "#1f2937";
    roundRect(ctx, speedBtn.x, speedBtn.y, speedBtn.w, speedBtn.h, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(`${this.gameSpeed}x`, speedBtn.x + speedBtn.w / 2, speedBtn.y + speedBtn.h / 2 + 1);

    // Mute
    const muteBtn = this._button("mute", 1174, 10, 40, 36);
    ctx.fillStyle = "#1f2937";
    roundRect(ctx, muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "14px Segoe UI, Arial";
    ctx.fillText(SFX.isMuted() ? "\u2715" : "\u266A", muteBtn.x + muteBtn.w / 2, muteBtn.y + muteBtn.h / 2 + 1);

    ctx.textAlign = "left";
    ctx.restore();
  }

  _drawStat(x, icon, color, value, label, pulse = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "left";
    const beat = pulse ? 0.5 + 0.5 * Math.sin(this.time * 7) : 0;
    if (pulse) {
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = 6 + beat * 8;
    }
    ctx.fillStyle = pulse ? (beat > 0.5 ? "#fca5a5" : color) : color;
    ctx.font = `16px Segoe UI, Arial`;
    ctx.fillText(icon, x, 24);
    ctx.fillStyle = pulse ? (beat > 0.5 ? "#fecaca" : "#f3f4f6") : "#f3f4f6";
    ctx.font = "bold 16px Segoe UI, Arial";
    ctx.fillText(value, x + 20, 24);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#7d8b99";
    ctx.font = "10px Segoe UI, Arial";
    ctx.fillText(label, x, 40);
    ctx.restore();
  }

  // A short line summarizing how a tower's *special* ability (as opposed to
  // its raw damage/range/fire-rate) has scaled with level, for the sidebar.
  _towerAbilityLine(type, stats) {
    switch (type) {
      case "tesla":
        return `Chain: ${stats.chain} enemies (r${stats.chainRange.toFixed(0)})`;
      case "frost":
        return `Slow: -${Math.round((1 - stats.slowFactor) * 100)}% for ${stats.slowDuration.toFixed(1)}s`;
      case "cannon":
        return `Splash: r${stats.splash.toFixed(0)} at ${Math.round(stats.splashFalloff * 100)}% dmg`;
      case "sniper":
        return stats.armorPierce > 0 ? `Armor Pierce: ${Math.round(stats.armorPierce * 100)}%` : "Armor Pierce: unlocks at Lv.2";
      case "poison":
        return stats.poisonSpread > 0 ? `Poison spreads: r${stats.poisonSpread.toFixed(0)}` : "Spread unlocks at Lv.3";
      case "archer":
        return stats.multishot > 0 ? `Multishot: +${stats.multishot} extra target${stats.multishot > 1 ? "s" : ""}` : "Multishot unlocks at Lv.3";
      default:
        return null;
    }
  }

  // The sidebar always reserves a slot for this line (even below Lv.5) so
  // the panel layout never jumps around as a tower is upgraded.
  _towerUltimateLine(type, level) {
    const name = TOWER_ULTIMATE_NAMES[type];
    if (!name) return null;
    if (level >= MAX_LEVEL) return { text: `\u2605 ${name}`, active: true };
    return { text: `Ultimate: ${name} (Lv.5)`, active: false };
  }

  _drawSidebar() {
    const ctx = this.ctx;
    const sx = FIELD_W;
    ctx.save();
    ctx.fillStyle = "#141b22";
    ctx.fillRect(sx, TOPBAR_H, SIDEBAR_W, CANVAS_H - TOPBAR_H);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(sx, TOPBAR_H, 3, CANVAS_H - TOPBAR_H);

    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.textAlign = "left";
    ctx.fillText("TOWERS", sx + 16, TOPBAR_H + 22);

    const rowH = 58;
    const shopTop = TOPBAR_H + 32;
    TOWER_ORDER.forEach((key, i) => {
      const def = TOWER_TYPES[key];
      const bx = sx + 12;
      const by = shopTop + i * rowH;
      const bw = SIDEBAR_W - 24;
      const bh = 50;
      const btn = this._button("shop_" + key, bx, by, bw, bh);
      const shopCost = this.getTowerCost(key);
      const affordable = this.gold >= shopCost;
      const active = this.placingType === key;

      ctx.fillStyle = active ? "rgba(250,204,21,0.18)" : "rgba(255,255,255,0.04)";
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
        ctx.stroke();
      }
      ctx.globalAlpha = affordable ? 1 : 0.45;

      // icon
      ctx.save();
      ctx.translate(btn.x + 24, btn.y + bh / 2);
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, TAU);
      ctx.fill();
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#f3f4f6";
      ctx.font = "bold 12px Segoe UI, Arial";
      ctx.fillText(`${def.name}  [${TOWER_HOTKEYS[i]}]`, btn.x + 46, btn.y + 19);
      ctx.fillStyle = "#facc15";
      ctx.font = "bold 11px Segoe UI, Arial";
      ctx.textAlign = "right";
      ctx.fillText(`${shopCost}g`, btn.x + bw - 8, btn.y + 19);
      ctx.textAlign = "left";
      ctx.fillStyle = "#9ca3af";
      ctx.font = "10px Segoe UI, Arial";
      ctx.fillText(def.desc, btn.x + 46, btn.y + 34);
      ctx.globalAlpha = 1;
    });

    const panelY = shopTop + TOWER_ORDER.length * rowH + 6;
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.moveTo(sx + 12, panelY);
    ctx.lineTo(sx + SIDEBAR_W - 12, panelY);
    ctx.stroke();

    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText("SELECTED TOWER", sx + 16, panelY + 18);

    if (this.selectedTower) {
      const t = this.selectedTower;
      const stats = t.stats();
      ctx.fillStyle = t.def.color;
      ctx.font = "bold 13px Segoe UI, Arial";
      ctx.fillText(`${t.def.name} — Lv.${t.level}/${MAX_LEVEL}`, sx + 16, panelY + 36);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "11px Segoe UI, Arial";
      ctx.fillText(`Damage: ${stats.damage.toFixed(0)}   Range: ${stats.range.toFixed(0)}`, sx + 16, panelY + 52);
      ctx.fillText(`Fire delay: ${stats.fireRate.toFixed(2)}s`, sx + 16, panelY + 66);

      const ability = this._towerAbilityLine(t.type, stats);
      if (ability) {
        ctx.fillStyle = "#fde68a";
        ctx.font = "11px Segoe UI, Arial";
        ctx.fillText(ability, sx + 16, panelY + 80);
      }

      const ultimate = this._towerUltimateLine(t.type, t.level);
      if (ultimate) {
        ctx.fillStyle = ultimate.active ? "#facc15" : "#5b6472";
        ctx.font = ultimate.active ? "bold 11px Segoe UI, Arial" : "10px Segoe UI, Arial";
        if (ultimate.active) {
          ctx.shadowColor = "rgba(250,204,21,0.7)";
          ctx.shadowBlur = 6 + Math.sin(this.time * 5) * 2;
        }
        ctx.fillText(ultimate.text, sx + 16, panelY + 94);
        ctx.shadowBlur = 0;
      }

      ctx.fillStyle = "#8aa0b4";
      ctx.font = "bold 10px Segoe UI, Arial";
      ctx.fillText("TARGETING  [C]", sx + 16, panelY + 110);

      const tmW = (SIDEBAR_W - 24 - 3 * 4) / 4;
      TARGET_MODES.forEach((mode, i) => {
        const mx = sx + 12 + i * (tmW + 4);
        const my = panelY + 114;
        const mh = 20;
        const mbtn = this._button("target_" + mode, mx, my, tmW, mh);
        const sel = t.targetMode === mode;
        ctx.fillStyle = sel ? "#facc15" : "rgba(255,255,255,0.08)";
        roundRect(ctx, mbtn.x, mbtn.y, mbtn.w, mbtn.h, 4);
        ctx.fill();
        ctx.fillStyle = sel ? "#141b22" : "#cbd5e1";
        ctx.font = "bold 9px Segoe UI, Arial";
        ctx.textAlign = "center";
        ctx.fillText(TARGET_MODE_LABELS[mode], mbtn.x + mbtn.w / 2, mbtn.y + mbtn.h / 2 + 1);
        ctx.textAlign = "left";
      });

      const maxed = t.level >= MAX_LEVEL;
      const upBtn = this._button("upgrade", sx + 12, panelY + 142, SIDEBAR_W - 24, 32);
      const cost = maxed ? 0 : this.getUpgradeCost(t);
      const canUp = !maxed && this.gold >= cost;
      ctx.fillStyle = maxed ? "#374151" : canUp ? "#2563eb" : "#1f2937";
      roundRect(ctx, upBtn.x, upBtn.y, upBtn.w, upBtn.h, 6);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "bold 12px Segoe UI, Arial";
      ctx.fillText(maxed ? "MAX LEVEL" : `Upgrade [U] — ${cost}g`, upBtn.x + upBtn.w / 2, upBtn.y + upBtn.h / 2 + 1);

      const sellBtn = this._button("sell", sx + 12, panelY + 180, SIDEBAR_W - 24, 28);
      const refund = Math.round(towerTotalInvested(t.type, t.level) * SELL_REFUND_RATIO);
      ctx.fillStyle = "#7f1d1d";
      roundRect(ctx, sellBtn.x, sellBtn.y, sellBtn.w, sellBtn.h, 6);
      ctx.fill();
      ctx.fillStyle = "#fecaca";
      ctx.font = "bold 12px Segoe UI, Arial";
      ctx.fillText(`Sell [X] — +${refund}g`, sellBtn.x + sellBtn.w / 2, sellBtn.y + sellBtn.h / 2 + 1);
      ctx.textAlign = "left";
    } else {
      delete this.buttons.upgrade;
      delete this.buttons.sell;
      for (const mode of TARGET_MODES) delete this.buttons["target_" + mode];
      ctx.fillStyle = "#6b7280";
      ctx.font = "12px Segoe UI, Arial";
      ctx.fillText("Click a tower on the", sx + 16, panelY + 40);
      ctx.fillText("field to view details.", sx + 16, panelY + 56);
    }

    ctx.restore();
  }

  _drawMenu() {
    const ctx = this.ctx;
    const t = this.time;
    ctx.save();

    this._drawMenuBackground(ctx, t);

    // ---- Title -----------------------------------------------------
    const bob = Math.sin(t * 0.9) * 4;
    ctx.textAlign = "center";
    ctx.save();
    ctx.shadowColor = "rgba(250,204,21,0.55)";
    ctx.shadowBlur = 22 + Math.sin(t * 1.6) * 6;
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 58px Georgia, 'Segoe UI', Arial";
    ctx.fillText("KEEP WATCH", CANVAS_W / 2, 108 + bob);
    ctx.restore();
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "italic 16px Segoe UI, Arial";
    ctx.fillText("A Feature-Rich Tower Defense", CANVAS_W / 2, 136 + bob);

    // Decorative flanking towers (max-level showcase), gently tracking a
    // slow patrol sweep.
    const sweep = Math.sin(t * 0.7) * 0.5;
    ctx.save();
    ctx.translate(CANVAS_W / 2 - 250, 118);
    this._drawTowerSprite(ctx, { type: "sniper", level: 3, angle: Math.PI + sweep, muzzleFlash: 0, recoil: 0 }, t);
    ctx.restore();
    ctx.save();
    ctx.translate(CANVAS_W / 2 + 250, 118);
    this._drawTowerSprite(ctx, { type: "tesla", level: 3, angle: -sweep, muzzleFlash: 0, recoil: 0 }, t);
    ctx.restore();

    // ---- Map selection ----------------------------------------------
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText("CHOOSE YOUR BATTLEFIELD", CANVAS_W / 2, 178);

    const mapW = 272, mapH = 118, mapGap = 20;
    const mapTotal = mapW * MAPS.length + mapGap * (MAPS.length - 1);
    const mapStartX = CANVAS_W / 2 - mapTotal / 2;
    const mapY = 192;
    MAPS.forEach((map, i) => {
      const bx = mapStartX + i * (mapW + mapGap);
      const btn = this._button("map_" + map.id, bx, mapY, mapW, mapH);
      const selected = this.selectedMapId === map.id;
      const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
      ctx.fillStyle = selected ? hexToRgba(map.accent, 0.16) : hovered ? "rgba(255,255,255,0.08)" : "rgba(15,20,26,0.65)";
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? map.accent : hovered ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.15)";
      ctx.lineWidth = selected ? 2.5 : 1.5;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10);
      ctx.stroke();

      this._drawMiniPath(ctx, map.path, map.accent, bx + 12, mapY + 10, mapW - 24, 56);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 14px Segoe UI, Arial";
      ctx.fillText(map.name, bx + mapW / 2, mapY + 84);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Segoe UI, Arial";
      wrapText(ctx, map.blurb, bx + mapW / 2, mapY + 100, mapW - 20, 13);
      if (selected) {
        ctx.fillStyle = map.accent;
        ctx.font = "bold 10px Segoe UI, Arial";
        ctx.fillText("\u2713 SELECTED", bx + mapW / 2, mapY + 14);
      }
    });

    // ---- Difficulty selection -----------------------------------------
    const diffLabelY = mapY + mapH + 34;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText("CHOOSE DIFFICULTY", CANVAS_W / 2, diffLabelY);

    const keys = Object.keys(DIFFICULTIES);
    const bw = 190, bh = 78, gap = 22;
    const totalW = bw * keys.length + gap * (keys.length - 1);
    const startX = CANVAS_W / 2 - totalW / 2;
    const by = diffLabelY + 14;
    keys.forEach((key, i) => {
      const diff = DIFFICULTIES[key];
      const bx = startX + i * (bw + gap);
      const btn = this._button("diff_" + key, bx, by, bw, bh);
      const selected = this.selectedDifficulty === key;
      const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
      ctx.fillStyle = selected ? "rgba(250,204,21,0.16)" : hovered ? "rgba(255,255,255,0.08)" : "rgba(15,20,26,0.65)";
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? "#facc15" : hovered ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.15)";
      ctx.lineWidth = selected ? 2.5 : 1.5;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10);
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 17px Segoe UI, Arial";
      ctx.fillText(diff.label, bx + bw / 2, by + 26);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Segoe UI, Arial";
      ctx.fillText(`${diff.startGold} gold  \u2022  ${diff.startLives} lives`, bx + bw / 2, by + 46);
      ctx.fillText(`Enemy strength x${diff.enemyHpMult}`, bx + bw / 2, by + 62);
    });

    // ---- Start button ---------------------------------------------
    const startBtnY = by + bh + 22;
    const startBtn = this._button("start", CANVAS_W / 2 - 130, startBtnY, 260, 52);
    const startHover = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, startBtn.x, startBtn.y, startBtn.w, startBtn.h);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.save();
    ctx.shadowColor = `rgba(74,222,128,${0.35 + pulse * 0.25})`;
    ctx.shadowBlur = startHover ? 26 : 16;
    ctx.fillStyle = startHover ? "#22c55e" : "#16a34a";
    roundRect(ctx, startBtn.x, startBtn.y, startBtn.w, startBtn.h, 10);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px Segoe UI, Arial";
    ctx.fillText("START DEFENSE", CANVAS_W / 2, startBtnY + 33);

    // ---- Player level / XP progress ---------------------------------
    // Three clearly-separated rows (label row / bar / XP readout) instead
    // of cramming everything onto one baseline right above the bar, which
    // used to visually collide with it.
    const metaY = startBtnY + 66;
    const barW = 340, barH = 10;
    const barX = CANVAS_W / 2 - barW / 2;

    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.textAlign = "left";
    ctx.fillStyle = "#67e8f9";
    ctx.fillText(`LEVEL ${PROGRESSION.level}`, barX, metaY);
    ctx.textAlign = "right";
    ctx.fillStyle = PROGRESSION.availablePoints > 0 ? "#facc15" : "#94a3b8";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.fillText(`${PROGRESSION.availablePoints} skill pt${PROGRESSION.availablePoints === 1 ? "" : "s"} available`, barX + barW, metaY);

    const barY = metaY + 12;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    roundRect(ctx, barX, barY, barW, barH, 5);
    ctx.fill();
    const xpFrac = clamp(PROGRESSION.xpIntoLevel / PROGRESSION.xpForNext, 0, 1);
    ctx.fillStyle = "#22d3ee";
    roundRect(ctx, barX, barY, barW * xpFrac, barH, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    roundRect(ctx, barX, barY, barW, barH, 5);
    ctx.stroke();

    ctx.font = "10px Segoe UI, Arial";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`${PROGRESSION.xpIntoLevel} / ${PROGRESSION.xpForNext} XP`, CANVAS_W / 2, barY + barH + 14);
    const metaBottom = barY + barH + 18;

    // ---- Skill tree / bestiary / settings navigation -----------------
    const navY = metaBottom + 12;
    const navW = 165, navH = 38, navGap = 14;
    const navStartX = CANVAS_W / 2 - (navW * 3 + navGap * 2) / 2;

    const stBtn = this._button("openSkillTree", navStartX, navY, navW, navH);
    const stHover = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, stBtn.x, stBtn.y, stBtn.w, stBtn.h);
    ctx.fillStyle = stHover ? "rgba(167,139,250,0.28)" : "rgba(167,139,250,0.14)";
    roundRect(ctx, stBtn.x, stBtn.y, stBtn.w, stBtn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 1.5;
    roundRect(ctx, stBtn.x, stBtn.y, stBtn.w, stBtn.h, 8);
    ctx.stroke();
    ctx.fillStyle = "#e9d5ff";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.fillText("\u2726 SKILL TREE", stBtn.x + stBtn.w / 2, stBtn.y + stBtn.h / 2 + 1);
    if (PROGRESSION.availablePoints > 0) {
      ctx.save();
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(stBtn.x + stBtn.w - 10, stBtn.y + 8, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#1c1530";
      ctx.font = "bold 10px Segoe UI, Arial";
      ctx.fillText(String(PROGRESSION.availablePoints), stBtn.x + stBtn.w - 10, stBtn.y + 9);
      ctx.restore();
    }

    const bstBtn = this._button("openBestiary", navStartX + navW + navGap, navY, navW, navH);
    const bstHover = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, bstBtn.x, bstBtn.y, bstBtn.w, bstBtn.h);
    ctx.fillStyle = bstHover ? "rgba(56,189,248,0.28)" : "rgba(56,189,248,0.14)";
    roundRect(ctx, bstBtn.x, bstBtn.y, bstBtn.w, bstBtn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    roundRect(ctx, bstBtn.x, bstBtn.y, bstBtn.w, bstBtn.h, 8);
    ctx.stroke();
    ctx.fillStyle = "#bae6fd";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.fillText("\u2318 ENEMY INDEX", bstBtn.x + bstBtn.w / 2, bstBtn.y + bstBtn.h / 2 + 1);

    const setBtn = this._button("openSettings", navStartX + (navW + navGap) * 2, navY, navW, navH);
    const setHover = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, setBtn.x, setBtn.y, setBtn.w, setBtn.h);
    ctx.fillStyle = setHover ? "rgba(148,163,184,0.28)" : "rgba(148,163,184,0.14)";
    roundRect(ctx, setBtn.x, setBtn.y, setBtn.w, setBtn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    roundRect(ctx, setBtn.x, setBtn.y, setBtn.w, setBtn.h, 8);
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.fillText("\u2699 SETTINGS", setBtn.x + setBtn.w / 2, setBtn.y + setBtn.h / 2 + 1);

    // ---- Footer: a per-difficulty high-score line, the currently
    // selected difficulty highlighted, followed by the control hints -----
    const footerY = navY + navH + 20;
    const hs = this.highScores || { easy: 0, normal: 0, hard: 0 };
    const normalFont = "12px Segoe UI, Arial";
    const boldFont = "bold 12px Segoe UI, Arial";
    const sepText = "   \u2022   ";
    const segments = [{ text: "High Scores:  ", key: null }];
    ["easy", "normal", "hard"].forEach((key, i) => {
      if (i > 0) segments.push({ text: sepText, key: null });
      segments.push({ text: `${DIFFICULTIES[key].label} ${hs[key] || 0}`, key });
    });
    let scoresLineW = 0;
    for (const seg of segments) {
      ctx.font = seg.key === this.selectedDifficulty ? boldFont : normalFont;
      scoresLineW += ctx.measureText(seg.text).width;
    }
    ctx.textAlign = "left";
    let sx = CANVAS_W / 2 - scoresLineW / 2;
    for (const seg of segments) {
      ctx.font = seg.key === this.selectedDifficulty ? boldFont : normalFont;
      ctx.fillStyle = seg.key === this.selectedDifficulty ? "#facc15" : seg.key ? "#94a3b8" : "#64748b";
      ctx.fillText(seg.text, sx, footerY);
      sx += ctx.measureText(seg.text).width;
    }

    ctx.textAlign = "center";
    ctx.font = "11px Segoe UI, Arial";
    ctx.fillStyle = "#4b5768";
    ctx.fillText("Mouse: place & manage towers   \u2022   Space: start wave   \u2022   P: pause   \u2022   F: fullscreen   \u2022   V: fireball", CANVAS_W / 2, footerY + 18);

    ctx.restore();
  }

  _drawMenuBackground(ctx, t) {
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, "#0b1220");
    sky.addColorStop(0.55, "#161b2e");
    sky.addColorStop(1, "#1c1530");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    for (const s of this._menuStars) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      ctx.fillStyle = `rgba(255,255,255,${0.15 + tw * 0.55})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, TAU);
      ctx.fill();
    }

    for (const e of this._menuEmbers) {
      const y = ((e.y0 - ((t * e.speed) % (CANVAS_H + 40))) + CANVAS_H + 40) % (CANVAS_H + 40) - 20;
      const x = e.x + Math.sin(t * 0.5 + e.phase) * e.drift;
      const alpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2 + e.phase));
      ctx.fillStyle = `rgba(250,204,21,${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, e.size, 0, TAU);
      ctx.fill();
    }

    // Distant hill silhouettes
    ctx.fillStyle = "#141a2b";
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.bezierCurveTo(260, 500, 420, 600, 700, 540);
    ctx.bezierCurveTo(920, 500, 1080, 580, CANVAS_W, 530);
    ctx.lineTo(CANVAS_W, CANVAS_H);
    ctx.lineTo(0, CANVAS_H);
    ctx.closePath();
    ctx.fill();

    // Keep silhouette, bottom-center, with a glowing window + banner.
    ctx.save();
    ctx.translate(CANVAS_W / 2, 600);
    ctx.fillStyle = "#0f1422";
    ctx.beginPath();
    ctx.moveTo(-120, 120);
    ctx.lineTo(-120, 20);
    ctx.lineTo(-95, 20);
    ctx.lineTo(-95, -10);
    ctx.lineTo(-70, -10);
    ctx.lineTo(-70, 20);
    ctx.lineTo(70, 20);
    ctx.lineTo(70, -10);
    ctx.lineTo(95, -10);
    ctx.lineTo(95, 20);
    ctx.lineTo(120, 20);
    ctx.lineTo(120, 120);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-30, 120);
    ctx.lineTo(-30, 40);
    ctx.arc(0, 40, 30, Math.PI, 0, false);
    ctx.lineTo(30, 120);
    ctx.closePath();
    ctx.fillStyle = "#0b0f1a";
    ctx.fill();
    const glow = 0.5 + 0.5 * Math.sin(t * 1.4);
    ctx.fillStyle = `rgba(250,204,21,${0.5 + glow * 0.4})`;
    ctx.beginPath();
    ctx.arc(0, 55, 7, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "rgba(6,10,14,0.35)";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  _drawMiniPath(ctx, path, accent, rx, ry, rw, rh) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    roundRect(ctx, rx, ry, rw, rh, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    const sx = rw / FIELD_W;
    const sy = rh / FIELD_H;
    ctx.beginPath();
    path.forEach((p, i) => {
      const x = rx + clamp(p.x, 0, FIELD_W) * sx;
      const y = ry + clamp(p.y - FIELD_Y0, 0, FIELD_H) * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    const start = path[0];
    const end = path[path.length - 1];
    ctx.fillStyle = "#4ade80";
    ctx.beginPath();
    ctx.arc(rx + clamp(start.x, 0, FIELD_W) * sx, ry + clamp(start.y - FIELD_Y0, 0, FIELD_H) * sy, 3.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(rx + clamp(end.x, 0, FIELD_W) * sx, ry + clamp(end.y - FIELD_Y0, 0, FIELD_H) * sy, 3.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // -------------------------------------------------------------------
  // Choose-Core screen — shown once, the very first time a player starts a
  // run, to permanently pick one of the two core abilities.
  // -------------------------------------------------------------------
  _drawChooseCore() {
    const ctx = this.ctx;
    ctx.save();
    this._drawMenuBackground(ctx, this.time);

    ctx.textAlign = "center";
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 34px Georgia, 'Segoe UI', Arial";
    ctx.shadowColor = "rgba(250,204,21,0.55)";
    ctx.shadowBlur = 20;
    ctx.fillText("Choose Your Power", CANVAS_W / 2, 130);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "italic 14px Segoe UI, Arial";
    ctx.fillText("This is permanent (you can always Respec later from the Skill Tree).", CANVAS_W / 2, 158);

    const cardW = 380, cardH = 400, gap = 60;
    const startX = CANVAS_W / 2 - (cardW * 2 + gap) / 2;
    const cardY = 200;

    this._drawCoreCard("core_fireball", startX, cardY, cardW, cardH, {
      icon: "\u{1F525}",
      name: "Fireball",
      accent: "#f97316",
      desc: "Throw a fireball that damages every enemy caught in its blast radius. 40 second cooldown.",
      bullets: ["Cast with [V] or the topbar button", "Unlocks Wildfire, Big Blast,", "Shrapnel & Quick Cast"],
    });
    this._drawCoreCard("core_vitality", startX + cardW + gap, cardY, cardW, cardH, {
      icon: "\u2764",
      name: "Hardened Vitality",
      accent: "#ef4444",
      desc: "Permanently doubles your starting lives, letting you shrug off far more leaks.",
      bullets: ["Always-on, no cooldown", "Unlocks Regeneration, Fortress,", "Last Stand & Vital Surge"],
    });

    ctx.restore();
  }

  _drawCoreCard(id, x, y, w, h, info) {
    const ctx = this.ctx;
    const btn = this._button(id, x, y, w, h);
    const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
    ctx.save();
    ctx.fillStyle = hovered ? hexToRgba(info.accent, 0.22) : "rgba(15,20,26,0.78)";
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = hovered ? info.accent : "rgba(255,255,255,0.2)";
    ctx.lineWidth = hovered ? 3 : 1.5;
    roundRect(ctx, x, y, w, h, 16);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = "58px Segoe UI, Arial";
    ctx.fillText(info.icon, x + w / 2, y + 92);

    ctx.fillStyle = info.accent;
    ctx.font = "bold 23px Segoe UI, Arial";
    ctx.fillText(info.name, x + w / 2, y + 132);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "13px Segoe UI, Arial";
    wrapText(ctx, info.desc, x + w / 2, y + 168, w - 56, 19);

    ctx.textAlign = "left";
    ctx.font = "12px Segoe UI, Arial";
    let by = y + 240;
    for (const b of info.bullets) {
      ctx.fillStyle = info.accent;
      ctx.fillText("\u2022", x + 34, by);
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(b, x + 50, by);
      by += 24;
    }

    ctx.textAlign = "center";
    const selectY = y + h - 58;
    ctx.fillStyle = hovered ? info.accent : hexToRgba(info.accent, 0.55);
    roundRect(ctx, x + 40, selectY, w - 80, 38, 8);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px Segoe UI, Arial";
    ctx.fillText("CHOOSE", x + w / 2, selectY + 19 + 5);
    ctx.restore();
  }

  // -------------------------------------------------------------------
  // Skill Tree screen — a wide, branching constellation of nodes (in the
  // spirit of Entry Point's perk tree): a root, two core-ability branches,
  // and two generic stat "wings" flanking the sides.
  // -------------------------------------------------------------------
  _drawSkillTree() {
    const ctx = this.ctx;
    ctx.save();
    this._drawMenuBackground(ctx, this.time);

    ctx.textAlign = "center";
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 28px Georgia, 'Segoe UI', Arial";
    ctx.shadowColor = "rgba(250,204,21,0.5)";
    ctx.shadowBlur = 16;
    ctx.fillText("SKILL TREE", CANVAS_W / 2, 42);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Segoe UI, Arial";
    ctx.fillText(
      `Level ${PROGRESSION.level}  \u2022  ${PROGRESSION.availablePoints} point${PROGRESSION.availablePoints === 1 ? "" : "s"} available  \u2022  ${PROGRESSION.spentPoints}/${PROGRESSION.totalSkillPoints} spent`,
      CANVAS_W / 2,
      62
    );

    const backBtn = this._button("skilltree_back", 20, 16, 90, 34);
    this._navButton(backBtn, "\u2190 Back", "#64748b");
    const respecBtn = this._button("skilltree_respec", CANVAS_W - 20 - 140, 16, 140, 34);
    this._navButton(respecBtn, "\u21BB Respec All", "#ef4444");

    // Connector lines (drawn before nodes so circles sit on top of them)
    ctx.lineWidth = 3;
    for (const node of SKILL_NODES) {
      if (!node.prereq) continue;
      const parent = SKILL_NODES_BY_ID[node.prereq];
      const owned = PROGRESSION.isOwned(node.id);
      ctx.strokeStyle = owned ? hexToRgba(this._nodeAccent(node), 0.75) : "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.moveTo(parent.x, parent.y);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();
    }

    // The ultimate has no single prereq — it symbolically reaches down to
    // the top of both tertiary wings plus the active core's branch, making
    // its "requires everything" gating visually obvious.
    const ultimate = SKILL_NODES_BY_ID["negotiator"];
    if (ultimate) {
      const owned = PROGRESSION.isOwned("negotiator");
      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = owned ? hexToRgba(this._nodeAccent(ultimate), 0.7) : "rgba(250,204,21,0.16)";
      ctx.setLineDash([2, 6]);
      const anchorIds = ["eco4", "cmb4"];
      if (PROGRESSION.coreAbility === "fireball") anchorIds.push("fb_shrapnel", "fb_quickcast");
      else if (PROGRESSION.coreAbility === "vitality") anchorIds.push("vt_laststand", "vt_surge");
      for (const id of anchorIds) {
        const n = SKILL_NODES_BY_ID[id];
        if (!n) continue;
        ctx.beginPath();
        ctx.moveTo(n.x, n.y);
        ctx.lineTo(ultimate.x, ultimate.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    this.hoverSkillNode = null;
    if (this.mouse.inCanvas) {
      for (const node of SKILL_NODES) {
        const r = this._skillNodeRadius(node);
        if (dist(this.mouse.x, this.mouse.y, node.x, node.y) <= r) this.hoverSkillNode = node;
      }
    }

    for (const node of SKILL_NODES) this._drawSkillNode(node);
    if (this.hoverSkillNode) this._drawSkillTooltip(this.hoverSkillNode);

    // Legend
    ctx.textAlign = "left";
    ctx.font = "10px Segoe UI, Arial";
    ctx.fillStyle = "#64748b";
    ctx.fillText("\u2726 Root   \u{1F525}/\u2764 Core (pick one)   Left/Right wings: permanent stat bonuses   Center branches: ability upgrades (need matching core)   \u{1F91D} Ultimate: needs everything else owned", 20, CANVAS_H - 14);

    ctx.restore();
  }

  _skillNodeRadius(node) {
    if (node.type === "root") return 24;
    if (node.type === "ultimate") return 32;
    return 27;
  }

  _navButton(btn, label, color) {
    const ctx = this.ctx;
    const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
    ctx.save();
    ctx.fillStyle = hovered ? hexToRgba(color, 0.32) : "rgba(255,255,255,0.06)";
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 7);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 7);
    ctx.stroke();
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 12px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    ctx.restore();
  }

  _nodeAccent(node) {
    if (node.type === "root") return "#facc15";
    if (node.type === "ultimate") return "#fbbf24";
    if (node.type === "core") return node.core === "fireball" ? "#f97316" : "#ef4444";
    if (node.type === "secondary") return node.requiresCore === "fireball" ? "#fb923c" : "#f87171";
    return node.id.startsWith("eco") ? "#4ade80" : "#38bdf8";
  }

  _drawSkillNode(node) {
    const ctx = this.ctx;
    const r = this._skillNodeRadius(node);
    const owned = PROGRESSION.isOwned(node.id);
    const purchasable = PROGRESSION.canPurchase(node.id);
    const accent = this._nodeAccent(node);
    this._button("node_" + node.id, node.x - r, node.y - r, r * 2, r * 2);

    const pulse = purchasable && !owned ? 0.6 + 0.4 * Math.sin(this.time * 4) : 0;

    ctx.save();
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, TAU);
    if (owned) ctx.fillStyle = hexToRgba(accent, 0.92);
    else if (purchasable) ctx.fillStyle = "rgba(20,24,32,0.92)";
    else ctx.fillStyle = "rgba(15,18,24,0.7)";
    ctx.fill();

    ctx.lineWidth = owned ? 3 : purchasable ? 2.5 : 1.5;
    ctx.strokeStyle = owned ? "#ffffff" : purchasable ? hexToRgba(accent, 0.7 + pulse * 0.3) : "rgba(255,255,255,0.15)";
    if (purchasable && !owned) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10 + pulse * 10;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.globalAlpha = owned ? 1 : purchasable ? 0.95 : 0.5;
    ctx.font = `${Math.round(r * 0.95)}px Segoe UI, Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = owned ? "#0b0f1a" : "#e2e8f0";
    ctx.fillText(node.icon, node.x, node.y + 1);
    ctx.globalAlpha = 1;
    ctx.textBaseline = "alphabetic";
    ctx.restore();

    if (owned) {
      ctx.save();
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(node.x + r * 0.72, node.y - r * 0.72, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#052e16";
      ctx.font = "bold 11px Segoe UI, Arial";
      ctx.textAlign = "center";
      ctx.fillText("\u2713", node.x + r * 0.72, node.y - r * 0.72 + 4);
      ctx.restore();
    } else if (node.cost > 0) {
      ctx.save();
      ctx.fillStyle = purchasable ? "#facc15" : "#475569";
      ctx.beginPath();
      ctx.arc(node.x + r * 0.72, node.y - r * 0.72, 10, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#1c1530";
      ctx.font = "bold 10px Segoe UI, Arial";
      ctx.textAlign = "center";
      ctx.fillText(String(node.cost), node.x + r * 0.72, node.y - r * 0.72 + 4);
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = owned ? accent : "#cbd5e1";
    ctx.font = "bold 11px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.fillText(node.name, node.x, node.y + r + 15);
    ctx.restore();
  }

  _drawSkillTooltip(node) {
    const ctx = this.ctx;
    const owned = PROGRESSION.isOwned(node.id);
    const accent = this._nodeAccent(node);
    const pw = 250;

    ctx.font = "11px Segoe UI, Arial";
    const words = node.desc.split(" ");
    let line = "";
    const descLines = [];
    for (const w of words) {
      const test = line + w + " ";
      if (ctx.measureText(test).width > pw - 24 && line) {
        descLines.push(line.trim());
        line = w + " ";
      } else {
        line = test;
      }
    }
    if (line) descLines.push(line.trim());

    const headerH = 38;
    const rowH = 15;
    const ph = headerH + descLines.length * rowH + 24;
    let px = clamp(node.x - pw / 2, 10, CANVAS_W - pw - 10);
    let py = node.y + 42;
    if (py + ph > CANVAS_H - 10) py = node.y - 42 - ph;

    ctx.save();
    ctx.fillStyle = "rgba(10,14,20,0.96)";
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(accent, 0.8);
    ctx.lineWidth = 1.5;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText(node.name, px + 12, py + 19);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px Segoe UI, Arial";
    const typeLabel = node.type === "root" ? "Origin" : node.type === "ultimate" ? "Ultimate \u2014 Mastery" : node.type === "core" ? "Core Ability" : node.type === "secondary" ? "Secondary \u2014 Ability" : "Tertiary \u2014 Stat";
    ctx.fillText(typeLabel + (node.cost ? `  \u2022  Cost: ${node.cost} pt${node.cost > 1 ? "s" : ""}` : ""), px + 12, py + 32);

    ctx.fillStyle = "#e5e7eb";
    ctx.font = "11px Segoe UI, Arial";
    let ly = py + headerH + 10;
    for (const l of descLines) {
      ctx.fillText(l, px + 12, ly);
      ly += rowH;
    }

    if (owned) {
      ctx.fillStyle = "#4ade80";
      ctx.font = "bold 10px Segoe UI, Arial";
      ctx.fillText("\u2713 Unlocked", px + 12, ly + 4);
    } else if (node.type === "secondary" && node.requiresCore && PROGRESSION.coreAbility !== node.requiresCore) {
      ctx.fillStyle = "#f87171";
      ctx.font = "10px Segoe UI, Arial";
      ctx.fillText(`Requires the ${node.requiresCore === "fireball" ? "Fireball" : "Hardened Vitality"} core`, px + 12, ly + 4);
    } else if (node.type === "core" && PROGRESSION.coreAbility && PROGRESSION.coreAbility !== node.core) {
      ctx.fillStyle = "#f87171";
      ctx.font = "10px Segoe UI, Arial";
      ctx.fillText("Locked \u2014 you already chose the other path", px + 12, ly + 4);
    } else if (node.prereq && !PROGRESSION.isOwned(node.prereq)) {
      ctx.fillStyle = "#f87171";
      ctx.font = "10px Segoe UI, Arial";
      ctx.fillText(`Requires ${SKILL_NODES_BY_ID[node.prereq].name} first`, px + 12, ly + 4);
    } else if (node.type === "ultimate") {
      ctx.fillStyle = "#f87171";
      ctx.font = "10px Segoe UI, Arial";
      if (!PROGRESSION.coreAbility) {
        ctx.fillText("Choose a core ability first", px + 12, ly + 4);
      } else {
        const missing = PROGRESSION.requirementsFor(node).filter((id) => !PROGRESSION.isOwned(id)).length;
        ctx.fillText(`Requires everything else owned (${missing} left)`, px + 12, ly + 4);
      }
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------
  // Bestiary / Enemy Index — every enemy type ever encountered, with a
  // permanent kill counter, description, and base stats.
  // -------------------------------------------------------------------
  _drawBestiary() {
    const ctx = this.ctx;
    ctx.save();
    this._drawMenuBackground(ctx, this.time);

    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 28px Georgia, 'Segoe UI', Arial";
    ctx.shadowColor = "rgba(56,189,248,0.5)";
    ctx.shadowBlur = 16;
    ctx.fillText("ENEMY INDEX", CANVAS_W / 2, 42);
    ctx.shadowBlur = 0;
    const totalKills = Object.values(BESTIARY.counts).reduce((s, n) => s + n, 0);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Segoe UI, Arial";
    ctx.fillText(`${totalKills} total kills recorded across all your runs`, CANVAS_W / 2, 62);

    const backBtn = this._button("bestiary_back", 20, 16, 90, 34);
    this._navButton(backBtn, "\u2190 Back", "#64748b");

    const keys = Object.keys(ENEMY_TYPES);
    const cols = 4;
    const cardW = 288, cardH = 130, gapX = 18, gapY = 14;
    const startX = CANVAS_W / 2 - (cols * cardW + (cols - 1) * gapX) / 2;
    const startY = 82;

    keys.forEach((key, i) => {
      const def = ENEMY_TYPES[key];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const kills = BESTIARY.getCount(key);
      const discovered = kills > 0;

      ctx.save();
      ctx.fillStyle = discovered ? "rgba(15,20,26,0.82)" : "rgba(10,12,16,0.55)";
      roundRect(ctx, x, y, cardW, cardH, 10);
      ctx.fill();
      ctx.strokeStyle = discovered ? hexToRgba(def.color, 0.6) : "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1.5;
      roundRect(ctx, x, y, cardW, cardH, 10);
      ctx.stroke();

      ctx.save();
      ctx.translate(x + 28, y + 30);
      ctx.globalAlpha = discovered ? 1 : 0.3;
      ctx.fillStyle = def.dark;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, TAU);
      ctx.fill();
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = "left";
      if (discovered) {
        ctx.fillStyle = def.color;
        ctx.font = "bold 13px Segoe UI, Arial";
        ctx.fillText(def.name, x + 52, y + 22);
        if (def.isSpecialBoss) {
          ctx.fillStyle = "#f43f5e";
          ctx.font = "9px Segoe UI, Arial";
          ctx.fillText("SPECIAL BOSS", x + 52, y + 34);
        }
        ctx.textAlign = "right";
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 11px Segoe UI, Arial";
        ctx.fillText(`${kills} killed`, x + cardW - 12, y + 22);
        ctx.textAlign = "left";

        ctx.fillStyle = "#94a3b8";
        ctx.font = "10px Segoe UI, Arial";
        wrapText(ctx, def.desc, x + 14, y + 58, cardW - 28, 13);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "10px Segoe UI, Arial";
        const bits = [`HP ${def.hp}`, `Spd ${def.speed}`];
        if (def.armorMax) bits.push(`Armor ${def.armorMax}`);
        bits.push(`${def.reward}g`);
        ctx.fillText(bits.join("   "), x + 14, y + cardH - 14);
      } else {
        ctx.fillStyle = "#4b5768";
        ctx.font = "bold 13px Segoe UI, Arial";
        ctx.fillText("???", x + 52, y + 22);
        ctx.font = "10px Segoe UI, Arial";
        ctx.fillText("Not yet encountered.", x + 14, y + 58);
      }
      ctx.restore();
    });

    ctx.restore();
  }

  // -------------------------------------------------------------------
  // Settings — audio + a fenced-off "danger zone" for wiping save data.
  // Every destructive action needs a second confirming click (see
  // _handleSettingsClick) so a stray misclick can never nuke progress.
  // -------------------------------------------------------------------
  _drawSettings() {
    const ctx = this.ctx;
    ctx.save();
    this._drawMenuBackground(ctx, this.time);

    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 28px Georgia, 'Segoe UI', Arial";
    ctx.shadowColor = "rgba(148,163,184,0.5)";
    ctx.shadowBlur = 16;
    ctx.fillText("SETTINGS", CANVAS_W / 2, 42);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Segoe UI, Arial";
    ctx.fillText("Audio and save-data management", CANVAS_W / 2, 62);

    const backBtn = this._button("settings_back", 20, 16, 90, 34);
    this._navButton(backBtn, "\u2190 Back", "#64748b");

    const panelW = 560;
    const panelX = CANVAS_W / 2 - panelW / 2;
    let py = 108;

    ctx.textAlign = "left";
    ctx.fillStyle = "#64748b";
    ctx.font = "bold 11px Segoe UI, Arial";
    ctx.fillText("AUDIO", panelX, py);
    py += 16;

    const muteBtn = this._button("settings_mute", panelX, py, panelW, 46);
    const muteHover = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h);
    ctx.fillStyle = muteHover ? "rgba(56,189,248,0.18)" : "rgba(255,255,255,0.05)";
    roundRect(ctx, muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    roundRect(ctx, muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h, 8);
    ctx.stroke();
    ctx.fillStyle = "#e0f2fe";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText(`${SFX.isMuted() ? "\u2715" : "\u266A"}  Sound Effects: ${SFX.isMuted() ? "Muted" : "On"}`, muteBtn.x + 16, muteBtn.y + muteBtn.h / 2 + 1);
    ctx.textAlign = "right";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px Segoe UI, Arial";
    ctx.fillText("Click to toggle", muteBtn.x + muteBtn.w - 16, muteBtn.y + muteBtn.h / 2 + 1);
    ctx.textAlign = "left";
    py += 46 + 34;

    ctx.fillStyle = "#f87171";
    ctx.font = "bold 11px Segoe UI, Arial";
    ctx.fillText("DANGER ZONE \u2014 these cannot be undone", panelX, py);
    py += 16;

    py = this._drawDangerButton("settings_resetProgress", panelX, py, panelW, "Reset Skill Progress", "Wipes your level, XP, entire skill tree, and core ability choice.");
    py += 14;
    py = this._drawDangerButton("settings_resetBestiary", panelX, py, panelW, "Reset Enemy Index", "Clears every recorded kill in your bestiary — enemies go back to \u201C???\u201D.");
    py += 14;
    py = this._drawDangerButton("settings_resetHighScores", panelX, py, panelW, "Reset High Scores", "Clears your best score for every difficulty back to zero.");

    ctx.restore();
  }

  // Renders one confirm-gated destructive button and returns the y just
  // below it, so callers can stack several without hardcoding offsets.
  _drawDangerButton(key, x, y, w, label, sub) {
    const ctx = this.ctx;
    const h = 50;
    const btn = this._button(key, x, y, w, h);
    const confirming = this._confirmAction === key;
    const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
    ctx.save();
    ctx.fillStyle = confirming ? "rgba(239,68,68,0.32)" : hovered ? "rgba(239,68,68,0.18)" : "rgba(239,68,68,0.08)";
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = confirming ? 2.5 : 1.5;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#fecaca";
    ctx.font = "bold 13px Segoe UI, Arial";
    ctx.fillText(confirming ? `Click again to confirm \u2014 ${label}` : label, btn.x + 16, btn.y + 20);
    ctx.fillStyle = "#f87171";
    ctx.font = "10px Segoe UI, Arial";
    ctx.fillText(confirming ? "This cannot be undone." : sub, btn.x + 16, btn.y + 36);

    ctx.textAlign = "right";
    ctx.fillStyle = "#ef4444";
    ctx.font = "18px Segoe UI, Arial";
    ctx.fillText("\u26A0", btn.x + btn.w - 18, btn.y + h / 2 + 6);
    ctx.textAlign = "left";
    ctx.restore();
    return y + h;
  }

  _drawGameOver() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "rgba(6,10,14,0.86)";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ef4444";
    ctx.font = "bold 46px Segoe UI, Arial";
    ctx.fillText("GAME OVER", CANVAS_W / 2, 220);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "16px Segoe UI, Arial";
    ctx.fillText(`You survived ${this.wave} waves and defeated ${this.kills} enemies.`, CANVAS_W / 2, 264);
    ctx.font = "bold 22px Segoe UI, Arial";
    ctx.fillStyle = "#facc15";
    ctx.fillText(`Score: ${this.score}`, CANVAS_W / 2, 300);
    ctx.font = "13px Segoe UI, Arial";
    ctx.fillStyle = "#94a3b8";
    const diffLabel = (DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal).label;
    const hsForDiff = (this.highScores && this.highScores[this.difficulty]) || 0;
    ctx.fillText(`${diffLabel} High Score: ${hsForDiff}`, CANVAS_W / 2, 324);
    if (this.isNewHighScore) {
      ctx.fillStyle = "#facc15";
      ctx.font = "bold 13px Segoe UI, Arial";
      ctx.fillText("\u2605 NEW HIGH SCORE! \u2605", CANVAS_W / 2, 344);
    }

    const btn = this._button("playAgain", CANVAS_W / 2 - 100, 370, 200, 46);
    const hovered = this.mouse.inCanvas && pointInRect(this.mouse.x, this.mouse.y, btn.x, btn.y, btn.w, btn.h);
    ctx.fillStyle = hovered ? "#16a34a" : "#15803d";
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 8);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px Segoe UI, Arial";
    ctx.fillText("Play Again", btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);

    ctx.restore();
  }

  // -------------------------------------------------------------------
  // External integration hooks
  // -------------------------------------------------------------------
  advanceTime(ms) {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) this.step(1 / 60);
    this.render();
  }

  renderGameToText() {
    const payload = {
      note: "origin (0,0) top-left; x right; y down. field spans x:0-" + FIELD_W + " y:" + FIELD_Y0 + "-" + CANVAS_H + ". sidebar x:" + FIELD_W + "-" + CANVAS_W,
      state: this.state,
      paused: this.paused,
      muted: SFX.isMuted(),
      gameSpeed: this.gameSpeed,
      difficulty: this.difficulty,
      mapId: this.mapId,
      selectedMapId: this.selectedMapId,
      selectedDifficulty: this.selectedDifficulty,
      gold: this.gold,
      lives: this.lives,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      waveActive: this.waveActive,
      nextWaveTimer: Number(this.nextWaveTimer.toFixed(2)),
      placingType: this.placingType,
      abilityTargeting: this.abilityTargeting,
      fireballCooldown: Number(this.fireballCooldown.toFixed(2)),
      returningRetreaters: this.returningRetreaters,
      pendingDeflectors: this.pendingDeflectors,
      lastStandActive: this.lastStandActive,
      highScores: Object.assign({}, this.highScores),
      isNewHighScore: !!this.isNewHighScore,
      difficultyXpMult: this.difficultyXpMult,
      progression: {
        level: PROGRESSION.level,
        totalXP: PROGRESSION.totalXP,
        xpIntoLevel: PROGRESSION.xpIntoLevel,
        xpForNext: PROGRESSION.xpForNext,
        availablePoints: PROGRESSION.availablePoints,
        totalSkillPoints: PROGRESSION.totalSkillPoints,
        coreAbility: PROGRESSION.coreAbility,
        purchased: Array.from(PROGRESSION.purchased),
        negotiatorOwned: PROGRESSION.isOwned("negotiator"),
      },
      bestiary: Object.assign({}, BESTIARY.counts),
      selectedTower: this.selectedTower
        ? { id: this.selectedTower.id, type: this.selectedTower.type, level: this.selectedTower.level, x: this.selectedTower.x, y: this.selectedTower.y, targetMode: this.selectedTower.targetMode, stats: this.selectedTower.stats() }
        : null,
      towers: this.towers.map((t) => ({ id: t.id, type: t.type, level: t.level, x: Math.round(t.x), y: Math.round(t.y), range: Math.round(t.stats().range), targetMode: t.targetMode })),
      upcomingWave: this.upcomingWave
        ? Object.entries(
            this.upcomingWave.reduce((acc, e) => {
              acc[e.type] = (acc[e.type] || 0) + 1;
              return acc;
            }, {})
          )
        : [],
      enemies: this.enemies.slice(0, 40).map((e) => ({
        id: e.id,
        type: e.type,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: Math.round(e.hp),
        maxHp: Math.round(e.maxHp),
        progress: Math.round(e.progress),
        speed: Number(e.speed.toFixed(1)),
        auraMult: e.auraMult,
        enraged: e.enraged,
        shielded: e.shielded,
        frozen: e.freezeTimer > 0,
        slowed: e.slowTimer > 0,
        poisoned: e.poisonTimer > 0,
        armorHp: Math.round(e.armorHp),
        armorMax: e.armorMax,
        armorBroken: e.armorBroken,
        retreating: e.retreating,
      })),
      enemyCount: this.enemies.length,
      hoverEnemy: this.hoverEnemy ? { id: this.hoverEnemy.id, type: this.hoverEnemy.type } : null,
      deflectors: this.deflectors.map((d) => ({
        id: d.id,
        x: Math.round(d.x),
        y: Math.round(d.y),
        hp: Math.round(d.hp),
        maxHp: Math.round(d.maxHp),
        progress: Math.round(d.progress),
        engaged: d.engaged,
      })),
      deflectorCount: this.deflectors.length,
      hoverDeflector: this.hoverDeflector ? { id: this.hoverDeflector.id } : null,
      poisonPoolCount: this.poisonPools.length,
      firePatchCount: this.firePatches.length,
      buttons: Object.fromEntries(Object.entries(this.buttons).map(([k, v]) => [k, { x: Math.round(v.x), y: Math.round(v.y), w: v.w, h: v.h }])),
    };
    return JSON.stringify(payload);
  }
}

function drawPolygon(ctx, cx, cy, r, sides, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * TAU;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "";
  let lines = [];
  for (const w of words) {
    const test = line + w + " ";
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w + " ";
    } else {
      line = test;
    }
  }
  lines.push(line);
  lines = lines.slice(0, 2);
  lines.forEach((l, i) => ctx.fillText(l.trim(), x, y + i * lineHeight));
}
