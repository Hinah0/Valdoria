// Moteur de rendu 3D Isométrique (v0.6.0) :
// - Projection 2:1 isométrique avec relief 3D en blocs (collines, falaises, rampes)
// - Bâtiments 3D isométriques destructibles (HP, fumée, ruines) sur le Front et le Domaine
// - Identité visuelle renforcée des unités, points de capture, télégraphes, météo & torches
window.Renderer = (function () {
  const P = window.PALETTE;
  const ISO_X = 0.9;
  const ISO_Y = 0.45;
  const ELEV_PX = 11;

  const camera = {
    x: 340,
    y: 340,
    zoom: 1.55,
    minZoom: 0.75,
    maxZoom: 3.0,
  };

  function worldToIso(wx, wy, elev = 0) {
    return {
      x: (wx - wy) * ISO_X,
      y: (wx + wy) * ISO_Y - elev * ELEV_PX,
    };
  }

  function isoToWorld(ix, iy) {
    const a = ix / ISO_X;
    const b = iy / ISO_Y;
    return {
      x: (a + b) * 0.5,
      y: (b - a) * 0.5,
    };
  }

  function worldToScreen(canvas, wx, wy, elev = 0) {
    const camIso = worldToIso(camera.x, camera.y, 0);
    const pt = worldToIso(wx, wy, elev);
    return {
      x: (pt.x - camIso.x) * camera.zoom + canvas.width / 2,
      y: (pt.y - camIso.y) * camera.zoom + canvas.height / 2,
    };
  }

  function screenToWorld(canvas, sx, sy) {
    const camIso = worldToIso(camera.x, camera.y, 0);
    const ix = (sx - canvas.width / 2) / camera.zoom + camIso.x;
    const iy = (sy - canvas.height / 2) / camera.zoom + camIso.y;
    return isoToWorld(ix, iy);
  }

  // Dessine un prisme / bloc 3D isométrique à partir de coordonnées monde (wx, wy, w, h)
  function drawIsoPrism(ctx, wx, wy, w, h, baseElev, heightPx, topCol, leftCol, rightCol, strokeCol) {
    const pN = worldToIso(wx, wy, baseElev);
    const pE = worldToIso(wx + w, wy, baseElev);
    const pS = worldToIso(wx + w, wy + h, baseElev);
    const pW = worldToIso(wx, wy + h, baseElev);

    // Face gauche (ouest-sud, éclairée)
    if (heightPx > 0) {
      ctx.fillStyle = leftCol;
      ctx.beginPath();
      ctx.moveTo(pW.x, pW.y - heightPx);
      ctx.lineTo(pS.x, pS.y - heightPx);
      ctx.lineTo(pS.x, pS.y);
      ctx.lineTo(pW.x, pW.y);
      ctx.closePath();
      ctx.fill();

      // Face droite (sud-est, ombrée)
      ctx.fillStyle = rightCol;
      ctx.beginPath();
      ctx.moveTo(pS.x, pS.y - heightPx);
      ctx.lineTo(pE.x, pE.y - heightPx);
      ctx.lineTo(pE.x, pE.y);
      ctx.lineTo(pS.x, pS.y);
      ctx.closePath();
      ctx.fill();
    }

    // Face supérieure (losange)
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(pN.x, pN.y - heightPx);
    ctx.lineTo(pE.x, pE.y - heightPx);
    ctx.lineTo(pS.x, pS.y - heightPx);
    ctx.lineTo(pW.x, pW.y - heightPx);
    ctx.closePath();
    ctx.fill();

    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    return { pN, pE, pS, pW };
  }

  // Dessine un bâtiment médiéval 3D isométrique complet (colombages, toit en pente, créneaux, tour, portail ou ruines)
  function drawIsoBuilding(ctx, type, wx, wy, w, h, baseElev, destroyed, hpRatio, time) {
    if (destroyed) {
      // Ruines 3D fumantes !
      drawIsoPrism(ctx, wx + 4, wy + 4, w - 8, h - 8, baseElev, 6, '#57534e', '#44403c', '#292524', '#1c1917');
      drawIsoPrism(ctx, wx + 10, wy + 8, w * 0.45, h * 0.45, baseElev, 11, '#78716c', '#57534e', '#292524', '#1c1917');
      const c = worldToIso(wx + w / 2, wy + h / 2, baseElev);
      const smokeY = ((time * 12) % 14);
      ctx.fillStyle = 'rgba(80, 75, 75, 0.45)';
      ctx.beginPath();
      ctx.arc(c.x, c.y - 12 - smokeY, 5 + smokeY * 0.3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const wallH = type === 'bl_mage_tower' ? 28 : type === 'enemyFort' ? 26 : 19;

    if (type === 'portal') {
      // Portail Arcanique 3D (piliers en pierre + vortex lumineux)
      drawIsoPrism(ctx, wx, wy, w, h, baseElev, 4, '#64748b', '#475569', '#334155', '#1e1b24');
      drawIsoPrism(ctx, wx + 2, wy + 2, 7, 7, baseElev, 26, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      drawIsoPrism(ctx, wx + w - 9, wy + h - 9, 7, 7, baseElev, 26, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      const c = worldToIso(wx + w / 2, wy + h / 2, baseElev);
      const pulse = 0.75 + Math.sin(time * 6) * 0.25;
      ctx.fillStyle = `rgba(124, 58, 237, ${0.75 * pulse})`;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 14, 10, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 14, 5.5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 14, 2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (type === 'enemyFort') {
      // Bastion Sombre 3D crénelé avec bannières rouges
      drawIsoPrism(ctx, wx, wy, w, h, baseElev, wallH, '#52525b', '#3f3f46', '#27272a', '#18181b');
      // 4 tours d'angle
      drawIsoPrism(ctx, wx, wy, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawIsoPrism(ctx, wx + w - 12, wy, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawIsoPrism(ctx, wx, wy + h - 12, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawIsoPrism(ctx, wx + w - 12, wy + h - 12, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      // Bannière rouge
      const c = worldToIso(wx + w / 2, wy + h / 2, baseElev);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(c.x - 3, c.y - wallH - 14, 6, 10);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(c.x - 1, c.y - wallH - 12, 2, 5);
    } else if (type === 'bl_mage_tower') {
      // Tour de Mage 3D élancée + flèche violette
      drawIsoPrism(ctx, wx + 4, wy + 4, w - 8, h - 8, baseElev, wallH, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      const pTop = worldToIso(wx + w / 2, wy + h / 2, baseElev);
      ctx.fillStyle = '#6d28d9';
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y - wallH - 18);
      ctx.lineTo(pTop.x - 12, pTop.y - wallH + 2);
      ctx.lineTo(pTop.x + 12, pTop.y - wallH + 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e1b24';
      ctx.stroke();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(pTop.x, pTop.y - wallH - 18, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Maisons à colombages & bâtiments Domaine (3D isométrique avec toit pentu !)
      const roofMap = {
        houseAlly: ['#9a5b32', '#7c4521'],
        houseRed: ['#b83c34', '#8f2922'],
        bl_mine: ['#c49229', '#996e19'],
        bl_forge: ['#475569', '#334155'],
        bl_barracks: ['#2f5fb8', '#1e4085'],
        bl_archery: ['#2f7d4c', '#1e5734'],
        bl_stables: ['#8b522c', '#63371b'],
        bl_siege: ['#7c2d12', '#521c0a'],
      };
      const [roofL, roofR] = roofMap[type] || ['#8b522c', '#6b3d1e'];
      const pts = drawIsoPrism(ctx, wx + 2, wy + 2, w - 4, h - 4, baseElev, wallH, '#e8dcc4', '#f0e7d5', '#cfc0a5', '#1e1b24');

      // Toit pyramidal / en pente 3D
      const apexX = (pts.pN.x + pts.pS.x) / 2;
      const apexY = (pts.pN.y + pts.pS.y) / 2 - wallH - 13;

      ctx.fillStyle = roofL;
      ctx.beginPath();
      ctx.moveTo(apexX, apexY);
      ctx.lineTo(pts.pW.x - 2, pts.pW.y - wallH + 1);
      ctx.lineTo(pts.pS.x, pts.pS.y - wallH + 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e1b24';
      ctx.stroke();

      ctx.fillStyle = roofR;
      ctx.beginPath();
      ctx.moveTo(apexX, apexY);
      ctx.lineTo(pts.pS.x, pts.pS.y - wallH + 2);
      ctx.lineTo(pts.pE.x + 2, pts.pE.y - wallH + 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Fenêtre lumineuse sur façade gauche
      const winX = (pts.pW.x + pts.pS.x) / 2;
      const winY = (pts.pW.y + pts.pS.y) / 2 - wallH * 0.45;
      ctx.fillStyle = type === 'bl_forge' ? '#ff7b29' : '#fbbf24';
      ctx.fillRect(winX - 2.5, winY - 2, 5, 4);
    }

    // Barre de PV si le bâtiment est endommagé
    if (hpRatio !== null && hpRatio < 0.99) {
      const c = worldToIso(wx + w / 2, wy + h / 2, baseElev);
      const bw = 34;
      ctx.fillStyle = 'rgba(15, 17, 24, 0.88)';
      ctx.fillRect(c.x - bw / 2 - 1, c.y - wallH - 22, bw + 2, 5);
      ctx.fillStyle = hpRatio > 0.45 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(c.x - bw / 2, c.y - wallH - 21, Math.max(1, Math.round(bw * hpRatio)), 3);
    }
  }

  // Dessine un arbre 3D isométrique stylisé
  function drawIsoTree(ctx, wx, wy, baseElev) {
    const p = worldToIso(wx + 8, wy + 8, baseElev);
    ctx.fillStyle = 'rgba(15, 20, 25, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 1, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tronc
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(p.x - 1.5, p.y - 6, 3, 7);
    // Feuillage en cône 3D
    ctx.fillStyle = '#2d5e24';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 22);
    ctx.lineTo(p.x - 8, p.y - 4);
    ctx.lineTo(p.x + 8, p.y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#478c36';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 22);
    ctx.lineTo(p.x - 8, p.y - 4);
    ctx.lineTo(p.x, p.y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1b2e18';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Minimap tactique (en bas à gauche)
  function getMinimapRect(canvas) {
    const M = window.GameMap;
    const scale = 3;
    return { x: 12, y: canvas.height - M.HEIGHT * scale - 12, w: M.WIDTH * scale, h: M.HEIGHT * scale, scale };
  }

  function minimapClickToWorld(canvas, sx, sy) {
    const mm = getMinimapRect(canvas);
    if (sx < mm.x || sy < mm.y || sx > mm.x + mm.w || sy > mm.y + mm.h) return null;
    return {
      x: ((sx - mm.x) / mm.scale) * window.GameMap.TILE,
      y: ((sy - mm.y) / mm.scale) * window.GameMap.TILE,
    };
  }

  // Plus besoin de baked top-down, on pré-rend le terrain isométrique 3D statique sur un offscreen canvas ultra rapide !
  let isoMapCanvas = null;
  let isoMapOrigin = { x: 0, y: 0 };

  function bakeStaticMap() {
    const M = window.GameMap;
    const T = M.TILE;
    const totalW = Math.ceil((M.WIDTH + M.HEIGHT) * T * ISO_X) + 80;
    const totalH = Math.ceil((M.WIDTH + M.HEIGHT) * T * ISO_Y) + 120;

    isoMapOrigin = {
      x: Math.ceil(M.HEIGHT * T * ISO_X) + 40,
      y: 60,
    };

    isoMapCanvas = document.createElement('canvas');
    isoMapCanvas.width = totalW;
    isoMapCanvas.height = totalH;
    const mctx = isoMapCanvas.getContext('2d');
    mctx.imageSmoothingEnabled = false;
    mctx.save();
    mctx.translate(isoMapOrigin.x, isoMapOrigin.y);

    // Rendu en ordre peintre isométrique (x + y croissant)
    for (let sum = 0; sum <= M.WIDTH + M.HEIGHT - 2; sum++) {
      for (let x = 0; x < M.WIDTH; x++) {
        const y = sum - x;
        if (y < 0 || y >= M.HEIGHT) continue;
        const g = M.grid[y][x];
        const elev = M.elevation[y][x];
        const wx = x * T;
        const wy = y * T;

        if (g === 'water') {
          drawIsoPrism(mctx, wx, wy, T, T, 0, 0, '#4d8dc7', '#3b73a8', '#2d5c8a', 'rgba(255,255,255,0.08)');
        } else if (g.startsWith('bridge')) {
          drawIsoPrism(mctx, wx, wy, T, T, 0, 4, '#a66e3e', '#7c4f28', '#5e3a1c', '#3d2511');
        } else if (g === 'ramp') {
          drawIsoPrism(mctx, wx, wy, T, T, elev * 0.5, elev * 6 + 3, '#c8b282', '#9c865b', '#756341', '#54462c');
        } else {
          let topCol = '#5ea642';
          if (g === 'grass') {
            const r = M.seededRandom(x, y);
            topCol = elev === 2 ? '#8ed46a' : elev === 1 ? '#75bf52' : r > 0.7 ? '#68b248' : r < 0.25 ? '#529638' : '#5ea642';
          } else if (g === 'cobble') {
            topCol = (x + y) % 2 === 0 ? '#939ba6' : '#838b96';
          } else if (g === 'dirt') {
            topCol = '#cdb680';
          } else if (g === 'evil') {
            topCol = (x + y) % 2 === 0 ? '#5c554f' : '#524b46';
          }
          const hPx = elev * ELEV_PX;
          const leftWall = elev > 0 ? '#786d61' : '#4a7a34';
          const rightWall = elev > 0 ? '#4e463e' : '#355924';
          drawIsoPrism(mctx, wx, wy, T, T, 0, hPx, topCol, leftWall, rightWall, 'rgba(0,0,0,0.08)');
        }
      }
    }

    // Murs & rochers statiques
    const sortedProps = [...M.props].sort((a, b) => (a.tx + a.ty) - (b.tx + b.ty));
    for (const pr of sortedProps) {
      const elev = M.elevation[pr.ty][pr.tx];
      if (pr.type === 'wall') {
        drawIsoPrism(mctx, pr.tx * T + 2, pr.ty * T + 2, T - 4, T - 4, elev, 10, '#cbd5e1', '#94a3b8', '#64748b', '#1e1b24');
      } else if (pr.type === 'rock') {
        drawIsoPrism(mctx, pr.tx * T + 3, pr.ty * T + 3, T - 6, T - 6, elev, 7, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      }
    }

    mctx.restore();
  }

  function clampCamera() {
    const M = window.GameMap;
    camera.x = Math.max(40, Math.min(M.WIDTH * M.TILE - 40, camera.x));
    camera.y = Math.max(40, Math.min(M.HEIGHT * M.TILE - 40, camera.y));
  }

  // --- RENDU PRINCIPAL 3D ISOMÉTRIQUE DU FRONT ---
  function render(canvas, ctx, dragBox, cursorTool) {
    const state = window.GameEngine.state;
    const M = window.GameMap;
    const T = M.TILE;

    clampCamera();
    const camIso = worldToIso(camera.x, camera.y, 0);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0f121a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(Math.round(canvas.width / 2), Math.round(canvas.height / 2));
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-Math.round(camIso.x), -Math.round(camIso.y));

    // 1. Terrain 3D isométrique pré-rendu
    if (isoMapCanvas) {
      ctx.drawImage(isoMapCanvas, -isoMapOrigin.x, -isoMapOrigin.y);
    }

    // 2. Zones de feu au sol (en projection iso)
    for (const f of state.fireZones) {
      const p = worldToIso(f.x, f.y, M.getElevationWorld(f.x, f.y));
      const pulse = 0.75 + Math.sin(state.time * 14 + f.x) * 0.25;
      ctx.fillStyle = `rgba(255, 110, 20, ${0.34 * pulse})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, f.radius * 0.9, f.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      for (let k = 0; k < 4; k++) {
        const a = state.time * 5 + k * 1.6;
        ctx.fillRect(Math.round(p.x + Math.cos(a) * 6), Math.round(p.y + Math.sin(a) * 3 - 4), 2, 4);
      }
    }

    // 3. Points Stratégiques à capturer (cercles isométriques)
    for (const cp of state.capturePoints || []) {
      const elev = M.getElevationTile(cp.tx, cp.ty);
      const p = worldToIso(cp.x, cp.y, elev);
      const col = cp.owner === 'ally' ? '#3b82f6' : cp.owner === 'enemy' ? '#ef4444' : '#e2e8f0';
      ctx.fillStyle = col + '28';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, cp.radius * 0.9, cp.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Poteau de bannière 3D
      ctx.fillStyle = '#1e1b24';
      ctx.fillRect(p.x - 1, p.y - 20, 2, 20);
      ctx.fillStyle = col;
      ctx.fillRect(p.x + 1, p.y - 20, 10, 6);

      ctx.fillStyle = 'rgba(18, 15, 12, 0.88)';
      ctx.fillRect(p.x - 36, p.y - 32, 72, 10);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 6px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${cp.icon} ${cp.name}`, p.x, p.y - 25);
    }

    // 4. Télégraphes d'attaque du Boss (à esquiver !)
    for (const tg of state.telegraphs || []) {
      const p = worldToIso(tg.x, tg.y, M.getElevationWorld(tg.x, tg.y));
      const fillRatio = 1 - Math.max(0, tg.timer) / tg.maxTimer;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, tg.radius * 0.9, tg.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, tg.radius * 0.9 * fillRatio, tg.radius * 0.45 * fillRatio, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Chemins d'ordre & halos de sélection
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally' || !reg.selected) continue;
      const regElev = M.getElevationWorld(reg.x, reg.y);
      const rp = worldToIso(reg.x, reg.y, regElev);

      if (reg.path.length > 0) {
        ctx.strokeStyle =
          reg.stance === 'retreat' ? 'rgba(74,222,128,0.85)' :
          reg.stance === 'defend' ? 'rgba(96,165,250,0.85)' :
          'rgba(248,113,113,0.85)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(rp.x, rp.y);
        for (const wp of reg.path) {
          const wIso = worldToIso(wp.x, wp.y, M.getElevationWorld(wp.x, wp.y));
          ctx.lineTo(wIso.x, wIso.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const haloR = reg.def.count === 1 ? 12 : 24;
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, haloR, haloR * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6. Profondeur 3D unifiée (Arbres + Bâtiments 3D + Portail 3D + Soldats triés par x+y !)
    const renderQueue = [];

    for (const pr of M.props) {
      if (pr.type !== 'tree') continue;
      if (M.fog[pr.ty][pr.tx] === 0) continue;
      renderQueue.push({ depth: (pr.tx + pr.ty) * T + 8, kind: 'tree', pr });
    }

    for (const b of M.buildings) {
      if (M.fog[b.ty] && M.fog[b.ty][b.tx] === 0) continue;
      renderQueue.push({
        depth: (b.tx + b.w * 0.5 + b.ty + b.h * 0.5) * T,
        kind: 'building',
        b,
      });
    }

    if (window.GameEngine.FRONT_PORTAL) {
      const fp = window.GameEngine.FRONT_PORTAL;
      renderQueue.push({ depth: fp.x + fp.y, kind: 'portal', fp });
    }

    for (const reg of state.regiments) {
      if (!reg.alive || reg.garrisonId) continue;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        if (reg.team === 'enemy' && !M.isVisibleWorld(s.x, s.y)) continue;
        renderQueue.push({ depth: s.x + s.y, kind: 'soldier', s, reg });
      }
    }

    renderQueue.sort((a, b) => a.depth - b.depth);

    for (const item of renderQueue) {
      if (item.kind === 'tree') {
        const elev = M.elevation[item.pr.ty][item.pr.tx];
        drawIsoTree(ctx, item.pr.tx * T, item.pr.ty * T, elev);
      } else if (item.kind === 'building') {
        const b = item.b;
        const elev = M.elevation[b.ty][b.tx];
        drawIsoBuilding(ctx, b.type, b.tx * T, b.ty * T, b.w * T, b.h * T, elev, b.destroyed, b.hp / b.maxHp, state.time);
      } else if (item.kind === 'portal') {
        const fp = item.fp;
        drawIsoBuilding(ctx, 'portal', fp.x - 16, fp.y - 16, 32, 32, 0, false, null, state.time);
      } else if (item.kind === 'soldier') {
        const { s, reg } = item;
        const sprite = window.Sprites.cache.units[reg.def.sprite];
        if (!sprite) continue;
        const elev = M.getElevationWorld(s.x, s.y);
        const p = worldToIso(s.x, s.y, elev);
        const bob = Math.sin(s.walkPhase) * 1.0;
        const scale = reg.def.isBoss ? 1.15 : reg.def.isHero ? 1.25 : 1.18;
        const dw = Math.round(sprite.width * scale);
        const dh = Math.round(sprite.height * scale);

        // Socle d'identité d'équipe / aura
        ctx.fillStyle = P.shadow;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 1, dw * 0.38, dw * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();

        if (reg.def.isFused || reg.rallyBuffTimer > 0 || reg.def.isBoss) {
          ctx.strokeStyle =
            reg.def.isBoss ? 'rgba(239,68,68,0.8)' :
            reg.rallyBuffTimer > 0 ? 'rgba(250,204,21,0.85)' :
            reg.typeId === 'runic_knight' || reg.typeId === 'steel_phalanx' ? 'rgba(103,232,249,0.7)' :
            'rgba(255,140,40,0.7)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, dw * 0.45, dw * 0.22, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.save();
        if (reg.isStealthed) ctx.globalAlpha = 0.55;
        ctx.translate(Math.round(p.x), Math.round(p.y - dh * 0.42 + bob));
        if (s.facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
        if (s.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fillRect(-Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
        }
        ctx.restore();
      }
    }

    // 7. Drapeau de Ralliement
    if (state.rallyPoint) {
      const rp = worldToIso(state.rallyPoint.x, state.rallyPoint.y, M.getElevationWorld(state.rallyPoint.x, state.rallyPoint.y));
      ctx.fillStyle = '#1e1b24';
      ctx.fillRect(rp.x - 1, rp.y - 16, 2, 16);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(rp.x + 1, rp.y - 16, 10, 6);
    }

    // 8. Projectiles (en 3D isométrique)
    for (const p of state.projectiles) {
      if (!M.isVisibleWorld(p.x, p.y)) continue;
      const ip = worldToIso(p.x, p.y, M.getElevationWorld(p.x, p.y));
      const arcLift = Math.sin((p.progress || 0.5) * Math.PI) * (p.type === 'boulder' ? 28 : 16);
      const px = ip.x;
      const py = ip.y - arcLift - 6;

      if (p.type === 'boulder') {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'fireball') {
        ctx.fillStyle = '#ff6b1a';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff08a';
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.type === 'fire_arrow' ? '#ff9f1c' : '#f8fafc';
        ctx.fillRect(px - 2, py - 1, 5, 2);
      }
    }

    // 9. Effets, Soutiens (Dragon en vol !) & Pings
    for (const e of state.effects) {
      const ip = worldToIso(e.x, e.y, M.getElevationWorld(e.x, e.y));
      const ratio = e.timer / e.maxTimer;
      if (e.type === 'splash' || e.type === 'fusion_burst' || e.type === 'rally_wave' || e.type === 'move_marker') {
        const rad = (e.radius || 16) * (1.15 - ratio * 0.45);
        ctx.strokeStyle = e.color || '#67e8f9';
        ctx.globalAlpha = ratio;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(ip.x, ip.y, rad * 0.9, rad * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.type === 'slash') {
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ip.x - 4, ip.y - 10);
        ctx.lineTo(ip.x + 4, ip.y - 2);
        ctx.stroke();
      }
    }

    for (const st of state.activeStrikes) {
      const ip = worldToIso(st.x, st.y, 0);
      if (st.type === 'dragon_breath') {
        ctx.fillStyle = 'rgba(10, 12, 18, 0.38)';
        ctx.beginPath();
        ctx.ellipse(ip.x, ip.y + 6, 24, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        const dSprite = window.Sprites.cache.units.dragon;
        if (dSprite) {
          ctx.save();
          ctx.translate(Math.round(ip.x), Math.round(ip.y - 42 + Math.sin(state.time * 14) * 4));
          ctx.rotate(Math.PI / 3);
          ctx.drawImage(dSprite, -Math.round(dSprite.width / 2), -Math.round(dSprite.height / 2));
          ctx.restore();
        }
      } else if (st.type === 'arrow_volley') {
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.ellipse(ip.x, ip.y, st.radius * 0.9, st.radius * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    for (const ping of state.pings) {
      const ip = worldToIso(ping.x, ping.y, M.getElevationWorld(ping.x, ping.y));
      const pulse = ((state.time * 2.2) % 1) * 26 + 6;
      ctx.strokeStyle = ping.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(ip.x, ip.y, pulse, pulse * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(18, 15, 12, 0.9)';
      ctx.fillRect(ip.x - 38, ip.y - 26, 76, 11);
      ctx.fillStyle = ping.color;
      ctx.font = 'bold 6px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(ping.label, ip.x, ip.y - 18.5);
    }

    // 10. Barres de vie, Moral, Posture & Garnison au-dessus des régiments
    for (const reg of state.regiments) {
      if (!reg.alive) continue;
      if (reg.team === 'enemy' && !M.isVisibleWorld(reg.x, reg.y)) continue;
      const elev = M.getElevationWorld(reg.x, reg.y);
      const rp = worldToIso(reg.x, reg.y, elev);
      const stats = window.GameEngine.getRegimentStats(reg);
      const hpRatio = stats.totalHp / stats.maxHp;
      const barW = reg.def.isBoss ? 46 : reg.def.count === 1 ? 24 : 34;
      const bx = Math.round(rp.x - barW / 2);
      const by = Math.round(rp.y - (reg.garrisonId ? 38 : reg.def.isBoss ? 44 : 26));

      ctx.fillStyle = 'rgba(18, 14, 10, 0.88)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      ctx.fillStyle = reg.team === 'ally' ? (reg.def.isFused ? '#a78bfa' : '#4ade80') : '#f87171';
      ctx.fillRect(bx, by, Math.max(1, Math.round(barW * hpRatio)), 3);

      if ((reg.morale ?? 100) < 95) {
        ctx.fillStyle = reg.routed ? '#f97316' : '#38bdf8';
        ctx.fillRect(bx, by + 4, Math.max(1, Math.round(barW * ((reg.morale ?? 100) / 100))), 1.5);
      }

      if (reg.garrisonId) {
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 6px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('🏠 GARNISON', rp.x, by - 4);
      } else if (reg.routed) {
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 6px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚠️ DÉROUTE', rp.x, by - 4);
      } else if (reg.isStealthed && reg.team === 'ally') {
        ctx.fillStyle = '#86efac';
        ctx.font = 'bold 6px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌿 FURTIF', rp.x, by - 4);
      }

      if (reg.team === 'ally') {
        const badgeColor = reg.stance === 'attack' ? '#b91c1c' : reg.stance === 'defend' ? '#1d4ed8' : '#15803d';
        ctx.fillStyle = badgeColor;
        ctx.fillRect(bx - 8, by - 2, 7, 7);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(reg.stance === 'attack' ? 'A' : reg.stance === 'defend' ? 'D' : 'R', bx - 4.5, by + 3.5);
        if (elev > 0) {
          ctx.fillStyle = '#facc15';
          ctx.fillText(elev === 2 ? '▲▲' : '▲', bx + barW + 7, by + 4);
        }
      }
    }

    // 11. Brouillard de guerre en losanges isométriques !
    for (let y = 0; y < M.HEIGHT; y++) {
      for (let x = 0; x < M.WIDTH; x++) {
        const f = M.fog[y][x];
        if (f === 2) continue;
        const elev = M.elevation[y][x];
        const pN = worldToIso(x * T, y * T, elev);
        const pE = worldToIso((x + 1) * T, y * T, elev);
        const pS = worldToIso((x + 1) * T, (y + 1) * T, elev);
        const pW = worldToIso(x * T, (y + 1) * T, elev);
        ctx.fillStyle = f === 0 ? 'rgba(10, 12, 18, 0.94)' : 'rgba(12, 16, 24, 0.48)';
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pE.x, pE.y);
        ctx.lineTo(pS.x, pS.y);
        ctx.lineTo(pW.x, pW.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 12. Prévisualisation de ciblage isométrique (Soutien, Ralliement, Ping)
    if (cursorTool && cursorTool.world) {
      const { mode, world, radius } = cursorTool;
      const ip = worldToIso(world.x, world.y, M.getElevationWorld(world.x, world.y));
      const col =
        mode === 'dragon_breath' ? '#ff6b1a' :
        mode === 'arrow_volley' ? '#e2e8f0' :
        mode === 'rally_horn' ? '#facc15' :
        mode === 'rally' ? '#f2c14e' : '#60a5fa';
      const r = radius || 16;
      ctx.fillStyle = col + '28';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(ip.x, ip.y, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // 13. Météo Pluie (Manche 2) & Nuit avec torches (Manche 3)
    const roundDef = window.GameEngine.ROUNDS[state.round - 1];
    if (roundDef && roundDef.weather === 'night') {
      ctx.fillStyle = 'rgba(8, 12, 32, 0.28)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (roundDef && roundDef.weather === 'rain') {
      ctx.save();
      ctx.strokeStyle = 'rgba(180, 215, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const tShift = state.time * 380;
      for (let i = 0; i < 85; i++) {
        const rx = ((i * 97 + tShift * 0.45) % (canvas.width + 40)) - 20;
        const ry = ((i * 61 + tShift) % (canvas.height + 40)) - 20;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 14);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 14. Minimap tactique & Cadre de sélection
    renderMinimap(canvas, ctx);

    if (dragBox) {
      const x = Math.min(dragBox.x1, dragBox.x2);
      const y = Math.min(dragBox.y1, dragBox.y2);
      const w = Math.abs(dragBox.x2 - dragBox.x1);
      const h = Math.abs(dragBox.y2 - dragBox.y1);
      ctx.fillStyle = 'rgba(242, 193, 78, 0.16)';
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }
  }

  function renderMinimap(canvas, ctx) {
    const M = window.GameMap;
    const state = window.GameEngine.state;
    const mm = getMinimapRect(canvas);

    ctx.save();
    ctx.fillStyle = '#14110e';
    ctx.fillRect(mm.x - 4, mm.y - 4, mm.w + 8, mm.h + 8);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2;
    ctx.strokeRect(mm.x - 4, mm.y - 4, mm.w + 8, mm.h + 8);

    for (let y = 0; y < M.HEIGHT; y++) {
      for (let x = 0; x < M.WIDTH; x++) {
        const f = M.fog[y][x];
        if (f === 0) continue;
        const g = M.grid[y][x];
        const e = M.elevation[y][x];
        let col = '#4a8b32';
        if (g === 'water') col = '#4a88c4';
        else if (g.startsWith('bridge')) col = '#b37a45';
        else if (g === 'cobble') col = '#8c949e';
        else if (g === 'dirt' || g === 'ramp') col = '#bfa672';
        else if (g === 'evil') col = '#5a514c';
        else if (e === 1) col = '#7bc456';
        else if (e === 2) col = '#a2d977';
        ctx.fillStyle = col;
        ctx.fillRect(mm.x + x * mm.scale, mm.y + y * mm.scale, mm.scale, mm.scale);
        if (f === 1) {
          ctx.fillStyle = 'rgba(10, 14, 22, 0.5)';
          ctx.fillRect(mm.x + x * mm.scale, mm.y + y * mm.scale, mm.scale, mm.scale);
        }
      }
    }

    for (const reg of state.regiments) {
      if (!reg.alive) continue;
      if (reg.team === 'enemy' && !M.isVisibleWorld(reg.x, reg.y)) continue;
      const mx = mm.x + (reg.x / M.TILE) * mm.scale;
      const my = mm.y + (reg.y / M.TILE) * mm.scale;
      ctx.fillStyle = reg.team === 'ally' ? (reg.selected ? '#facc15' : '#60a5fa') : '#ff4d4d';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    const cx = mm.x + (camera.x / M.TILE) * mm.scale;
    const cy = mm.y + (camera.y / M.TILE) * mm.scale;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - 20, cy - 12, 40, 24);
    ctx.restore();
  }

  // --- RENDU 3D ISOMÉTRIQUE DE LA CARTE BACKLANE ("LE DOMAINE") ---
  function getBacklaneIsoTransform(canvas) {
    const B = window.Backlane;
    const spanX = (B.WIDTH + B.HEIGHT) * B.TILE * ISO_X;
    const spanY = (B.WIDTH + B.HEIGHT) * B.TILE * ISO_Y + 60;
    const scale = Math.max(0.85, Math.min((canvas.width - 36) / spanX, (canvas.height - 36) / spanY));
    const centerIso = worldToIso((B.WIDTH * B.TILE) / 2, (B.HEIGHT * B.TILE) / 2, 0);
    return { scale, originX: canvas.width / 2 - centerIso.x * scale, originY: canvas.height / 2 - centerIso.y * scale + 10 };
  }

  function screenToBacklaneTile(canvas, sx, sy) {
    const B = window.Backlane;
    const tr = getBacklaneIsoTransform(canvas);
    const ix = (sx - tr.originX) / tr.scale;
    const iy = (sy - tr.originY) / tr.scale;
    const w = isoToWorld(ix, iy);
    const tx = Math.floor(w.x / B.TILE);
    const ty = Math.floor(w.y / B.TILE);
    if (tx < 0 || ty < 0 || tx >= B.WIDTH || ty >= B.HEIGHT) return null;
    return { tx, ty, wx: w.x, wy: w.y };
  }

  function renderBacklane(canvas, ctx, buildTypeId, mouseScreen, selectedBuildingId) {
    const B = window.Backlane;
    const T = B.TILE;
    const state = window.GameEngine.state;
    const tr = getBacklaneIsoTransform(canvas);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#121016';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(tr.originX, tr.originY);
    ctx.scale(tr.scale, tr.scale);

    // 1. Sol 3D isométrique du Domaine + Filons d'Or scintillants
    for (let sum = 0; sum <= B.WIDTH + B.HEIGHT - 2; sum++) {
      for (let x = 0; x < B.WIDTH; x++) {
        const y = sum - x;
        if (y < 0 || y >= B.HEIGHT) continue;
        const g = B.grid[y][x];
        let col = (x + y) % 2 === 0 ? '#5fa843' : '#569c3c';
        if (g === 'cobble') col = (x + y) % 2 === 0 ? '#939ba6' : '#838b96';
        else if (g === 'dirt') col = '#cdb680';
        else if (g === 'gold_vein') col = '#eab308';
        const isEdge = x === B.WIDTH - 1 || y === B.HEIGHT - 1;
        drawIsoPrism(ctx, x * T, y * T, T, T, 0, isEdge ? 8 : 0, col, '#4b3b2c', '#33281d', buildTypeId && B.buildable[y][x] ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.08)');
      }
    }

    // 2. Arbres + Bâtiments 3D + Portail 3D + Unités en marche (triés par profondeur x+y)
    const queue = [];
    for (const trp of B.trees) queue.push({ depth: (trp.tx + trp.ty) * T, kind: 'tree', trp });
    queue.push({ depth: B.PORTAL_WORLD.x + B.PORTAL_WORLD.y, kind: 'portal' });
    for (const b of state.backlaneBuildings) {
      queue.push({ depth: (b.tx + 1 + b.ty + 1) * T, kind: 'building', b });
    }
    for (const u of state.backlaneUnits) {
      queue.push({ depth: u.x + u.y, kind: 'unit', u });
    }
    queue.sort((a, b) => a.depth - b.depth);

    const unitCapped = state.roundUnitsCreated >= state.roundUnitCap;

    for (const item of queue) {
      if (item.kind === 'tree') {
        drawIsoTree(ctx, item.trp.tx * T, item.trp.ty * T, 0);
      } else if (item.kind === 'portal') {
        const pt = B.PORTAL_TILE;
        drawIsoBuilding(ctx, 'portal', pt.x * T, pt.y * T, 2 * T, 2 * T, 0, false, null, state.time);
        const pw = worldToIso(B.PORTAL_WORLD.x, B.PORTAL_WORLD.y, 0);
        ctx.fillStyle = 'rgba(18, 14, 10, 0.9)';
        ctx.fillRect(pw.x - 44, pw.y - 42, 88, 11);
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 6px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌀 PORTAIL VERS LE FRONT', pw.x, pw.y - 34.5);
      } else if (item.kind === 'building') {
        const b = item.b;
        const def = B.BUILDING_DEFS[b.typeId];
        if (!def) continue;
        drawIsoBuilding(ctx, def.sprite, b.tx * T, b.ty * T, def.w * T, def.h * T, 0, false, null, state.time);
        const c = worldToIso((b.tx + 1) * T, (b.ty + 1) * T, 0);
        if (b.id === selectedBuildingId) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 24, 12, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const hasForge = B.hasAdjacentForge(b, state.backlaneBuildings);
        if (def.produces && def.interval > 0) {
          const ratio = Math.min(1, b.progress / def.interval);
          ctx.fillStyle = 'rgba(15, 17, 24, 0.9)';
          ctx.fillRect(c.x - 15, c.y - 38, 30, 5);
          ctx.fillStyle = unitCapped ? '#ef4444' : hasForge ? '#facc15' : '#60a5fa';
          ctx.fillRect(c.x - 14, c.y - 37, Math.max(1, Math.round(28 * ratio)), 3);
        } else if (def.goldPerSec > 0) {
          const onVein = B.isOnGoldVein(b.tx, b.ty, def.w, def.h);
          const rate = Math.round((def.goldPerSec * (onVein ? 1.5 : 1) + ((b.level || 1) > 1 ? 1.5 : 0)) * 10) / 10;
          ctx.fillStyle = 'rgba(18, 14, 10, 0.88)';
          ctx.fillRect(c.x - 18, c.y - 38, 36, 9);
          ctx.fillStyle = '#fde047';
          ctx.font = 'bold 6px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText(`+${rate}/s${onVein ? '★' : ''}`, c.x, c.y - 31.5);
        }
      } else if (item.kind === 'unit') {
        const u = item.u;
        const def = window.UnitDefs.TYPES[u.typeId];
        const sp = def && window.Sprites.cache.units[def.sprite];
        if (!sp) continue;
        const p = worldToIso(u.x, u.y, 0);
        const bob = Math.sin(u.walkPhase) * 1.2;
        ctx.drawImage(sp, Math.round(p.x - sp.width / 2), Math.round(p.y - sp.height + bob));
      }
    }

    // 3. Fantôme 3D isométrique de placement sous la souris
    if (buildTypeId && mouseScreen) {
      const tilePos = screenToBacklaneTile(canvas, mouseScreen.x, mouseScreen.y);
      const def = B.BUILDING_DEFS[buildTypeId];
      if (tilePos && def) {
        const valid =
          B.canPlaceBuilding(buildTypeId, tilePos.tx, tilePos.ty, state.backlaneBuildings) &&
          state.gold >= def.cost;
        drawIsoPrism(
          ctx,
          tilePos.tx * T,
          tilePos.ty * T,
          def.w * T,
          def.h * T,
          0,
          14,
          valid ? 'rgba(74, 222, 128, 0.5)' : 'rgba(248, 113, 113, 0.5)',
          valid ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.45)',
          valid ? 'rgba(21, 128, 61, 0.45)' : 'rgba(185, 28, 28, 0.45)',
          valid ? '#4ade80' : '#f87171'
        );
      }
    }

    ctx.restore();

    ctx.fillStyle = 'rgba(28, 22, 16, 0.92)';
    ctx.fillRect(12, 12, 315, 28);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, 315, 28);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('🏰 DOMAINE 3D (Backlane) — Placez vos bâtiments', 20, 30);
  }

  return {
    camera,
    bakeStaticMap,
    worldToScreen,
    screenToWorld,
    minimapClickToWorld,
    screenToBacklaneTile,
    render,
    renderBacklane,
  };
})();
