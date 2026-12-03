// Carte Backlane dédiée à l'Intendant ("Le Domaine" — v0.5.0) :
// Filons d'Or (+50% mines), Forge de synergie (+15% stats aux bâtiments adjacents),
// Amélioration/Vente, Chariot de Ravitaillement & Portail vers le Front !
window.Backlane = (function () {
  const WIDTH = 32;
  const HEIGHT = 22;
  const TILE = 16;

  const PORTAL_TILE = { x: 26, y: 10, w: 2, h: 2 };
  const PORTAL_WORLD = { x: (PORTAL_TILE.x + 1) * TILE, y: (PORTAL_TILE.y + 1) * TILE };

  const BUILDING_DEFS = {
    mine: {
      id: 'mine',
      name: 'Ferme & Mine',
      icon: '🌾',
      sprite: 'bl_mine',
      cost: 75,
      w: 2,
      h: 2,
      goldPerSec: 3.5, // +50% sur Filon d'Or !
      produces: null,
      interval: 0,
      desc: '+3,5 Or/sec (+50% sur un Filon d\'Or doré !)',
    },
    forge: {
      id: 'forge',
      name: 'Forge Synergie',
      icon: '🔥',
      sprite: 'bl_forge',
      cost: 85,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: null,
      interval: 0,
      isSynergyForge: true,
      desc: 'Donne +15% PV & +15% Dégâts aux bâtiments de troupes adjacents !',
    },
    barracks: {
      id: 'barracks',
      name: 'Caserne',
      icon: '⚔️',
      sprite: 'bl_barracks',
      cost: 85,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'infantry',
      interval: 20,
      desc: 'Génère des Fantassins toutes les 20s',
    },
    pikemen_camp: {
      id: 'pikemen_camp',
      name: 'Camp Piquiers',
      icon: '🔱',
      sprite: 'bl_barracks',
      cost: 90,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'pikeman',
      interval: 21,
      desc: 'Génère des Piquiers (anti-cavalerie & anti-troll)',
    },
    archery: {
      id: 'archery',
      name: 'Camp Archers',
      icon: '🏹',
      sprite: 'bl_archery',
      cost: 95,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'archer',
      interval: 21,
      desc: 'Génère des Archers toutes les 21s',
    },
    stables: {
      id: 'stables',
      name: 'Écurie',
      icon: '🐴',
      sprite: 'bl_stables',
      cost: 125,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'knight',
      interval: 25,
      desc: 'Génère des Chevaliers toutes les 25s',
    },
    siege_workshop: {
      id: 'siege_workshop',
      name: 'Atelier Siège',
      icon: '🪨',
      sprite: 'bl_siege',
      cost: 135,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'trebuchet',
      interval: 29,
      desc: 'Génère un Trébuchet (longue portée anti-bâtiment)',
    },
    mage_tower: {
      id: 'mage_tower',
      name: 'Tour de Mage',
      icon: '🔮',
      sprite: 'bl_mage_tower',
      cost: 135,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'mage',
      interval: 26,
      desc: 'Génère un Archimage toutes les 26s',
    },
    witcher_lodge: {
      id: 'witcher_lodge',
      name: 'Loge Sorceleur',
      icon: '🐺',
      sprite: 'bl_stables',
      cost: 125,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'witcher',
      interval: 27,
      desc: 'Génère un Sorceleur (tueur de Trolls & Boss)',
    },
    chapel: {
      id: 'chapel',
      name: 'Chapelle',
      icon: '⛪',
      sprite: 'bl_chapel',
      cost: 105,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'healer',
      interval: 25,
      desc: 'Génère un Prêtre Guérisseur (soin statique lent en zone)',
    },
  };

  const grid = [];
  const buildable = [];
  const goldVeins = []; // { tx, ty } — emplacements riches en or (+50% sur mines)
  const trees = [];

  function seededRandom(x, y) {
    const n = Math.sin(x * 91.7 + y * 213.3) * 43758.5453;
    return n - Math.floor(n);
  }

  function buildMap() {
    grid.length = 0;
    buildable.length = 0;
    goldVeins.length = 0;
    trees.length = 0;

    for (let y = 0; y < HEIGHT; y++) {
      const row = [];
      const bRow = [];
      for (let x = 0; x < WIDTH; x++) {
        const isBorder = x <= 1 || y <= 1 || x >= WIDTH - 2 || y >= HEIGHT - 2;
        row.push('grass');
        bRow.push(!isBorder);
      }
      grid.push(row);
      buildable.push(bRow);
    }

    // Allée pavée vers le Portail
    for (let x = 4; x <= 28; x++) {
      for (let y = 10; y <= 11; y++) {
        grid[y][x] = 'cobble';
        buildable[y][x] = false;
      }
    }

    // Place pavée autour du Portail
    for (let y = 8; y <= 13; y++) {
      for (let x = 24; x <= 29; x++) {
        grid[y][x] = 'cobble';
        buildable[y][x] = false;
      }
    }

    // Chemins secondaires
    for (let y = 4; y <= 17; y++) {
      grid[y][11] = 'dirt';
      grid[y][19] = 'dirt';
    }

    // 4 Filons d'Or (zones 2x2 dorées donnant +50% aux Mines/Fermes posées dessus !)
    const veinSpots = [
      [4, 4], [5, 4], [4, 5], [5, 5],
      [4, 15], [5, 15], [4, 16], [5, 16],
      [14, 4], [15, 4], [14, 5], [15, 5],
      [14, 15], [15, 15], [14, 16], [15, 16],
    ];
    for (const [vx, vy] of veinSpots) {
      grid[vy][vx] = 'gold_vein';
      goldVeins.push({ tx: vx, ty: vy });
    }

    // Arbres en bordure
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (x <= 1 || y <= 1 || x >= WIDTH - 2 || y >= HEIGHT - 2) {
          trees.push({ tx: x, ty: y });
          buildable[y][x] = false;
        }
      }
    }
  }

  function isOnGoldVein(tx, ty, w = 2, h = 2) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (grid[ty + dy] && grid[ty + dy][tx + dx] === 'gold_vein') return true;
      }
    }
    return false;
  }

  function hasAdjacentForge(building, allBuildings) {
    const def = BUILDING_DEFS[building.typeId];
    if (!def || !def.produces) return false;
    for (const other of allBuildings) {
      if (other.id === building.id) continue;
      const oDef = BUILDING_DEFS[other.typeId];
      if (!oDef || !oDef.isSynergyForge) continue;
      // Distance bord-à-bord <= 1 tuile
      const nearX = building.tx <= other.tx + oDef.w + 1 && building.tx + def.w + 1 >= other.tx;
      const nearY = building.ty <= other.ty + oDef.h + 1 && building.ty + def.h + 1 >= other.ty;
      if (nearX && nearY) return true;
    }
    return false;
  }

  function canPlaceBuilding(typeId, tx, ty, existingBuildings) {
    const def = BUILDING_DEFS[typeId];
    if (!def) return false;
    if (tx < 2 || ty < 2 || tx + def.w > WIDTH - 2 || ty + def.h > HEIGHT - 2) return false;

    for (let dy = 0; dy < def.h; dy++) {
      for (let dx = 0; dx < def.w; dx++) {
        if (!buildable[ty + dy][tx + dx]) return false;
      }
    }

    for (const b of existingBuildings) {
      const bDef = BUILDING_DEFS[b.typeId];
      if (!bDef) continue;
      const overlap =
        tx < b.tx + bDef.w &&
        tx + def.w > b.tx &&
        ty < b.ty + bDef.h &&
        ty + def.h > b.ty;
      if (overlap) return false;
    }

    return true;
  }

  return {
    WIDTH,
    HEIGHT,
    TILE,
    PORTAL_TILE,
    PORTAL_WORLD,
    BUILDING_DEFS,
    grid,
    buildable,
    goldVeins,
    trees,
    seededRandom,
    buildMap,
    isOnGoldVein,
    hasAdjacentForge,
    canPlaceBuilding,
  };
})();
