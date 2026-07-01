// ---------------------------------------------------------------------------
// Player progression: permanent XP/levels, a skill tree with core / secondary
// / tertiary nodes, and a per-enemy-type kill bestiary. Everything here is
// persisted to localStorage so progress survives across sessions and runs —
// entirely separate from any single game's in-match state.
// ---------------------------------------------------------------------------

// XP required to go from `level` to `level + 1`.
function xpNeededForLevel(level) {
  return Math.round(70 + level * 42);
}

// XP awarded for killing a given enemy definition.
function xpForKill(def) {
  return Math.max(1, Math.round((def.reward || 1) * 0.9));
}

// ---------------------------------------------------------------------------
// Skill tree data — laid out like a wide branching constellation (in the
// spirit of Entry Point's perk tree): a root at the bottom-center, two core
// paths branching up-left/up-right, and two generic stat "wings" flanking
// the sides. Positions are in the 1280x720 skill-tree screen's own space.
// ---------------------------------------------------------------------------
const SKILL_NODES = [
  { id: "root", name: "Awakening", type: "root", cost: 0, prereq: null, x: 640, y: 640, icon: "\u2726",
    desc: "The start of your journey as a Warden of the Keep." },

  { id: "core_fireball", name: "Fireball", type: "core", core: "fireball", cost: 0, prereq: "root", x: 430, y: 555, icon: "\u{1F525}",
    desc: "Hurl a fireball that damages every enemy caught in its blast. 40s cooldown. Cast with [V] or the topbar icon." },
  { id: "core_vitality", name: "Hardened Vitality", type: "core", core: "vitality", cost: 0, prereq: "root", x: 850, y: 555, icon: "\u2764",
    desc: "Permanently doubles your starting lives, letting you shrug off far more leaks." },

  { id: "fb_wildfire", name: "Wildfire", type: "secondary", requiresCore: "fireball", cost: 1, prereq: "core_fireball", x: 320, y: 460, icon: "\u{1F702}",
    desc: "Fireball impacts leave a burning patch of ground that scorches anyone standing in it for a few seconds.", flag: "leavesFire" },
  { id: "fb_bigblast", name: "Big Blast", type: "secondary", requiresCore: "fireball", cost: 1, prereq: "core_fireball", x: 540, y: 460, icon: "\u{1F4A5}",
    desc: "Increases the fireball's blast radius by 40%.", flag: "bigBlast" },
  { id: "fb_shrapnel", name: "Shrapnel", type: "secondary", requiresCore: "fireball", cost: 2, prereq: "fb_wildfire", x: 260, y: 365, icon: "\u2733",
    desc: "The fireball also flings 6 fragments outward, each dealing damage to whatever they hit.", flag: "shrapnel" },
  { id: "fb_quickcast", name: "Quick Cast", type: "secondary", requiresCore: "fireball", cost: 2, prereq: "fb_bigblast", x: 600, y: 365, icon: "\u23F1",
    desc: "Reduces the fireball's cooldown by 8 seconds.", flag: "quickCast" },

  { id: "vt_regen", name: "Regeneration", type: "secondary", requiresCore: "vitality", cost: 1, prereq: "core_vitality", x: 740, y: 460, icon: "\u267B",
    desc: "Slowly regenerate 1 life every 45 seconds, up to your maximum.", flag: "regen" },
  { id: "vt_fortress", name: "Fortress", type: "secondary", requiresCore: "vitality", cost: 1, prereq: "core_vitality", x: 960, y: 460, icon: "\u{1F6E1}",
    desc: "Every leak costs 1 fewer life (minimum 1).", flag: "fortress" },
  { id: "vt_laststand", name: "Last Stand", type: "secondary", requiresCore: "vitality", cost: 2, prereq: "vt_regen", x: 680, y: 365, icon: "\u2694",
    desc: "Once per run, a hit that would cost your last life instead grants 10s of total invulnerability.", flag: "lastStand" },
  { id: "vt_surge", name: "Vital Surge", type: "secondary", requiresCore: "vitality", cost: 2, prereq: "vt_fortress", x: 1000, y: 365, icon: "\u2764",
    desc: "Killing an enemy has an 8% chance to restore 1 life.", flag: "surge" },

  { id: "eco1", name: "Prospector", type: "tertiary", cost: 1, prereq: "root", x: 210, y: 640, icon: "\u{1FA99}",
    desc: "+10% gold earned from kills.", stat: "goldMult", amount: 0.10 },
  { id: "eco2", name: "Bulk Buy", type: "tertiary", cost: 1, prereq: "eco1", x: 120, y: 565, icon: "\u{1F6D2}",
    desc: "-8% tower purchase cost.", stat: "buyCostMult", amount: -0.08 },
  { id: "eco3", name: "Master Discount", type: "tertiary", cost: 2, prereq: "eco2", x: 80, y: 470, icon: "\u2696",
    desc: "-15% tower upgrade cost.", stat: "upgradeCostMult", amount: -0.15 },
  { id: "eco4", name: "Early Bird", type: "tertiary", cost: 2, prereq: "eco3", x: 55, y: 370, icon: "\u{1F31E}",
    desc: "+75% early wave-start gold bonus.", stat: "earlyBonusMult", amount: 0.75 },

  { id: "cmb1", name: "Sharpshooter", type: "tertiary", cost: 1, prereq: "root", x: 1070, y: 640, icon: "\u{1F3AF}",
    desc: "+8% tower damage, globally.", stat: "damageMult", amount: 0.08 },
  { id: "cmb2", name: "Extended Range", type: "tertiary", cost: 1, prereq: "cmb1", x: 1160, y: 565, icon: "\u{1F52D}",
    desc: "+6% tower range, globally.", stat: "rangeMult", amount: 0.06 },
  { id: "cmb3", name: "Rapid Fire", type: "tertiary", cost: 2, prereq: "cmb2", x: 1200, y: 470, icon: "\u26A1",
    desc: "+10% tower fire rate, globally.", stat: "fireRateMult", amount: 0.10 },
  { id: "cmb4", name: "Iron Will", type: "tertiary", cost: 2, prereq: "cmb3", x: 1225, y: 370, icon: "\u{1F5A4}",
    desc: "+3 starting lives, flat.", stat: "livesFlat", amount: 3 },

  // ---- Ultimate: the tree's true capstone. No single `prereq` — it's
  // gated on owning EVERY secondary node of your core plus BOTH tertiary
  // wings in full (see Progression.requirementsFor), so it's only ever
  // reachable once the rest of the tree is completely filled in. ----
  { id: "negotiator", name: "Negotiator", type: "ultimate", cost: 3, prereq: null, x: 640, y: 190, icon: "\u{1F91D}",
    desc: "Mastery of the Keep's defenses. Retreating enemies can now be caught — click one while it's fleeing to capture it instead of letting it escape or die. Captured enemies return next wave from the far end as loyal Deflectors, fighting for you until they fall." },
];
const SKILL_NODES_BY_ID = {};
for (const n of SKILL_NODES) SKILL_NODES_BY_ID[n.id] = n;

