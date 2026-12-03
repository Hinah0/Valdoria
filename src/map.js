// Grande Carte Mission 1 : La Vallée d'Osgil (72 x 44 tuiles)
// Topographie (élévation 0 = plaine, 1 = colline, 2 = haute crête), rampes, 3 ponts, forêts & brouillard de guerre
window.GameMap = (function () {
  const WIDTH = 72;
  const HEIGHT = 44;
  const TILE = 16;

  const grid = [];      // type de sol ('grass', 'dirt', 'cobble', 'water', 'bridge*', 'evil', 'ramp')
  const elevation = []; // 0 = plaine/rivière, 1 = colline, 2 = crête
  const walkable = [];  // booléen
  const blocksVision = []; // true pour forêts denses / bâtiments
  const fog = [];       // 0 = inconnu, 1 = exploré, 2 = visible actuellement
  const props = [];     // { type: 'tree'|'rock'|'wall', tx, ty }
  const buildings = []; // { id, type, tx, ty, w, h, team }

  // 3 Points Stratégiques à capturer sur le Front
  const CAPTURE_POINTS_DEF = [
    {
      id: 'watchtower',
      name: 'Tour de Guet Nord',
      icon: '🗼',
      tx: 26,
      ty: 10,
      radius: 34,
      desc: 'Donne une large vision permanente au nord',
    },
    {
      id: 'arcane_altar',
      name: 'Autel Arcanique',
      icon: '🔮',
      tx: 38,
      ty: 20,
      radius: 34,
      desc: '+2 Soutien/sec pour l\'Intendant',
    },
    {
      id: 'adv_mine',
      name: 'Mine Avancée Sud',
      icon: '⛏️',
      tx: 32,
      ty: 31,
      radius: 34,
      desc: '+100 au Cap d\'Or de la manche & +2 Or/sec',
    },
  ];

  function seededRandom(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function setPlateau(x1, y1, x2, y2, level) {
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (y >= 0 && y < HEIGHT && x >= 0 && x < WIDTH && grid[y][x] !== 'water') {
          elevation[y][x] = Math.max(elevation[y][x], level);
        }
      }
    }
  }

  function addRamp(x1, y1, x2, y2) {
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (y >= 0 && y < HEIGHT && x >= 0 && x < WIDTH) {
          grid[y][x] = 'ramp';
          walkable[y][x] = true;
        }
      }
    }
  }

  function build() {
    grid.length = 0;
    elevation.length = 0;
    walkable.length = 0;
    blocksVision.length = 0;
    fog.length = 0;
    props.length = 0;
    buildings.length = 0;

    // 1. Base : plaine + rivière centrale sinueuse + terres sombres à l'est
    for (let y = 0; y < HEIGHT; y++) {
      const row = [];
      const elRow = [];
      const wRow = [];
      const vRow = [];
      const fRow = [];
      const riverCenter = 35 + Math.round(Math.sin(y * 0.22) * 2.2);

      for (let x = 0; x < WIDTH; x++) {
        let tile = 'grass';
        let canWalk = true;

        if (x >= riverCenter - 1 && x <= riverCenter + 1) {
          tile = 'water';
          canWalk = false;
        } else if (x > riverCenter + 16) {
          tile = 'evil';
        }

        row.push(tile);
        elRow.push(0);
        wRow.push(canWalk);
        vRow.push(false);
        fRow.push(0);
      }
      grid.push(row);
      elevation.push(elRow);
      walkable.push(wRow);
      blocksVision.push(vRow);
      fog.push(fRow);
    }

    // 2. Topographie : Collines (niveau 1) & Hautes Crêtes (niveau 2)
    // Colline Nord-Ouest (poste d'observation allié sur le pont nord)
    setPlateau(21, 5, 29, 11, 1);
    setPlateau(23, 6, 27, 9, 2);
    // Colline Sud-Ouest (surplombe le pont sud)
    setPlateau(18, 29, 27, 36, 1);
    // Colline Centrale Est (tenue par les archers ennemis !)
    setPlateau(42, 14, 50, 22, 1);
    setPlateau(44, 16, 48, 20, 2);
    // Colline Nord-Est
    setPlateau(44, 4, 53, 9, 1);
    // Colline Sud-Est (avant-poste ennemi sud)
    setPlateau(43, 30, 52, 37, 1);

    // Rampes d'accès (permettent de monter/descendre les collines sans être bloqué par les falaises)
    addRamp(20, 8, 21, 9);   // accès ouest colline NO
    addRamp(29, 8, 30, 9);   // accès est colline NO
    addRamp(24, 10, 26, 11); // accès sud crête NO
    addRamp(22, 7, 23, 8);   // montée vers crête lvl 2 NO

    addRamp(17, 32, 18, 33); // accès ouest colline SO
    addRamp(27, 32, 28, 33); // accès est colline SO

    addRamp(41, 17, 42, 19); // accès ouest colline centrale Est
    addRamp(50, 17, 51, 19); // accès est colline centrale Est
    addRamp(43, 17, 44, 19); // montée vers crête lvl 2 Est

    addRamp(43, 6, 44, 7);   // accès colline NE
    addRamp(53, 6, 54, 7);

    addRamp(42, 33, 43, 34); // accès colline SE
    addRamp(52, 33, 53, 34);

    // 3. Village allié pavé à l'ouest
    for (let y = 16; y <= 26; y++) {
      for (let x = 5; x <= 16; x++) {
        grid[y][x] = 'cobble';
      }
    }

    // 4. Trois grands axes routiers avec 3 ponts traversant la rivière
    const bridgeRows = [
      { y1: 11, y2: 12, roadType: 'dirt' },   // Pont Nord
      { y1: 20, y2: 22, roadType: 'cobble' }, // Grand Pont Central
      { y1: 33, y2: 34, roadType: 'dirt' },   // Pont Sud
    ];

    for (const br of bridgeRows) {
      for (let x = 14; x <= 59; x++) {
        for (let y = br.y1; y <= br.y2; y++) {
          if (elevation[y][x] > 0) continue; // ne coupe pas une colline
          if (grid[y][x] === 'water') {
            grid[y][x] = y === br.y1 ? 'bridgeTop' : y === br.y2 ? 'bridgeBottom' : 'bridge';
            walkable[y][x] = true;
          } else if (grid[y][x] !== 'ramp') {
            grid[y][x] = x > 42 ? 'dirt' : br.roadType;
          }
        }
      }
    }

    // Routes verticales reliant les 3 axes sur chaque rive
    for (let y = 11; y <= 34; y++) {
      for (const rx of [14, 15, 57, 58]) {
        if (elevation[y][rx] === 0 && grid[y][rx] !== 'water') {
          grid[y][rx] = rx < 20 ? 'cobble' : 'dirt';
        }
      }
    }

    // 5. Bâtiments (Village allié + Forts ennemis — tous destructibles avec PV !)
    const buildingSpecs = [
      { id: 'b_house1', type: 'houseAlly', tx: 5, ty: 12, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house2', type: 'houseRed', tx: 10, ty: 12, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house3', type: 'houseAlly', tx: 5, ty: 28, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house4', type: 'houseRed', tx: 10, ty: 28, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      // Avant-poste allié proche du pont central (idéal pour retrancher des archers !)
      { id: 'b_outpost', type: 'houseAlly', tx: 28, ty: 17, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 720 },
      // Bastions ennemis à l'est (destructibles par siège / dragon !)
      { id: 'b_fort1', type: 'enemyFort', tx: 62, ty: 11, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 950 },
      { id: 'b_fort2', type: 'enemyFort', tx: 63, ty: 20, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 1100 },
      { id: 'b_fort3', type: 'enemyFort', tx: 62, ty: 31, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 950 },
    ];

    for (const b of buildingSpecs) {
      b.hp = b.maxHp;
      b.destroyed = false;
      buildings.push(b);
      for (let dy = 0; dy < b.h; dy++) {
        for (let dx = 0; dx < b.w; dx++) {
          if (walkable[b.ty + dy]) {
            walkable[b.ty + dy][b.tx + dx] = false;
            blocksVision[b.ty + dy][b.tx + dx] = true;
          }
        }
      }
    }

    // Murets devant le village allié
    for (const [wx, wy] of [[17, 17], [17, 18], [17, 19], [17, 23], [17, 24], [17, 25]]) {
      props.push({ type: 'wall', tx: wx, ty: wy });
      walkable[wy][wx] = false;
    }

    // 6. Forêts (bloquent le passage ET la ligne de vue en plaine !) + rochers
    const groves = [
      [19, 14, 24, 18],
      [25, 24, 30, 28],
      [39, 8, 42, 12],
      [39, 25, 44, 29],
      [53, 13, 56, 17],
      [53, 25, 56, 29],
    ];

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (!walkable[y][x]) continue;
        if (grid[y][x] === 'cobble' || grid[y][x] === 'dirt' || grid[y][x] === 'ramp') continue;
        if (elevation[y][x] > 0) continue; // garde les sommets des collines dégagés pour manœuvrer

        const isBorder = y <= 1 || y >= HEIGHT - 2 || x <= 1 || x >= WIDTH - 2;
        const inGrove = groves.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);

        if (isBorder || (inGrove && seededRandom(x, y) > 0.32)) {
          props.push({ type: 'tree', tx: x, ty: y });
          walkable[y][x] = false;
          blocksVision[y][x] = true;
        } else if (seededRandom(x + 23, y + 11) > 0.982 && x > 4 && x < WIDTH - 4) {
          props.push({ type: 'rock', tx: x, ty: y });
          walkable[y][x] = false;
        }
      }
    }
  }

  function isWalkableTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return false;
    return walkable[ty][tx];
  }

  function isWalkableWorld(wx, wy) {
    return isWalkableTile(Math.floor(wx / TILE), Math.floor(wy / TILE));
  }

  function getElevationTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return 0;
    return elevation[ty][tx];
  }

  function getElevationWorld(wx, wy) {
    return getElevationTile(Math.floor(wx / TILE), Math.floor(wy / TILE));
  }

  // Peut-on passer d'une tuile à sa voisine ? (Les falaises bloquent sauf via une rampe !)
  function canStepBetween(ax, ay, bx, by) {
    if (!isWalkableTile(bx, by)) return false;
    const ea = elevation[ay][ax];
    const eb = elevation[by][bx];
    if (ea === eb) return true;
    return grid[ay][ax] === 'ramp' || grid[by][bx] === 'ramp';
  }

  // --- BROUILLARD DE GUERRE & CHAMP DE VISION (Ligne de vue topographique) ---
  function resetFog() {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        fog[y][x] = 0;
      }
    }
  }

  function revealCircleWithLOS(originTx, originTy, radiusTiles, viewerElev) {
    const r = Math.ceil(radiusTiles);
    const r2 = radiusTiles * radiusTiles;
    const minY = Math.max(0, originTy - r);
    const maxY = Math.min(HEIGHT - 1, originTy + r);
    const minX = Math.max(0, originTx - r);
    const maxX = Math.min(WIDTH - 1, originTx + r);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const dx = tx - originTx;
        const dy = ty - originTy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        if (fog[ty][tx] === 2) continue;

        // Raycast léger (Bresenham / pas réguliers) pour vérifier si une colline ou forêt bloque la vue
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        let blocked = false;
        if (steps > 1) {
          for (let i = 1; i < steps; i++) {
            const sx = Math.round(originTx + (dx * i) / steps);
            const sy = Math.round(originTy + (dy * i) / steps);
            const midElev = elevation[sy][sx];
            // Une colline plus haute que l'observateur bloque la vue derrière elle
            if (midElev > viewerElev) {
              blocked = true;
              break;
            }
            // Une forêt épaisse ou un bâtiment bloque la vue si l'observateur n'est pas en hauteur au-dessus
            if (blocksVision[sy][sx] && midElev >= viewerElev) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          fog[ty][tx] = 2;
        }
      }
    }
  }

  function isNearForest(wx, wy) {
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = tx + dx, ny = ty + dy;
        if (nx >= 0 && ny >= 0 && nx < WIDTH && ny < HEIGHT && blocksVision[ny][nx]) {
          // Vérifie que c'est bien un arbre (pas un bâtiment)
          if (props.some((p) => p.type === 'tree' && p.tx === nx && p.ty === ny)) return true;
        }
      }
    }
    return false;
  }

  function findGarrisonBuildingAt(wx, wy) {
    for (const b of buildings) {
      if (!b.garrisonable || b.destroyed) continue;
      const x1 = b.tx * TILE - 6;
      const y1 = b.ty * TILE - 6;
      const x2 = (b.tx + b.w) * TILE + 6;
      const y2 = (b.ty + b.h) * TILE + 6;
      if (wx >= x1 && wx <= x2 && wy >= y1 && wy <= y2) {
        return b;
      }
    }
    return null;
  }

  function findBuildingAt(wx, wy) {
    for (const b of buildings) {
      if (b.destroyed) continue;
      const x1 = b.tx * TILE - 6;
      const y1 = b.ty * TILE - 6;
      const x2 = (b.tx + b.w) * TILE + 6;
      const y2 = (b.ty + b.h) * TILE + 6;
      if (wx >= x1 && wx <= x2 && wy >= y1 && wy <= y2) return b;
    }
    return null;
  }

  function resetBuildingsHp() {
    for (const b of buildings) {
      b.hp = b.maxHp;
      b.destroyed = false;
      for (let dy = 0; dy < b.h; dy++) {
        for (let dx = 0; dx < b.w; dx++) {
          if (walkable[b.ty + dy]) {
            walkable[b.ty + dy][b.tx + dx] = false;
            blocksVision[b.ty + dy][b.tx + dx] = true;
          }
        }
      }
    }
  }

  function updateFogOfWar(regiments, activeStrikes, capturePoints) {
    // 1. Les zones visibles (2) repassent en explorées (1)
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (fog[y][x] === 2) fog[y][x] = 1;
      }
    }

    // 2. Vision permanente autour du village allié
    revealCircleWithLOS(11, 21, 11, 1);

    // 2b. Vision de la Tour de Guet si capturée par les alliés
    if (capturePoints) {
      const wt = capturePoints.find((cp) => cp.id === 'watchtower' && cp.owner === 'ally');
      if (wt) revealCircleWithLOS(wt.tx, wt.ty, 16, 2);
    }

    // 2c. Vision nocturne légèrement réduite en Manche 3 (ambiance torches)
    const nightPenalty = window.GameEngine && window.GameEngine.state.round === 3 ? 0.8 : 1.0;

    // 3. Vision de chaque régiment allié (boostée par la hauteur topographique !)
    for (const reg of regiments) {
      if (!reg.alive || reg.team !== 'ally') continue;
      const tx = Math.max(0, Math.min(WIDTH - 1, Math.floor(reg.x / TILE)));
      const ty = Math.max(0, Math.min(HEIGHT - 1, Math.floor(reg.y / TILE)));
      const elev = elevation[ty][tx];
      const baseVision = reg.def.vision || 9;
      const passiveVision = window.GameEngine && window.GameEngine.getUnitPassiveMods
        ? window.GameEngine.getUnitPassiveMods(reg.typeId).visionBonus
        : 0;
      const garrisonBonus = reg.garrisonId ? 3.5 : 0;
      const effectiveRadius = (baseVision + passiveVision + garrisonBonus + elev * 3.5) * nightPenalty;
      revealCircleWithLOS(tx, ty, effectiveRadius, elev + (reg.garrisonId ? 1 : 0));
    }

    // 4. Les soutiens aériens (Dragon, Volée) révèlent temporairement la zone survolée
    if (activeStrikes) {
      for (const st of activeStrikes) {
        const tx = Math.max(0, Math.min(WIDTH - 1, Math.floor(st.x / TILE)));
        const ty = Math.max(0, Math.min(HEIGHT - 1, Math.floor(st.y / TILE)));
        revealCircleWithLOS(tx, ty, 7, 3);
      }
    }
  }

  function isVisibleWorld(wx, wy) {
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return false;
    return fog[ty][tx] === 2;
  }

  function getFogTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return 0;
    return fog[ty][tx];
  }

  // A* respectant les ponts ET les falaises / rampes
  function findPath(startX, startY, goalX, goalY) {
    const sx = Math.max(0, Math.min(WIDTH - 1, Math.floor(startX / TILE)));
    const sy = Math.max(0, Math.min(HEIGHT - 1, Math.floor(startY / TILE)));
    let gx = Math.max(0, Math.min(WIDTH - 1, Math.floor(goalX / TILE)));
    let gy = Math.max(0, Math.min(HEIGHT - 1, Math.floor(goalY / TILE)));

    if (!isWalkableTile(gx, gy)) {
      let bestDist = Infinity;
      let bx = gx, by = gy;
      for (let r = 1; r <= 6; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = gx + dx, ny = gy + dy;
            if (isWalkableTile(nx, ny)) {
              const d = dx * dx + dy * dy;
              if (d < bestDist) {
                bestDist = d;
                bx = nx;
                by = ny;
              }
            }
          }
        }
        if (bestDist < Infinity) break;
      }
      gx = bx;
      gy = by;
    }

    if (sx === gx && sy === gy) {
      return [{ x: gx * TILE + 8, y: gy * TILE + 8 }];
    }

    const key = (x, y) => y * WIDTH + x;
    const open = [key(sx, sy)];
    const cameFrom = new Int32Array(WIDTH * HEIGHT).fill(-1);
    const gScore = new Float32Array(WIDTH * HEIGHT).fill(Infinity);
    const fScore = new Float32Array(WIDTH * HEIGHT).fill(Infinity);
    const inOpen = new Uint8Array(WIDTH * HEIGHT);

    const startK = key(sx, sy);
    const goalK = key(gx, gy);
    gScore[startK] = 0;
    fScore[startK] = Math.hypot(gx - sx, gy - sy);
    inOpen[startK] = 1;

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
    ];

    let iterations = 0;
    while (open.length > 0 && iterations < 2200) {
      iterations++;
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
      }
      const curr = open.splice(bestIdx, 1)[0];
      inOpen[curr] = 0;

      if (curr === goalK) {
        const path = [];
        let c = curr;
        while (c !== -1 && c !== startK) {
          const cx = c % WIDTH;
          const cy = Math.floor(c / WIDTH);
          path.push({ x: cx * TILE + 8, y: cy * TILE + 8 });
          c = cameFrom[c];
        }
        path.reverse();
        const smooth = [];
        for (let i = 0; i < path.length; i++) {
          if (i % 2 === 1 || i === path.length - 1) smooth.push(path[i]);
        }
        return smooth;
      }

      const cx = curr % WIDTH;
      const cy = Math.floor(curr / WIDTH);

      for (const [dx, dy, cost] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!canStepBetween(cx, cy, nx, ny)) continue;
        if (dx !== 0 && dy !== 0 && (!canStepBetween(cx, cy, cx + dx, cy) || !canStepBetween(cx, cy, cx, cy + dy))) {
          continue;
        }
        const nk = key(nx, ny);
        const tentative = gScore[curr] + cost;
        if (tentative < gScore[nk]) {
          cameFrom[nk] = curr;
          gScore[nk] = tentative;
          fScore[nk] = tentative + Math.hypot(gx - nx, gy - ny);
          if (!inOpen[nk]) {
            open.push(nk);
            inOpen[nk] = 1;
          }
        }
      }
    }

    return [{ x: gx * TILE + 8, y: gy * TILE + 8 }];
  }

  return {
    WIDTH,
    HEIGHT,
    TILE,
    CAPTURE_POINTS_DEF,
    grid,
    elevation,
    walkable,
    blocksVision,
    fog,
    props,
    buildings,
    build,
    isWalkableTile,
    isWalkableWorld,
    getElevationTile,
    getElevationWorld,
    canStepBetween,
    isNearForest,
    findGarrisonBuildingAt,
    findBuildingAt,
    resetBuildingsHp,
    resetFog,
    updateFogOfWar,
    isVisibleWorld,
    getFogTile,
    findPath,
    seededRandom,
  };
})();
