// Générateur de sprites & tuiles Pixel Art 16-bit (rendu net sans flou)
window.Sprites = (function () {
  const P = window.PALETTE;
  const TILE = 16; // 16x16 pixels logiques par tuile

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  // Dessine un sprite à partir d'une grille de caractères (pixel art exact)
  function fromGrid(grid, colors, scale = 1) {
    const h = grid.length;
    const w = grid[0].length;
    const { c, ctx } = createCanvas(w * scale, h * scale);
    for (let y = 0; y < h; y++) {
      const row = grid[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (ch !== '.' && colors[ch]) {
          ctx.fillStyle = colors[ch];
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
    return c;
  }

  const cache = {
    tiles: {},
    buildings: {},
    units: {},
  };

  function buildTiles() {
    // 4 variantes d'herbe
    for (let v = 0; v < 4; v++) {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.grassBase);
      if (v === 1) {
        px(ctx, 3, 4, 2, 1, P.grassLight);
        px(ctx, 4, 3, 1, 2, P.grassDark);
        px(ctx, 11, 11, 2, 1, P.grassLight);
        px(ctx, 12, 10, 1, 2, P.grassDark);
      } else if (v === 2) {
        px(ctx, 2, 11, 1, 2, P.grassDark);
        px(ctx, 3, 12, 1, 1, P.grassLight);
        px(ctx, 10, 4, 2, 2, P.grassLight);
        px(ctx, 11, 3, 1, 1, P.flowerYellow);
      } else if (v === 3) {
        px(ctx, 6, 7, 1, 2, P.grassDark);
        px(ctx, 7, 6, 1, 2, P.grassLight);
        px(ctx, 13, 3, 1, 1, P.flowerWhite);
      }
      cache.tiles['grass_' + v] = c;
    }

    // Terre battue
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.dirtBase);
      px(ctx, 2, 3, 3, 2, P.dirtLight);
      px(ctx, 10, 10, 3, 2, P.dirtDark);
      px(ctx, 6, 12, 2, 1, P.dirtLight);
      px(ctx, 12, 4, 2, 1, P.dirtDark);
      cache.tiles.dirt = c;
    }

    // Pavés médiévaux (style image de référence)
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.cobbleMortar);
      const stones = [
        [1, 1, 6, 4, P.cobbleBase], [8, 1, 7, 4, P.cobbleLight],
        [1, 6, 4, 4, P.cobbleLight], [6, 6, 6, 4, P.cobbleBase], [13, 6, 2, 4, P.cobbleDark],
        [1, 11, 7, 4, P.cobbleBase], [9, 11, 6, 4, P.cobbleDark],
      ];
      for (const [x, y, w, h, col] of stones) {
        px(ctx, x, y, w, h, col);
        px(ctx, x, y, w, 1, P.cobbleLight);
      }
      cache.tiles.cobble = c;
    }

    // Sol camp ennemi
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.evilGround);
      px(ctx, 2, 2, 4, 2, P.evilGroundDark);
      px(ctx, 10, 9, 4, 3, P.evilGroundDark);
      px(ctx, 5, 12, 2, 1, '#756d66');
      cache.tiles.evil = c;
    }

    // Eau (2 frames pour légère animation)
    for (let f = 0; f < 2; f++) {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.waterBase);
      const shift = f * 4;
      px(ctx, (2 + shift) % 13, 4, 4, 1, P.waterLight);
      px(ctx, (8 + shift) % 13, 11, 4, 1, P.waterLight);
      px(ctx, (5 + shift) % 13, 8, 3, 1, P.waterDeep);
      cache.tiles['water_' + f] = c;
    }

    // Pont en bois horizontal (avec planches et rambardes comme sur l'image)
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 0, 16, 16, P.woodPlank);
      for (let x = 0; x < 16; x += 4) {
        px(ctx, x, 0, 1, 16, P.woodDark);
        px(ctx, x + 1, 1, 2, 14, P.woodBase);
        px(ctx, x + 1, 2, 1, 12, P.woodLight);
      }
      cache.tiles.bridge = c;
    }

    // Rambarde haute / basse de pont
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      ctx.drawImage(cache.tiles.bridge, 0, 0);
      px(ctx, 0, 0, 16, 3, P.woodDark);
      px(ctx, 0, 1, 16, 1, P.woodLight);
      px(ctx, 2, 0, 2, 4, P.outline);
      px(ctx, 12, 0, 2, 4, P.outline);
      cache.tiles.bridgeTop = c;
    }
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      ctx.drawImage(cache.tiles.bridge, 0, 0);
      px(ctx, 0, 13, 16, 3, P.woodDark);
      px(ctx, 0, 14, 16, 1, P.woodLight);
      px(ctx, 2, 12, 2, 4, P.outline);
      px(ctx, 12, 12, 2, 4, P.outline);
      cache.tiles.bridgeBottom = c;
    }

    // Arbre pin touffu (16x22)
    {
      const { c, ctx } = createCanvas(16, 22);
      // Ombre
      px(ctx, 3, 18, 10, 3, P.shadow);
      // Tronc
      px(ctx, 6, 15, 4, 5, P.outline);
      px(ctx, 7, 15, 2, 4, P.woodDark);
      // Feuillage en 3 étages avec contour net
      const layers = [
        [2, 10, 12, 6],
        [3, 5, 10, 6],
        [5, 1, 6, 5],
      ];
      for (const [x, y, w, h] of layers) {
        px(ctx, x - 1, y, w + 2, h, P.outline);
        px(ctx, x, y - 1, w, h + 2, P.outline);
      }
      px(ctx, 2, 10, 12, 6, P.grassDeep);
      px(ctx, 3, 10, 10, 4, P.grassDark);
      px(ctx, 3, 5, 10, 6, P.grassDark);
      px(ctx, 4, 5, 8, 4, P.grassBase);
      px(ctx, 5, 1, 6, 5, P.grassBase);
      px(ctx, 6, 2, 4, 2, P.grassLight);
      cache.tiles.tree = c;
    }

    // Rocher
    {
      const { c, ctx } = createCanvas(16, 16);
      px(ctx, 3, 11, 10, 3, P.shadow);
      px(ctx, 3, 5, 10, 7, P.outline);
      px(ctx, 4, 4, 8, 9, P.outline);
      px(ctx, 4, 5, 8, 7, P.cobbleDark);
      px(ctx, 5, 5, 6, 4, P.cobbleBase);
      px(ctx, 5, 5, 3, 2, P.cobbleLight);
      cache.tiles.rock = c;
    }

    // Mur en pierre (barricade village)
    {
      const { c, ctx } = createCanvas(TILE, TILE);
      px(ctx, 0, 3, 16, 11, P.outline);
      px(ctx, 1, 4, 14, 9, P.stoneDark);
      px(ctx, 1, 4, 14, 4, P.stoneWall);
      px(ctx, 4, 4, 1, 9, P.outline);
      px(ctx, 11, 4, 1, 9, P.outline);
      px(ctx, 1, 8, 14, 1, P.outline);
      cache.tiles.wall = c;
    }
  }

  function buildBuildings() {
    // Maison médiévale à colombages (48x48 = 3x3 tuiles, style auberge de l'image)
    function makeHouse(roofCol, roofLight, bannerCol) {
      const { c, ctx } = createCanvas(48, 48);
      // Ombre au sol
      px(ctx, 4, 42, 42, 5, P.shadow);
      // Murs en plâtre + colombages
      px(ctx, 4, 22, 40, 22, P.outline);
      px(ctx, 6, 24, 36, 18, P.plaster);
      px(ctx, 6, 38, 36, 4, P.plasterShadow);
      // Poutres colombages
      px(ctx, 6, 24, 2, 18, P.woodDark);
      px(ctx, 40, 24, 2, 18, P.woodDark);
      px(ctx, 18, 24, 2, 18, P.woodDark);
      px(ctx, 28, 24, 2, 18, P.woodDark);
      px(ctx, 6, 31, 36, 2, P.woodDark);
      // Porte en bois
      px(ctx, 20, 33, 8, 10, P.outline);
      px(ctx, 21, 34, 6, 9, P.woodBase);
      px(ctx, 25, 38, 1, 1, P.allyGold);
      // Fenêtres
      px(ctx, 9, 34, 6, 5, P.outline);
      px(ctx, 10, 35, 4, 3, '#72c2e8');
      px(ctx, 33, 34, 6, 5, P.outline);
      px(ctx, 34, 35, 4, 3, '#72c2e8');
      // Toit pentu pixel art
      for (let i = 0; i < 18; i++) {
        const inset = Math.max(0, 14 - i);
        const y = 6 + i;
        px(ctx, 2 + inset, y, 44 - inset * 2, 1, P.outline);
        if (i > 1 && i < 17) {
          px(ctx, 4 + inset, y, 40 - inset * 2, 1, i % 3 === 0 ? roofLight : roofCol);
        }
      }
      // Cheminée
      px(ctx, 34, 4, 7, 10, P.outline);
      px(ctx, 35, 5, 5, 8, P.stoneWall);
      // Bannière d'équipe
      if (bannerCol) {
        px(ctx, 10, 25, 5, 8, P.outline);
        px(ctx, 11, 26, 3, 6, bannerCol);
        px(ctx, 12, 27, 1, 3, P.allyGold);
      }
      return c;
    }

    cache.buildings.houseAlly = makeHouse(P.roofBrown, P.roofBrownLight, P.allyPrimary);
    cache.buildings.houseRed = makeHouse(P.roofRed, P.roofRedLight, P.allyPrimary);

    // Fort ennemi (48x48 pierre sombre + bannières rouges)
    {
      const { c, ctx } = createCanvas(48, 48);
      px(ctx, 3, 42, 42, 5, P.shadow);
      px(ctx, 4, 10, 40, 34, P.outline);
      px(ctx, 6, 12, 36, 30, P.evilStone);
      // Créneaux
      for (let x = 4; x < 44; x += 8) {
        px(ctx, x, 6, 6, 6, P.outline);
        px(ctx, x + 1, 7, 4, 5, '#646475');
      }
      // Grande porte sombre
      px(ctx, 17, 26, 14, 17, P.outline);
      px(ctx, 19, 28, 10, 15, '#2b1b20');
      px(ctx, 23, 28, 2, 15, P.outline);
      // Bannières ennemies
      px(ctx, 9, 18, 6, 12, P.outline);
      px(ctx, 10, 19, 4, 10, P.evilBanner);
      px(ctx, 33, 18, 6, 12, P.outline);
      px(ctx, 34, 19, 4, 10, P.evilBanner);
      cache.buildings.enemyFort = c;
    }

    // --- BÂTIMENTS CONSTRUCTIBLES BACKLANE (32x32 = 2x2 tuiles) ---
    function makeBacklaneBuilding(roofCol, roofLight, emblemCol, drawEmblem) {
      const { c, ctx } = createCanvas(32, 32);
      px(ctx, 2, 27, 28, 4, P.shadow);
      px(ctx, 3, 14, 26, 15, P.outline);
      px(ctx, 5, 16, 22, 11, P.plaster);
      px(ctx, 5, 24, 22, 3, P.plasterShadow);
      px(ctx, 5, 16, 2, 11, P.woodDark);
      px(ctx, 25, 16, 2, 11, P.woodDark);
      // Porte
      px(ctx, 13, 21, 6, 7, P.outline);
      px(ctx, 14, 22, 4, 6, P.woodBase);
      // Toit
      for (let i = 0; i < 12; i++) {
        const inset = Math.max(0, 9 - i);
        const y = 3 + i;
        px(ctx, 2 + inset, y, 28 - inset * 2, 1, P.outline);
        if (i > 1 && i < 11) {
          px(ctx, 4 + inset, y, 24 - inset * 2, 1, i % 3 === 0 ? roofLight : roofCol);
        }
      }
      if (drawEmblem) drawEmblem(ctx, emblemCol);
      return c;
    }

    // Mine / Ferme d'Or
    cache.buildings.bl_mine = makeBacklaneBuilding('#b5892b', '#e0b34c', P.allyGold, (ctx) => {
      px(ctx, 6, 18, 5, 5, P.outline);
      px(ctx, 7, 19, 3, 3, '#facc15');
      px(ctx, 21, 18, 5, 5, P.outline);
      px(ctx, 22, 19, 3, 3, '#facc15');
    });

    // Caserne (Fantassins)
    cache.buildings.bl_barracks = makeBacklaneBuilding('#2f5fb8', '#5287e6', P.allyPrimary, (ctx) => {
      px(ctx, 7, 17, 4, 6, P.outline);
      px(ctx, 8, 18, 2, 4, '#cbd5e1');
      px(ctx, 21, 17, 4, 6, P.outline);
      px(ctx, 22, 18, 2, 4, '#2f78d6');
    });

    // Camp d'Archers
    cache.buildings.bl_archery = makeBacklaneBuilding('#2f7d4c', '#4ca66c', '#22c55e', (ctx) => {
      // Cible de tir à l'arc
      px(ctx, 20, 17, 6, 6, P.outline);
      px(ctx, 21, 18, 4, 4, '#f8fafc');
      px(ctx, 22, 19, 2, 2, '#ef4444');
    });

    // Écurie (Chevaliers)
    cache.buildings.bl_stables = makeBacklaneBuilding('#8b522c', '#b36e3e', '#d9c5a3', (ctx) => {
      px(ctx, 6, 19, 6, 6, P.outline);
      px(ctx, 7, 20, 4, 4, '#facc15');
      px(ctx, 20, 19, 6, 6, P.outline);
      px(ctx, 21, 20, 4, 4, '#d9c5a3');
    });

    // Tour de Mage
    {
      const { c, ctx } = createCanvas(32, 32);
      px(ctx, 5, 27, 22, 4, P.shadow);
      px(ctx, 8, 12, 16, 17, P.outline);
      px(ctx, 10, 14, 12, 13, '#6d6f85');
      px(ctx, 10, 14, 4, 13, '#888ba3');
      // Toit pointu violet
      for (let i = 0; i < 12; i++) {
        const half = Math.min(11, Math.floor(i * 0.95) + 1);
        px(ctx, 16 - half, 2 + i, half * 2, 1, P.outline);
        if (i > 1 && i < 11) {
          px(ctx, 16 - half + 2, 2 + i, Math.max(1, half * 2 - 4), 1, i % 3 === 0 ? '#8f5cff' : '#5b3cc4');
        }
      }
      // Cristal brillant
      px(ctx, 14, 17, 4, 5, P.outline);
      px(ctx, 15, 18, 2, 3, P.arcaneLight);
      cache.buildings.bl_mage_tower = c;
    }

    // Forge de Synergie (Backlane — booste les bâtiments adjacents)
    cache.buildings.bl_forge = makeBacklaneBuilding('#475569', '#64748b', '#ff7b29', (ctx) => {
      px(ctx, 7, 18, 6, 5, P.outline);
      px(ctx, 8, 19, 4, 3, '#ff7b29');
      px(ctx, 9, 19, 2, 2, '#ffe066');
      px(ctx, 20, 19, 5, 4, P.outline);
      px(ctx, 21, 20, 3, 2, '#94a3b8');
    });

    // Atelier de Siège (Trébuchets & Piquiers)
    cache.buildings.bl_siege = makeBacklaneBuilding('#7c2d12', '#9a3412', P.woodLight, (ctx) => {
      px(ctx, 7, 17, 18, 2, P.outline);
      px(ctx, 8, 18, 16, 1, P.woodLight);
      px(ctx, 21, 19, 5, 5, P.outline);
      px(ctx, 22, 20, 3, 3, '#94a3b8');
    });

    // Chapelle de Guérison (Backlane — génère le Prêtre Guérisseur)
    cache.buildings.bl_chapel = makeBacklaneBuilding('#e2e8f0', '#f8fafc', '#22c55e', (ctx) => {
      px(ctx, 14, 15, 4, 8, P.outline);
      px(ctx, 15, 16, 2, 6, '#4ade80');
      px(ctx, 12, 17, 8, 4, P.outline);
      px(ctx, 13, 18, 6, 2, '#4ade80');
    });

    // Filon d'Or (tuile 16x16 pour la Backlane)
    {
      const { c, ctx } = createCanvas(16, 16);
      px(ctx, 0, 0, 16, 16, P.grassBase);
      px(ctx, 2, 3, 12, 10, P.outline);
      px(ctx, 3, 4, 10, 8, '#6b7280');
      px(ctx, 4, 5, 3, 3, '#facc15');
      px(ctx, 9, 7, 3, 3, '#fde047');
      px(ctx, 6, 9, 2, 2, '#f59e0b');
      cache.tiles.gold_vein = c;
    }

    // Portail Arcanique (32x32 arche en pierre + vortex)
    {
      const { c, ctx } = createCanvas(32, 32);
      px(ctx, 3, 27, 26, 4, P.shadow);
      // Arche de pierre
      px(ctx, 4, 4, 24, 24, P.outline);
      px(ctx, 6, 6, 20, 22, P.stoneDark);
      px(ctx, 6, 6, 20, 4, P.stoneWall);
      // Intérieur vortex magique
      px(ctx, 9, 9, 14, 19, '#3b1d7a');
      px(ctx, 11, 11, 10, 15, '#7c3aed');
      px(ctx, 13, 13, 6, 11, '#67e8f9');
      px(ctx, 15, 15, 2, 7, '#ffffff');
      cache.buildings.portal = c;
    }
  }

  function buildUnits() {
    // 1. Fantassin allié 16x16 détaillé (heaume à panache, grand bouclier héraldique, épée)
    const infantryGrid = [
      '......oooo......',
      '.....oBBBBoo....',
      '....oSSSSSSo....',
      '....oSSffSSo....',
      '....oSffffSo....',
      '.....oooooo.....',
      '..oooBBBBBBoo.oW',
      '.oCCgBBBBBBBo.oW',
      '.oCgBBBBBBBBooW.',
      '.oCCgBBBBBBBoW..',
      '.oCCCBBBBBBoo...',
      '..oooBBBBBBoo...',
      '....oSS..SSo....',
      '....oBB..BBo....',
      '....ooo..ooo....',
      '................',
    ];
    cache.units.infantry = fromGrid(infantryGrid, {
      o: P.outline, S: '#cbd5e1', f: '#f5cfa0', B: P.allyPrimary,
      C: '#334155', g: P.allyGold, W: '#f1f5f9',
    });

    // 2. Archer allié 16x16 détaillé (capuche forestière, carquois, grand arc courbé)
    const archerGrid = [
      '.....oooooo.....',
      '....oGGGGGGoo...',
      '...oGGffffGGo...',
      '...oGGffffGo....',
      '....oooooooo....',
      '..oQoBBBBBBooW..',
      '..oQoGBBBBBBo.W.',
      '..oQoGBBBBBBo..W',
      '...ooBBBBBBBo.W.',
      '....oGGGGGGooW..',
      '....oBB..BBo....',
      '....oGG..GGo....',
      '....ooo..ooo....',
      '................',
      '................',
      '................',
    ];
    cache.units.archer = fromGrid(archerGrid, {
      o: P.outline, G: '#2f855a', f: '#f5cfa0', B: P.allyPrimary, W: P.woodLight, Q: '#92400e',
    });

    // 3. Chevalier monté 16x16 détaillé (destrier caparaçonné, lance, heaume à plumet)
    const knightGrid = [
      '.....oBBBBoo....',
      '....oSSSSSSo....',
      '....oSSffSSo..oW',
      '.....oooooo...oW',
      '....oBBBBBBoo.oW',
      '..ooBBBBBBBBooW.',
      '.oHHgBBBBBBBooW.',
      '.oHHHHHHHHHHHo..',
      '.oHHBBBBBBBBHo..',
      '.oHHHoHHHHHoHo..',
      '..oooo....oooo..',
      '..oHHo....oHHo..',
      '..oSSo....oSSo..',
      '...oo......oo...',
      '................',
      '................',
    ];
    cache.units.knight = fromGrid(knightGrid, {
      o: P.outline, S: '#e2e8f0', f: '#f5cfa0', B: P.allyPrimary,
      H: '#d9c5a3', g: P.allyGold, W: '#f8fafc',
    });

    // 4. Mage unique 16x16 détaillé (grand chapeau pointu, cape brodée d'or, bâton arcanique)
    const mageGrid = [
      '......oooo......',
      '.....oPPPPo.....',
      '....oPPggPPo....',
      '..ooPPPPPPPPoo..',
      '....oPffffPo..oC',
      '....oPPPPPoo.oCC',
      '...oPPPPPPPo.oCo',
      '...oPPgPPgPo.oWo',
      '...oPPPPPPPo.oWo',
      '..oPPPPPPPPPo.Wo',
      '..oPPgPPPPgPo.Wo',
      '...oPP....PPo.Wo',
      '...ooo....ooo.o.',
      '................',
      '................',
      '................',
    ];
    cache.units.mage = fromGrid(mageGrid, {
      o: P.outline, P: '#5b3cc4', f: '#f5cfa0', g: P.allyGold,
      C: P.arcaneLight, W: P.woodBase,
    });

    // 5. FUSION : Chevaliers Runiques (Chevaliers + Mage)
    const runicKnightGrid = [
      '.....oooo.....',
      '....oCCCCo....',
      '....oCggCo....',
      '....oPPPPooC..',
      '..oooPPPPooC..',
      '.oHHHPPPPooC..',
      '.oHHHHHHHHHo..',
      '.oHHHoHHHHHo..',
      '..ooo..oooo...',
      '..oHo..oHo....',
      '..oo....oo....',
      '..............',
    ];
    cache.units.runic_knight = fromGrid(runicKnightGrid, {
      o: P.outline, C: P.arcaneLight, g: P.allyGold, P: P.arcane, H: '#cbd5e1',
    });

    // 6. FUSION : Archers Incendiaires (Archers + Mage)
    const fireArcherGrid = [
      '....oooo....',
      '...oRRRRoo..',
      '...oRffRo...',
      '....oooo....',
      '...oRRRRooF.',
      '..oGRRRRoWF.',
      '..oGRRRRooW.',
      '...oRRRRooW.',
      '...oR..Ro...',
      '...oo..oo...',
      '............',
      '............',
    ];
    cache.units.fire_archer = fromGrid(fireArcherGrid, {
      o: P.outline, R: '#c2410c', G: P.allyGold, f: '#f5cfa0',
      W: P.woodLight, F: P.fireBright,
    });

    // 7. FUSION : Garde Royale (Fantassins + Chevaliers)
    const royalGuardGrid = [
      '....oooo....',
      '...oGGGGoo..',
      '...oGffGo...',
      '....oooo....',
      '..ooGGGGoo..',
      '.oGBBBBBBoW.',
      '.oGgBBBBBoW.',
      '.oGBBBBBoo..',
      '..ooBBBBoo..',
      '...oG..Go...',
      '...oo..oo...',
      '............',
    ];
    cache.units.royal_guard = fromGrid(royalGuardGrid, {
      o: P.outline, G: P.allyGold, f: '#f5cfa0', B: '#1d4ed8',
      g: '#fef08a', W: '#f8fafc',
    });

    // DRAGON ALLIÉ (vue du dessus, 24x18 pour le Souffle de Dragon)
    const dragonGrid = [
      '..........oooo..........',
      '.........oRRRRo.........',
      '........oRRyyRRo........',
      '..ooo...oRRRRRRo...ooo..',
      '.oRRRo..oRRggRRo..oRRRo.',
      'oRRRRRoooRRRRRRoooRRRRRo',
      'oRRRRRRRRRRRRRRRRRRRRRRo',
      '.oRRRRRRRRggggRRRRRRRRo.',
      '..oRRRRRRRRRRRRRRRRRRo..',
      '...oooRRRRRRRRRRRRooo...',
      '......oooRRRRRRooo......',
      '.........oRRRRo.........',
      '.........oRggRo.........',
      '..........oRRo..........',
      '..........oRRo..........',
      '...........oo...........',
    ];
    cache.units.dragon = fromGrid(dragonGrid, {
      o: P.outline, R: '#dc2626', g: '#f59e0b', y: '#fef08a',
    }, 2);

    // ENNEMIS : Orque Fantassin
    const orcGrid = [
      '....oooo....',
      '...oGGGGoo..',
      '...oGrrGo...',
      '....oooo....',
      '..ooRRRRoo..',
      '.oDDRRRRRoW.',
      '.oDDRRRRRoW.',
      '..ooRRRRoo..',
      '...oD..Do...',
      '...oo..oo...',
      '............',
      '............',
    ];
    cache.units.orc_infantry = fromGrid(orcGrid, {
      o: P.outline, G: P.orcSkin, r: '#ff3b3b', R: P.enemyPrimary,
      D: '#3b3238', W: '#94a3b8',
    });

    // ENNEMIS : Archer Orque
    const orcArcherGrid = [
      '....oooo....',
      '...oDDDDoo..',
      '...oGrrGo...',
      '....oooo....',
      '...oRRRRoo..',
      '..oDRRRRoW..',
      '..oDRRRRooW.',
      '...oRRRRooW.',
      '...oD..Do...',
      '...oo..oo...',
      '............',
      '............',
    ];
    cache.units.orc_archer = fromGrid(orcArcherGrid, {
      o: P.outline, G: P.orcSkin, r: '#ff3b3b', R: P.enemyDark,
      D: '#3b3238', W: P.woodDark,
    });

    // ENNEMIS : Troll de Siège (18x18 massif)
    const trollGrid = [
      '.....oooooo.....',
      '....oGGGGGGoo...',
      '...oGGrGGrGGo...',
      '...oGGGGGGGGoo..',
      '..ooGGGGGGGGoo..',
      '.oGGGGDDDDGGGoo.',
      '.oGGGDDDDDDGGGoW',
      '.oGGGGDDDDGGGooW',
      '..oGGGGGGGGGooW.',
      '..oGGGooooGGGo..',
      '..oGGGo..oGGGo..',
      '..oooo....oooo..',
    ];
    cache.units.troll = fromGrid(trollGrid, {
      o: P.outline, G: '#6b7d65', r: '#ff4444', D: '#4a3531', W: P.woodDark,
    });

    // NOUVELLES UNITÉS ALLIÉES v0.5.0 :
    // Piquier (longue lance anti-cavalerie / anti-troll)
    const pikemanGrid = [
      '....oooo...W',
      '...oSSSSo..W',
      '...oSffSo..W',
      '....oooo...W',
      '..ooBBBBoo.W',
      '..oBBBBBBooW',
      '..oBgBBBBooW',
      '...oBBBBoo.W',
      '...oB..Bo...',
      '...oo..oo...',
      '............',
      '............',
    ];
    cache.units.pikeman = fromGrid(pikemanGrid, {
      o: P.outline, S: '#cbd5e1', f: '#f5cfa0', B: '#1e40af', g: P.allyGold, W: '#e2e8f0',
    });

    // Trébuchet (engin de siège 18x14)
    const trebGrid = [
      '..........oo....',
      '.........oWWo...',
      '........oWWo....',
      '.......oWWo.....',
      '.....ooWWoo.....',
      '....oWWWWWWo....',
      '...oWWooooWWo...',
      '..oWWo.oo.oWWo..',
      '.oWWooWWWWooWWo.',
      '.oWWWWWWWWWWWWo.',
      '..ooWWooooWWoo..',
      '..oSSo....oSSo..',
      '...oo......oo...',
    ];
    cache.units.trebuchet = fromGrid(trebGrid, {
      o: P.outline, W: P.woodBase, S: '#64748b',
    });

    // Catapulte Arcanique (Fusion Trébuchet + Archimage)
    cache.units.arcane_trebuchet = fromGrid(trebGrid, {
      o: P.outline, W: '#6d28d9', S: P.arcaneLight,
    });

    // Phalange d'Acier (Fusion Fantassins + Piquiers)
    cache.units.steel_phalanx = fromGrid(pikemanGrid, {
      o: P.outline, S: '#f8fafc', f: '#f5cfa0', B: '#334155', g: '#38bdf8', W: '#67e8f9',
    });

    // Sorceleur (Chasseur de monstres — cheveux blancs + double épée)
    const witcherGrid = [
      '...oWWWWo...',
      '..oWffffWo..',
      '..oWfyyfWo..',
      '...oooooo...',
      '.WoDDDDDDoW.',
      '.WoDgDDDDoW.',
      '..oDDDDDDo..',
      '...oDDDDoo..',
      '...oD..Do...',
      '...oo..oo...',
      '............',
      '............',
    ];
    cache.units.witcher = fromGrid(witcherGrid, {
      o: P.outline, W: '#f1f5f9', f: '#f5cfa0', y: '#facc15', D: '#1f2937', g: '#94a3b8',
    });

    // Chariot de Ravitaillement (Logistique — soigne & restaure le moral)
    const cartGrid = [
      '....oooooo....',
      '...oCCCCCCo...',
      '..oCCgCCgCCo..',
      '..oCCCCCCCCo..',
      '.ooWWWWWWWWoo.',
      '.oWWWWWWWWWWo.',
      '.oWWooWWooWWo.',
      '..oSo....oSo..',
      '...o......o...',
    ];
    cache.units.supply_cart = fromGrid(cartGrid, {
      o: P.outline, C: '#fef3c7', g: '#22c55e', W: P.woodBase, S: '#475569',
    });

    // Sanctuaire de Soin (Autel de pierre blanche & cristal émeraude statique)
    const healerGrid = [
      '.....oooo.....',
      '....oGGGGoo...',
      '...oGggggGo...',
      '....oGGGGoo...',
      '.....oooo.....',
      '...ooSSSSoo...',
      '..oSSWWWWSSo..',
      '..oSWgWWgWSo..',
      '..oSSWWWWSSo..',
      '.ooSSSSSSSSoo.',
      '.oSSSSSSSSSSo.',
      '..oooooooooo..',
    ];
    cache.units.healer = fromGrid(healerGrid, {
      o: P.outline, G: '#22c55e', g: '#bbf7d0', S: '#94a3b8', W: '#f8fafc',
    });

    // BOSS MANCHE 3 : Seigneur de Guerre Orque (24x24 massif, couronne & hache)
    const bossGrid = [
      '....o..oo..o....',
      '....oGooooGo....',
      '...oGGGGGGGGo...',
      '...oGrrGGrrGo...',
      '..ooGGGGGGGGoo..',
      '.oRRGGGGGGGGRRo.',
      'oRRRDDDDDDDDRRRo',
      'oRRDDgDDDDgDDRRo',
      '.oRDDDDDDDDDDRoW',
      '..oDDDDDDDDDDoWW',
      '..oDDooooooDDoWW',
      '..oDDo....oDDoW.',
      '..ooo......ooo..',
    ];
    cache.units.warlord_boss = fromGrid(bossGrid, {
      o: P.outline, G: '#4d7c0f', r: '#ff2222', R: '#991b1b', D: '#1c1917', g: '#facc15', W: '#cbd5e1',
    }, 2);
  }

  // Dessine les éléments visuels d'upgrades/passifs directement sur le skin d'une unité (sur carte 3D & Portrait !)
  function drawUpgradeOverlays(ctx, typeId, unlocked, leftX, topY, dw, dh) {
    if (!unlocked) return;
    const u = (id) => !!unlocked[id];
    const pxW = dw / 16;
    const pxH = dh / 16;
    const r = (gx, gy, gw, gh, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(leftX + gx * pxW), Math.round(topY + gy * pxH), Math.max(1, Math.round(gw * pxW)), Math.max(1, Math.round(gh * pxH)));
    };

    if (typeId === 'infantry') {
      if (u('inf_shieldwall')) {
        // Bouclier doré renforcé !
        r(0.5, 6.2, 4.5, 5.5, '#1e1b24');
        r(1.1, 6.8, 3.3, 4.3, '#facc15');
        r(2.0, 7.6, 1.5, 2.6, '#fef9c3');
      }
      if (u('inf_tempered')) {
        // Lame d'épée bleu-acier étincelante !
        r(13.5, 4.2, 2.0, 5.5, '#67e8f9');
        r(14.0, 3.6, 1.0, 2.5, '#ffffff');
      }
    } else if (typeId === 'archer') {
      if (u('arc_barbed')) {
        // Carquois doré + pointe d'arc acier
        r(1.8, 5.0, 2.2, 3.5, '#facc15');
        r(13.5, 6.5, 2.0, 2.0, '#67e8f9');
      }
      if (u('arc_quickdraw')) {
        // Plume émeraude au chapeau !
        r(9.5, 0.2, 2.8, 2.4, '#4ade80');
        r(11.0, -0.5, 1.8, 1.8, '#bbf7d0');
      }
    } else if (typeId === 'pikeman' && u('pik_longpikes')) {
      // Pointe de pique argentée & dorée allongée
      r(13.2, -1.5, 2.2, 4.0, '#67e8f9');
      r(13.6, 2.2, 1.6, 1.6, '#facc15');
    } else if (typeId === 'knight') {
      if (u('kni_barding')) {
        // Armure de cheval dorée (caparaçon)
        r(1.5, 7.2, 11.5, 2.6, '#facc15');
        r(2.5, 7.8, 9.5, 1.2, '#fef08a');
      }
      if (u('kni_charge')) {
        // Panache cramoisi & or sur le heaume + lance brillante
        r(4.5, -0.8, 5.0, 2.2, '#ef4444');
        r(5.5, -1.2, 3.0, 1.2, '#facc15');
        r(13.5, 1.5, 2.0, 4.5, '#67e8f9');
      }
    } else if (typeId === 'mage') {
      if (u('mag_arcanecore')) {
        // Orbe de feu ardent au sommet du bâton
        r(13.2, 3.2, 3.0, 3.0, '#ff6b1a');
        r(14.0, 4.0, 1.4, 1.4, '#fef08a');
      }
      if (u('mag_astral')) {
        // Couronne d'étoiles cyan sur le chapeau
        r(6.2, -0.6, 3.6, 1.8, '#67e8f9');
        r(7.2, -1.4, 1.6, 1.6, '#ffffff');
      }
    } else if (typeId === 'trebuchet' && u('treb_counterweight')) {
      r(4.5, 8.5, 5.0, 3.5, '#facc15');
      r(10.0, 0.5, 3.0, 3.0, '#ff6b1a');
    } else if (typeId === 'witcher' && u('wit_elixirs')) {
      r(5.0, 2.2, 1.6, 1.4, '#4ade80');
      r(9.0, 2.2, 1.6, 1.4, '#4ade80');
    } else if (typeId === 'healer' && u('hea_sanctuary')) {
      r(5.5, -0.8, 5.0, 1.8, '#facc15');
      r(6.5, -1.5, 3.0, 1.2, '#fef9c3');
    } else if (
      (typeId === 'runic_knight' && u('rk_aegis')) ||
      (typeId === 'fire_archer' && u('fa_wildfire')) ||
      (typeId === 'royal_guard' && u('rg_oath')) ||
      (typeId === 'steel_phalanx' && u('sp_wall')) ||
      (typeId === 'arcane_trebuchet' && u('at_runestone'))
    ) {
      // Couronne d'élite dorée sur les unités fusionnées améliorées
      r(5.0, -0.8, 6.0, 2.0, '#facc15');
      r(6.5, -1.6, 3.0, 1.2, '#ffffff');
    }
  }

  // --- SPRITE SHEETS EXTERNES (Tiny RPG Packs 01 & 02 + Fantasy UI + Grass Land World) ---
  const sheets = {};
  const world = {};
  const SHEET_DEFS = {
    soldier_idle: { src: 'assets/characters/soldier_idle.png', frames: 6 },
    soldier_walk: { src: 'assets/characters/soldier_walk.png', frames: 8 },
    soldier_attack: { src: 'assets/characters/soldier_attack.png', frames: 6 },
    soldier_bow: { src: 'assets/characters/soldier_bow.png', frames: 9 },
    orc_idle: { src: 'assets/characters/orc_idle.png', frames: 6 },
    orc_walk: { src: 'assets/characters/orc_walk.png', frames: 8 },
    orc_attack: { src: 'assets/characters/orc_attack.png', frames: 6 },
    demon_idle: { src: 'assets/characters/demon_idle.png', frames: 6 },
    demon_walk: { src: 'assets/characters/demon_walk.png', frames: 8 },
    demon_attack: { src: 'assets/characters/demon_attack.png', frames: 7 },
    blood_idle: { src: 'assets/characters/blood_idle.png', frames: 6 },
    blood_walk: { src: 'assets/characters/blood_walk.png', frames: 8 },
    blood_attack: { src: 'assets/characters/blood_attack.png', frames: 8 },
    arrow: { src: 'assets/characters/arrow.png', frames: 1 },
    dragon_hp_bar: { src: 'assets/ui/dragon_hp_bar.png', frames: 8 },
  };

  const WORLD_DEFS = {
    tree: 'assets/world/tree.png',
    bush_flower: 'assets/world/bush_flower.png',
    bush_green: 'assets/world/bush_green.png',
    rock_a: 'assets/world/rock_a.png',
    rock_b: 'assets/world/rock_b.png',
    grass_tex: 'assets/world/grass_tex.png',
    cobble_tex: 'assets/world/cobble_tex.png',
    cliff_tex: 'assets/world/cliff_tex.png',
    bridge_stone: 'assets/world/bridge_stone.png',
    tall_grass: 'assets/world/tall_grass.png',
    tower_0: 'assets/buildings/tower_0.png',
    tower_1: 'assets/buildings/tower_1.png',
    tower_2: 'assets/buildings/tower_2.png',
    tower_3: 'assets/buildings/tower_3.png',
    tower_4: 'assets/buildings/tower_4.png',
    tower_5: 'assets/buildings/tower_5.png',
    tower_6: 'assets/buildings/tower_6.png',
    tower_7: 'assets/buildings/tower_7.png',
    tower_ruin: 'assets/buildings/tower_ruin.png',
    pc_oratio: 'assets/champions/oratio.png',
    pc_oratio_2: 'assets/champions/oratio_2.png',
    pc_ley: 'assets/champions/ley.png',
    pc_ley_2: 'assets/champions/ley_2.png',
    pc_wyvera: 'assets/champions/wyvera.png',
    pc_wyvera_2: 'assets/champions/wyvera_2.png',
    pc_glenys: 'assets/champions/glenys.png',
    pc_glenys_2: 'assets/champions/glenys_2.png',
    pc_prime: 'assets/champions/prime.png',
    pc_prime_2: 'assets/champions/prime_2.png',
    pc_linail: 'assets/champions/linail.png',
    pc_hex: 'assets/champions/hex.png',
    pc_ouzo: 'assets/champions/ouzo.png',
    pc_ouzo_2: 'assets/champions/ouzo_2.png',
    bl_barracks: 'assets/buildings/bl_barracks.png',
    bl_archery: 'assets/buildings/bl_archery.png',
    bl_stables: 'assets/buildings/bl_stables.png',
    bl_mine: 'assets/buildings/bl_mine.png',
    bl_forge: 'assets/buildings/bl_forge.png',
    bl_mage_tower: 'assets/buildings/bl_mage_tower.png',
    bl_siege: 'assets/buildings/bl_siege.png',
    bl_chapel: 'assets/buildings/bl_chapel.png',
    portal_altar: 'assets/buildings/portal_altar.png',
    ruins_tex: 'assets/world/ruins_tex.png',
    evil_tex: 'assets/world/evil_tex.png',
    water_tex: 'assets/world/water_tex.png',
    fire_vfx: 'assets/vfx/fire_vfx.png',
    green_vfx: 'assets/vfx/green_vfx.png',
    purple_vfx: 'assets/vfx/purple_vfx.png',
  };

  function loadExternalSheets() {
    for (const [key, def] of Object.entries(SHEET_DEFS)) {
      const img = new Image();
      img.onload = () => {
        sheets[key] = { img, frames: def.frames, ready: true };
      };
      img.src = def.src;
    }
    for (const [key, src] of Object.entries(WORLD_DEFS)) {
      const img = new Image();
      img.onload = () => {
        world[key] = { img, ready: true };
      };
      img.src = src;
    }
  }

  // Dessine une unité animée (Pixel Champions v3 pour toutes les unités alliées, Tiny RPG animé pour les monstres ennemis).
  function drawAnimatedUnit(ctx, spriteKey, animState, animTime, leftX, topY, dw, dh) {
    // 1. Unités alliées -> 8 Champions Pixel Art animés (+ variantes de couleurs pour les fusions !)
    const championMap = {
      infantry: { key: 'pc_oratio', style: 'melee' },
      royal_guard: { key: 'pc_oratio_2', style: 'melee' },
      archer: { key: 'pc_ley', style: 'ranged' },
      fire_archer: { key: 'pc_ley_2', style: 'ranged' },
      pikeman: { key: 'pc_wyvera', style: 'melee' },
      steel_phalanx: { key: 'pc_wyvera_2', style: 'melee' },
      knight: { key: 'pc_glenys', style: 'melee' },
      runic_knight: { key: 'pc_glenys_2', style: 'melee' },
      mage: { key: 'pc_prime', style: 'magic' },
      healer: { key: 'pc_linail', style: 'magic' },
      witcher: { key: 'pc_hex', style: 'magic' },
      supply_cart: { key: 'pc_ouzo', style: 'melee' },
      trebuchet: { key: 'pc_ouzo', style: 'ranged' },
      arcane_trebuchet: { key: 'pc_ouzo_2', style: 'magic' },
    };
    const ch = championMap[spriteKey];
    if (ch && world[ch.key] && world[ch.key].ready) {
      const img = world[ch.key].img;
      let colBase = 0;
      let row = 0;
      let fps = 5;
      if (animState === 'attack') {
        colBase = 3;
        row = ch.style === 'ranged' ? 2 : ch.style === 'magic' ? 4 : 0;
        fps = 9;
      } else if (animState === 'walk') {
        colBase = 0;
        row = 1;
        fps = 8;
      }
      const frame = Math.floor(Math.max(0, animTime) * fps) % 3;
      const sx = (colBase + frame) * 32;
      const sy = row * 32;
      const boost = spriteKey === 'knight' || spriteKey === 'runic_knight' || spriteKey === 'trebuchet' || spriteKey === 'arcane_trebuchet' ? 1.38 : 1.22;
      const w = dw * boost;
      const h = dh * boost;
      const cx = leftX + dw * 0.5;
      const cy = topY + dh * 0.52;
      // Les battlers RPG Maker regardent à gauche par défaut -> on les retourne vers la droite !
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(cx, cy);
      ctx.scale(-1, 1);
      ctx.drawImage(img, sx, sy, 32, 32, -w * 0.5, -h * 0.52, w, h);
      ctx.restore();
      return true;
    }

    // 2. Monstres ennemis -> Sprite sheets animées (Orc, Démon Écarlate, Abomination de Sang)
    let sheetKey = null;
    if (spriteKey === 'orc_infantry' || spriteKey === 'warlord_boss') {
      sheetKey = animState === 'attack' ? 'orc_attack' : animState === 'walk' ? 'orc_walk' : 'orc_idle';
    } else if (spriteKey === 'demon') {
      sheetKey = animState === 'attack' ? 'demon_attack' : animState === 'walk' ? 'demon_walk' : 'demon_idle';
    } else if (spriteKey === 'blood_monster') {
      sheetKey = animState === 'attack' ? 'blood_attack' : animState === 'walk' ? 'blood_walk' : 'blood_idle';
    }
    if (!sheetKey) return false;
    const sh = sheets[sheetKey];
    if (!sh || !sh.ready) return false;

    const fps = animState === 'attack' ? 11 : animState === 'walk' ? 9 : 6;
    const frameIdx = Math.floor(Math.max(0, animTime) * fps) % sh.frames;
    const sx = frameIdx * 100 + 30;
    const sy = 28;
    const sw = 40;
    const shh = 40;
    const padX = dw * 0.45;
    const padY = dh * 0.45;
    ctx.drawImage(sh.img, sx, sy, sw, shh, leftX - padX, topY - padY, dw + padX * 2, dh + padY * 2);
    return true;
  }

  function init() {
    buildTiles();
    buildBuildings();
    buildUnits();
    // Sprites de référence 16x16 pour les dimensions des 2 nouveaux monstres (rendus via PNG animés)
    if (!cache.units.demon) cache.units.demon = cache.units.orc_infantry;
    if (!cache.units.blood_monster) cache.units.blood_monster = cache.units.troll;
    loadExternalSheets();
  }

  return { init, cache, sheets, world, TILE, drawUpgradeOverlays, drawAnimatedUnit };
})();