class Progression {
  constructor() {
    this._load();
  }

  _load() {
    this.totalXP = Number(this._get("td_totalXP") || 0);
    this.coreAbility = this._get("td_coreAbility") || null;
    let purchased = [];
    try {
      purchased = JSON.parse(this._get("td_skillNodes") || "[]");
    } catch (e) {
      purchased = [];
    }
    this.purchased = new Set(purchased);
    this._recompute();
  }

  _get(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  _set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      /* ignore storage errors (e.g. private browsing) */
    }
  }

  _recompute() {
    let xp = this.totalXP;
    let level = 1;
    while (xp >= xpNeededForLevel(level)) {
      xp -= xpNeededForLevel(level);
      level++;
    }
    this.level = level;
    this.xpIntoLevel = xp;
    this.xpForNext = xpNeededForLevel(level);
    this.totalSkillPoints = level - 1;
    let spent = 0;
    for (const id of this.purchased) {
      const node = SKILL_NODES_BY_ID[id];
      if (node) spent += node.cost;
    }
    this.spentPoints = spent;
    this.availablePoints = Math.max(0, this.totalSkillPoints - spent);
  }

  // Returns {leveledUp, level} so callers can show a level-up celebration.
  addXP(amount) {
    const before = this.level;
    this.totalXP += amount;
    this._set("td_totalXP", String(this.totalXP));
    this._recompute();
    return { leveledUp: this.level > before, level: this.level };
  }

  isOwned(id) {
    if (id === "root") return true;
    const node = SKILL_NODES_BY_ID[id];
    if (!node) return false;
    if (node.type === "core") return this.coreAbility === node.core;
    return this.purchased.has(id);
  }

  // The full set of node ids an "ultimate" node requires to be owned before
  // it can be purchased — every secondary node for whichever core you
  // picked, plus both tertiary wings in their entirety. Dynamic (reads
  // SKILL_NODES directly) so it stays correct if the tree ever grows.
  requirementsFor(node) {
    if (!node || node.type !== "ultimate") return [];
    if (!this.coreAbility) return SKILL_NODES.filter((n) => n.type === "secondary" || n.type === "tertiary").map((n) => n.id);
    return SKILL_NODES.filter((n) => (n.type === "secondary" && n.requiresCore === this.coreAbility) || n.type === "tertiary").map((n) => n.id);
  }

  canPurchase(id) {
    const node = SKILL_NODES_BY_ID[id];
    if (!node || node.type === "root") return false;
    if (this.isOwned(id)) return false;
    if (node.type === "core") {
      return this.coreAbility === null;
    }
    if (node.type === "ultimate") {
      if (!this.coreAbility) return false;
      if (!this.requirementsFor(node).every((rid) => this.isOwned(rid))) return false;
      return this.availablePoints >= node.cost;
    }
    if (node.requiresCore && this.coreAbility !== node.requiresCore) return false;
    if (node.prereq && !this.isOwned(node.prereq)) return false;
    return this.availablePoints >= node.cost;
  }

  purchase(id) {
    const node = SKILL_NODES_BY_ID[id];
    if (!node) return false;
    if (node.type === "core") {
      if (this.coreAbility !== null) return false;
      this.coreAbility = node.core;
      this._set("td_coreAbility", this.coreAbility);
      return true;
    }
    if (!this.canPurchase(id)) return false;
    this.purchased.add(id);
    this._set("td_skillNodes", JSON.stringify(Array.from(this.purchased)));
    this._recompute();
    return true;
  }

  // Refunds every spent point and clears the core ability choice so the
  // player can rebuild their build from scratch (QoL — no permanent misclicks).
  respec() {
    this.purchased.clear();
    this.coreAbility = null;
    this._set("td_skillNodes", "[]");
    this._set("td_coreAbility", "");
    this._recompute();
  }

  // Wipes ALL progression (XP, level, skills, core choice) — used by the
  // "Reset Progress" danger button.
  hardReset() {
    this.totalXP = 0;
    this.purchased.clear();
    this.coreAbility = null;
    this._set("td_totalXP", "0");
    this._set("td_skillNodes", "[]");
    this._set("td_coreAbility", "");
    this._recompute();
  }

  statMult(stat) {
    let total = 0;
    for (const node of SKILL_NODES) {
      if (node.type === "tertiary" && node.stat === stat && this.isOwned(node.id)) total += node.amount;
    }
    return total;
  }

  fireballFlags() {
    return {
      leavesFire: this.coreAbility === "fireball" && this.isOwned("fb_wildfire"),
      bigBlast: this.coreAbility === "fireball" && this.isOwned("fb_bigblast"),
      shrapnel: this.coreAbility === "fireball" && this.isOwned("fb_shrapnel"),
      quickCast: this.coreAbility === "fireball" && this.isOwned("fb_quickcast"),
    };
  }

  vitalityFlags() {
    return {
      regen: this.coreAbility === "vitality" && this.isOwned("vt_regen"),
      fortress: this.coreAbility === "vitality" && this.isOwned("vt_fortress"),
      lastStand: this.coreAbility === "vitality" && this.isOwned("vt_laststand"),
      surge: this.coreAbility === "vitality" && this.isOwned("vt_surge"),
    };
  }
}

const PROGRESSION = new Progression();

// ---------------------------------------------------------------------------
// Bestiary: a permanent, cross-session record of every enemy type the player
// has ever killed and how many times.
// ---------------------------------------------------------------------------
class Bestiary {
  constructor() {
    this._load();
  }
  _load() {
    let data = {};
    try {
      data = JSON.parse(localStorage.getItem("td_bestiary") || "{}");
    } catch (e) {
      data = {};
    }
    this.counts = data;
  }
  recordKill(typeKey) {
    this.counts[typeKey] = (this.counts[typeKey] || 0) + 1;
    try {
      localStorage.setItem("td_bestiary", JSON.stringify(this.counts));
    } catch (e) {
      /* ignore storage errors */
    }
  }
  getCount(typeKey) {
    return this.counts[typeKey] || 0;
  }

  // Wipes every recorded kill — used by the Settings screen's "Reset Enemy
  // Index" danger button.
  hardReset() {
    this.counts = {};
    try {
      localStorage.setItem("td_bestiary", "{}");
    } catch (e) {
      /* ignore storage errors */
    }
  }
}

const BESTIARY = new Bestiary();
