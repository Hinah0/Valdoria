// Moteur de simulation Étape 2 :
// - Déplacements en tout temps & postures (Attaque / Défense / Repli)
// - 2 Rôles (Commandant / Intendant) avec Switch automatique entre les 3 manches
// - Économie, formation d'unités, améliorations de forge, fusions
// - Soutiens en direct sur le champ de bataille (Volée de flèches, Souffle de Dragon, Cor de ralliement)
// - Pings tactiques & Sauvegarde / Chargement localStorage
window.GameEngine = (function () {
  const { TYPES, UNIT_PASSIVES, getPassiveById, ROGUELIKE_CARDS, FUSION_RECIPES, UPGRADES, SUPPORTS, STANCES, getFormationOffsets } = window.UnitDefs;
  const SAVE_KEY = 'valdoria_coop_save_v2';
  const BEST_ROUND_KEY = 'valdoria_best_round_v1';

  function getRoundConfig(roundNum) {
    const weathers = ['clear', 'rain', 'night'];
    const weather = weathers[(roundNum - 1) % 3];
    const isBossRound = roundNum % 3 === 0;
    const titles = [
      'Tenir les Ponts d\'Osgil',
      'L\'Assaut sous la Pluie',
      'Le Seigneur de Guerre (Nuit)',
    ];
    const baseTitle = isBossRound
      ? `Assaut du Boss — Manche ${roundNum}`
      : `Manche ${roundNum} : ${titles[(roundNum - 1) % 3]}`;
    return {
      num: roundNum,
      title: baseTitle,
      objective: isBossRound
        ? 'Vainquez le Boss et épuisez toutes les réserves ennemies !'
        : 'Capturez les points stratégiques et épuisez les réserves ennemies.',
      rewardGold: 80 + (roundNum - 1) * 25,
      goldCap: 350 + (roundNum - 1) * 140,
      unitCap: Math.min(8, 3 + Math.floor((roundNum - 1) * 0.65)),
      weather,
      isBossRound,
      enemyHpMult: 1 + (roundNum - 1) * 0.14,
      enemyDmgMult: 1 + (roundNum - 1) * 0.09,
    };
  }

  // Conservé pour compatibilité renderer.js (ROUNDS[round-1] -> remplacé par getRoundConfig)
  const ROUNDS = [getRoundConfig(1), getRoundConfig(2), getRoundConfig(3)];

  let nextRegimentId = 1;
  let nextSoldierId = 1;
  let nextBacklaneId = 1;

  // Emplacement du Portail sur la carte Front (place du village allié — 92x56)
  const FRONT_PORTAL = { x: 13 * 16, y: 27 * 16 };

  const state = {
    regiments: [],
    projectiles: [],
    fireZones: [],
    effects: [],
    activeStrikes: [], // volées de flèches, passages de dragon
    telegraphs: [], // attaques télégraphiées au sol du Boss (à esquiver !)
    capturePoints: [], // 3 points stratégiques sur le Front
    pings: [], // pings tactiques partagés entre Commandant et Intendant
    paused: false,
    time: 0,

    // Mode de jeu & Progression par manches (Infini en PvE !)
    gameMode: 'coop', // 'coop' (PvE Infini Roguelike) | 'pvp' (3 manches courtes)
    round: 1,
    maxRounds: 3, // utilisé uniquement en PvP ; en PvE c'est infini !
    ambiance: 'clear', // Aléatoire par manche : 'clear' (Normal) | 'snow' (Neige) | 'night' (Nuit purement visuelle)
    fogTimer: 0,
    bestRound: Number(localStorage.getItem(BEST_ROUND_KEY) || 1),
    phase: 'deployment', // 'deployment' | 'playing' | 'round_transition' | 'victory' | 'defeat'
    deployTimer: 30,
    commanderPlayer: 1,
    stewardPlayer: 2,
    activeViewRole: 'commander',

    // Roguelike PvE (Reliques actives + Draft entre chaque manche)
    activeRelics: [], // liste d'IDs de cartes choisies
    roguelikeDraft: null, // { choices: [id, id, id], rerolled: [false,false,false], pickedIndex: -1 }

    // Économie & Logistique (Caps resserrés par manche : Or + Unités + Réserves ennemies)
    gold: 160,
    roundGoldEarned: 0,
    roundGoldCap: 350,
    roundUnitsCreated: 0,
    roundUnitCap: 3,
    enemyReserveQueue: [], // types d'unités ennemies restant à générer cette manche
    enemySpawnTimer: 14,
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

  function getRelicTotals() {
    const t = {
      archerDmg: 0, archerRange: 0, knightHp: 0, knightDmg: 0, infDmg: 0, infHp: 0,
      mageDmg: 0, splashBonus: 0, siegeCadence: 0, siegeRange: 0, allHp: 0, allDmg: 0,
      prodSpeed: 0, goldCapBonus: 0, goldPerSec: 0, unitCapBonus: 0, buildingHp: 0,
      garrisonRange: 0, allArmor: 0, dragonCd: 0, dragonDmg: 0, volleyCd: 0, volleyDmg: 0,
      supplyPerSec: 0, moraleRegen: 0,
    };
    for (const id of state.activeRelics || []) {
      const card = ROGUELIKE_CARDS.find((c) => c.id === id);
      if (!card || !card.mod) continue;
      for (const [k, v] of Object.entries(card.mod)) {
        if (typeof t[k] === 'number') t[k] += v;
      }
    }
    return t;
  }

  function generateRoguelikeDraft() {
    const pool = ROGUELIKE_CARDS.map((c) => c.id);
    const chosen = [];
    while (chosen.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(idx, 1)[0]);
    }
    state.roguelikeDraft = {
      choices: chosen,
      rerolled: [false, false, false],
      pickedIndex: -1,
    };
  }

  function rerollDraftSlot(slotIndex) {
    const d = state.roguelikeDraft;
    if (!d || d.pickedIndex !== -1 || slotIndex < 0 || slotIndex > 2 || d.rerolled[slotIndex]) return false;
    const candidates = ROGUELIKE_CARDS.map((c) => c.id).filter((id) => !d.choices.includes(id));
    if (candidates.length === 0) return false;
    d.choices[slotIndex] = candidates[Math.floor(Math.random() * candidates.length)];
    d.rerolled[slotIndex] = true;
    if (window.SoundFX) window.SoundFX.playResearchStart();
    return true;
  }

  function pickDraftCard(slotIndex) {
    const d = state.roguelikeDraft;
    if (!d || d.pickedIndex !== -1 || slotIndex < 0 || slotIndex > 2) return false;
    const cardId = d.choices[slotIndex];
    const card = ROGUELIKE_CARDS.find((c) => c.id === cardId);
    if (!card) return false;

    d.pickedIndex = slotIndex;
    state.activeRelics.push(cardId);

    // Effets immédiats à la sélection
    const m = card.mod || {};
    if (m.instantGold) state.gold += m.instantGold;
    if (m.spawnUnit) {
      const reg = createRegiment(m.spawnUnit, FRONT_PORTAL.x + 18, FRONT_PORTAL.y, 'attack', true);
      issueMoveOrder(reg, state.rallyPoint.x, state.rallyPoint.y, true);
    }
    if (m.buildingHp) {
      for (const b of window.GameMap.buildings) {
        if (b.team === 'ally' && !b.destroyed) {
          const add = Math.round(b.maxHp * m.buildingHp);
          b.maxHp += add;
          b.hp += add;
        }
      }
    }
    if (m.allHp || m.knightHp || m.infHp) {
      for (const reg of state.regiments) {
        if (!reg.alive || reg.team !== 'ally') continue;
        let mult = 1 + (m.allHp || 0);
        if (m.knightHp && (reg.typeId === 'knight' || reg.typeId === 'runic_knight')) mult += m.knightHp;
        if (m.infHp && (reg.typeId === 'infantry' || reg.typeId === 'pikeman' || reg.typeId === 'steel_phalanx' || reg.typeId === 'royal_guard')) mult += m.infHp;
        if (mult > 1) {
          for (const s of reg.soldiers) {
            const oldMax = s.maxHp;
            s.maxHp = Math.round(oldMax * mult);
            if (s.alive) s.hp += s.maxHp - oldMax;
          }
        }
      }
    }

    if (window.SoundFX) window.SoundFX.playResearchDone();
    showBanner(`✨ Relique choisie : ${card.icon} ${card.name} !`, 3.0);
    return true;
  }

  function getGoldIncomePerSec() {
    let mineIncome = 0;
    const BDEFS = window.Backlane ? window.Backlane.BUILDING_DEFS : {};
    for (const b of state.backlaneBuildings) {
      const def = BDEFS[b.typeId];
      if (def && def.goldPerSec) {
        const veinMult = window.Backlane.isOnGoldVein(b.tx, b.ty, def.w, def.h) ? 1.5 : 1.0;
        const lvlBonus = (b.level || 1) > 1 ? 1.5 : 0;
        mineIncome += def.goldPerSec * veinMult + lvlBonus;
      }
    }
    const advMineHeld = state.capturePoints.some((cp) => cp.id === 'adv_mine' && cp.owner === 'ally');
    const neMineHeld = state.capturePoints.some((cp) => cp.id === 'mine_ne' && cp.owner === 'ally');
    const rl = getRelicTotals();
    return Math.round((2.5 + mineIncome + state.upgrades.economy * 3.0 + (advMineHeld ? 2.0 : 0) + (neMineHeld ? 2.0 : 0) + rl.goldPerSec) * 10) / 10;
  }

  function getEffectiveGoldCap() {
    const advMineHeld = state.capturePoints.some((cp) => cp.id === 'adv_mine' && cp.owner === 'ally');
    const neMineHeld = state.capturePoints.some((cp) => cp.id === 'mine_ne' && cp.owner === 'ally');
    const rl = getRelicTotals();
    return state.roundGoldCap + (advMineHeld ? 100 : 0) + (neMineHeld ? 80 : 0) + rl.goldCapBonus;
  }

  function getEffectiveUnitCap() {
    const bridgeHeld = state.capturePoints.some((cp) => cp.id === 'bridge_garrison' && cp.owner === 'ally');
    const rl = getRelicTotals();
    return state.roundUnitCap + (bridgeHeld ? 1 : 0) + rl.unitCapBonus;
  }

  function getRegimentEffectiveRange(reg) {
    if (!reg || !reg.def) return 0;
    const pMods = reg.team === 'ally' ? getUnitPassiveMods(reg.typeId) : { rangeMult: 1 };
    const rl = reg.team === 'ally' ? getRelicTotals() : { archerRange: 0, siegeRange: 0, garrisonRange: 0 };
    let relicRangeMult = 1;
    if (reg.typeId === 'archer' || reg.typeId === 'fire_archer') relicRangeMult += rl.archerRange;
    if (reg.typeId === 'trebuchet' || reg.typeId === 'arcane_trebuchet') relicRangeMult += rl.siegeRange;
    const elev = window.GameMap.getElevationWorld(reg.x, reg.y);
    // Bonus de portée renforcé en hauteur : +30% par niveau de colline !
    const elevRangeMult = elev > 0 ? 1 + elev * 0.30 : 1.0;
    const garrisonMult = reg.garrisonId ? (1.25 + rl.garrisonRange) : 1.0;
    return reg.def.range * pMods.rangeMult * relicRangeMult * garrisonMult * elevRangeMult;
  }

  function addGoldWithCap(amount) {
    if (amount <= 0) return 0;
    const cap = getEffectiveGoldCap();
    const remaining = Math.max(0, cap - state.roundGoldEarned);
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
      level: 1,
      progress: 0,
      interval: def.interval || 0,
      paused: !!def.produces, // Façon Age of Empires : ne lance PAS automatiquement le recrutement !
    });
    if (window.SoundFX) window.SoundFX.playResearchStart();
    const veinBonus = def.goldPerSec && window.Backlane.isOnGoldVein(tx, ty, def.w, def.h) ? ' (Filon +50% !)' : '';
    const prodHint = def.produces ? ' — Cliquez dessus pour lancer le recrutement ▶' : '';
    showBanner(`🏗️ ${def.name} construit${veinBonus}${prodHint}`, 2.6);
    return true;
  }

  function toggleBuildingPause(buildingId) {
    const b = state.backlaneBuildings.find((x) => x.id === buildingId);
    if (!b) return false;
    const def = window.Backlane && window.Backlane.BUILDING_DEFS[b.typeId];
    if (!def || !def.produces) return false;
    b.paused = !b.paused;
    showBanner(`${b.paused ? '⏸ Production en pause' : '▶ Recrutement lancé'} : ${def.icon} ${def.name}`, 1.8);
    return true;
  }

  function toggleAllProduction(pauseState) {
    const BDEFS = window.Backlane ? window.Backlane.BUILDING_DEFS : {};
    let changed = 0;
    for (const b of state.backlaneBuildings) {
      const def = BDEFS[b.typeId];
      if (def && def.produces) {
        b.paused = !!pauseState;
        changed++;
      }
    }
    if (changed > 0) {
      showBanner(pauseState ? '⏸ Tous les recrutements mis en pause' : '▶ Tous les recrutements relancés', 2.0);
    }
    return changed > 0;
  }

  function upgradeBacklaneBuilding(buildingId) {
    const b = state.backlaneBuildings.find((x) => x.id === buildingId);
    if (!b || (b.level || 1) >= 2) return false;
    const cost = 65;
    if (state.gold < cost) return false;
    state.gold -= cost;
    b.level = 2;
    if (window.SoundFX) window.SoundFX.playResearchDone();
    showBanner('⬆️ Bâtiment amélioré au Niveau 2 !', 2.0);
    return true;
  }

  function sellBacklaneBuilding(buildingId) {
    const idx = state.backlaneBuildings.findIndex((x) => x.id === buildingId);
    if (idx === -1) return false;
    const b = state.backlaneBuildings[idx];
    const def = window.Backlane.BUILDING_DEFS[b.typeId];
    const refund = Math.round(((def ? def.cost : 60) + ((b.level || 1) > 1 ? 65 : 0)) * 0.6);
    state.backlaneBuildings.splice(idx, 1);
    state.gold += refund;
    showBanner(`💰 Bâtiment vendu (+${refund} Or)`, 2.0);
    return true;
  }

  function sendSupplyCart() {
    const cost = TYPES.supply_cart.cost;
    if (state.gold < cost) return false;
    state.gold -= cost;
    const BT = window.Backlane.TILE;
    state.backlaneUnits.push({
      id: nextBacklaneId++,
      typeId: 'supply_cart',
      forgeBuffed: false,
      x: 6 * BT,
      y: 11 * BT,
      walkPhase: 0,
    });
    if (window.SoundFX) window.SoundFX.playResearchStart();
    showBanner('🛒 Chariot de Ravitaillement en route vers le Portail !', 2.4);
    return true;
  }

  function getSupplyIncomePerSec() {
    const altarHeld = state.capturePoints.some((cp) => cp.id === 'arcane_altar' && cp.owner === 'ally');
    const seTowerHeld = state.capturePoints.some((cp) => cp.id === 'watchtower_se' && cp.owner === 'ally');
    return 3.5 + (altarHeld ? 2.0 : 0) + (seTowerHeld ? 1.0 : 0) + getRelicTotals().supplyPerSec;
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

  function createRegiment(typeId, x, y, stance = 'defend', forgeBuffed = false) {
    const def = TYPES[typeId];
    const id = nextRegimentId++;
    const offsets = getFormationOffsets(def.count, STANCES[stance].formationSpacing);
    const pMods = def.team === 'ally' ? getUnitPassiveMods(typeId) : { hpMult: 1 };
    const forgeHpMult = forgeBuffed ? 1.15 : 1.0;
    let extraHpMult = 1.0;
    if (def.team === 'ally') {
      const rl = getRelicTotals();
      extraHpMult += rl.allHp;
      if (typeId === 'knight' || typeId === 'runic_knight') extraHpMult += rl.knightHp;
      if (typeId === 'infantry' || typeId === 'pikeman' || typeId === 'steel_phalanx' || typeId === 'royal_guard') extraHpMult += rl.infHp;
    } else {
      // Scaling infini des PV ennemis en PvE !
      extraHpMult = getRoundConfig(state.round).enemyHpMult;
    }
    const unitMaxHp = Math.round(def.hp * pMods.hpMult * forgeHpMult * extraHpMult);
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
        windup: 0,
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
      queuedWaypoints: [], // liste des étapes visuelles programmées (Shift+Clic : A, B, C...)
      targetRegimentId: null,
      targetBuildingId: null,
      rallyBuffTimer: 0,
      morale: 100,
      routed: false,
      garrisonId: null,
      isStealthed: false,
      stealthRevealTimer: 0, // Révélé temporairement après un tir (opportunité de riposte !)
      forgeBuffed,
      bossSlamCd: 6.0,
      soldiers,
      alive: true,
    };

    state.regiments.push(reg);
    return reg;
  }

  function initCapturePoints() {
    const T = window.GameMap.TILE;
    state.capturePoints = window.GameMap.CAPTURE_POINTS_DEF.map((def) => ({
      ...def,
      x: (def.tx + 0.5) * T,
      y: (def.ty + 0.5) * T,
      owner: 'neutral', // 'neutral' | 'ally' | 'enemy'
      progress: 0,      // -100 (ennemi) à +100 (allié)
    }));
  }

  function pickRandomAmbiance() {
    const pool = ['clear', 'snow', 'night'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function resetBattle(mode) {
    if (mode) state.gameMode = mode;
    nextRegimentId = 1;
    nextSoldierId = 1;
    nextBacklaneId = 1;
    state.regiments = [];
    state.projectiles = [];
    state.fireZones = [];
    state.effects = [];
    state.activeStrikes = [];
    state.telegraphs = [];
    state.pings = [];
    state.paused = false;
    state.time = 0;
    state.round = 1;
    state.ambiance = pickRandomAmbiance();
    state.fogTimer = 0;
    state.phase = 'deployment';
    state.deployTimer = 30;
    state.commanderPlayer = 1;
    state.stewardPlayer = 2;
    state.activeViewRole = 'commander';
    state.gold = 160;
    state.roundGoldEarned = 0;
    state.roundGoldCap = ROUNDS[0].goldCap;
    state.roundUnitsCreated = 0;
    state.roundUnitCap = ROUNDS[0].unitCap;
    state.supply = 65;
    state.upgrades = { economy: 0, weapons: 0, armor: 0 };
    state.unlockedPassives = {};
    state.researchingPassives = [];
    state.activeRelics = [];
    state.roguelikeDraft = null;
    state.trainingQueue = [];
    state.backlaneBuildings = [
      { id: nextBacklaneId++, typeId: 'mine', tx: 4, ty: 4, level: 1, progress: 0, interval: 0 }, // Posée sur Filon d'Or !
    ];
    state.backlaneUnits = [];
    state.backlaneEffects = [];
    state.supportCooldowns = { arrow_volley: 0, dragon_breath: 0, rally_horn: 0 };
    state.outcome = null;

    initCapturePoints();
    window.GameMap.resetBuildingsHp();

    const T = window.GameMap.TILE;
    state.rallyPoint = { x: 30 * T, y: 27 * T };

    // Garnison alliée de départ (Grande Vallée 92x56)
    createRegiment('infantry', 30 * T, 26.5 * T, 'defend');
    createRegiment('pikeman', 30 * T, 42 * T, 'defend');
    createRegiment('archer', 29 * T, 9 * T, 'defend');
    createRegiment('knight', 22 * T, 27 * T, 'attack');
    createRegiment('mage', 20 * T, 25 * T, 'defend');
    createRegiment('healer', 22 * T, 22 * T, 'defend'); // Prêtre Guérisseur statique prêt à positionner !

    window.GameMap.resetFog();
    spawnRoundEnemies(1);
    window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes, state.capturePoints);
    const modeLabel = state.gameMode === 'pvp' ? 'Mode PvP Escarmouche' : 'Manche 1 / 3';
    showBanner(`⏳ ${modeLabel} — Phase de déploiement (30s) : placez vos troupes et bâtiments !`, 4.5);
  }

  // Lance le combat (fin de la phase de déploiement de 30s) et active l'IA de prise de position !
  function launchCombatFromDeployment() {
    if (state.phase !== 'deployment') return;
    state.phase = 'playing';
    state.deployTimer = 0;
    assignEnemyPositioningAI();
    if (window.SoundFX) window.SoundFX.playSupport('rally_horn');
    showBanner(`⚔️ Manche ${state.round} / ${state.maxRounds} — L'ennemi passe à l'offensive !`, 3.5);
  }

  // Stratégie IA de prise de position sur la grande carte 92x56 :
  function assignEnemyUnitOrder(reg, idx = 0) {
    const T = window.GameMap.TILE;
    const flankY = pickSmartBridgeTargetY();
    const hillSpots = [
      { x: 58 * T, y: 23 * T },
      { x: 60 * T, y: 43 * T },
      { x: 60 * T, y: 7 * T },
    ];
    if (reg.typeId === 'orc_archer') {
      const spot = hillSpots[idx % hillSpots.length];
      reg.stance = 'defend';
      issueMoveOrder(reg, spot.x, spot.y, true);
    } else if (reg.typeId === 'orc_infantry' && idx % 2 === 0 && state.capturePoints.length > 0) {
      const unowned = state.capturePoints.filter((cp) => cp.owner !== 'enemy');
      const targetCp = unowned[idx % Math.max(1, unowned.length)] || state.capturePoints[2];
      reg.stance = 'attack';
      if (targetCp) issueMoveOrder(reg, targetCp.x, targetCp.y, true);
    } else if (reg.def.isBoss || reg.typeId === 'troll') {
      reg.stance = 'attack';
      issueMoveOrder(reg, 30 * T, reg.def.isBoss ? 27 * T : flankY, true);
    } else {
      reg.stance = 'attack';
      issueMoveOrder(reg, 31 * T, flankY, true);
    }
  }

  function assignEnemyPositioningAI() {
    const enemies = state.regiments.filter((r) => r.alive && r.team === 'enemy');
    enemies.forEach((reg, idx) => assignEnemyUnitOrder(reg, idx));
  }

  function spawnRoundEnemies(roundNum) {
    const T = window.GameMap.TILE;
    state.round = roundNum;
    state.enemySpawnTimer = Math.max(9, 15 - Math.floor(roundNum * 0.7));
    const cfg = getRoundConfig(roundNum);

    if (roundNum === 1) {
      createRegiment('orc_infantry', 72 * T, 27 * T, 'defend');
      createRegiment('orc_archer', 71 * T, 22 * T, 'defend');
      createRegiment('demon', 72 * T, 42 * T, 'defend');
      state.enemyReserveQueue = ['demon', 'orc_archer', 'blood_monster'];
    } else if (roundNum === 2) {
      createRegiment('orc_infantry', 74 * T, 26.5 * T, 'defend');
      createRegiment('orc_archer', 72 * T, 22 * T, 'defend');
      createRegiment('blood_monster', 73 * T, 28 * T, 'defend');
      createRegiment('demon', 73 * T, 42 * T, 'defend');
      createRegiment('orc_archer', 71 * T, 44 * T, 'defend');
      state.enemyReserveQueue = ['demon', 'blood_monster', 'orc_archer', 'orc_infantry', 'troll'];
    } else {
      // Manches 3, 4, 5, 6... ∞ : génération procédurale à difficulté croissante + Boss toutes les 3 manches !
      if (cfg.isBossRound) {
        createRegiment('warlord_boss', 76 * T, 27 * T, 'defend');
      }
      const trollCount = Math.min(3, 1 + Math.floor(roundNum / 3));
      const demonCount = Math.min(4, 1 + Math.floor(roundNum / 2));
      const bloodCount = Math.min(3, 1 + Math.floor(roundNum / 2));
      const infCount = Math.min(4, 1 + Math.floor(roundNum / 3));
      const arcCount = Math.min(3, 1 + Math.floor(roundNum / 3));

      for (let i = 0; i < infCount; i++) {
        createRegiment('orc_infantry', (73 + (i % 3)) * T, (14 + i * 7) * T, 'defend');
      }
      for (let i = 0; i < demonCount; i++) {
        createRegiment('demon', (72 + (i % 3)) * T, (17 + i * 8) * T, 'defend');
      }
      for (let i = 0; i < bloodCount; i++) {
        createRegiment('blood_monster', 74 * T, (21 + i * 10) * T, 'defend');
      }
      for (let i = 0; i < arcCount; i++) {
        createRegiment('orc_archer', 71 * T, (20 + i * 11) * T, 'defend');
      }
      for (let i = 0; i < trollCount; i++) {
        createRegiment('troll', 75 * T, (18 + i * 9) * T, 'defend');
      }

      // Réserves progressives croissantes (Cap ennemi de la manche)
      const reserveTotal = Math.min(12, 4 + roundNum);
      const pool = ['demon', 'blood_monster', 'orc_infantry', 'orc_archer', 'troll'];
      state.enemyReserveQueue = [];
      for (let i = 0; i < reserveTotal; i++) {
        state.enemyReserveQueue.push(pool[i % pool.length]);
      }
    }
  }

  // Déclenche la fin de manche, met à jour le record, prépare le Switch ET le Draft Roguelike (en PvE !)
  function enterRoundTransition() {
    const roundDef = getRoundConfig(state.round);
    state.gold += roundDef.rewardGold;

    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally') continue;
      for (const s of reg.soldiers) {
        if (s.alive) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.35);
      }
    }

    const prevCmd = state.commanderPlayer;
    state.commanderPlayer = state.stewardPlayer;
    state.stewardPlayer = prevCmd;

    state.round += 1;
    if (state.gameMode === 'coop' && state.round > state.bestRound) {
      state.bestRound = state.round;
      try { localStorage.setItem(BEST_ROUND_KEY, String(state.bestRound)); } catch {}
    }

    const nextCfg = getRoundConfig(state.round);
    state.roundGoldEarned = 0;
    state.roundGoldCap = nextCfg.goldCap;
    state.roundUnitsCreated = 0;
    state.roundUnitCap = nextCfg.unitCap;

    // Draft Roguelike UNIQUEMENT en mode PvE !
    if (state.gameMode === 'coop') {
      generateRoguelikeDraft();
    } else {
      state.roguelikeDraft = null;
    }

    state.phase = 'round_transition';
    saveGame(true);
  }

  function pickSmartBridgeTargetY() {
    const T = window.GameMap.TILE;
    const bridges = [
      { y: 13.5 * T, defenders: 0 },
      { y: 27 * T, defenders: 0 },
      { y: 42.5 * T, defenders: 0 },
    ];
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally') continue;
      for (const b of bridges) {
        if (Math.abs(reg.y - b.y) < 110) b.defenders++;
      }
    }
    bridges.sort((a, b) => a.defenders - b.defenders);
    return bridges[0].y;
  }

  function startNextRoundAfterSwitch() {
    if (state.phase !== 'round_transition') return;
    if (state.gameMode === 'coop' && state.roguelikeDraft && state.roguelikeDraft.pickedIndex === -1) {
      showBanner('Choisissez 1 évolution Roguelike avant de lancer la manche !', 2.2);
      return;
    }
    state.roguelikeDraft = null;
    state.ambiance = pickRandomAmbiance();
    state.phase = 'deployment';
    state.deployTimer = 30;
    spawnRoundEnemies(state.round);
    showBanner(
      `⏳ Manche ${state.round} — Déploiement (30s) • J${state.commanderPlayer} Commandant / J${state.stewardPlayer} Intendant`,
      4.5
    );
  }

  // --- ACTIONS COMMANDANT ---
  function ungarrisonRegiment(reg) {
    if (!reg || !reg.garrisonId) return;
    const b = window.GameMap.buildings.find((x) => x.id === reg.garrisonId);
    reg.garrisonId = null;
    if (b) {
      const T = window.GameMap.TILE;
      reg.x = (b.tx + b.w / 2) * T;
      reg.y = (b.ty + b.h + 0.8) * T;
      reg.soldiers.forEach((s) => {
        s.x = reg.x + (Math.random() - 0.5) * 14;
        s.y = reg.y + (Math.random() - 0.5) * 8;
      });
    }
  }

  function garrisonRegiment(reg, building) {
    if (!reg || !reg.alive || !reg.def.canGarrison || !building) return false;
    // Max 1 régiment par bâtiment
    if (state.regiments.some((r) => r.alive && r.garrisonId === building.id)) {
      showBanner('Ce bâtiment abrite déjà un régiment !', 2.0);
      return false;
    }
    const T = window.GameMap.TILE;
    reg.garrisonId = building.id;
    reg.stance = 'defend';
    reg.path = [];
    reg.targetRegimentId = null;
    reg.x = (building.tx + building.w / 2) * T;
    reg.y = (building.ty + building.h / 2) * T;
    reg.soldiers.forEach((s) => {
      s.x = reg.x;
      s.y = reg.y;
    });
    showBanner(`🏠 ${reg.def.name} retranché(s) dans le bâtiment (+50% Armure, +25% Portée) !`, 2.6);
    return true;
  }

  function issueMoveOrder(reg, wx, wy, silent = false, append = false) {
    if (!reg || !reg.alive) return;
    // Le Sanctuaire de Soin est 100% statique une fois le combat lancé (déplaçable uniquement en Déploiement !)
    if (reg.def.isStaticHealer && state.phase !== 'deployment') {
      if (!silent) showBanner('⛪ Le Sanctuaire est statique en combat (repositionnable en Déploiement).', 2.0);
      return;
    }
    if (reg.garrisonId) ungarrisonRegiment(reg);
    reg.targetRegimentId = null;
    reg.targetBuildingId = null;
    if (!reg.queuedWaypoints) reg.queuedWaypoints = [];

    if (append && reg.path.length > 0) {
      // Ajoute le segment A* depuis la fin du chemin actuel jusqu'au nouveau point (Shift + Clic)
      const tail = reg.path[reg.path.length - 1];
      const nextSegment = window.GameMap.findPath(tail.x, tail.y, wx, wy);
      reg.path = reg.path.concat(nextSegment);
      reg.queuedWaypoints.push({ x: wx, y: wy });
    } else {
      reg.path = window.GameMap.findPath(reg.x, reg.y, wx, wy);
      reg.queuedWaypoints = [{ x: wx, y: wy }];
    }

    if (!silent && reg.team === 'ally') {
      state.effects.push({
        type: 'move_marker',
        x: wx,
        y: wy,
        color: append ? '#facc15' : reg.stance === 'retreat' ? '#4ade80' : reg.stance === 'defend' ? '#60a5fa' : '#f87171',
        timer: 0.65,
        maxTimer: 0.65,
      });
    }
  }

  function issueAttackBuildingOrder(reg, building) {
    if (!reg || !reg.alive || !building || building.destroyed) return;
    if (reg.garrisonId) ungarrisonRegiment(reg);
    reg.stance = 'attack';
    reg.targetRegimentId = null;
    reg.targetBuildingId = building.id;
    const T = window.GameMap.TILE;
    const bx = (building.tx + building.w / 2) * T;
    const by = (building.ty + building.h / 2) * T;
    reg.path = window.GameMap.findPath(reg.x, reg.y, bx, by);
    state.effects.push({ type: 'move_marker', x: bx, y: by, color: '#f97316', timer: 0.65, maxTimer: 0.65 });
  }

  // Inflige des dégâts à un bâtiment (siège/feu ×2.4) + 40% traverse vers la garnison !
  function damageBuilding(building, rawDamage, isSiegeOrFire = false) {
    if (!building || building.destroyed) return;
    const mult = isSiegeOrFire ? 2.4 : 1.0;
    const dmg = Math.max(2, rawDamage * mult);
    building.hp = Math.max(0, building.hp - dmg);
    const T = window.GameMap.TILE;
    const bx = (building.tx + building.w / 2) * T;
    const by = (building.ty + building.h / 2) * T;

    // 40% des dégâts frappent les unités retranchées à l'intérieur !
    const garrison = state.regiments.find((r) => r.alive && r.garrisonId === building.id);
    if (garrison) {
      const living = garrison.soldiers.filter((s) => s.alive);
      if (living.length > 0) {
        const victim = living[Math.floor(Math.random() * living.length)];
        applyDamage(victim, garrison, rawDamage * 0.45, { isFire: isSiegeOrFire, isSiege: isSiegeOrFire, isBuildingPassThrough: true });
      }
    }

    if (building.hp <= 0) {
      building.destroyed = true;
      // Ouvre le passage sur les ruines
      for (let dy = 0; dy < building.h; dy++) {
        for (let dx = 0; dx < building.w; dx++) {
          if (window.GameMap.walkable[building.ty + dy]) {
            window.GameMap.walkable[building.ty + dy][building.tx + dx] = true;
            window.GameMap.blocksVision[building.ty + dy][building.tx + dx] = false;
          }
        }
      }
      state.effects.push({ type: 'splash', x: bx, y: by, radius: 36, color: '#f97316', timer: 0.7, maxTimer: 0.7 });
      if (garrison) {
        ungarrisonRegiment(garrison);
        garrison.morale = Math.max(0, (garrison.morale ?? 100) - 35);
        for (const s of garrison.soldiers) {
          if (s.alive) s.hp = Math.max(1, s.hp * 0.65);
        }
        showBanner('💥 Bâtiment détruit ! La garnison est éjectée dans les ruines !', 3.0);
      } else {
        showBanner('💥 Un bâtiment vient de s\'effondrer en ruines !', 2.6);
      }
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
    return (state.supportCooldowns[supportId] || 0) <= 0;
  }

  function triggerSupport(supportId, wx, wy) {
    const def = SUPPORTS[supportId];
    if (!def || !canUseSupport(supportId)) return false;

    const rl = getRelicTotals();
    const cdMult =
      supportId === 'dragon_breath' ? (1 - Math.min(0.6, rl.dragonCd)) :
      supportId === 'arrow_volley' ? (1 - Math.min(0.55, rl.volleyCd)) : 1;
    state.supply -= def.supplyCost;
    state.supportCooldowns[supportId] = Math.round(def.cooldown * cdMult);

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

  function getCounterMultiplier(attackerReg, targetReg) {
    if (!attackerReg || !targetReg || !attackerReg.def.bonusVs) return 1.0;
    let mult = 1.0;
    const tags = [...(targetReg.def.tags || [])];
    if (targetReg.garrisonId) tags.push('garrison');
    for (const t of tags) {
      if (attackerReg.def.bonusVs[t]) {
        mult = Math.max(mult, attackerReg.def.bonusVs[t]);
      }
    }
    return mult;
  }

  function findNearestEnemySoldier(x, y, myTeam, maxDist, attackerReg = null) {
    let best = null;
    let bestD2 = maxDist * maxDist;
    const isArtillery = attackerReg && (attackerReg.def.tags || []).includes('siege');
    const bonusElev = attackerReg && attackerReg.garrisonId ? 1 : 0;
    // Détection des unités furtives à exactement 1/3 du champ de vision normal de l'observateur !
    const viewerVisionTiles = (attackerReg && attackerReg.def.vision) || 9;
    const stealthDetectDist = (viewerVisionTiles * window.GameMap.TILE) / 3;

    for (const reg of state.regiments) {
      if (!reg.alive || reg.team === myTeam) continue;
      const stealthLimit = reg.isStealthed ? Math.min(maxDist, stealthDetectDist) : maxDist;
      const limit2 = stealthLimit * stealthLimit;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        const dx = s.x - x;
        const dy = s.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= bestD2 || d2 > limit2) continue;

        // VISION OBLIGATOIRE POUR ATTAQUER :
        if (myTeam === 'ally' && !window.GameMap.isVisibleWorld(s.x, s.y)) continue;
        if (!isArtillery && d2 > 22 * 22 && !window.GameMap.hasLineOfSight(x, y, s.x, s.y, bonusElev)) continue;

        bestD2 = d2;
        best = { soldier: s, regiment: reg, dist: Math.sqrt(d2) };
      }
    }
    return best;
  }

  function applyDamage(targetSoldier, targetReg, rawDamage, opts = {}) {
    if (!targetSoldier.alive) return;

    // PROTECTION DE GARNISON : le corps-à-corps ne peut PAS blesser directement les soldats dans un bâtiment !
    // Il frappe le bâtiment pour l'abattre ; seuls les tirs à distance (isRanged) ou la destruction du bâtiment atteignent la garnison !
    if (targetReg.garrisonId && !opts.isRanged && !opts.isBuildingPassThrough) {
      const b = window.GameMap.buildings.find((x) => x.id === targetReg.garrisonId && !x.destroyed);
      if (b) {
        damageBuilding(b, rawDamage, !!(opts.isSiege || opts.isFire));
        return;
      }
    }

    const stance = STANCES[targetReg.stance];
    const forgeArmor = targetReg.team === 'ally' ? state.upgrades.armor * 0.08 : 0;
    const passiveArmor = targetReg.team === 'ally' ? getUnitPassiveMods(targetReg.typeId).armorBonus : 0;
    const relicArmor = targetReg.team === 'ally' ? getRelicTotals().allArmor : 0;
    const garrisonArmor = targetReg.garrisonId ? 0.45 : 0;
    const cohesionArmor = targetReg.cohesionBonus && (targetReg.typeId === 'infantry' || targetReg.typeId === 'pikeman' || targetReg.typeId === 'royal_guard' || targetReg.typeId === 'steel_phalanx') ? 0.15 : 0;
    const totalArmor = Math.min(0.85, targetReg.def.armor + stance.armorBonus + forgeArmor + passiveArmor + relicArmor + garrisonArmor + cohesionArmor);

    let mult = 1.0;
    // Vulnérabilité des bâtiments au feu et au siège !
    if (targetReg.garrisonId && (opts.isFire || opts.isSiege)) mult *= 1.5;
    // Prise à revers (flanc/dos) : +25% dégâts & chute de moral !
    if (opts.attackerX !== undefined) {
      const fromRight = opts.attackerX > targetSoldier.x;
      const facingRight = targetSoldier.facing >= 0;
      if (fromRight !== facingRight && !targetReg.garrisonId) {
        mult *= 1.25;
        targetReg.morale = Math.max(0, (targetReg.morale ?? 100) - 6);
      }
    }

    const dmg = Math.max(1, rawDamage * mult * (1 - totalArmor));
    targetSoldier.hp -= dmg;
    targetSoldier.hitFlash = 0.14;
    targetReg.morale = Math.max(0, (targetReg.morale ?? 100) - 1.2);
    if (targetSoldier.hp <= 0) {
      targetSoldier.hp = 0;
      targetSoldier.alive = false;
      targetReg.morale = Math.max(0, (targetReg.morale ?? 100) - 7);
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

  function applySplashDamage(cx, cy, radius, rawDamage, attackerTeam, color, isSiegeOrFire = false) {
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
          applyDamage(s, reg, rawDamage, { isFire: isSiegeOrFire, isSiege: isSiegeOrFire });
        }
      }
    }
    // Endommage aussi les bâtiments ennemis ou occupés dans le rayon d'explosion (Dragon, Trébuchet, Troll) !
    const T = window.GameMap.TILE;
    for (const b of window.GameMap.buildings) {
      if (b.destroyed || b.team === attackerTeam) continue;
      const bx = (b.tx + b.w / 2) * T;
      const by = (b.ty + b.h / 2) * T;
      if ((bx - cx) ** 2 + (by - cy) ** 2 <= (radius + 26) ** 2) {
        damageBuilding(b, rawDamage, true);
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
    if (state.paused) return;

    // PHASE DE DÉPLOIEMENT (30 secondes avant chaque manche)
    if (state.phase === 'deployment') {
      state.time += dt;
      state.deployTimer -= dt;
      // Les alliés peuvent se placer librement (1.6x vitesse) sans combat !
      for (const reg of state.regiments) {
        if (!reg.alive || reg.team !== 'ally' || reg.garrisonId) continue;
        const speed = Math.max(24, reg.def.speed) * 1.6; // Permet de positionner aussi le Sanctuaire statique en Déploiement !
        if (reg.path.length > 0) {
          const wp = reg.path[0];
          const dx = wp.x - reg.x;
          const dy = wp.y - reg.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) reg.path.shift();
          else {
            const step = Math.min(dist, speed * dt);
            reg.x += (dx / dist) * step;
            reg.y += (dy / dist) * step;
          }
        }
        const offsets = getFormationOffsets(reg.soldiers.length, STANCES[reg.stance].formationSpacing);
        for (let i = 0; i < reg.soldiers.length; i++) {
          const s = reg.soldiers[i];
          if (!s.alive) continue;
          const gx = reg.x + offsets[i].dx;
          const gy = reg.y + offsets[i].dy;
          const d = Math.hypot(gx - s.x, gy - s.y);
          if (d > 1.5) {
            const step = Math.min(d, speed * 1.15 * dt);
            s.x += ((gx - s.x) / d) * step;
            s.y += ((gy - s.y) / d) * step;
            s.walkPhase += dt * 10;
          }
        }
        reg.isStealthed = !!(reg.def.canStealth && window.GameMap.isNearForest(reg.x, reg.y));
      }
      for (let i = state.effects.length - 1; i >= 0; i--) {
        state.effects[i].timer -= dt;
        if (state.effects[i].timer <= 0) state.effects.splice(i, 1);
      }
      state.fogTimer += dt;
      if (state.fogTimer >= 0.15) {
        state.fogTimer = 0;
        window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes, state.capturePoints);
      }
      if (state.deployTimer <= 0) {
        launchCombatFromDeployment();
      }
      return;
    }

    if (state.phase !== 'playing') return;

    state.time += dt;

    // 1. Économie (avec Cap d'Or par manche !) & Cooldowns des sorts (2m30, accélérés par l'Autel Arcanique)
    addGoldWithCap(getGoldIncomePerSec() * dt);
    const altarHeld = state.capturePoints.some((cp) => cp.id === 'arcane_altar' && cp.owner === 'ally');
    const cdSpeed = altarHeld ? 1.3 : 1.0;
    for (const k of Object.keys(state.supportCooldowns)) {
      if (state.supportCooldowns[k] > 0) {
        state.supportCooldowns[k] = Math.max(0, state.supportCooldowns[k] - dt * cdSpeed);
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
        if (!def || !def.produces || !def.interval || b.paused) continue;
        // Respecte le Cap d'Unités créées par manche (incluant bonus Avant-Poste Central) !
        if (state.roundUnitsCreated >= getEffectiveUnitCap()) continue;
        const speedMult = ((b.level || 1) > 1 ? 1.3 : 1.0) * (1 + getRelicTotals().prodSpeed);
        b.progress += dt * speedMult;
        if (b.progress >= def.interval) {
          b.progress = 0;
          state.roundUnitsCreated += 1;
          const forgeBuffed = window.Backlane.hasAdjacentForge(b, state.backlaneBuildings);
          state.backlaneUnits.push({
            id: nextBacklaneId++,
            typeId: def.produces,
            forgeBuffed,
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
          state.backlaneUnits.splice(i, 1);
          state.backlaneEffects.push({ type: 'portal_flash', x: portal.x, y: portal.y, timer: 0.6, maxTimer: 0.6 });
          state.effects.push({ type: 'fusion_burst', x: FRONT_PORTAL.x, y: FRONT_PORTAL.y, timer: 0.65, maxTimer: 0.65 });
          const reg = createRegiment(u.typeId, FRONT_PORTAL.x + 14, FRONT_PORTAL.y, 'attack', !!u.forgeBuffed);
          issueMoveOrder(reg, state.rallyPoint.x, state.rallyPoint.y, true);
          const star = u.forgeBuffed ? ' ★Forgé' : '';
          showBanner(`🌀 Portail : ${reg.def.name}${star} arrivé(s) sur le Front !`, 2.2);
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

    // 2b. Renforts ennemis progressifs (jusqu'à épuisement du Cap ennemi de la manche !)
    if (state.enemyReserveQueue.length > 0) {
      state.enemySpawnTimer -= dt;
      if (state.enemySpawnTimer <= 0) {
        state.enemySpawnTimer = 15;
        const nextType = state.enemyReserveQueue.shift();
        const T = window.GameMap.TILE;
        const standingForts = window.GameMap.buildings.filter((b) => b.team === 'enemy' && !b.destroyed);
        let sx = 76 * T, sy = 27 * T;
        if (standingForts.length > 0) {
          const fort = standingForts[Math.floor(Math.random() * standingForts.length)];
          sx = (fort.tx - 2) * T;
          sy = (fort.ty + 1.5) * T;
        }
        const reg = createRegiment(nextType, sx, sy, 'attack');
        assignEnemyUnitOrder(reg, state.enemyReserveQueue.length);
        showBanner(`📯 Renfort ennemi déployé (${state.enemyReserveQueue.length} en réserve) !`, 2.2);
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

    // 3b. Capture des 3 Points Stratégiques sur le Front
    for (const cp of state.capturePoints) {
      let allyCount = 0;
      let enemyCount = 0;
      const r2 = cp.radius * cp.radius;
      for (const reg of state.regiments) {
        if (!reg.alive || reg.def.isLogistics) continue;
        const d2 = (reg.x - cp.x) ** 2 + (reg.y - cp.y) ** 2;
        if (d2 <= r2) {
          if (reg.team === 'ally') allyCount++;
          else enemyCount++;
        }
      }
      if (allyCount > enemyCount) {
        cp.progress = Math.min(100, cp.progress + 22 * dt);
        if (cp.progress >= 100 && cp.owner !== 'ally') {
          cp.owner = 'ally';
          if (window.SoundFX) window.SoundFX.playResearchDone();
          showBanner(`🚩 Point capturé : ${cp.icon} ${cp.name} ! (${cp.desc})`, 3.2);
        }
      } else if (enemyCount > allyCount) {
        cp.progress = Math.max(-100, cp.progress - 22 * dt);
        if (cp.progress <= -100 && cp.owner !== 'enemy') {
          cp.owner = 'enemy';
          showBanner(`⚠️ L'ennemi a pris : ${cp.icon} ${cp.name} !`, 2.8);
        }
      }
    }

    // 3c. Attaques télégraphiées au sol du Boss (esquivables !)
    for (let i = state.telegraphs.length - 1; i >= 0; i--) {
      const tg = state.telegraphs[i];
      tg.timer -= dt;
      if (tg.timer <= 0) {
        applySplashDamage(tg.x, tg.y, tg.radius, tg.damage, 'enemy', '#ef4444');
        state.telegraphs.splice(i, 1);
      }
    }

    // 4. Régiments & soldats
    for (const reg of state.regiments) {
      if (!reg.alive) continue;

      if (reg.rallyBuffTimer > 0) {
        reg.rallyBuffTimer = Math.max(0, reg.rallyBuffTimer - dt);
        reg.morale = Math.min(100, (reg.morale ?? 100) + 18 * dt);
      } else {
        // Récupération lente du moral hors combat
        reg.morale = Math.min(100, (reg.morale ?? 100) + 2.2 * dt);
      }

      // Déroute si moral < 18, regroupement si > 45
      if ((reg.morale ?? 100) < 18 && !reg.routed && !reg.def.isBoss && !reg.garrisonId) {
        reg.routed = true;
        reg.stance = 'retreat';
        const retreatX = reg.team === 'ally' ? 14 * 16 : 58 * 16;
        issueMoveOrder(reg, retreatX, reg.y, true);
        if (reg.team === 'ally') showBanner(`⚠️ ${reg.def.name} en déroute ! Envoyez le Cor ou un Chariot !`, 2.4);
      } else if (reg.routed && (reg.morale ?? 100) >= 45) {
        reg.routed = false;
        reg.stance = 'defend';
      }

      // Bonus de Cohésion (Rempart / Volée / Charge) si une autre unité du même type est proche (<= 72px)
      reg.cohesionBonus = false;
      for (const other of state.regiments) {
        if (other.id === reg.id || !other.alive || other.team !== reg.team || other.typeId !== reg.typeId) continue;
        if ((other.x - reg.x) ** 2 + (other.y - reg.y) ** 2 <= 72 * 72) {
          reg.cohesionBonus = true;
          break;
        }
      }

      // Furtivité en forêt pour TOUTE unité (sauf Boss/Siège) : désactivée 3,5s après un tir pour la riposte !
      if (reg.stealthRevealTimer > 0) {
        reg.stealthRevealTimer = Math.max(0, reg.stealthRevealTimer - dt);
      }
      const isSiegeOrBoss = !!(reg.def.isBoss || (reg.def.tags && reg.def.tags.includes('siege')));
      reg.isStealthed = !!(
        !isSiegeOrBoss &&
        !reg.garrisonId &&
        (reg.stealthRevealTimer || 0) <= 0 &&
        window.GameMap.isNearForest(reg.x, reg.y)
      );

      // Aura de soin + moral : Sanctuaire de Soin & Chariot (ranime aussi les soldats tombés des régiments très blessés !)
      if ((reg.def.isLogistics || reg.def.isStaticHealer) && reg.def.healAuraRadius) {
        reg.healerActive = true;
        const pHealMods = reg.team === 'ally' ? getUnitPassiveMods(reg.typeId) : { regenPerSec: 0, splashMult: 1 };
        const effRad = reg.def.healAuraRadius * (pHealMods.splashMult || 1);
        const effHeal = reg.def.healPerSec + (pHealMods.regenPerSec || 0);
        const hr2 = effRad * effRad;
        for (const ally of state.regiments) {
          if (!ally.alive || ally.team !== reg.team || ally.id === reg.id) continue;
          const regInRange = (ally.x - reg.x) ** 2 + (ally.y - reg.y) ** 2 <= hr2;
          let healedAny = false;
          let firstDead = null;
          for (const s of ally.soldiers) {
            if (!s.alive) {
              if (!firstDead) firstDead = s;
              continue;
            }
            const d2 = (s.x - reg.x) ** 2 + (s.y - reg.y) ** 2;
            if (d2 <= hr2 || regInRange) {
              if (s.hp < s.maxHp) {
                s.hp = Math.min(s.maxHp, s.hp + effHeal * dt);
                healedAny = true;
              }
            }
          }
          // Si le régiment a perdu des soldats (PV bas) et est dans la zone de soin, on accumule du soin pour les ranimer !
          if (firstDead && regInRange) {
            ally.revivePool = (ally.revivePool || 0) + effHeal * dt * 1.45;
            healedAny = true;
            const reviveThreshold = firstDead.maxHp * 0.45;
            if (ally.revivePool >= reviveThreshold) {
              ally.revivePool -= reviveThreshold;
              firstDead.alive = true;
              firstDead.hp = Math.max(10, Math.round(reviveThreshold));
              firstDead.x = ally.x + (Math.random() - 0.5) * 14;
              firstDead.y = ally.y + (Math.random() - 0.5) * 14;
            }
          }
          if (healedAny || regInRange) {
            ally.morale = Math.min(100, (ally.morale ?? 100) + reg.def.moralePerSec * dt);
          }
          if (healedAny && Math.random() < dt * 2.5) {
            state.effects.push({
              type: 'heal_plus',
              x: ally.x + (Math.random() - 0.5) * 16,
              y: ally.y + (Math.random() - 0.5) * 10,
              color: '#4ade80',
              timer: 0.75,
              maxTimer: 0.75,
            });
          }
        }
      }

      // Frappe sismique télégraphiée du Boss de Manche 3
      if (reg.def.isBoss) {
        reg.bossSlamCd = (reg.bossSlamCd ?? 5) - dt;
        if (reg.bossSlamCd <= 0) {
          const nearAlly = findNearestEnemySoldier(reg.x, reg.y, reg.team, 95);
          if (nearAlly) {
            reg.bossSlamCd = 7.5;
            state.telegraphs.push({
              x: nearAlly.soldier.x,
              y: nearAlly.soldier.y,
              radius: 44,
              damage: 135,
              timer: 2.4,
              maxTimer: 2.4,
            });
            showBanner('☠️ Le Seigneur de Guerre prépare une frappe au sol — ESQUIVEZ !', 2.4);
          }
        }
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
      const forgeDmg = reg.team === 'ally' ? (1 + state.upgrades.weapons * 0.15) * (reg.forgeBuffed ? 1.15 : 1.0) : 1.0;
      const regSpeed = reg.def.speed * stance.speedMult * buffSpeed * pMods.speedMult;

      // Régénération passive (ex: Égide Runique, Serment Royal)
      if (pMods.regenPerSec > 0) {
        for (const s of reg.soldiers) {
          if (s.alive && s.hp < s.maxHp) {
            s.hp = Math.min(s.maxHp, s.hp + pMods.regenPerSec * dt);
          }
        }
      }

      // Attaque directe d'un bâtiment ciblé (fort ennemi ou maison en garnison)
      if (reg.targetBuildingId && reg.stance !== 'retreat') {
        const b = window.GameMap.buildings.find((x) => x.id === reg.targetBuildingId && !x.destroyed);
        if (!b) {
          reg.targetBuildingId = null;
        } else {
          const T = window.GameMap.TILE;
          const bx = (b.tx + b.w / 2) * T;
          const by = (b.ty + b.h / 2) * T;
          const distB = Math.hypot(bx - reg.x, by - reg.y);
          if (distB <= reg.def.range + 26) {
            reg.path = [];
            for (const s of reg.soldiers) {
              if (!s.alive || s.cooldown > 0) continue;
              s.cooldown = reg.def.attackCooldown;
              const isSiegeOrFire = (reg.def.tags || []).includes('siege') || !!reg.def.leavesFire;
              const bDmg = reg.def.damage * forgeDmg * pMods.damageMult;
              if (reg.def.projectile) {
                state.projectiles.push({
                  type: reg.def.projectile,
                  x: s.x, y: s.y - 4, startX: s.x, startY: s.y - 4,
                  targetX: bx + (Math.random() - 0.5) * 16, targetY: by + (Math.random() - 0.5) * 16,
                  targetBuilding: b, team: reg.team, damage: bDmg,
                  splash: reg.def.splash || 0, leavesFire: !!reg.def.leavesFire,
                  isSiegeOrFire, progress: 0, duration: Math.max(0.3, distB / 135),
                });
              } else {
                damageBuilding(b, bDmg, isSiegeOrFire);
                state.effects.push({ type: 'slash', x: bx, y: by, color: '#f97316', timer: 0.2, maxTimer: 0.2 });
              }
            }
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
          if (reg.queuedWaypoints && reg.queuedWaypoints.length > 0) {
            const firstWp = reg.queuedWaypoints[0];
            if (Math.hypot(firstWp.x - reg.x, firstWp.y - reg.y) < 20) {
              reg.queuedWaypoints.shift();
            }
          }
          if (reg.path.length === 0) reg.queuedWaypoints = [];
        } else {
          const step = Math.min(dist, regSpeed * dt);
          reg.x += (dx / dist) * step;
          reg.y += (dy / dist) * step;
          regMoving = true;
        }
      } else if (reg.stance === 'attack') {
        const near = findNearestEnemySoldier(reg.x, reg.y, reg.team, reg.def.aggroRange, reg);
        if (near && near.dist > reg.def.range * 0.9) {
          const dx = near.soldier.x - reg.x;
          const dy = near.soldier.y - reg.y;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = reg.x + (dx / dist) * regSpeed * 0.7 * dt;
          const ny = reg.y + (dy / dist) * regSpeed * 0.7 * dt;
          const curTx = Math.floor(reg.x / 16), curTy = Math.floor(reg.y / 16);
          const nextTx = Math.floor(nx / 16), nextTy = Math.floor(ny / 16);
          if (window.GameMap.canStepBetween(curTx, curTy, nextTx, nextTy)) {
            reg.x = nx;
            reg.y = ny;
            regMoving = true;
          } else {
            // Contourne automatiquement un mur/obstacle au lieu de s'y bloquer !
            reg.path = window.GameMap.findPath(reg.x, reg.y, near.soldier.x, near.soldier.y);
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
        if (!window.GameMap.isWalkableWorld(goalX, goalY)) {
          goalX = reg.x;
          goalY = reg.y;
        }
        // Dégagement automatique si un soldat se retrouve dans un mur/coin
        if (!window.GameMap.isWalkableWorld(s.x, s.y)) {
          s.x += (reg.x - s.x) * Math.min(1, dt * 6);
          s.y += (reg.y - s.y) * Math.min(1, dt * 6);
        }

        let targetInfo = null;
        if (reg.stance !== 'retreat' && !reg.def.isLogistics && !reg.def.isStaticHealer) {
          const searchRange =
            reg.stance === 'defend'
              ? getRegimentEffectiveRange(reg) + 10
              : regMoving
                ? getRegimentEffectiveRange(reg) + 8
                : Math.max(reg.def.aggroRange, getRegimentEffectiveRange(reg));
          targetInfo = findNearestEnemySoldier(s.x, s.y, reg.team, searchRange, reg);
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
            // Dégagement fluide autour d'un coin de mur en glissant vers le centre du régiment
            const cx = reg.x - s.x;
            const cy = reg.y - s.y;
            const cd = Math.hypot(cx, cy) || 1;
            const gx = s.x + (cx / cd) * step;
            const gy = s.y + (cy / cd) * step;
            if (window.GameMap.isWalkableWorld(gx, gy)) {
              s.x = gx;
              s.y = gy;
            } else {
              s.x += (reg.x - s.x) * Math.min(1, dt * 5);
              s.y += (reg.y - s.y) * Math.min(1, dt * 5);
            }
          }
          s.facing = dx >= 0 ? 1 : -1;
          s.walkPhase += dt * 10;
        }

        // Bonus topographique (+30% portée par niveau de colline !), garnisons & reliques Roguelike
        const myElev = window.GameMap.getElevationWorld(s.x, s.y);
        const targetElev = targetInfo ? window.GameMap.getElevationWorld(targetInfo.soldier.x, targetInfo.soldier.y) : myElev;
        const elevDiff = myElev - targetElev;
        const effectiveRange = getRegimentEffectiveRange(reg);
        const elevDmgMult = elevDiff > 0 ? 1 + elevDiff * 0.15 : elevDiff < 0 ? 0.9 : 1.0;
        const counterMult = targetInfo ? getCounterMultiplier(reg, targetInfo.regiment) : 1.0;

        let relicDmgMult = 1.0;
        let relicCdMult = 1.0;
        if (reg.team === 'ally') {
          const rl = getRelicTotals();
          relicDmgMult += rl.allDmg;
          if (reg.typeId === 'archer' || reg.typeId === 'fire_archer') relicDmgMult += rl.archerDmg;
          if (reg.typeId === 'knight' || reg.typeId === 'runic_knight') relicDmgMult += rl.knightDmg;
          if (reg.typeId === 'infantry' || reg.typeId === 'pikeman' || reg.typeId === 'steel_phalanx' || reg.typeId === 'royal_guard') relicDmgMult += rl.infDmg;
          if (reg.typeId === 'mage' || reg.typeId === 'arcane_trebuchet') relicDmgMult += rl.mageDmg;
          if (reg.typeId === 'trebuchet' || reg.typeId === 'arcane_trebuchet') relicCdMult = 1 / (1 + rl.siegeCadence);
        } else {
          relicDmgMult = getRoundConfig(state.round).enemyDmgMult;
        }

        // Auto-attaque dès qu'un ennemi est à portée (même en déplacement ou en Défense, sauf Repli) !
        const canFireHere = !reg.garrisonId || !!reg.def.projectile;
        const canAttackNow =
          targetInfo &&
          canFireHere &&
          reg.stance !== 'retreat' &&
          !reg.def.isLogistics &&
          !reg.def.isStaticHealer &&
          targetInfo.dist <= effectiveRange + 6 &&
          s.cooldown <= 0;

        // Temps de visée / lancement (~0.9s - 1.2s) pour les unités à distance (permet le kiting & casser la vision !)
        const windupDur = reg.def.windup || 0;
        let readyToFire = false;
        if (canAttackNow && !(regMoving && windupDur > 0 && reg.path.length > 0)) {
          if (windupDur > 0) {
            s.facing = targetInfo.soldier.x >= s.x ? 1 : -1;
            s.windup = (s.windup || 0) + dt;
            if (s.windup >= windupDur) {
              s.windup = 0;
              readyToFire = true;
            }
          } else {
            readyToFire = true;
          }
        } else {
          // Mouvement forcé, perte de portée ou perte de vision -> annule la visée en cours !
          s.windup = 0;
        }

        if (readyToFire) {
          // Tirer / attaquer en forêt révèle temporairement pendant 3,5s (opportunité de riposte !)
          if (reg.isStealthed) {
            reg.stealthRevealTimer = 3.5;
            reg.isStealthed = false;
          }
          const isArcherCohesion = reg.cohesionBonus && (reg.typeId === 'archer' || reg.typeId === 'fire_archer');
          const cohesionCdMult = isArcherCohesion ? 0.85 : 1.0;
          const cohesionDmgMult = reg.cohesionBonus && !isArcherCohesion ? 1.15 : 1.0;

          s.cooldown = reg.def.attackCooldown * pMods.cooldownMult * relicCdMult * cohesionCdMult * (0.9 + Math.random() * 0.2);
          s.facing = targetInfo.soldier.x >= s.x ? 1 : -1;
          const dmg = reg.def.damage * stance.damageMult * buffDmg * forgeDmg * elevDmgMult * pMods.damageMult * counterMult * relicDmgMult * cohesionDmgMult;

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
              burnsForest: reg.team === 'ally' && reg.typeId === 'mage' && !!state.unlockedPassives.mag_wildfire,
              fireMult: pMods.fireMult,
              progress: 0,
              duration: Math.max(0.25, targetInfo.dist / (reg.def.projectile === 'fireball' ? 115 : 145)),
            });
          } else {
            if (reg.def.splash > 0) {
              const col = reg.typeId === 'runic_knight' ? '#67e8f9' : '#f97316';
              applySplashDamage(targetInfo.soldier.x, targetInfo.soldier.y, reg.def.splash * pMods.splashMult, dmg, reg.team, col);
            } else {
              applyDamage(targetInfo.soldier, targetInfo.regiment, dmg, { attackerX: s.x });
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
        if (p.targetBuilding && !p.targetBuilding.destroyed) {
          damageBuilding(p.targetBuilding, p.damage, !!p.isSiegeOrFire);
        }
        if (p.splash > 0) {
          const col = p.type === 'fireball' ? '#ff7b29' : p.type === 'boulder' ? '#94a3b8' : p.type === 'arrow' ? '#f8fafc' : '#fb923c';
          applySplashDamage(p.targetX, p.targetY, p.splash, p.damage, p.team, col, p.type === 'boulder' || p.type === 'fireball' || p.type === 'fire_arrow');
        } else if (p.targetSoldier && p.targetSoldier.alive) {
          applyDamage(p.targetSoldier, p.targetReg, p.damage, { isFire: p.type === 'fire_arrow', isRanged: true });
        }
        if (p.burnsForest && window.GameMap.isNearForest(p.targetX, p.targetY)) {
          const burned = window.GameMap.burnForestAt(p.targetX, p.targetY, 40);
          if (burned > 0) {
            state.fireZones.push({
              x: p.targetX,
              y: p.targetY,
              radius: 34,
              team: p.team,
              dps: 14,
              timer: 5.5,
              tick: 0,
            });
            showBanner(`🔥 Incendie Forestier ! (${burned} arbres brûlés — furtivité brisée !)`, 2.5);
          }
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

    // 7b. Mise à jour du Brouillard de guerre cadencée (~7 Hz pour un 60 FPS ultra stable !)
    state.fogTimer += dt;
    if (state.fogTimer >= 0.15) {
      state.fogTimer = 0;
      window.GameMap.updateFogOfWar(state.regiments, state.activeStrikes, state.capturePoints);
    }

    // 8. Fin de manche UNIQUEMENT quand le camp adverse a épuisé son Cap de génération ET toutes ses unités sur la carte !
    const aliveAllies = state.regiments.filter((r) => r.alive && r.team === 'ally').length;
    const aliveEnemies = state.regiments.filter((r) => r.alive && r.team === 'enemy').length;
    const hasProdBuilding = state.backlaneBuildings.some((b) => {
      const def = window.Backlane && window.Backlane.BUILDING_DEFS[b.typeId];
      return def && def.produces;
    });
    const alliesCanStillSpawn =
      state.backlaneUnits.length > 0 ||
      state.trainingQueue.length > 0 ||
      (hasProdBuilding && state.roundUnitsCreated < getEffectiveUnitCap());

    if (aliveAllies === 0 && !alliesCanStillSpawn) {
      state.phase = 'defeat';
      state.outcome = 'defeat';
    } else if (aliveEnemies === 0 && state.enemyReserveQueue.length === 0) {
      // En Mode PvE : INFINI ! En Mode PvP : 3 manches max
      if (state.gameMode === 'coop' || state.round < state.maxRounds) {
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
        if (reg) issueMoveOrder(reg, cmd.x, cmd.y, false, !!cmd.append);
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
      case 'upgradeBuilding':
        upgradeBacklaneBuilding(cmd.buildingId);
        break;
      case 'toggleBuildingPause':
        toggleBuildingPause(cmd.buildingId);
        break;
      case 'toggleAllProduction':
        toggleAllProduction(cmd.paused);
        break;
      case 'sellBuilding':
        sellBacklaneBuilding(cmd.buildingId);
        break;
      case 'sendSupplyCart':
        sendSupplyCart();
        break;
      case 'garrison': {
        const reg = state.regiments.find((r) => r.id === cmd.regId && r.alive && r.team === 'ally');
        const b = window.GameMap.buildings.find((x) => x.id === cmd.buildingId);
        if (reg && b) garrisonRegiment(reg, b);
        break;
      }
      case 'ungarrison': {
        const reg = state.regiments.find((r) => r.id === cmd.regId && r.alive && r.team === 'ally');
        if (reg) ungarrisonRegiment(reg);
        break;
      }
      case 'attackBuilding': {
        const reg = state.regiments.find((r) => r.id === cmd.regId && r.alive && r.team === 'ally');
        const b = window.GameMap.buildings.find((x) => x.id === cmd.buildingId && !x.destroyed);
        if (reg && b) issueAttackBuildingOrder(reg, b);
        break;
      }
      case 'skipDeploy':
        launchCombatFromDeployment();
        break;
      case 'pickDraft':
        pickDraftCard(cmd.slotIndex);
        break;
      case 'rerollDraft':
        rerollDraftSlot(cmd.slotIndex);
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
      am: state.ambiance,
      ph: state.phase,
      dt: Math.ceil(state.deployTimer || 0),
      out: state.outcome,
      blds: window.GameMap.buildings.map((b) => ({ id: b.id, hp: Math.round(b.hp), d: b.destroyed ? 1 : 0 })),
      cp: state.commanderPlayer,
      sp: state.stewardPlayer,
      g: Math.round(state.gold * 10) / 10,
      ge: Math.round(state.roundGoldEarned),
      gc: state.roundGoldCap,
      uc: state.roundUnitsCreated,
      um: state.roundUnitCap,
      er: state.enemyReserveQueue.length,
      su: Math.round(state.supply * 10) / 10,
      cps: state.capturePoints.map((c) => ({ id: c.id, o: c.owner, p: Math.round(c.progress) })),
      tg: state.telegraphs.map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), r: t.radius, tm: t.timer, mt: t.maxTimer })),
      up: state.upgrades,
      upv: state.unlockedPassives,
      arl: state.activeRelics,
      rld: state.roguelikeDraft,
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
        paused: !!b.paused,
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
    if (snap.am) state.ambiance = snap.am;
    state.phase = snap.ph;
    state.deployTimer = snap.dt ?? state.deployTimer;
    state.outcome = snap.out;
    if (snap.blds) {
      for (const sb of snap.blds) {
        const b = window.GameMap.buildings.find((x) => x.id === sb.id);
        if (b) { b.hp = sb.hp; b.destroyed = !!sb.d; }
      }
    }
    state.commanderPlayer = snap.cp;
    state.stewardPlayer = snap.sp;
    state.gold = snap.g;
    state.roundGoldEarned = snap.ge ?? state.roundGoldEarned;
    state.roundGoldCap = snap.gc ?? state.roundGoldCap;
    state.roundUnitsCreated = snap.uc ?? state.roundUnitsCreated;
    state.roundUnitCap = snap.um ?? state.roundUnitCap;
    if (snap.er !== undefined) {
      state.enemyReserveQueue.length = snap.er;
    }
    state.supply = snap.su;
    if (snap.cps) {
      for (const sc of snap.cps) {
        const cp = state.capturePoints.find((c) => c.id === sc.id);
        if (cp) { cp.owner = sc.o; cp.progress = sc.p; }
      }
    }
    state.telegraphs = (snap.tg || []).map((t) => ({ x: t.x, y: t.y, radius: t.r, timer: t.tm, maxTimer: t.mt }));
    state.upgrades = snap.up;
    state.unlockedPassives = snap.upv || {};
    state.activeRelics = snap.arl || [];
    state.roguelikeDraft = snap.rld || null;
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
    getRoundConfig,
    FRONT_PORTAL,
    state,
    resetBattle,
    launchCombatFromDeployment,
    startNextRoundAfterSwitch,
    pickDraftCard,
    rerollDraftSlot,
    getGoldIncomePerSec,
    getEffectiveGoldCap,
    getEffectiveUnitCap,
    getRegimentEffectiveRange,
    getSupplyIncomePerSec,
    getUpgradeCost,
    getUnitPassiveMods,
    startPassiveResearch,
    placeBacklaneBuilding,
    upgradeBacklaneBuilding,
    sellBacklaneBuilding,
    sendSupplyCart,
    garrisonRegiment,
    ungarrisonRegiment,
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
