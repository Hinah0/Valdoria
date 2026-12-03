// Très Grande Carte Mission 1 : La Grande Vallée d'Osgil (92 x 56 tuiles — v0.7.0)
// Topographie 3D (0/1/2), 3 ponts, forêts d'embuscade, bâtiments destructibles & 6 Points Stratégiques !
window.GameMap = (function () {
  const WIDTH = 92;
  const HEIGHT = 56;
  const TILE = 16;

  const grid = [];
  const elevation = [];
  const walkable = [];
  const blocksVision = [];
  const isTreeGrid = []; // Lookup O(1) pour la furtivité en forêt (perf FPS !)
  const fog = [];
  const props = [];
  const buildings = [];
  const bridges = [];

  // 6 Points Stratégiques répartis sur la grande vallée !
  const CAPTURE_POINTS_DEF = [
    {
      id: 'watchtower_n',
      name: 'Tour de Guet Nord',
      icon: '🗼',
      tx: 32,
      ty: 11,
      radius: 36,
      desc: 'Large vision permanente au nord',
    },
    {
      id: 'mine_ne',
      name: 'Mine du Nord-Est',
      icon: '⛏️',
      tx: 58,
      ty: 12,
      radius: 36,
      desc: '+80 au Cap d\'Or & +2 Or/sec',
    },
    {
      id: 'bridge_garrison',
      name: 'Avant-Poste Central',
      icon: '⚔️',
      tx: 35,
      ty: 27,
      radius: 36,
      desc: '+1 au Cap d\'Unités de la manche !',
    },
    {
      id: 'arcane_altar',
      name: 'Autel Arcanique',
      icon: '🔮',
      tx: 50,
      ty: 27,
      radius: 36,
      desc: '+2 Soutien/sec pour l\'Intendant',
    },
    {
      id: 'adv_mine',
      name: 'Mine Avancée Sud',
      icon: '⛏️',
      tx: 38,
      ty: 43,
      radius: 36,
      desc: '+100 au Cap d\'Or & +2 Or/sec',
    },
    {
      id: 'watchtower_se',
      name: 'Tour Sud-Est',
      icon: '🗼',
      tx: 60,
      ty: 44,
      radius: 36,
      desc: 'Large vision au sud-est & +1 Soutien/sec',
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
    isTreeGrid.length = 0;
    fog.length = 0;
    props.length = 0;
    buildings.length = 0;

    // 1. Base : plaine + rivière sinueuse au centre (x ~ 44) + terres sombres à l'est
    for (let y = 0; y < HEIGHT; y++) {
      const row = [];
      const elRow = [];
      const wRow = [];
      const vRow = [];
      const tRow = [];
      const fRow = [];
      const riverCenter = 45 + Math.round(Math.sin(y * 0.18) * 2.6);

      for (let x = 0; x < WIDTH; x++) {
        let tile = 'grass';
        let canWalk = true;

        if (x >= riverCenter - 1 && x <= riverCenter + 1) {
          tile = 'water';
          canWalk = false;
        } else if (x > riverCenter + 22) {
          tile = 'evil';
        }

        row.push(tile);
        elRow.push(0);
        wRow.push(canWalk);
        vRow.push(false);
        tRow.push(false);
        fRow.push(0);
      }
      grid.push(row);
      elevation.push(elRow);
      walkable.push(wRow);
      blocksVision.push(vRow);
      isTreeGrid.push(tRow);
      fog.push(fRow);
    }

    // 2. Topographie riche : 6 collines et crêtes stratégiques
    // Colline Nord-Ouest
    setPlateau(24, 5, 34, 12, 1);
    setPlateau(27, 6, 31, 10, 2);
    // Colline Sud-Ouest
    setPlateau(23, 38, 33, 47, 1);
    setPlateau(26, 41, 30, 44, 2);
    // Colline Centrale Est (domine le pont central !)
    setPlateau(53, 19, 63, 28, 1);
    setPlateau(56, 21, 60, 25, 2);
    // Colline Nord-Est
    setPlateau(55, 4, 66, 10, 1);
    // Colline Sud-Est
    setPlateau(55, 39, 66, 47, 1);

    // Rampes d'accès
    addRamp(23, 8, 24, 9);
    addRamp(34, 8, 35, 9);
    addRamp(28, 11, 30, 12);
    addRamp(26, 7, 27, 8);

    addRamp(22, 42, 23, 43);
    addRamp(33, 42, 34, 43);
    addRamp(25, 42, 26, 43);

    addRamp(52, 22, 53, 24);
    addRamp(63, 22, 64, 24);
    addRamp(55, 22, 56, 24);

    addRamp(54, 7, 55, 8);
    addRamp(66, 7, 67, 8);

    addRamp(54, 42, 55, 43);
    addRamp(66, 42, 67, 43);

    // 3. Village allié pavé à l'ouest
    for (let y = 21; y <= 33; y++) {
      for (let x = 5; x <= 18; x++) {
        grid[y][x] = 'cobble';
      }
    }

    // 4. Trois grands axes routiers avec 3 ponts
    const bridgeRows = [
      { y1: 13, y2: 14, roadType: 'dirt' },   // Pont Nord
      { y1: 26, y2: 28, roadType: 'cobble' }, // Grand Pont Central
      { y1: 42, y2: 43, roadType: 'dirt' },   // Pont Sud
    ];

    bridges.length = 0;
    for (const br of bridgeRows) {
      let bx1 = WIDTH, bx2 = 0;
      for (let x = 16; x <= 77; x++) {
        for (let y = br.y1; y <= br.y2; y++) {
          if (elevation[y][x] > 0) continue;
          if (grid[y][x] === 'water') {
            grid[y][x] = y === br.y1 ? 'bridgeTop' : y === br.y2 ? 'bridgeBottom' : 'bridge';
            walkable[y][x] = true;
            if (x < bx1) bx1 = x;
            if (x > bx2) bx2 = x;
          } else if (grid[y][x] !== 'ramp') {
            grid[y][x] = x > 54 ? 'dirt' : br.roadType;
          }
        }
      }
      if (bx1 <= bx2) bridges.push({ x1: bx1, x2: bx2, y1: br.y1, y2: br.y2 });
    }

    // Routes transversales nord-sud
    for (let y = 13; y <= 43; y++) {
      for (const rx of [16, 17, 74, 75]) {
        if (elevation[y][rx] === 0 && grid[y][rx] !== 'water') {
          grid[y][rx] = rx < 22 ? 'cobble' : 'dirt';
        }
      }
    }

    // 5. Bâtiments destructibles (Village allié, Avant-postes retranchables & Bastions ennemis)
    const buildingSpecs = [
      { id: 'b_house1', type: 'houseAlly', tx: 6, ty: 17, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house2', type: 'houseRed', tx: 11, ty: 17, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house3', type: 'houseAlly', tx: 6, ty: 35, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      { id: 'b_house4', type: 'houseRed', tx: 11, ty: 35, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 650 },
      // Avant-postes tactiques proches des ponts
      { id: 'b_outpost_c', type: 'houseAlly', tx: 37, ty: 22, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 750 },
      { id: 'b_outpost_s', type: 'houseRed', tx: 36, ty: 37, w: 3, h: 3, team: 'ally', garrisonable: true, maxHp: 700 },
      // Bastions ennemis à l'est
      { id: 'b_fort1', type: 'enemyFort', tx: 79, ty: 13, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 950 },
      { id: 'b_fort2', type: 'enemyFort', tx: 81, ty: 26, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 1150 },
      { id: 'b_fort3', type: 'enemyFort', tx: 79, ty: 40, w: 3, h: 3, team: 'enemy', garrisonable: false, maxHp: 950 },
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
    for (const [wx, wy] of [[19, 22], [19, 23], [19, 24], [19, 30], [19, 31], [19, 32]]) {
      props.push({ type: 'wall', tx: wx, ty: wy });
      walkable[wy][wx] = false;
    }

    // 6. Forêts d'embuscade & bordures
    const groves = [
      [21, 16, 27, 21],
      [29, 30, 35, 35],
      [39, 15, 42, 19],
      [50, 12, 54, 16],
      [50, 31, 55, 36],
      [67, 17, 72, 22],
      [67, 32, 72, 37],
    ];

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (!walkable[y][x]) continue;
        if (grid[y][x] === 'cobble' || grid[y][x] === 'dirt' || grid[y][x] === 'ramp') continue;
        if (elevation[y][x] > 0) continue;

        const isBorder = y <= 1 || y >= HEIGHT - 2 || x <= 1 || x >= WIDTH - 2;
        const inGrove = groves.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);

        if (isBorder) {
          props.push({ type: 'tree', tx: x, ty: y, border: true });
          walkable[y][x] = false;
          blocksVision[y][x] = true;
          isTreeGrid[y][x] = true;
        } else if (inGrove && seededRandom(x, y) > 0.34) {
          // Forêts traversables : elles cachent la vision et donnent la furtivité !
          props.push({ type: 'tree', tx: x, ty: y, border: false });
          walkable[y][x] = true;
          blocksVision[y][x] = true;
          isTreeGrid[y][x] = true;
        } else if (seededRandom(x + 23, y + 11) > 0.985 && x > 4 && x < WIDTH - 4) {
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

  function canStepBetween(ax, ay, bx, by) {
    if (!isWalkableTile(bx, by)) return false;
    const ea = elevation[ay][ax];
    const eb = elevation[by][bx];
    if (ea === eb) return true;
    return grid[ay][ax] === 'ramp' || grid[by][bx] === 'ramp';
  }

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

        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        let blocked = false;
        if (steps > 1) {
          for (let i = 1; i < steps; i++) {
            const sx = Math.round(originTx + (dx * i) / steps);
            const sy = Math.round(originTy + (dy * i) / steps);
            const midElev = elevation[sy][sx];
            if (midElev > viewerElev) {
              blocked = true;
              break;
            }
            if (blocksVision[sy][sx] && midElev >= viewerElev) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) fog[ty][tx] = 2;
      }
    }
  }

  function isNearForest(wx, wy) {
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    for (let dy = -1; dy <= 1; dy++) {
      const ny = ty + dy;
      if (ny < 0 || ny >= HEIGHT) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = tx + dx;
        if (nx >= 0 && nx < WIDTH && isTreeGrid[ny][nx]) return true;
      }
    }
    return false;
  }

  // Brûle et détruit les arbres d'une zone de forêt (passif Mage : Incendie Forestier)
  function burnForestAt(wx, wy, radius = 38) {
    let burned = 0;
    const r2 = radius * radius;
    for (let i = props.length - 1; i >= 0; i--) {
      const pr = props[i];
      if (pr.type !== 'tree' || pr.border) continue;
      const px = pr.tx * TILE + 8;
      const py = pr.ty * TILE + 8;
      if ((px - wx) ** 2 + (py - wy) ** 2 <= r2) {
        isTreeGrid[pr.ty][pr.tx] = false;
        blocksVision[pr.ty][pr.tx] = false;
        props.splice(i, 1);
        burned++;
      }
    }
    return burned;
  }

  function findGarrisonBuildingAt(wx, wy) {
    for (const b of buildings) {
      if (!b.garrisonable || b.destroyed) continue;
      const x1 = b.tx * TILE - 6;
      const y1 = b.ty * TILE - 6;
      const x2 = (b.tx + b.w) * TILE + 6;
      const y2 = (b.ty + b.h) * TILE + 6;
      if (wx >= x1 && wx <= x2 && wy >= y1 && wy <= y2) return b;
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
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (fog[y][x] === 2) fog[y][x] = 1;
      }
    }

    revealCircleWithLOS(12, 27, 13, 1);

    if (capturePoints) {
      for (const cp of capturePoints) {
        if (cp.owner === 'ally' && (cp.id === 'watchtower_n' || cp.id === 'watchtower_se')) {
          revealCircleWithLOS(cp.tx, cp.ty, 18, 2);
        }
      }
    }

    // La nuit est purement visuelle : AUCUNE pénalité de visibilité !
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
      const effectiveRadius = baseVision + passiveVision + garrisonBonus + elev * 3.5;
      revealCircleWithLOS(tx, ty, effectiveRadius, elev + (reg.garrisonId ? 1 : 0));
    }

    if (activeStrikes) {
      for (const st of activeStrikes) {
        const tx = Math.max(0, Math.min(WIDTH - 1, Math.floor(st.x / TILE)));
        const ty = Math.max(0, Math.min(HEIGHT - 1, Math.floor(st.y / TILE)));
        revealCircleWithLOS(tx, ty, 8, 3);
      }
    }
  }

  function isVisibleWorld(wx, wy) {
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return false;
    return fog[ty][tx] === 2;
  }

  // Vérifie la ligne de vue directe entre deux points du monde (les collines & forêts coupent la vision !)
  function hasLineOfSight(x1, y1, x2, y2, viewerBonusElev = 0) {
    const tx1 = Math.max(0, Math.min(WIDTH - 1, Math.floor(x1 / TILE)));
    const ty1 = Math.max(0, Math.min(HEIGHT - 1, Math.floor(y1 / TILE)));
    const tx2 = Math.max(0, Math.min(WIDTH - 1, Math.floor(x2 / TILE)));
    const ty2 = Math.max(0, Math.min(HEIGHT - 1, Math.floor(y2 / TILE)));
    const dx = tx2 - tx1;
    const dy = ty2 - ty1;
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    if (steps <= 1) return true;

    const e1 = elevation[ty1][tx1] + viewerBonusElev;
    const e2 = elevation[ty2][tx2];
    const maxEndElev = Math.max(e1, e2);

    for (let i = 1; i < steps; i++) {
      const sx = Math.round(tx1 + (dx * i) / steps);
      const sy = Math.round(ty1 + (dy * i) / steps);
      const midE = elevation[sy][sx];
      // Une colline plus haute que les deux extrémités bloque toujours la ligne de vue
      if (midE > maxEndElev) return false;
      // Une forêt ou un bâtiment au niveau de l'observateur bloque la ligne de vue
      if (blocksVision[sy][sx] && midE >= e1) return false;
    }
    return true;
  }

  function getFogTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= WIDTH || ty >= HEIGHT) return 0;
    return fog[ty][tx];
  }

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
              if (d < bestDist) { bestDist = d; bx = nx; by = ny; }
            }
          }
        }
        if (bestDist < Infinity) break;
      }
      gx = bx;
      gy = by;
    }

    if (sx === gx && sy === gy) return [{ x: gx * TILE + 8, y: gy * TILE + 8 }];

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
    while (open.length > 0 && iterations < 3200) {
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
        // Lissage intelligent : garde toujours chaque virage (changement de direction) pour ne jamais couper un coin de mur !
        const smooth = [];
        for (let i = 0; i < path.length; i++) {
          if (i === 0 || i === path.length - 1) {
            smooth.push(path[i]);
          } else {
            const prev = path[i - 1];
            const curr = path[i];
            const next = path[i + 1];
            const dx1 = curr.x - prev.x, dy1 = curr.y - prev.y;
            const dx2 = next.x - curr.x, dy2 = next.y - curr.y;
            if (dx1 !== dx2 || dy1 !== dy2) smooth.push(curr);
          }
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
    isTreeGrid,
    fog,
    props,
    buildings,
    bridges,
    build,
    isWalkableTile,
    isWalkableWorld,
    getElevationTile,
    getElevationWorld,
    canStepBetween,
    isNearForest,
    burnForestAt,
    findGarrisonBuildingAt,
    findBuildingAt,
    resetBuildingsHp,
    resetFog,
    updateFogOfWar,
    isVisibleWorld,
    hasLineOfSight,
    getFogTile,
    findPath,
    seededRandom,
  };
})();
