// Carte Backlane dédiée à l'Intendant ("Le Domaine") :
// Placement de Mines/Fermes & bâtiments de recrutement, génération automatique de troupes,
// marche physique des unités jusqu'au Portail Arcanique -> téléportation vers le Front !
window.Backlane = (function () {
  const WIDTH = 32;
  const HEIGHT = 22;
  const TILE = 16;

  // Coordonnées du Portail sur la Backlane (place est)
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
      goldPerSec: 4.5,
      produces: null,
      interval: 0,
      desc: '+4,5 Or/sec (jusqu\'au cap de la manche)',
    },
    barracks: {
      id: 'barracks',
      name: 'Caserne',
      icon: '⚔️',
      sprite: 'bl_barracks',
      cost: 90,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'infantry',
      interval: 16,
      desc: 'Génère des Fantassins toutes les 16s vers le Portail',
    },
    archery: {
      id: 'archery',
      name: 'Camp d\'Archers',
      icon: '🏹',
      sprite: 'bl_archery',
      cost: 100,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'archer',
      interval: 18,
      desc: 'Génère des Archers toutes les 18s vers le Portail',
    },
    stables: {
      id: 'stables',
      name: 'Écurie',
      icon: '🐴',
      sprite: 'bl_stables',
      cost: 135,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'knight',
      interval: 22,
      desc: 'Génère des Chevaliers toutes les 22s vers le Portail',
    },
    mage_tower: {
      id: 'mage_tower',
      name: 'Tour de Mage',
      icon: '🔮',
      sprite: 'bl_mage_tower',
      cost: 145,
      w: 2,
      h: 2,
      goldPerSec: 0,
      produces: 'mage',
      interval: 24,
      desc: 'Génère un Archimage toutes les 24s vers le Portail',
    },
  };

  const grid = [];
  const buildable = [];
  const trees = [];

  function seededRandom(x, y) {
    const n = Math.sin(x * 91.7 + y * 213.3) * 43758.5453;
    return n - Math.floor(n);
  }

  function buildMap() {
    grid.length = 0;
    buildable.length = 0;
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

    // Grande allée pavée centrale menant au Portail Arcanique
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

    // Petits chemins de terre nord/sud
    for (let y = 4; y <= 17; y++) {
      grid[y][11] = 'dirt';
      grid[y][19] = 'dirt';
    }

    // Arbres en bordure du Domaine
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (x <= 1 || y <= 1 || x >= WIDTH - 2 || y >= HEIGHT - 2) {
          trees.push({ tx: x, ty: y });
          buildable[y][x] = false;
        }
      }
    }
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

    // Ne doit pas chevaucher un autre bâtiment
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
    trees,
    seededRandom,
    buildMap,
    canPlaceBuilding,
  };
})();
