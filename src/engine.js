// Moteur de simulation Étape 2 :
// - Déplacements en tout temps & postures (Attaque / Défense / Repli)
// - 2 Rôles (Commandant / Intendant) avec Switch automatique entre les 3 manches
// - Économie, formation d'unités, améliorations de forge, fusions
// - Soutiens en direct sur le champ de bataille (Volée de flèches, Souffle de Dragon, Cor de ralliement)
// - Pings tactiques & Sauvegarde / Chargement localStorage
window.GameEngine = (function () {
  const { TYPES, UNIT_PASSIVES, getPassiveById, FUSION_RECIPES, UPGRADES, SUPPORTS, STANCES, getFormationOffsets } = window.UnitDefs;
  const SAVE_KEY = 'valdoria_coop_save_v2';

  const ROUNDS = [
    {
      num: 1,
      title: 'Manche 1 : Tenir les Ponts d\'Osgil',
      objective: 'Repoussez l\'avant-garde orque qui tente de franchir la rivière.',
      rewardGold: 100,
      goldCap: 450,
    },
    {
      num: 2,
      title: 'Manche 2 : L\'Assaut du Troll',
      objective: 'Résistez au Troll de Siège et aux archers orques sur les deux ponts.',
      rewardGold: 140,
      goldCap: 650,
    },
    {
      num: 3,
      title: 'Manche 3 : Briser la Horde',
      objective: 'Anéantissez la vague finale ennemie pour sécuriser la vallée !',
      rewardGold: 0,
      goldCap: 850,
    },
  ];

  let nextRegimentId = 1;
  let nextSoldierId = 1;
  let nextBacklaneId = 1;

  // Emplacement du Portail sur la carte Front (place du village allié)
  const FRONT_PORTAL = { x: 11 * 16, y: 21 * 16 };

  const state = {
    regiments: [],
    projectiles: [],
    fireZones: [],
    effects: [],
    activeStrikes: [], // volées de flèches, passages de dragon
    pings: [], // pings tactiques partagés entre Commandant et Intendant
    paused: false,
    time: 0,

    // Progression par manches & Switch des rôles
    round: 1,
    maxRounds: 3,
    phase: 'playing', // 'playing' | 'round_transition' | 'victory' | 'defeat'
    commanderPlayer: 1, // 1 = Joueur 1, 2 = Joueur 2
    stewardPlayer: 2,
    activeViewRole: 'commander', // Pour tester les 2 rôles en solo avant le multi Étape 3

    // Économie & Logistique (Intendant — Domaine Backlane + Cap d'Or par manche)
    gold: 180,
    roundGoldEarned: 0,
    roundGoldCap: 450,
    supply: 60,
    maxSupply: 100,
    upgrades: {
      economy: 0,
      weapons: 0,
      armor: 0,
    },
    unlockedPassives: {},
    researchingPassives: [], // [{ passiveId, remaining, duration }]
    trainingQueue: [], // conservé pour compatibilité
    backlaneBuildings: [], // [{ id, typeId, tx, ty, progress, interval }]
    backlaneUnits: [], // [{ id, typeId, x, y, walkPhase }]
    backlaneEffects: [], // flashs de portail côté Backlane
    rallyPoint: { x: 24 * 16, y: 21 * 16 },
    supportCooldowns: {
      arrow_volley: 0,
      dragon_breath: 0,
      rally_horn: 0,
    },

    // UI
    bannerText: '',
    bannerTimer: 0,
    outcome: null,
  };

  function showBanner(text, duration = 3.2) {
    state.bannerText = text;
    state.bannerTimer = duration;
  }

  function getGoldIncomePerSec() {
    let mineIncome = 0;
    const BDEFS = window.Backlane ? window.Backlane.BUILDING_DEFS : {};
    for (const b of state.backlaneBuildings) {
      const def = BDEFS[b.typeId];
      if (def && def.goldPerSec) mineIncome += def.goldPerSec;
    }
    return Math.round((3 + mineIncome + state.upgrades.economy * 3.5) * 10) / 10;
  }

  function addGoldWithCap(amount) {
    if (amount <= 0) return 0;
    const remaining = Math.max(0, state.roundGoldCap - state.roundGoldEarned);
    const actual = Math.min(amount, remaining);
    state.gold += actual;
    state.roundGoldEarned += actual;
    return actual;
  }

  function placeBacklaneBuilding(typeId, tx, ty) {
    if (!window.Backlane) return false;
    const def = window.Backlane.BUILDING_DEFS[typeId];
    if (!def) return false;
    if (state.gold < def.cost) return false;
    if (!window.Backlane.canPlaceBuilding(typeId, tx, ty, state.backlaneBuildings)) return false;

    state.gold -= def.cost;
    state.backlaneBuildings.push({
      id: nextBacklaneId++,
      typeId,
      tx,
      ty,
      progress: 0,
      interval: def.interval || 0,
    });
    if (window.SoundFX) window.SoundFX.playResearchStart();
    showBanner(`🏗️ ${def.name} construit dans le Domaine !`, 2.2);
    return true;
  }

  function getSupplyIncomePerSec() {
    return 3.5;
  }

  function getUpgradeCost(upgId) {
    const def = UPGRADES[upgId];
    const lvl = state.upgrades[upgId] || 0;
    if (lvl >= def.maxLevel) return null;
    return def.baseCost + lvl * def.costStep;
  }

  function getUnitPassiveMods(typeId) {
    const mods = {
      hpMult: 1,
      damageMult: 1,
      armorBonus: 0,
      speedMult: 1,
      rangeMult: 1,
      cooldownMult: 1,
      splashMult: 1,
      visionBonus: 0,
      regenPerSec: 0,
      fireMult: 1,
    };
    const list = UNIT_PASSIVES[typeId];
    if (!list) return mods;
    for (const p of list) {
      if (!state.unlockedPassives[p.id]) continue;
      const e = p.effects || {};
      if (e.hpMult) mods.hpMult *= e.hpMult;
      if (e.damageMult) mods.damageMult *= e.damageMult;
      if (e.armorBonus) mods.armorBonus += e.armorBonus;
      if (e.speedMult) mods.speedMult *= e.speedMult;
      if (e.rangeMult) mods.rangeMult *= e.rangeMult;
      if (e.cooldownMult) mods.cooldownMult *= e.cooldownMult;
      if (e.splashMult) mods.splashMult *= e.splashMult;
      if (e.visionBonus) mods.visionBonus += e.visionBonus;
      if (e.regenPerSec) mods.regenPerSec += e.regenPerSec;
      if (e.fireMult) mods.fireMult *= e.fireMult;
    }
    return mods;
  }

  function startPassiveResearch(passiveId) {
    const p = getPassiveById(passiveId);
    if (!p) return false;
    if (state.unlockedPassives[passiveId]) return false;
    if (state.researchingPassives.some((r) => r.passiveId === passiveId)) return false;
    if (state.gold < p.cost) return false;

    state.gold -= p.cost;
    state.researchingPassives.push({
      passiveId,
      remaining: p.researchTime,
      duration: p.researchTime,
    });
    if (window.SoundFX) window.SoundFX.playResearchStart();
    showBanner(`🔬 Recherche lancée : ${p.name} (${p.researchTime}s)`, 2.4);
    return true;
  }

  function createRegiment(typeId, x, y, stance = 'defend') {
    const def = TYPES[typeId];
    const id = nextRegimentId++;
    const offsets = getFormationOffsets(def.count, STANCES[stance].formationSpacing);
    const pMods = def.team === 'ally' ? getUnitPassiveMods(typeId) : { hpMult: 1 };
    const unitMaxHp = Math.round(def.hp * pMods.hpMult);
    const soldiers = [];

    for (let i = 0; i < def.count; i++) {
      soldiers.push({
        id: nextSoldierId++,
        regimentId: id,
        x: x + offsets[i].dx,
        y: y + offsets[i].dy,
        hp: unitMaxHp,
        maxHp: unitMaxHp,
        alive: true,
        cooldown: Math.random() * 0.4,
        facing: def.team === 'ally' ? 1 : -1,
        walkPhase: Math.random() * 6,
        hitFlash: 0,
      });
    }

    const reg = {
      id,
      typeId,
      def,
      team: def.team,
      x,
      y,
      stance,
      selected: false,
      path: [],
      targetRegimentId: null,
      rallyBuffTimer: 0,
      soldiers,
      alive: true,
    };

    state.regiments.push(reg);
    return reg;
  }

  function resetBattle() {
    nextRegimentId = 1;
    nextSoldierId = 1;
    state.regiments = [];
    state.projectiles = [];
    state.fireZones = [];
    state.effects = [];
    state.activeStrikes = [];
    state.pings = [];
    state.paused = false;
    state.time = 0;
    state.round = 1;
    state.phase = 'playing';
    state.commanderPlayer = 1;
    state.stewardPlayer = 2;
    state.activeViewRole = 'commander';
    state.gold = 180;
    state.roundGoldEarned = 0;
    state.roundGoldCap = ROUNDS[0].goldCap;
    state.supply = 65;
    state.upgrades = { economy: 0, weapons: 0, armor: 0 };
    state.unlockedPassives = {};
    state.researchingPassives = [];
    state.trainingQueue = [];
    state.backlaneBuildings = [
      { id: nextBacklaneId++, typeId: 'mine', tx: 6, ty: 7, progress: 0, interval: 0 },
    ];
    state.backlaneUnits = [];
    state.backlaneEffects = [];
    state.supportCooldowns = { arrow_volley: 0, dragon_breath: 0, rally_horn: 0 };
    state.outcome = null;

    const T = window.GameMap.TILE;
    state.rallyPoint = { x: 24 * T, y: 21 * T };

    // Garnison alliée de départ (Vallée Ouest — 72x44)
    createRegiment('infantry', 24 * T, 20.5 * T, 'defend');
    createRegiment('infantry', 24 * T, 33 * T, 'defend');
    createRegiment('archer', 25 * T, 8 * T, 'defend'); // Déjà en hauteur sur la colline Nord-Ouest !
    createRegiment('knight', 18 * T, 21.5 * T, 'attack'); // Éclaireurs prêts à explorer !
    createRegiment('mage', 16 * T, 19.5 * T, 'defend');

    window.GameMap.resetFog();
    spawnRoundEnemies(1);
    window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes);
    showBanner('Manche 1 / 3 — Explorez la vallée et tenez les ponts d\'Osgil !', 4.0);
  }

  function spawnRoundEnemies(roundNum) {
    const T = window.GameMap.TILE;
    state.round = roundNum;

    if (roundNum === 1) {
      const r1 = createRegiment('orc_infantry', 52 * T, 21 * T, 'attack');
      const r2 = createRegiment('orc_archer', 46 * T, 18 * T, 'defend'); // En embuscade sur la colline centrale Est !
      const r3 = createRegiment('orc_infantry', 50 * T, 11.5 * T, 'attack');
      const r4 = createRegiment('orc_infantry', 52 * T, 33.5 * T, 'attack');
      issueMoveOrder(r1, 29 * T, 21 * T, true);
      issueMoveOrder(r3, 28 * T, 11.5 * T, true);
      issueMoveOrder(r4, 29 * T, 33.5 * T, true);
    } else if (roundNum === 2) {
      const r1 = createRegiment('orc_infantry', 57 * T, 20.5 * T, 'attack');
      const r2 = createRegiment('orc_archer', 46 * T, 18 * T, 'defend');
      const r3 = createRegiment('troll', 55 * T, 21.5 * T, 'attack');
      const r4 = createRegiment('orc_infantry', 56 * T, 11.5 * T, 'attack');
      const r5 = createRegiment('orc_archer', 48 * T, 33 * T, 'defend');
      const r6 = createRegiment('orc_infantry', 56 * T, 33.5 * T, 'attack');
      issueMoveOrder(r1, 24 * T, 21 * T, true);
      issueMoveOrder(r3, 25 * T, 21.5 * T, true);
      issueMoveOrder(r4, 25 * T, 11.5 * T, true);
      issueMoveOrder(r6, 25 * T, 33.5 * T, true);
    } else if (roundNum === 3) {
      const r1 = createRegiment('orc_infantry', 58 * T, 11.5 * T, 'attack');
      const r2 = createRegiment('troll', 57 * T, 12 * T, 'attack');
      const r3 = createRegiment('orc_infantry', 59 * T, 20.5 * T, 'attack');
      const r4 = createRegiment('troll', 58 * T, 21.5 * T, 'attack');
      const r5 = createRegiment('orc_archer', 46 * T, 18 * T, 'defend');
      const r6 = createRegiment('orc_infantry', 58 * T, 33.5 * T, 'attack');
      const r7 = createRegiment('troll', 56 * T, 33.5 * T, 'attack');
      issueMoveOrder(r1, 24 * T, 11.5 * T, true);
      issueMoveOrder(r2, 24 * T, 12 * T, true);
      issueMoveOrder(r3, 22 * T, 21 * T, true);
      issueMoveOrder(r4, 23 * T, 21.5 * T, true);
      issueMoveOrder(r6, 24 * T, 33.5 * T, true);
      issueMoveOrder(r7, 25 * T, 33.5 * T, true);
    }
  }

  // Déclenche la fin de manche et prépare le Switch des rôles
  function enterRoundTransition() {
    const roundDef = ROUNDS[state.round - 1];
    state.gold += roundDef.rewardGold;

    // Soin léger des survivants entre les manches (30% PV)
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally') continue;
      for (const s of reg.soldiers) {
        if (s.alive) {
          s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.3);
        }
      }
    }

    // Inversion des rôles (LE SWITCH !)
    const prevCmd = state.commanderPlayer;
    state.commanderPlayer = state.stewardPlayer;
    state.stewardPlayer = prevCmd;

    state.round += 1;
    // Nouveau plafond d'Or pour la nouvelle manche !
    state.roundGoldEarned = 0;
    state.roundGoldCap = (ROUNDS[state.round - 1] && ROUNDS[state.round - 1].goldCap) || 850;
    state.phase = 'round_transition';
    saveGame(true); // Sauvegarde automatique entre chaque manche
  }

  function startNextRoundAfterSwitch() {
    if (state.phase !== 'round_transition') return;
    state.phase = 'playing';
    spawnRoundEnemies(state.round);
    showBanner(
      `Manche ${state.round} / ${state.maxRounds} — SWITCH ! J${state.commanderPlayer} Commandant • J${state.stewardPlayer} Intendant`,
      4.5
    );
  }

  // --- ACTIONS COMMANDANT ---
  function issueMoveOrder(reg, wx, wy, silent = false) {
    if (!reg || !reg.alive) return;
    reg.targetRegimentId = null;
    reg.path = window.GameMap.findPath(reg.x, reg.y, wx, wy);
    if (!silent && reg.team === 'ally') {
      state.effects.push({
        type: 'move_marker',
        x: wx,
        y: wy,
        color: reg.stance === 'retreat' ? '#4ade80' : reg.stance === 'defend' ? '#60a5fa' : '#f87171',
        timer: 0.65,
        maxTimer: 0.65,
      });
    }
  }

  function issueTargetOrder(reg, targetReg) {
    if (!reg || !reg.alive || !targetReg || !targetReg.alive) return;
    if (reg.stance === 'retreat') reg.stance = 'attack';
    reg.targetRegimentId = targetReg.id;
    reg.path = window.GameMap.findPath(reg.x, reg.y, targetReg.x, targetReg.y);
    state.effects.push({
      type: 'move_marker',
      x: targetReg.x,
      y: targetReg.y,
      color: '#ff5b5b',
      timer: 0.65,
      maxTimer: 0.65,
    });
  }

  function setStance(reg, stanceId) {
    if (!reg || !reg.alive || !STANCES[stanceId]) return;
    reg.stance = stanceId;
    if (stanceId === 'retreat' || stanceId === 'defend') {
      reg.targetRegimentId = null;
    }
  }

  function addPing(wx, wy, label) {
    state.pings.push({
      x: wx,
      y: wy,
      label: label || (state.activeViewRole === 'commander' ? 'Besoin de soutien !' : 'Renfort / Frappe ici !'),
      color: state.activeViewRole === 'commander' ? '#60a5fa' : '#f2c14e',
      timer: 4.5,
      maxTimer: 4.5,
    });
  }

  // --- ACTIONS INTENDANT (Économie, Formation, Forge, Fusions, Soutiens directs) ---
  function queueUnit(typeId) {
    const def = TYPES[typeId];
    if (!def || !def.cost) return false;
    if (state.gold < def.cost || state.trainingQueue.length >= 4) return false;
    state.gold -= def.cost;
    state.trainingQueue.push({
      typeId,
      remaining: def.trainTime,
      duration: def.trainTime,
    });
    return true;
  }

  function setRallyPoint(wx, wy) {
    if (!window.GameMap.isWalkableWorld(wx, wy)) return false;
    state.rallyPoint = { x: wx, y: wy };
    state.effects.push({
      type: 'move_marker',
      x: wx,
      y: wy,
      color: '#f2c14e',
      timer: 0.75,
      maxTimer: 0.75,
    });
    return true;
  }

  function buyUpgrade(upgId) {
    const cost = getUpgradeCost(upgId);
    if (cost === null || state.gold < cost) return false;
    state.gold -= cost;
    state.upgrades[upgId] += 1;
    const def = UPGRADES[upgId];
    showBanner(`${def.icon} ${def.name} niveau ${state.upgrades[upgId]} !`, 2.4);
    return true;
  }

  function findFusionPair(recipe) {
    const allies = state.regiments.filter((r) => r.alive && r.team === 'ally');
    const selected = allies.filter((r) => r.selected);

    const pick = (typeId, excludeId) =>
      selected.find((r) => r.typeId === typeId && r.id !== excludeId) ||
      allies.find((r) => r.typeId === typeId && r.id !== excludeId);

    const first = pick(recipe.ingredients[0], -1);
    if (!first) return null;
    const second = pick(recipe.ingredients[1], first.id);
    if (!second) return null;
    return [first, second];
  }

  function performFusion(recipeId) {
    const recipe = FUSION_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    if (state.gold < (recipe.goldCost || 0)) return false;
    const pair = findFusionPair(recipe);
    if (!pair) return false;

    state.gold -= recipe.goldCost || 0;
    const [a, b] = pair;
    const fx = a.x;
    const fy = a.y;

    a.alive = false;
    b.alive = false;
    a.selected = false;
    b.selected = false;
    a.soldiers.forEach((s) => (s.alive = false));
    b.soldiers.forEach((s) => (s.alive = false));

    const fused = createRegiment(recipe.result, fx, fy, 'attack');
    fused.selected = state.activeViewRole === 'commander';

    state.effects.push({
      type: 'fusion_burst',
      x: fx,
      y: fy,
      timer: 0.9,
      maxTimer: 0.9,
    });
    showBanner(`✨ Fusion réussie : ${fused.def.name} !`, 2.8);
    return true;
  }

  function canUseSupport(supportId) {
    const def = SUPPORTS[supportId];
    if (!def) return false;
    return state.supply >= def.supplyCost && (state.supportCooldowns[supportId] || 0) <= 0;
  }

  function triggerSupport(supportId, wx, wy) {
    const def = SUPPORTS[supportId];
    if (!def || !canUseSupport(supportId)) return false;

    state.supply -= def.supplyCost;
    state.supportCooldowns[supportId] = def.cooldown;

    if (window.SoundFX) window.SoundFX.playSupport(supportId);

    if (supportId === 'arrow_volley') {
      state.activeStrikes.push({
        type: 'arrow_volley',
        x: wx,
        y: wy,
        radius: def.radius,
        timer: 2.0,
        duration: 2.0,
        spawnAcc: 0,
      });
      showBanner('🏹 Volée de flèches déclenchée par l\'Intendant !', 2.4);
    } else if (supportId === 'dragon_breath') {
      state.activeStrikes.push({
        type: 'dragon_breath',
        targetX: wx,
        targetY: wy,
        startX: wx - 160,
        endX: wx + 160,
        x: wx - 160,
        y: wy,
        radius: def.radius,
        timer: 2.4,
        duration: 2.4,
        fireTick: 0,
      });
      showBanner('🐉 SOUFFLE DE DRAGON sur le champ de bataille !', 3.0);
    } else if (supportId === 'rally_horn') {
      state.effects.push({
        type: 'rally_wave',
        x: wx,
        y: wy,
        radius: def.radius,
        timer: 1.0,
        maxTimer: 1.0,
      });
      const r2 = def.radius * def.radius;
      let buffed = 0;
      for (const reg of state.regiments) {
        if (!reg.alive || reg.team !== 'ally') continue;
        const d2 = (reg.x - wx) ** 2 + (reg.y - wy) ** 2;
        if (d2 <= r2 + 400) {
          reg.rallyBuffTimer = 7.0;
          buffed++;
          for (const s of reg.soldiers) {
            if (s.alive) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.35);
          }
        }
      }
      showBanner(`🎺 Cor de Ralliement ! (${buffed} régiment${buffed > 1 ? 's' : ''} soigné${buffed > 1 ? 's' : ''} et boosté${buffed > 1 ? 's' : ''})`, 2.6);
    }

    return true;
  }

  // --- UTILITAIRES COMBAT ---
  function getRegimentStats(reg) {
    let aliveCount = 0;
    let totalHp = 0;
    let maxHp = 0;
    for (const s of reg.soldiers) {
      maxHp += s.maxHp || reg.def.hp;
      if (s.alive) {
        aliveCount++;
        totalHp += s.hp;
      }
    }
    return { aliveCount, maxCount: reg.soldiers.length, totalHp, maxHp: Math.max(1, maxHp) };
  }

  function findNearestEnemySoldier(x, y, myTeam, maxDist) {
    let best = null;
    let bestD2 = maxDist * maxDist;
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team === myTeam) continue;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        const dx = s.x - x;
        const dy = s.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { soldier: s, regiment: reg, dist: Math.sqrt(d2) };
        }
      }
    }
    return best;
  }

  function applyDamage(targetSoldier, targetReg, rawDamage) {
    if (!targetSoldier.alive) return;
    const stance = STANCES[targetReg.stance];
    const forgeArmor = targetReg.team === 'ally' ? state.upgrades.armor * 0.08 : 0;
    const passiveArmor = targetReg.team === 'ally' ? getUnitPassiveMods(targetReg.typeId).armorBonus : 0;
    const totalArmor = Math.min(0.82, targetReg.def.armor + stance.armorBonus + forgeArmor + passiveArmor);
    const dmg = Math.max(1, rawDamage * (1 - totalArmor));
    targetSoldier.hp -= dmg;
    targetSoldier.hitFlash = 0.14;
    if (targetSoldier.hp <= 0) {
      targetSoldier.hp = 0;
      targetSoldier.alive = false;
      state.effects.push({
        type: 'death_poof',
        x: targetSoldier.x,
        y: targetSoldier.y,
        color: targetReg.team === 'ally' ? '#93c5fd' : '#fca5a5',
        timer: 0.45,
        maxTimer: 0.45,
      });
    }
  }

  function applySplashDamage(cx, cy, radius, rawDamage, attackerTeam, color) {
    state.effects.push({
      type: 'splash',
      x: cx,
      y: cy,
      radius,
      color,
      timer: 0.35,
      maxTimer: 0.35,
    });
    const r2 = radius * radius;
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team === attackerTeam) continue;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        const dx = s.x - cx;
        const dy = s.y - cy;
        if (dx * dx + dy * dy <= r2) {
          applyDamage(s, reg, rawDamage);
        }
      }
    }
  }

  // --- SAUVEGARDE / CHARGEMENT ---
  function saveGame(silent = false) {
    try {
      const payload = {
        version: 2,
        savedAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        round: state.round,
        phase: state.phase,
        commanderPlayer: state.commanderPlayer,
        stewardPlayer: state.stewardPlayer,
        gold: state.gold,
        roundGoldEarned: state.roundGoldEarned,
        roundGoldCap: state.roundGoldCap,
        supply: state.supply,
        upgrades: { ...state.upgrades },
        unlockedPassives: { ...state.unlockedPassives },
        researchingPassives: state.researchingPassives.map((r) => ({ ...r })),
        backlaneBuildings: state.backlaneBuildings.map((b) => ({ ...b })),
        backlaneUnits: state.backlaneUnits.map((u) => ({ ...u })),
        rallyPoint: { ...state.rallyPoint },
        trainingQueue: state.trainingQueue.map((q) => ({ ...q })),
        supportCooldowns: { ...state.supportCooldowns },
        regiments: state.regiments
          .filter((r) => r.alive)
          .map((r) => ({
            typeId: r.typeId,
            x: r.x,
            y: r.y,
            stance: r.stance,
            rallyBuffTimer: r.rallyBuffTimer || 0,
            path: r.path.map((p) => ({ x: p.x, y: p.y })),
            soldiers: r.soldiers.map((s) => ({
              x: s.x,
              y: s.y,
              hp: s.hp,
              alive: s.alive,
              facing: s.facing,
            })),
          })),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (!silent) showBanner(`💾 Partie sauvegardée (${payload.savedAt})`, 2.2);
      return true;
    } catch (err) {
      if (!silent) showBanner('Impossible de sauvegarder dans ce navigateur.', 2.5);
      return false;
    }
  }

  function hasSave() {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);

      nextRegimentId = 1;
      nextSoldierId = 1;
      state.regiments = [];
      state.projectiles = [];
      state.fireZones = [];
      state.effects = [];
      state.activeStrikes = [];
      state.pings = [];
      state.paused = false;
      state.outcome = null;

      state.round = data.round || 1;
      state.phase = data.phase || 'playing';
      state.commanderPlayer = data.commanderPlayer || 1;
      state.stewardPlayer = data.stewardPlayer || 2;
      state.gold = data.gold ?? 180;
      state.roundGoldEarned = data.roundGoldEarned ?? 0;
      state.roundGoldCap = data.roundGoldCap ?? ((ROUNDS[state.round - 1] && ROUNDS[state.round - 1].goldCap) || 450);
      state.supply = data.supply ?? 50;
      state.upgrades = { economy: 0, weapons: 0, armor: 0, ...(data.upgrades || {}) };
      state.unlockedPassives = { ...(data.unlockedPassives || {}) };
      state.researchingPassives = data.researchingPassives || [];
      state.backlaneBuildings = data.backlaneBuildings || [];
      state.backlaneUnits = data.backlaneUnits || [];
      state.backlaneEffects = [];
      state.rallyPoint = data.rallyPoint || { x: 24 * 16, y: 21 * 16 };
      state.trainingQueue = data.trainingQueue || [];
      state.supportCooldowns = { arrow_volley: 0, dragon_breath: 0, rally_horn: 0, ...(data.supportCooldowns || {}) };

      for (const rData of data.regiments || []) {
        const reg = createRegiment(rData.typeId, rData.x, rData.y, rData.stance || 'defend');
        reg.rallyBuffTimer = rData.rallyBuffTimer || 0;
        reg.path = rData.path || [];
        if (rData.soldiers && rData.soldiers.length === reg.soldiers.length) {
          for (let i = 0; i < reg.soldiers.length; i++) {
            reg.soldiers[i].x = rData.soldiers[i].x;
            reg.soldiers[i].y = rData.soldiers[i].y;
            reg.soldiers[i].hp = rData.soldiers[i].hp;
            reg.soldiers[i].alive = rData.soldiers[i].alive;
            reg.soldiers[i].facing = rData.soldiers[i].facing;
          }
        }
      }

      showBanner(`📂 Partie chargée (Manche ${state.round}, sauvegarde de ${data.savedAt || '?'})`, 2.8);
      return true;
    } catch {
      return false;
    }
  }

  // --- BOUCLE DE SIMULATION ---
  function update(dt) {
    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    }
    if (state.paused || state.phase !== 'playing') return;

    state.time += dt;

    // 1. Économie (avec Cap d'Or par manche !) & Cooldowns (Intendant)
    addGoldWithCap(getGoldIncomePerSec() * dt);
    state.supply = Math.min(state.maxSupply, state.supply + getSupplyIncomePerSec() * dt);
    for (const k of Object.keys(state.supportCooldowns)) {
      if (state.supportCooldowns[k] > 0) {
        state.supportCooldowns[k] = Math.max(0, state.supportCooldowns[k] - dt);
      }
    }

    // 1b. Avancement des recherches passives par unité
    for (let i = state.researchingPassives.length - 1; i >= 0; i--) {
      const r = state.researchingPassives[i];
      r.remaining -= dt;
      if (r.remaining <= 0) {
        state.researchingPassives.splice(i, 1);
        state.unlockedPassives[r.passiveId] = true;
        const pDef = getPassiveById(r.passiveId);
        if (pDef) {
          // Si le passif augmente les PV max, applique immédiatement aux soldats existants
          if (pDef.effects && pDef.effects.hpMult) {
            for (const reg of state.regiments) {
              if (!reg.alive || reg.team !== 'ally' || reg.typeId !== pDef.unitType) continue;
              const mult = pDef.effects.hpMult;
              for (const s of reg.soldiers) {
                const oldMax = s.maxHp;
                s.maxHp = Math.round(oldMax * mult);
                if (s.alive) s.hp += s.maxHp - oldMax;
              }
            }
          }
          if (window.SoundFX) window.SoundFX.playResearchDone();
          showBanner(`✅ Passif débloqué : ${pDef.icon} ${pDef.name} !`, 3.0);
        }
      }
    }

    // 2. Bâtiments Backlane -> Génération d'unités -> Marche vers le Portail -> Téléportation sur le Front !
    if (window.Backlane) {
      const BDEFS = window.Backlane.BUILDING_DEFS;
      const BT = window.Backlane.TILE;
      const portal = window.Backlane.PORTAL_WORLD;

      for (const b of state.backlaneBuildings) {
        const def = BDEFS[b.typeId];
        if (!def || !def.produces || !def.interval) continue;
        b.progress += dt;
        if (b.progress >= def.interval) {
          b.progress = 0;
          state.backlaneUnits.push({
            id: nextBacklaneId++,
            typeId: def.produces,
            x: (b.tx + 1) * BT,
            y: (b.ty + 2.2) * BT,
            walkPhase: 0,
          });
        }
      }

      for (let i = state.backlaneUnits.length - 1; i >= 0; i--) {
        const u = state.backlaneUnits[i];
        const dx = portal.x - u.x;
        const dy = portal.y - u.y;
        const dist = Math.hypot(dx, dy);
        const speed = 28;
        if (dist <= 10) {
          // Téléportation par le Portail : l'unité arrive sur le Front !
          state.backlaneUnits.splice(i, 1);
          state.backlaneEffects.push({ type: 'portal_flash', x: portal.x, y: portal.y, timer: 0.6, maxTimer: 0.6 });
          state.effects.push({ type: 'fusion_burst', x: FRONT_PORTAL.x, y: FRONT_PORTAL.y, timer: 0.65, maxTimer: 0.65 });
          const reg = createRegiment(u.typeId, FRONT_PORTAL.x + 14, FRONT_PORTAL.y, 'attack');
          issueMoveOrder(reg, state.rallyPoint.x, state.rallyPoint.y, true);
          showBanner(`🌀 Portail : ${reg.def.name} arrivé(s) sur le Front !`, 2.2);
        } else {
          u.x += (dx / dist) * speed * dt;
          u.y += (dy / dist) * speed * dt;
          u.walkPhase += dt * 9;
        }
      }

      for (let i = state.backlaneEffects.length - 1; i >= 0; i--) {
        state.backlaneEffects[i].timer -= dt;
        if (state.backlaneEffects[i].timer <= 0) state.backlaneEffects.splice(i, 1);
      }
    }

    // File de formation directe (si utilisée)
    if (state.trainingQueue.length > 0) {
      const current = state.trainingQueue[0];
      current.remaining -= dt;
      if (current.remaining <= 0) {
        state.trainingQueue.shift();
        const T = window.GameMap.TILE;
        const spawnX = 11 * T;
        const spawnY = 21 * T;
        const reg = createRegiment(current.typeId, spawnX, spawnY, 'attack');
        issueMoveOrder(reg, state.rallyPoint.x, state.rallyPoint.y, true);
        showBanner(`⚔️ Renfort prêt : ${reg.def.name} en route vers le front !`, 2.2);
      }
    }

    // 3. Soutiens actifs sur le champ de bataille (Volée de flèches & Souffle de Dragon)
    for (let i = state.activeStrikes.length - 1; i >= 0; i--) {
      const st = state.activeStrikes[i];
      st.timer -= dt;

      if (st.type === 'arrow_volley') {
        st.spawnAcc += dt;
        while (st.spawnAcc >= 0.065) {
          st.spawnAcc -= 0.065;
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.sqrt(Math.random()) * st.radius;
          const tx = st.x + Math.cos(angle) * dist;
          const ty = st.y + Math.sin(angle) * dist;
          state.projectiles.push({
            type: 'arrow',
            x: tx - 28,
            y: ty - 70,
            startX: tx - 28,
            startY: ty - 70,
            targetX: tx,
            targetY: ty,
            targetSoldier: null,
            targetReg: null,
            team: 'ally',
            damage: 16 + state.upgrades.weapons * 3,
            splash: 12,
            leavesFire: false,
            progress: 0,
            duration: 0.35,
          });
        }
      } else if (st.type === 'dragon_breath') {
        const progress = 1 - Math.max(0, st.timer) / st.duration;
        st.x = st.startX + (st.endX - st.startX) * progress;
        st.fireTick -= dt;
        // Crache le feu quand le dragon survole la zone ciblée
        if (Math.abs(st.x - st.targetX) < st.radius + 25 && st.fireTick <= 0) {
          st.fireTick = 0.22;
          const fx = st.x + 14;
          const fy = st.targetY + (Math.random() - 0.5) * 26;
          applySplashDamage(fx, fy, 28, 32 + state.upgrades.weapons * 6, 'ally', '#ff6b1a');
          state.fireZones.push({
            x: fx,
            y: fy,
            radius: 20,
            team: 'ally',
            dps: 14,
            timer: 4.8,
            tick: 0,
          });
        }
      }

      if (st.timer <= 0) {
        state.activeStrikes.splice(i, 1);
      }
    }

    // 4. Régiments & soldats
    for (const reg of state.regiments) {
      if (!reg.alive) continue;

      if (reg.rallyBuffTimer > 0) {
        reg.rallyBuffTimer = Math.max(0, reg.rallyBuffTimer - dt);
      }

      const living = reg.soldiers.filter((s) => s.alive);
      if (living.length === 0) {
        reg.alive = false;
        reg.selected = false;
        if (reg.team === 'enemy' && reg.def.bounty) {
          addGoldWithCap(reg.def.bounty);
        }
        continue;
      }

      const stance = STANCES[reg.stance];
      const pMods = reg.team === 'ally' ? getUnitPassiveMods(reg.typeId) : {
        damageMult: 1, speedMult: 1, rangeMult: 1, cooldownMult: 1, splashMult: 1, regenPerSec: 0, fireMult: 1,
      };
      const buffSpeed = reg.rallyBuffTimer > 0 ? 1.15 : 1.0;
      const buffDmg = reg.rallyBuffTimer > 0 ? 1.25 : 1.0;
      const forgeDmg = reg.team === 'ally' ? 1 + state.upgrades.weapons * 0.15 : 1.0;
      const regSpeed = reg.def.speed * stance.speedMult * buffSpeed * pMods.speedMult;

      // Régénération passive (ex: Égide Runique, Serment Royal)
      if (pMods.regenPerSec > 0) {
        for (const s of reg.soldiers) {
          if (s.alive && s.hp < s.maxHp) {
            s.hp = Math.min(s.maxHp, s.hp + pMods.regenPerSec * dt);
          }
        }
      }

      if (reg.targetRegimentId && reg.stance === 'attack') {
        const targetReg = state.regiments.find((r) => r.id === reg.targetRegimentId && r.alive);
        if (!targetReg) {
          reg.targetRegimentId = null;
        } else {
          const distToTarget = Math.hypot(targetReg.x - reg.x, targetReg.y - reg.y);
          if (distToTarget > Math.max(24, reg.def.range * 0.85)) {
            if (reg.path.length === 0) {
              reg.path = window.GameMap.findPath(reg.x, reg.y, targetReg.x, targetReg.y);
            }
          } else {
            reg.path = [];
          }
        }
      }

      let regMoving = false;
      if (reg.path.length > 0) {
        const wp = reg.path[0];
        const dx = wp.x - reg.x;
        const dy = wp.y - reg.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) {
          reg.path.shift();
        } else {
          const step = Math.min(dist, regSpeed * dt);
          reg.x += (dx / dist) * step;
          reg.y += (dy / dist) * step;
          regMoving = true;
        }
      } else if (reg.stance === 'attack') {
        const near = findNearestEnemySoldier(reg.x, reg.y, reg.team, reg.def.aggroRange);
        if (near && near.dist > reg.def.range * 0.9) {
          const dx = near.soldier.x - reg.x;
          const dy = near.soldier.y - reg.y;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = reg.x + (dx / dist) * regSpeed * 0.7 * dt;
          const ny = reg.y + (dy / dist) * regSpeed * 0.7 * dt;
          if (window.GameMap.isWalkableWorld(nx, ny)) {
            reg.x = nx;
            reg.y = ny;
            regMoving = true;
          }
        }
      }

      const offsets = getFormationOffsets(reg.soldiers.length, stance.formationSpacing);
      for (let i = 0; i < reg.soldiers.length; i++) {
        const s = reg.soldiers[i];
        if (!s.alive) continue;

        if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
        if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);

        let goalX = reg.x + offsets[i].dx;
        let goalY = reg.y + offsets[i].dy;

        let targetInfo = null;
        if (reg.stance !== 'retreat') {
          const searchRange =
            reg.stance === 'defend'
              ? reg.def.range + 10
              : regMoving
                ? reg.def.range + 8
                : reg.def.aggroRange;
          targetInfo = findNearestEnemySoldier(s.x, s.y, reg.team, searchRange);
        }

        if (targetInfo && reg.stance === 'attack' && !regMoving && targetInfo.dist > reg.def.range) {
          goalX = targetInfo.soldier.x;
          goalY = targetInfo.soldier.y;
        }

        const dx = goalX - s.x;
        const dy = goalY - s.y;
        const dist = Math.hypot(dx, dy);
        const sSpeed = regSpeed * (reg.stance === 'retreat' ? 1.1 : 1.05);

        const shouldMove =
          reg.stance === 'retreat' ||
          regMoving ||
          (dist > 3 && (!targetInfo || targetInfo.dist > reg.def.range));

        if (shouldMove && dist > 1.5) {
          const step = Math.min(dist, sSpeed * dt);
          const nx = s.x + (dx / dist) * step;
          const ny = s.y + (dy / dist) * step;
          if (window.GameMap.isWalkableWorld(nx, ny)) {
            s.x = nx;
            s.y = ny;
          } else if (window.GameMap.isWalkableWorld(nx, s.y)) {
            s.x = nx;
          } else if (window.GameMap.isWalkableWorld(s.x, ny)) {
            s.y = ny;
          } else {
            s.x += (reg.x - s.x) * Math.min(1, dt * 3);
            s.y += (reg.y - s.y) * Math.min(1, dt * 3);
          }
          s.facing = dx >= 0 ? 1 : -1;
          s.walkPhase += dt * 10;
        }

        // Bonus topographique + passifs d'unité : portée, dégâts & cadence !
        const myElev = window.GameMap.getElevationWorld(s.x, s.y);
        const targetElev = targetInfo ? window.GameMap.getElevationWorld(targetInfo.soldier.x, targetInfo.soldier.y) : myElev;
        const elevDiff = myElev - targetElev;
        const effectiveRange = reg.def.range * pMods.rangeMult * (elevDiff > 0 ? 1 + elevDiff * 0.22 : 1);
        const elevDmgMult = elevDiff > 0 ? 1 + elevDiff * 0.15 : elevDiff < 0 ? 0.9 : 1.0;

        if (targetInfo && reg.stance !== 'retreat' && targetInfo.dist <= effectiveRange + 3 && s.cooldown <= 0) {
          s.cooldown = reg.def.attackCooldown * pMods.cooldownMult * (0.9 + Math.random() * 0.2);
          s.facing = targetInfo.soldier.x >= s.x ? 1 : -1;
          const dmg = reg.def.damage * stance.damageMult * buffDmg * forgeDmg * elevDmgMult * pMods.damageMult;

          if (reg.def.projectile) {
            state.projectiles.push({
              type: reg.def.projectile,
              x: s.x,
              y: s.y - 4,
              startX: s.x,
              startY: s.y - 4,
              targetX: targetInfo.soldier.x + (Math.random() - 0.5) * 6,
              targetY: targetInfo.soldier.y + (Math.random() - 0.5) * 6,
              targetSoldier: targetInfo.soldier,
              targetReg: targetInfo.regiment,
              team: reg.team,
              damage: dmg,
              splash: (reg.def.splash || 0) * pMods.splashMult,
              leavesFire: !!reg.def.leavesFire,
              fireMult: pMods.fireMult,
              progress: 0,
              duration: Math.max(0.25, targetInfo.dist / (reg.def.projectile === 'fireball' ? 115 : 145)),
            });
          } else {
            if (reg.def.splash > 0) {
              const col = reg.typeId === 'runic_knight' ? '#67e8f9' : '#f97316';
              applySplashDamage(targetInfo.soldier.x, targetInfo.soldier.y, reg.def.splash * pMods.splashMult, dmg, reg.team, col);
            } else {
              applyDamage(targetInfo.soldier, targetInfo.regiment, dmg);
              state.effects.push({
                type: 'slash',
                x: (s.x + targetInfo.soldier.x) / 2,
                y: (s.y + targetInfo.soldier.y) / 2,
                color: reg.team === 'ally' ? '#e2e8f0' : '#fca5a5',
                timer: 0.18,
                maxTimer: 0.18,
              });
            }
          }
        }
      }
    }

    // 5. Projectiles
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.progress += dt / p.duration;
      if (p.progress >= 1) {
        if (p.splash > 0) {
          const col = p.type === 'fireball' ? '#ff7b29' : p.type === 'arrow' ? '#f8fafc' : '#fb923c';
          applySplashDamage(p.targetX, p.targetY, p.splash, p.damage, p.team, col);
        } else if (p.targetSoldier && p.targetSoldier.alive) {
          applyDamage(p.targetSoldier, p.targetReg, p.damage);
        }
        if (p.leavesFire) {
          const fm = p.fireMult || 1;
          state.fireZones.push({
            x: p.targetX,
            y: p.targetY,
            radius: 15,
            team: p.team,
            dps: 9 * fm,
            timer: 3.5 * fm,
            tick: 0,
          });
        }
        state.projectiles.splice(i, 1);
      } else {
        const t = p.progress;
        const arcHeight = p.type === 'fireball' ? 10 : 18;
        p.x = p.startX + (p.targetX - p.startX) * t;
        p.y = p.startY + (p.targetY - p.startY) * t - Math.sin(t * Math.PI) * arcHeight;
      }
    }

    // 6. Zones de feu au sol
    for (let i = state.fireZones.length - 1; i >= 0; i--) {
      const f = state.fireZones[i];
      f.timer -= dt;
      f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = 0.5;
        const r2 = f.radius * f.radius;
        for (const reg of state.regiments) {
          if (!reg.alive || reg.team === f.team) continue;
          for (const s of reg.soldiers) {
            if (!s.alive) continue;
            const dx = s.x - f.x;
            const dy = s.y - f.y;
            if (dx * dx + dy * dy <= r2) {
              applyDamage(s, reg, f.dps * 0.5);
            }
          }
        }
      }
      if (f.timer <= 0) state.fireZones.splice(i, 1);
    }

    // 7. Effets & Pings
    for (let i = state.effects.length - 1; i >= 0; i--) {
      state.effects[i].timer -= dt;
      if (state.effects[i].timer <= 0) state.effects.splice(i, 1);
    }
    for (let i = state.pings.length - 1; i >= 0; i--) {
      state.pings[i].timer -= dt;
      if (state.pings[i].timer <= 0) state.pings.splice(i, 1);
    }

    // 7b. Mise à jour du Brouillard de guerre & Champ de vision
    window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes);

    // 8. Fin de manche / Victoire / Défaite
    const aliveAllies = state.regiments.filter((r) => r.alive && r.team === 'ally').length;
    const aliveEnemies = state.regiments.filter((r) => r.alive && r.team === 'enemy').length;

    if (aliveAllies === 0 && state.trainingQueue.length === 0) {
      state.phase = 'defeat';
      state.outcome = 'defeat';
    } else if (aliveEnemies === 0) {
      if (state.round < state.maxRounds) {
        enterRoundTransition();
      } else {
        state.phase = 'victory';
        state.outcome = 'victory';
      }
    }
  }

  // --- SYNCHRONISATION MULTIJOUEUR (Hôte <-> Invité) ---
  function applyCommand(cmd) {
    if (!cmd || !cmd.type) return;
    switch (cmd.type) {
      case 'move': {
        const reg = state.regiments.find((r) => r.id === cmd.regId && r.alive && r.team === 'ally');
        if (reg) issueMoveOrder(reg, cmd.x, cmd.y);
        break;
      }
      case 'target': {
        const reg = state.regiments.find((r) => r.id === cmd.regId && r.alive && r.team === 'ally');
        const target = state.regiments.find((r) => r.id === cmd.targetId && r.alive && r.team === 'enemy');
        if (reg && target) issueTargetOrder(reg, target);
        break;
      }
      case 'stance': {
        const ids = Array.isArray(cmd.regIds) ? cmd.regIds : [];
        for (const id of ids) {
          const reg = state.regiments.find((r) => r.id === id && r.alive && r.team === 'ally');
          if (reg) setStance(reg, cmd.stance);
        }
        if (ids.length > 0 && STANCES[cmd.stance]) {
          showBanner(`Posture : ${STANCES[cmd.stance].label} (${ids.length} régiment${ids.length > 1 ? 's' : ''})`, 1.4);
        }
        break;
      }
      case 'ping':
        state.pings.push({
          x: cmd.x,
          y: cmd.y,
          label: cmd.label || 'Signal tactique !',
          color: cmd.color || '#60a5fa',
          timer: 4.5,
          maxTimer: 4.5,
        });
        break;
      case 'queueUnit':
        queueUnit(cmd.typeId);
        break;
      case 'placeBuilding':
        placeBacklaneBuilding(cmd.typeId, cmd.tx, cmd.ty);
        break;
      case 'setRally':
        setRallyPoint(cmd.x, cmd.y);
        break;
      case 'buyUpgrade':
        buyUpgrade(cmd.upgId);
        break;
      case 'researchPassive':
        startPassiveResearch(cmd.passiveId);
        break;
      case 'fusion':
        performFusion(cmd.recipeId);
        break;
      case 'support':
        triggerSupport(cmd.supportId, cmd.x, cmd.y);
        break;
      case 'nextRound':
        startNextRoundAfterSwitch();
        break;
      case 'togglePause':
        state.paused = !state.paused;
        break;
      case 'reset':
        resetBattle();
        break;
    }
  }

  function getNetworkSnapshot() {
    return {
      t: Math.round(state.time * 100) / 100,
      p: state.paused ? 1 : 0,
      rd: state.round,
      ph: state.phase,
      out: state.outcome,
      cp: state.commanderPlayer,
      sp: state.stewardPlayer,
      g: Math.round(state.gold * 10) / 10,
      ge: Math.round(state.roundGoldEarned),
      gc: state.roundGoldCap,
      su: Math.round(state.supply * 10) / 10,
      up: state.upgrades,
      upv: state.unlockedPassives,
      rpv: state.researchingPassives.map((r) => ({
        passiveId: r.passiveId,
        remaining: Math.round(r.remaining * 10) / 10,
        duration: r.duration,
      })),
      bb: state.backlaneBuildings.map((b) => ({
        id: b.id,
        typeId: b.typeId,
        tx: b.tx,
        ty: b.ty,
        progress: Math.round(b.progress * 10) / 10,
        interval: b.interval,
      })),
      bu: state.backlaneUnits.map((u) => ({
        id: u.id,
        typeId: u.typeId,
        x: Math.round(u.x),
        y: Math.round(u.y),
        walkPhase: Math.round(u.walkPhase * 10) / 10,
      })),
      rp: state.rallyPoint,
      tq: state.trainingQueue.map((q) => ({
        typeId: q.typeId,
        remaining: Math.round(q.remaining * 10) / 10,
        duration: q.duration,
      })),
      cd: {
        arrow_volley: Math.round(state.supportCooldowns.arrow_volley * 10) / 10,
        dragon_breath: Math.round(state.supportCooldowns.dragon_breath * 10) / 10,
        rally_horn: Math.round(state.supportCooldowns.rally_horn * 10) / 10,
      },
      bt: state.bannerText,
      btm: Math.round(state.bannerTimer * 10) / 10,
      regs: state.regiments
        .filter((r) => r.alive)
        .map((r) => ({
          id: r.id,
          ty: r.typeId,
          x: Math.round(r.x * 10) / 10,
          y: Math.round(r.y * 10) / 10,
          st: r.stance,
          rb: Math.round((r.rallyBuffTimer || 0) * 10) / 10,
          pa: r.path.map((pt) => [Math.round(pt.x), Math.round(pt.y)]),
          so: r.soldiers.map((s) => [
            s.alive ? 1 : 0,
            Math.round(s.x * 10) / 10,
            Math.round(s.y * 10) / 10,
            Math.round(s.hp),
            s.facing,
            s.hitFlash > 0 ? 1 : 0,
          ]),
        })),
      pr: state.projectiles.map((p) => [p.type, Math.round(p.x), Math.round(p.y)]),
      fz: state.fireZones.map((f) => [Math.round(f.x), Math.round(f.y), f.radius]),
      as: state.activeStrikes.map((s) => ({
        type: s.type,
        x: Math.round(s.x),
        y: Math.round(s.y),
        radius: s.radius,
      })),
      ef: state.effects.map((e) => ({
        type: e.type,
        x: Math.round(e.x),
        y: Math.round(e.y),
        radius: e.radius,
        color: e.color,
        timer: e.timer,
        maxTimer: e.maxTimer,
      })),
      pi: state.pings.map((p) => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
        label: p.label,
        color: p.color,
        timer: p.timer,
        maxTimer: p.maxTimer,
      })),
    };
  }

  function applyNetworkSnapshot(snap) {
    if (!snap) return;
    const prevSelected = new Set(state.regiments.filter((r) => r.selected).map((r) => r.id));

    state.time = snap.t;
    state.paused = !!snap.p;
    state.round = snap.rd;
    state.phase = snap.ph;
    state.outcome = snap.out;
    state.commanderPlayer = snap.cp;
    state.stewardPlayer = snap.sp;
    state.gold = snap.g;
    state.roundGoldEarned = snap.ge ?? state.roundGoldEarned;
    state.roundGoldCap = snap.gc ?? state.roundGoldCap;
    state.supply = snap.su;
    state.upgrades = snap.up;
    state.unlockedPassives = snap.upv || {};
    state.researchingPassives = snap.rpv || [];
    state.backlaneBuildings = snap.bb || [];
    state.backlaneUnits = snap.bu || [];
    state.rallyPoint = snap.rp;
    state.trainingQueue = snap.tq || [];
    state.supportCooldowns = snap.cd || { arrow_volley: 0, dragon_breath: 0, rally_horn: 0 };
    state.bannerText = snap.bt || '';
    state.bannerTimer = snap.btm || 0;

    state.regiments = (snap.regs || []).map((r) => {
      const def = TYPES[r.ty];
      return {
        id: r.id,
        typeId: r.ty,
        def,
        team: def.team,
        x: r.x,
        y: r.y,
        stance: r.st,
        rallyBuffTimer: r.rb || 0,
        selected: prevSelected.has(r.id),
        path: (r.pa || []).map(([x, y]) => ({ x, y })),
        targetRegimentId: null,
        alive: true,
        soldiers: (r.so || []).map((s, idx) => ({
          id: r.id * 100 + idx,
          regimentId: r.id,
          alive: !!s[0],
          x: s[1],
          y: s[2],
          hp: s[3],
          maxHp: def.hp,
          facing: s[4],
          walkPhase: snap.t * 8 + idx,
          hitFlash: s[5] ? 0.1 : 0,
        })),
      };
    });

    state.projectiles = (snap.pr || []).map(([type, x, y]) => ({ type, x, y }));
    state.fireZones = (snap.fz || []).map(([x, y, radius]) => ({ x, y, radius }));
    state.activeStrikes = snap.as || [];
    state.effects = snap.ef || [];
    state.pings = snap.pi || [];
    window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes);
  }

  return {
    ROUNDS,
    FRONT_PORTAL,
    state,
    resetBattle,
    startNextRoundAfterSwitch,
    getGoldIncomePerSec,
    getSupplyIncomePerSec,
    getUpgradeCost,
    getUnitPassiveMods,
    startPassiveResearch,
    placeBacklaneBuilding,
    issueMoveOrder,
    issueTargetOrder,
    setStance,
    addPing,
    queueUnit,
    setRallyPoint,
    buyUpgrade,
    findFusionPair,
    performFusion,
    canUseSupport,
    triggerSupport,
    getRegimentStats,
    showBanner,
    saveGame,
    loadGame,
    hasSave,
    applyCommand,
    getNetworkSnapshot,
    applyNetworkSnapshot,
    update,
  };
})();
