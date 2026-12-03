// Moteur de rendu 3D Isométrique Rotatif 360° + Inclinable (style Broken Arrow — v0.7.0)
// - Rotation libre (camera.yaw) et inclinaison (camera.pitch) via Clic droit glissé
// - Tri de profondeur exact quel que soit l'angle, bâtiments 3D destructibles, cercle de portée d'attaque clair
window.Renderer = (function () {
  const P = window.PALETTE;
  const ELEV_PX = 11;

  const camera = {
    x: 440,
    y: 430,
    zoom: 1.45,
    minZoom: 0.65,
    maxZoom: 3.0,
    yaw: Math.PI / 4,   // 45° isométrique par défaut (libre sur 360°)
    pitch: 0.52,        // inclinaison 0.34 (rasant) -> 0.80 (plongeant)
    minPitch: 0.34,
    maxPitch: 0.80,
  };

  let _cosY = Math.cos(camera.yaw);
  let _sinY = Math.sin(camera.yaw);
  let _halfW = 640;
  let _halfH = 360;

  function syncTrig(canvas) {
    _cosY = Math.cos(camera.yaw);
    _sinY = Math.sin(camera.yaw);
    _halfW = canvas.width * 0.5;
    _halfH = canvas.height * 0.5;
  }

  // Projection Monde -> Écran 3D isométrique rotatif
  function project(wx, wy, elev = 0) {
    const dx = wx - camera.x;
    const dy = wy - camera.y;
    const rx = dx * _cosY - dy * _sinY;
    const ry = dx * _sinY + dy * _cosY;
    return {
      x: rx * camera.zoom + _halfW,
      y: (ry * camera.pitch - elev * ELEV_PX) * camera.zoom + _halfH,
      depth: ry,
    };
  }

  function worldToScreen(canvas, wx, wy, elev = 0) {
    syncTrig(canvas);
    return project(wx, wy, elev);
  }

  function screenToWorld(canvas, sx, sy) {
    syncTrig(canvas);
    const rx = (sx - _halfW) / camera.zoom;
    const ry = (sy - _halfH) / (camera.pitch * camera.zoom);
    // Rotation inverse (-yaw)
    const dx = rx * _cosY + ry * _sinY;
    const dy = -rx * _sinY + ry * _cosY;
    return { x: camera.x + dx, y: camera.y + dy };
  }

  // Cercle / disque projeté au sol en 3D (suit parfaitement la rotation et l'inclinaison !)
  function drawGroundCircle(ctx, wx, wy, radius, elev, fillCol, strokeCol, lineWidth = 1.6, dash = null) {
    const steps = 24;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const p = project(wx + Math.cos(a) * radius, wy + Math.sin(a) * radius, elev);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (fillCol) {
      ctx.fillStyle = fillCol;
      ctx.fill();
    }
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lineWidth;
      if (dash) ctx.setLineDash(dash);
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
    }
  }

  // Dessine un bloc / prisme 3D visible sous n'importe quel angle de rotation (360°)
  function drawPrism3D(ctx, wx, wy, w, h, baseElev, heightPx, topCol, sideColA, sideColB, strokeCol) {
    const p0 = project(wx, wy, baseElev);
    const p1 = project(wx + w, wy, baseElev);
    const p2 = project(wx + w, wy + h, baseElev);
    const p3 = project(wx, wy + h, baseElev);
    const hS = heightPx * camera.zoom;

    if (hS > 0.5) {
      const corners = [p0, p1, p2, p3];
      // Trouve le sommet le plus proche de la caméra (plus grand y écran) -> ses 2 arêtes sont les 2 faces visibles !
      let frontIdx = 0;
      for (let i = 1; i < 4; i++) {
        if (corners[i].y > corners[frontIdx].y) frontIdx = i;
      }
      const prevIdx = (frontIdx + 3) % 4;
      const nextIdx = (frontIdx + 1) % 4;

      const cliffImg = (sideColA === 'cliff' || sideColB === 'cliff') && window.Sprites && window.Sprites.world && window.Sprites.world.cliff_tex && window.Sprites.world.cliff_tex.ready
        ? window.Sprites.world.cliff_tex.img
        : null;

      const drawFace = (a, b, col, shade) => {
        if (col === 'cliff' && cliffImg) {
          const cw = cliffImg.width;
          const ch = cliffImg.height;
          ctx.save();
          ctx.transform((b.x - a.x) / cw, (b.y - a.y) / cw, 0, hS / ch, a.x, a.y - hS);
          ctx.drawImage(cliffImg, 0, 0, cw, ch);
          if (shade) {
            ctx.fillStyle = 'rgba(20, 12, 6, 0.22)';
            ctx.fillRect(0, 0, cw, ch);
          }
          ctx.restore();
          return;
        }
        ctx.fillStyle = col === 'cliff' ? (shade ? '#7a563a' : '#9e7452') : col;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - hS);
        ctx.lineTo(b.x, b.y - hS);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(a.x, a.y);
        ctx.closePath();
        ctx.fill();
      };
      drawFace(corners[prevIdx], corners[frontIdx], sideColA, false);
      drawFace(corners[frontIdx], corners[nextIdx], sideColB, true);
    }

    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y - hS);
    ctx.lineTo(p1.x, p1.y - hS);
    ctx.lineTo(p2.x, p2.y - hS);
    ctx.lineTo(p3.x, p3.y - hS);
    ctx.closePath();
    ctx.fill();

    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    return { p0, p1, p2, p3, hS };
  }

  function drawBuilding3D(ctx, type, wx, wy, w, h, baseElev, destroyed, hpRatio, time) {
    const z = camera.zoom;
    const W = window.Sprites && window.Sprites.world;
    const isCombatTower = type === 'houseAlly' || type === 'houseRed' || type === 'enemyFort';

    if (isCombatTower && W) {
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      const scaleMult = type === 'enemyFort' ? 1.55 : 1.15;
      const size = Math.max(w, h) * 1.45 * scaleMult * z;

      if (destroyed && W.tower_ruin && W.tower_ruin.ready) {
        ctx.drawImage(W.tower_ruin.img, Math.round(c.x - size * 0.5), Math.round(c.y - size * 0.68), Math.round(size), Math.round(size));
        const smokeY = ((time * 12) % 14) * z;
        ctx.fillStyle = 'rgba(80, 75, 75, 0.45)';
        ctx.beginPath();
        ctx.arc(c.x, c.y - 14 * z - smokeY, (5 + smokeY * 0.25) * z * 0.7, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      if (!destroyed) {
        // Choisit l'une des 8 orientations exactes de la Tour Gothique selon l'angle yaw de la caméra !
        const normYaw = ((camera.yaw - Math.PI / 4) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const dirIdx = Math.round((normYaw / (Math.PI * 2)) * 8) % 8;
        const tAsset = W[`tower_${dirIdx}`] || W.tower_0;
        if (tAsset && tAsset.ready) {
          ctx.fillStyle = 'rgba(12, 14, 18, 0.34)';
          ctx.beginPath();
          ctx.ellipse(c.x, c.y + 2 * z, size * 0.34, size * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(tAsset.img, Math.round(c.x - size * 0.5), Math.round(c.y - size * 0.78), Math.round(size), Math.round(size));
          // Fanion d'équipe clair au sommet (Bleu allié / Rouge ennemi)
          ctx.fillStyle = type === 'houseAlly' ? '#3b82f6' : '#dc2626';
          ctx.fillRect(Math.round(c.x - 1 * z), Math.round(c.y - size * 0.74), Math.round(8 * z), Math.round(5 * z));
          if (hpRatio !== null && hpRatio < 0.99) {
            const bw = 42 * z;
            ctx.fillStyle = 'rgba(15, 17, 24, 0.88)';
            ctx.fillRect(c.x - bw / 2 - 1, c.y - size * 0.82, bw + 2, 5);
            ctx.fillStyle = hpRatio > 0.45 ? '#f59e0b' : '#ef4444';
            ctx.fillRect(c.x - bw / 2, c.y - size * 0.82 + 1, Math.max(1, Math.round(bw * hpRatio)), 3);
          }
          return;
        }
      }
    }

    if (destroyed) {
      drawPrism3D(ctx, wx + 4, wy + 4, w - 8, h - 8, baseElev, 6, '#57534e', '#44403c', '#292524', '#1c1917');
      drawPrism3D(ctx, wx + 10, wy + 8, w * 0.45, h * 0.45, baseElev, 11, '#78716c', '#57534e', '#292524', '#1c1917');
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      const smokeY = ((time * 12) % 14) * z;
      ctx.fillStyle = 'rgba(80, 75, 75, 0.45)';
      ctx.beginPath();
      ctx.arc(c.x, c.y - 12 * z - smokeY, (5 + smokeY * 0.25) * z * 0.7, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const wallH = type === 'bl_mage_tower' ? 28 : type === 'enemyFort' ? 26 : 19;

    if (type === 'portal') {
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      if (W && W.portal_altar && W.portal_altar.ready) {
        const aw = w * 1.45 * z;
        const ah = aw * (W.portal_altar.img.height / W.portal_altar.img.width);
        ctx.drawImage(W.portal_altar.img, Math.round(c.x - aw * 0.5), Math.round(c.y - ah * 0.78), Math.round(aw), Math.round(ah));
        if (W.purple_vfx && W.purple_vfx.ready) {
          const f = Math.floor(time * 8) % 4;
          const vs = 22 * z;
          ctx.drawImage(W.purple_vfx.img, (14 + f) * 16, 0, 16, 16, Math.round(c.x - vs * 0.5), Math.round(c.y - ah * 0.55 - vs * 0.5), Math.round(vs), Math.round(vs));
        }
        return;
      }
      drawPrism3D(ctx, wx, wy, w, h, baseElev, 4, '#64748b', '#475569', '#334155', '#1e1b24');
      drawPrism3D(ctx, wx + 2, wy + 2, 7, 7, baseElev, 26, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      drawPrism3D(ctx, wx + w - 9, wy + h - 9, 7, 7, baseElev, 26, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      const pulse = 0.75 + Math.sin(time * 6) * 0.25;
      ctx.fillStyle = `rgba(124, 58, 237, ${0.75 * pulse})`;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 14 * z, 10 * z, 14 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - 14 * z, 5.5 * z, 9 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Bâtiments du Domaine (Backlane) -> Tiny Swords pixel art !
    if (type && type.startsWith('bl_') && W && W[type] && W[type].ready) {
      const img = W[type].img;
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      const bw = Math.max(w, h) * 1.38 * z;
      const bh = bw * (img.height / img.width);
      ctx.fillStyle = 'rgba(12, 14, 18, 0.30)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 2 * z, bw * 0.36, bw * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(img, Math.round(c.x - bw * 0.5), Math.round(c.y - bh * 0.76), Math.round(bw), Math.round(bh));
      return;
    }

    if (type === 'enemyFort') {
      drawPrism3D(ctx, wx, wy, w, h, baseElev, wallH, '#52525b', '#3f3f46', '#27272a', '#18181b');
      drawPrism3D(ctx, wx, wy, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawPrism3D(ctx, wx + w - 12, wy, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawPrism3D(ctx, wx, wy + h - 12, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      drawPrism3D(ctx, wx + w - 12, wy + h - 12, 12, 12, baseElev, wallH + 9, '#71717a', '#52525b', '#27272a', '#18181b');
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(c.x - 3 * z, c.y - (wallH + 14) * z, 6 * z, 10 * z);
    } else if (type === 'bl_mage_tower') {
      drawPrism3D(ctx, wx + 4, wy + 4, w - 8, h - 8, baseElev, wallH, '#94a3b8', '#64748b', '#475569', '#1e1b24');
      const pTop = project(wx + w / 2, wy + h / 2, baseElev);
      ctx.fillStyle = '#6d28d9';
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y - (wallH + 18) * z);
      ctx.lineTo(pTop.x - 12 * z, pTop.y - (wallH - 2) * z);
      ctx.lineTo(pTop.x + 12 * z, pTop.y - (wallH - 2) * z);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e1b24';
      ctx.stroke();
    } else {
      const roofMap = {
        houseAlly: ['#9a5b32', '#7c4521'],
        houseRed: ['#b83c34', '#8f2922'],
        bl_mine: ['#c49229', '#996e19'],
        bl_forge: ['#475569', '#334155'],
        bl_barracks: ['#2f5fb8', '#1e4085'],
        bl_archery: ['#2f7d4c', '#1e5734'],
        bl_stables: ['#8b522c', '#63371b'],
        bl_siege: ['#7c2d12', '#521c0a'],
        bl_chapel: ['#cbd5e1', '#94a3b8'],
      };
      const [roofL, roofR] = roofMap[type] || ['#8b522c', '#6b3d1e'];
      const pts = drawPrism3D(ctx, wx + 2, wy + 2, w - 4, h - 4, baseElev, wallH, '#e8dcc4', '#f0e7d5', '#cfc0a5', '#1e1b24');
      const corners = [pts.p0, pts.p1, pts.p2, pts.p3];
      const apex = project(wx + w / 2, wy + h / 2, baseElev);
      const ax = apex.x;
      const ay = apex.y - (wallH + 13) * z;

      // Dessine les 4 pans du toit pyramidal dans l'ordre du fond vers l'avant
      const faces = [
        [corners[0], corners[1], roofR],
        [corners[1], corners[2], roofR],
        [corners[2], corners[3], roofL],
        [corners[3], corners[0], roofL],
      ].sort((a, b) => (a[0].y + a[1].y) - (b[0].y + b[1].y));

      for (const [a, b, col] of faces) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(a.x, a.y - pts.hS);
        ctx.lineTo(b.x, b.y - pts.hS);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1e1b24';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    if (hpRatio !== null && hpRatio < 0.99) {
      const c = project(wx + w / 2, wy + h / 2, baseElev);
      const bw = 36 * z;
      ctx.fillStyle = 'rgba(15, 17, 24, 0.88)';
      ctx.fillRect(c.x - bw / 2 - 1, c.y - (wallH + 22) * z, bw + 2, 5);
      ctx.fillStyle = hpRatio > 0.45 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(c.x - bw / 2, c.y - (wallH + 22) * z + 1, Math.max(1, Math.round(bw * hpRatio)), 3);
    }
  }

  // Patterns de textures de sol verrouillés au monde 3D (zéro glissement au mouvement de caméra !)
  let _grassPattern = null;
  let _cobblePattern = null;
  let _ruinsPattern = null;
  let _evilPattern = null;
  let _waterPattern = null;
  let _cliffPattern = null;
  function getWorldPatterns(ctx) {
    const W = window.Sprites && window.Sprites.world;
    if (!W) return { grass: null, cobble: null, ruins: null, evil: null, water: null, cliff: null };
    if (!_grassPattern && W.grass_tex && W.grass_tex.ready) {
      _grassPattern = ctx.createPattern(W.grass_tex.img, 'repeat');
    }
    if (!_cobblePattern && W.cobble_tex && W.cobble_tex.ready) {
      _cobblePattern = ctx.createPattern(W.cobble_tex.img, 'repeat');
    }
    if (!_ruinsPattern && W.ruins_tex && W.ruins_tex.ready) {
      _ruinsPattern = ctx.createPattern(W.ruins_tex.img, 'repeat');
    }
    if (!_evilPattern && W.evil_tex && W.evil_tex.ready) {
      _evilPattern = ctx.createPattern(W.evil_tex.img, 'repeat');
    }
    if (!_waterPattern && W.water_tex && W.water_tex.ready) {
      _waterPattern = ctx.createPattern(W.water_tex.img, 'repeat');
    }
    if (!_cliffPattern && W.cliff_tex && W.cliff_tex.ready) {
      _cliffPattern = ctx.createPattern(W.cliff_tex.img, 'repeat');
    }

    // Aligne la matrice de chaque pattern sur la projection exacte de la caméra 3D !
    if (typeof DOMMatrix !== 'undefined') {
      const z = camera.zoom;
      const p = camera.pitch;
      const s = 0.5; // 64px texture -> 32px monde (2x2 tuiles nettes)
      const a = _cosY * z * s;
      const b = _sinY * p * z * s;
      const c = -_sinY * z * s;
      const d = _cosY * p * z * s;
      const e = _halfW - (camera.x * _cosY - camera.y * _sinY) * z;
      const f = _halfH - (camera.x * _sinY + camera.y * _cosY) * p * z;
      const groundMat = new DOMMatrix([a, b, c, d, e, f]);
      if (_grassPattern && _grassPattern.setTransform) _grassPattern.setTransform(groundMat);
      if (_cobblePattern && _cobblePattern.setTransform) _cobblePattern.setTransform(groundMat);
      if (_ruinsPattern && _ruinsPattern.setTransform) _ruinsPattern.setTransform(groundMat);
      if (_evilPattern && _evilPattern.setTransform) _evilPattern.setTransform(groundMat);
      if (_waterPattern && _waterPattern.setTransform) {
        const wMat = new DOMMatrix([a * 1.5, b * 1.5, c * 1.5, d * 1.5, e, f]);
        _waterPattern.setTransform(wMat);
      }

      const cliffMat = new DOMMatrix([z * 0.45, 0, 0, z * 0.55, e, f]);
      if (_cliffPattern && _cliffPattern.setTransform) _cliffPattern.setTransform(cliffMat);
    }

    return { grass: _grassPattern, cobble: _cobblePattern, ruins: _ruinsPattern, evil: _evilPattern, water: _waterPattern, cliff: _cliffPattern };
  }

  function drawTree3D(ctx, wx, wy, baseElev, isSnow = false) {
    const z = camera.zoom;
    const p = project(wx + 8, wy + 8, baseElev);
    const W = window.Sprites && window.Sprites.world;
    if (!isSnow && W && W.tree && W.tree.ready) {
      ctx.fillStyle = 'rgba(15, 20, 25, 0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 1, 9 * z, 4.2 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      const tw = 22 * z;
      const th = 39 * z;
      ctx.drawImage(W.tree.img, Math.round(p.x - tw * 0.5), Math.round(p.y - th + 3 * z), Math.round(tw), Math.round(th));
      return;
    }
    ctx.fillStyle = 'rgba(15, 20, 25, 0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 1, 7 * z, 3.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(p.x - 1.5 * z, p.y - 6 * z, 3 * z, 7 * z);
    ctx.fillStyle = isSnow ? '#2c5364' : '#2d5e24';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 22 * z);
    ctx.lineTo(p.x - 8 * z, p.y - 4 * z);
    ctx.lineTo(p.x + 8 * z, p.y - 4 * z);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = isSnow ? '#4b7b8c' : '#478c36';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 22 * z);
    ctx.lineTo(p.x - 8 * z, p.y - 4 * z);
    ctx.lineTo(p.x, p.y - 4 * z);
    ctx.closePath();
    ctx.fill();
    if (isSnow) {
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 22 * z);
      ctx.lineTo(p.x - 5 * z, p.y - 12 * z);
      ctx.lineTo(p.x + 5 * z, p.y - 12 * z);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawRock3D(ctx, wx, wy, baseElev, variant) {
    const z = camera.zoom;
    const W = window.Sprites && window.Sprites.world;
    const rockImg = W && (variant % 2 === 0 ? W.rock_a : W.rock_b);
    if (rockImg && rockImg.ready) {
      const p = project(wx + 8, wy + 8, baseElev);
      const rw = (variant % 2 === 0 ? 18 : 14) * z;
      const rh = (variant % 2 === 0 ? 12 : 10) * z;
      ctx.drawImage(rockImg.img, Math.round(p.x - rw * 0.5), Math.round(p.y - rh * 0.72), Math.round(rw), Math.round(rh));
      return;
    }
    drawPrism3D(ctx, wx + 3, wy + 3, 10, 10, baseElev, 7, '#94a3b8', '#64748b', '#475569', '#1e1b24');
  }

  function getMinimapRect(canvas) {
    const M = window.GameMap;
    const scale = 2.4; // 92*2.4 = 220, 56*2.4 = 134
    return { x: 12, y: canvas.height - Math.round(M.HEIGHT * scale) - 12, w: Math.round(M.WIDTH * scale), h: Math.round(M.HEIGHT * scale), scale };
  }

  function minimapClickToWorld(canvas, sx, sy) {
    const mm = getMinimapRect(canvas);
    if (sx < mm.x || sy < mm.y || sx > mm.x + mm.w || sy > mm.y + mm.h) return null;
    return {
      x: ((sx - mm.x) / mm.scale) * window.GameMap.TILE,
      y: ((sy - mm.y) / mm.scale) * window.GameMap.TILE,
    };
  }

  function bakeStaticMap() {
    // Terrain rendu dynamiquement par tuiles visibles pour supporter la rotation 360° temps réel !
  }

  function clampCamera() {
    const M = window.GameMap;
    camera.x = Math.max(40, Math.min(M.WIDTH * M.TILE - 40, camera.x));
    camera.y = Math.max(40, Math.min(M.HEIGHT * M.TILE - 40, camera.y));
    camera.pitch = Math.max(camera.minPitch, Math.min(camera.maxPitch, camera.pitch));
  }

  function render(canvas, ctx, dragBox, cursorTool) {
    const state = window.GameEngine.state;
    const M = window.GameMap;
    const T = M.TILE;

    clampCamera();
    syncTrig(canvas);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0f121a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1. Calcul de la zone de tuiles visibles autour de la caméra (culling rapide)
    const c1 = screenToWorld(canvas, 0, 0);
    const c2 = screenToWorld(canvas, canvas.width, 0);
    const c3 = screenToWorld(canvas, canvas.width, canvas.height);
    const c4 = screenToWorld(canvas, 0, canvas.height);
    const minTx = Math.max(0, Math.floor(Math.min(c1.x, c2.x, c3.x, c4.x) / T) - 3);
    const maxTx = Math.min(M.WIDTH - 1, Math.ceil(Math.max(c1.x, c2.x, c3.x, c4.x) / T) + 3);
    const minTy = Math.max(0, Math.floor(Math.min(c1.y, c2.y, c3.y, c4.y) / T) - 3);
    const maxTy = Math.min(M.HEIGHT - 1, Math.ceil(Math.max(c1.y, c2.y, c3.y, c4.y) / T) + 3);

    // Ordre exact d'itération fond -> avant selon l'angle de rotation yaw !
    const xStart = _sinY >= 0 ? minTx : maxTx;
    const xEnd = _sinY >= 0 ? maxTx + 1 : minTx - 1;
    const xStep = _sinY >= 0 ? 1 : -1;
    const yStart = _cosY >= 0 ? minTy : maxTy;
    const yEnd = _cosY >= 0 ? maxTy + 1 : minTy - 1;
    const yStep = _cosY >= 0 ? 1 : -1;

    const ambiance = state.ambiance || 'clear';
    const isSnow = ambiance === 'snow';
    const patterns = getWorldPatterns(ctx);
    const W = window.Sprites && window.Sprites.world;
    const grassBatch = [];
    const flowerBatch = [];
    const bushBatch = [];

    // 2. Rendu du terrain 3D isométrique + Brouillard de guerre intégré
    for (let y = yStart; y !== yEnd; y += yStep) {
      for (let x = xStart; x !== xEnd; x += xStep) {
        const f = M.fog[y][x];
        const g = M.grid[y][x];
        const elev = M.elevation[y][x];
        const wx = x * T;
        const wy = y * T;

        if (f === 0) {
          drawPrism3D(ctx, wx, wy, T, T, 0, 0, '#0d1017', '#0d1017', '#0d1017', null);
          continue;
        }

        if (g === 'water') {
          drawPrism3D(ctx, wx, wy, T, T, 0, 0, isSnow ? '#3e77ad' : (patterns.water || '#4d8dc7'), '#3b73a8', '#2d5c8a', 'rgba(255,255,255,0.06)');
        } else if (g.startsWith('bridge')) {
          drawPrism3D(ctx, wx, wy, T, T, 0, 4, isSnow ? '#b89f86' : '#a66e3e', '#7c4f28', '#5e3a1c', '#3d2511');
        } else if (g === 'ramp') {
          drawPrism3D(ctx, wx, wy, T, T, elev * 0.5, elev * 6 + 3, isSnow ? '#cbd5e1' : '#c8b282', '#9c865b', '#756341', '#54462c');
        } else {
          let topCol = isSnow ? '#dce7f3' : (patterns.grass || '#5ea642');
          if (g === 'grass') {
            const r = M.seededRandom(x, y);
            if (isSnow) {
              topCol = elev === 2 ? '#f8fbff' : elev === 1 ? '#e8f1fa' : r > 0.7 ? '#e2ecf6' : r < 0.25 ? '#cedbe9' : '#dce7f3';
            } else {
              topCol = patterns.grass || (elev === 2 ? '#8ed46a' : elev === 1 ? '#75bf52' : r > 0.7 ? '#68b248' : r < 0.25 ? '#529638' : '#5ea642');
            }
          } else if (g === 'cobble') {
            topCol = isSnow ? ((x + y) % 2 === 0 ? '#b6c2cf' : '#a4b1bf') : (patterns.ruins || ((x + y) % 2 === 0 ? '#939ba6' : '#838b96'));
          } else if (g === 'dirt') {
            topCol = isSnow ? '#cbd5e1' : (patterns.cobble || '#cdb680');
          } else if (g === 'evil') {
            topCol = isSnow ? ((x + y) % 2 === 0 ? '#787e85' : '#686e75') : (patterns.evil || ((x + y) % 2 === 0 ? '#5c554f' : '#524b46'));
          }
          const hPx = elev * ELEV_PX;
          const sideA = elev > 0 ? (isSnow ? '#94a3b8' : 'cliff') : (isSnow ? '#b8c8d8' : '#4a7a34');
          const sideB = elev > 0 ? (isSnow ? '#64748b' : 'cliff') : (isSnow ? '#9cb0c4' : '#355924');
          drawPrism3D(ctx, wx, wy, T, T, 0, hPx, topCol, sideA, sideB, elev > 0 ? 'rgba(65,42,24,0.28)' : 'rgba(0,0,0,0.05)');

          // Collecte des hautes herbes, fleurs & buissons Grass Land (dessinés en lot pour des FPS fluides !)
          if (!isSnow && g === 'grass' && f === 2) {
            const rnd = M.seededRandom(x + 31, y + 17);
            if (rnd > 0.945 && (!M.isTreeGrid || !M.isTreeGrid[y][x])) {
              const p = project(wx + 8, wy + 8, elev);
              bushBatch.push(p.x, p.y, rnd > 0.972 ? 1 : 0);
            } else if (rnd > 0.62) {
              const p = project(wx + 8, wy + 8, elev);
              const sway = Math.sin(state.time * 2.4 + x * 0.7 + y * 0.5) * 1.4 * camera.zoom;
              grassBatch.push(p.x, p.y, sway);
              if (rnd > 0.82) {
                const fCol = rnd > 0.93 ? '#c084fc' : rnd > 0.88 ? '#fef08a' : '#f8fafc';
                flowerBatch.push(p.x, p.y, sway, fCol);
              }
            }
          }
        }

        // Voile exploré (brouillard niveau 1)
        if (f === 1) {
          drawPrism3D(ctx, wx, wy, T, T, elev, 0, 'rgba(10, 14, 22, 0.5)', '', '', null);
        }
      }
    }

    // Rendu groupé (1 seul stroke) de toutes les hautes herbes + fleurs visibles
    if (grassBatch.length > 0) {
      const gz = camera.zoom;
      ctx.strokeStyle = '#3a7a26';
      ctx.lineWidth = Math.max(1, 1.1 * gz);
      ctx.beginPath();
      for (let i = 0; i < grassBatch.length; i += 3) {
        const px = grassBatch[i];
        const py = grassBatch[i + 1];
        const sway = grassBatch[i + 2];
        ctx.moveTo(px - 3 * gz, py + 1 * gz);
        ctx.lineTo(px - 4 * gz + sway, py - 5 * gz);
        ctx.moveTo(px, py + 1.5 * gz);
        ctx.lineTo(px + sway * 1.2, py - 6.5 * gz);
        ctx.moveTo(px + 3 * gz, py + 1 * gz);
        ctx.lineTo(px + 4 * gz + sway, py - 4.5 * gz);
      }
      ctx.stroke();

      const fs = Math.max(1.8, 2.1 * gz);
      for (let i = 0; i < flowerBatch.length; i += 4) {
        ctx.fillStyle = flowerBatch[i + 3];
        const px = flowerBatch[i];
        const py = flowerBatch[i + 1];
        const sway = flowerBatch[i + 2];
        ctx.fillRect(px - 3 * gz + sway, py - 5.5 * gz, fs, fs);
        ctx.fillRect(px + 2.5 * gz + sway, py - 4.5 * gz, fs, fs);
      }
    }

    // Buissons fleuris & buissons verts du pack Grass Land
    if (bushBatch.length > 0 && W && W.bush_flower && W.bush_flower.ready && W.bush_green && W.bush_green.ready) {
      const bz = camera.zoom;
      for (let i = 0; i < bushBatch.length; i += 3) {
        const bx = bushBatch[i];
        const by = bushBatch[i + 1];
        const isFlower = bushBatch[i + 2] === 1;
        const img = isFlower ? W.bush_flower.img : W.bush_green.img;
        const bw = (isFlower ? 13 : 15) * bz;
        const bh = (isFlower ? 8.5 : 8.5) * bz;
        ctx.drawImage(img, Math.round(bx - bw * 0.5), Math.round(by - bh * 0.75), Math.round(bw), Math.round(bh));
      }
    }

    // 2b. Ponts en pierre voûtés (Grass Land) — projection affine 3D exacte sur les 4 coins (zéro décalage à 360° !)
    if (W && W.bridge_stone && W.bridge_stone.ready && M.bridges) {
      const bImg = W.bridge_stone.img;
      const bw = bImg.width;
      const bh = bImg.height;
      for (const br of M.bridges) {
        const midTx = Math.round((br.x1 + br.x2) * 0.5);
        const midTy = Math.round((br.y1 + br.y2) * 0.5);
        if (M.fog[midTy] && M.fog[midTy][midTx] === 0) continue;
        const pTL = project((br.x1 - 0.3) * T, (br.y1 - 0.15) * T, 0.25);
        const pTR = project((br.x2 + 1.3) * T, (br.y1 - 0.15) * T, 0.25);
        const pBL = project((br.x1 - 0.3) * T, (br.y2 + 1.15) * T, 0.25);
        ctx.save();
        ctx.transform(
          (pTR.x - pTL.x) / bw, (pTR.y - pTL.y) / bw,
          (pBL.x - pTL.x) / bh, (pBL.y - pTL.y) / bh,
          pTL.x, pTL.y
        );
        ctx.drawImage(bImg, 0, 0, bw, bh);
        ctx.restore();
      }
    }

    // 3. Zones de feu au sol (avec flammes pixel art animées !)
    for (const f of state.fireZones) {
      const fElev = M.getElevationWorld(f.x, f.y);
      drawGroundCircle(ctx, f.x, f.y, f.radius, fElev, 'rgba(255, 110, 20, 0.28)', '#fb923c', 1.2);
      if (W && W.fire_vfx && W.fire_vfx.ready) {
        const fp = project(f.x, f.y, fElev);
        const frame = Math.floor(state.time * 10 + f.x) % 4;
        const fs = Math.round(22 * camera.zoom);
        ctx.drawImage(W.fire_vfx.img, (14 + frame) * 16, 2 * 16, 16, 16, Math.round(fp.x - fs * 0.5), Math.round(fp.y - fs * 0.75), fs, fs);
      }
    }

    // 4. 6 Points Stratégiques à capturer
    for (const cp of state.capturePoints || []) {
      if (M.fog[cp.ty][cp.tx] === 0) continue;
      const elev = M.getElevationTile(cp.tx, cp.ty);
      const col = cp.owner === 'ally' ? '#3b82f6' : cp.owner === 'enemy' ? '#ef4444' : '#e2e8f0';
      drawGroundCircle(ctx, cp.x, cp.y, cp.radius, elev, col + '26', col, 1.8);
      const p = project(cp.x, cp.y, elev);
      const z = camera.zoom;
      ctx.fillStyle = '#1e1b24';
      ctx.fillRect(p.x - 1, p.y - 20 * z, 2, 20 * z);
      ctx.fillStyle = col;
      ctx.fillRect(p.x + 1, p.y - 20 * z, 10 * z, 6 * z);
      ctx.fillStyle = 'rgba(18, 15, 12, 0.88)';
      ctx.fillRect(p.x - 42, p.y - 20 * z - 15, 84, 13);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 10px MedievalSharp, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${cp.icon} ${cp.name}`, p.x, p.y - 20 * z - 5);
    }

    // 5. Télégraphes rouges du Boss
    for (const tg of state.telegraphs || []) {
      const elev = M.getElevationWorld(tg.x, tg.y);
      const fillRatio = 1 - Math.max(0, tg.timer) / tg.maxTimer;
      drawGroundCircle(ctx, tg.x, tg.y, tg.radius, elev, 'rgba(239, 68, 68, 0.22)', '#ef4444', 2);
      drawGroundCircle(ctx, tg.x, tg.y, tg.radius * fillRatio, elev, 'rgba(239, 68, 68, 0.45)', null);
    }

    // 6. CERCLE DE PORTÉE D'ATTAQUE CLAIR + Chemins d'ordre pour les unités sélectionnées !
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally' || !reg.selected) continue;
      const elev = M.getElevationWorld(reg.x, reg.y);

      // Cercle de portée d'attaque bien visible autour de l'unité sélectionnée
      const effRange = window.GameEngine.getRegimentEffectiveRange(reg);
      if (effRange > 0) {
        drawGroundCircle(
          ctx,
          reg.x,
          reg.y,
          effRange,
          elev,
          'rgba(56, 189, 248, 0.12)',
          'rgba(125, 211, 252, 0.88)',
          2.0,
          [6, 4]
        );
      }

      // Cercle d'aura de soin (toujours visible si sélectionné, ou quand le Prêtre est posé statique !)
      if ((reg.def.isLogistics || reg.def.isStaticHealer) && reg.def.healAuraRadius) {
        const pMods = window.GameEngine.getUnitPassiveMods(reg.typeId);
        const rad = reg.def.healAuraRadius * (pMods.splashMult || 1);
        drawGroundCircle(ctx, reg.x, reg.y, rad, elev, 'rgba(74, 222, 128, 0.14)', '#4ade80', 1.8, [5, 4]);
      }

      // Halo doré de sélection
      drawGroundCircle(ctx, reg.x, reg.y, reg.def.count === 1 ? 13 : 24, elev, null, '#f2c14e', 2.0);

      // Chemin d'ordre + marqueurs numérotés des waypoints en file (Shift + Clic)
      if (reg.path.length > 0) {
        const rp = project(reg.x, reg.y, elev);
        ctx.strokeStyle =
          reg.stance === 'retreat' ? 'rgba(74,222,128,0.9)' :
          reg.stance === 'defend' ? 'rgba(96,165,250,0.9)' : 'rgba(248,113,113,0.9)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(rp.x, rp.y);
        for (const wp of reg.path) {
          const wP = project(wp.x, wp.y, M.getElevationWorld(wp.x, wp.y));
          ctx.lineTo(wP.x, wP.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const wps = reg.queuedWaypoints && reg.queuedWaypoints.length > 0
          ? reg.queuedWaypoints
          : [reg.path[reg.path.length - 1]];
        wps.forEach((wp, idx) => {
          const p = project(wp.x, wp.y, M.getElevationWorld(wp.x, wp.y));
          ctx.fillStyle = '#180f08';
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, wps.length > 1 ? 8 : 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (wps.length > 1) {
            ctx.fillStyle = '#ffe699';
            ctx.font = 'bold 9px MedievalSharp, Georgia, serif';
            ctx.textAlign = 'center';
            ctx.fillText(String(idx + 1), p.x, p.y + 3);
          }
        });
      }
    }

    // 6b. Aura verte douce permanente autour des Prêtres Guérisseurs posés statiques (même non sélectionnés)
    for (const reg of state.regiments) {
      if (!reg.alive || !reg.def.isStaticHealer || !reg.healerActive || reg.selected) continue;
      const elev = M.getElevationWorld(reg.x, reg.y);
      const pMods = window.GameEngine.getUnitPassiveMods(reg.typeId);
      const rad = reg.def.healAuraRadius * (pMods.splashMult || 1);
      drawGroundCircle(ctx, reg.x, reg.y, rad, elev, 'rgba(74, 222, 128, 0.09)', 'rgba(74, 222, 128, 0.55)', 1.3, [4, 4]);
    }

    // 7. Profondeur 3D unifiée (Arbres + Murs + Bâtiments 3D + Portail + Soldats triés par ry exact !)
    const renderQueue = [];
    for (const pr of M.props) {
      if (pr.tx < minTx || pr.tx > maxTx || pr.ty < minTy || pr.ty > maxTy) continue;
      if (M.fog[pr.ty][pr.tx] === 0) continue;
      const p = project(pr.tx * T + 8, pr.ty * T + 8, 0);
      renderQueue.push({ depth: p.depth, kind: pr.type, pr });
    }
    for (const b of M.buildings) {
      if (M.fog[b.ty] && M.fog[b.ty][b.tx] === 0) continue;
      const p = project((b.tx + b.w * 0.5) * T, (b.ty + b.h * 0.5) * T, 0);
      renderQueue.push({ depth: p.depth, kind: 'building', b });
    }
    if (window.GameEngine.FRONT_PORTAL) {
      const fp = window.GameEngine.FRONT_PORTAL;
      renderQueue.push({ depth: project(fp.x, fp.y, 0).depth, kind: 'portal', fp });
    }
    for (const reg of state.regiments) {
      if (!reg.alive || reg.garrisonId) continue;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        if (reg.team === 'enemy' && !M.isVisibleWorld(s.x, s.y)) continue;
        renderQueue.push({ depth: project(s.x, s.y, 0).depth, kind: 'soldier', s, reg });
      }
    }
    renderQueue.sort((a, b) => a.depth - b.depth);

    const z = camera.zoom;
    for (const item of renderQueue) {
      if (item.kind === 'tree') {
        drawTree3D(ctx, item.pr.tx * T, item.pr.ty * T, M.elevation[item.pr.ty][item.pr.tx], isSnow);
      } else if (item.kind === 'wall') {
        drawRock3D(ctx, item.pr.tx * T, item.pr.ty * T, M.elevation[item.pr.ty][item.pr.tx], (item.pr.tx * 3 + item.pr.ty) % 2);
      } else if (item.kind === 'rock') {
        drawRock3D(ctx, item.pr.tx * T, item.pr.ty * T, M.elevation[item.pr.ty][item.pr.tx], item.pr.tx + item.pr.ty);
      } else if (item.kind === 'building') {
        const b = item.b;
        drawBuilding3D(ctx, b.type, b.tx * T, b.ty * T, b.w * T, b.h * T, M.elevation[b.ty][b.tx], b.destroyed, b.hp / b.maxHp, state.time);
      } else if (item.kind === 'portal') {
        const fp = item.fp;
        drawBuilding3D(ctx, 'portal', fp.x - 16, fp.y - 16, 32, 32, 0, false, null, state.time);
      } else if (item.kind === 'soldier') {
        const { s, reg } = item;
        const sprite = window.Sprites.cache.units[reg.def.sprite];
        if (!sprite) continue;
        const elev = M.getElevationWorld(s.x, s.y);
        const p = project(s.x, s.y, elev);
        const bob = Math.sin(s.walkPhase) * 1.1 * z;
        const sc = (reg.def.isBoss ? 1.15 : reg.def.isHero ? 1.25 : 1.18) * z;
        const dw = Math.round(sprite.width * sc);
        const dh = Math.round(sprite.height * sc);

        ctx.fillStyle = P.shadow;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 1, dw * 0.36, dw * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();

        if (reg.def.isFused || reg.rallyBuffTimer > 0 || reg.def.isBoss) {
          ctx.strokeStyle =
            reg.def.isBoss ? 'rgba(239,68,68,0.85)' :
            reg.rallyBuffTimer > 0 ? 'rgba(250,204,21,0.85)' :
            reg.typeId === 'runic_knight' || reg.typeId === 'steel_phalanx' ? 'rgba(103,232,249,0.75)' :
            'rgba(255,140,40,0.75)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, dw * 0.44, dw * 0.22, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.save();
        if (reg.isStealthed) ctx.globalAlpha = 0.55;
        ctx.translate(Math.round(p.x), Math.round(p.y - dh * 0.42 + bob));
        if (s.facing < 0) ctx.scale(-1, 1);
        const isAttacking = (s.windup > 0) || (s.cooldown > Math.max(0.15, reg.def.cooldown - 0.35));
        const isMoving = reg.path && reg.path.length > 0;
        const animState = isAttacking ? 'attack' : isMoving ? 'walk' : 'idle';
        const animTime = state.time + (s.walkPhase || 0) * 0.12;
        const drewSheet = window.Sprites.drawAnimatedUnit
          ? window.Sprites.drawAnimatedUnit(ctx, reg.def.sprite, animState, animTime, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh)
          : false;
        if (!drewSheet) {
          ctx.drawImage(sprite, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
        }
        if (reg.team === 'ally' && window.Sprites.drawUpgradeOverlays) {
          window.Sprites.drawUpgradeOverlays(ctx, reg.typeId, state.unlockedPassives, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
        }
        if (s.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fillRect(-Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
        }
        ctx.restore();

        // Jauge de visée / lancement (~1s) au-dessus des tireurs en train d'armer leur tir
        if (s.windup > 0 && reg.def.windup > 0) {
          const wRatio = Math.min(1, s.windup / reg.def.windup);
          ctx.fillStyle = 'rgba(15, 17, 24, 0.8)';
          ctx.fillRect(p.x - 8, p.y - dh - 4, 16, 3);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(p.x - 8, p.y - dh - 4, Math.max(1, Math.round(16 * wRatio)), 3);
        }
      }
    }

    // 8. Drapeau Ralliement, Projectiles, Effets, Soutiens & Pings
    if (state.rallyPoint) {
      const rp = project(state.rallyPoint.x, state.rallyPoint.y, M.getElevationWorld(state.rallyPoint.x, state.rallyPoint.y));
      ctx.fillStyle = '#1e1b24';
      ctx.fillRect(rp.x - 1, rp.y - 16 * z, 2, 16 * z);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(rp.x + 1, rp.y - 16 * z, 10 * z, 6 * z);
    }

    for (const p of state.projectiles) {
      if (!M.isVisibleWorld(p.x, p.y)) continue;
      const ip = project(p.x, p.y, M.getElevationWorld(p.x, p.y));
      const arcLift = Math.sin((p.progress || 0.5) * Math.PI) * (p.type === 'boulder' ? 28 : 16) * z;
      const px = ip.x;
      const py = ip.y - arcLift - 6 * z;
      if (p.type === 'boulder') {
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(px, py, 4.5 * z, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'fireball') {
        if (W && W.fire_vfx && W.fire_vfx.ready) {
          const ff = Math.floor(state.time * 14) % 4;
          const fs = Math.round(16 * z);
          ctx.drawImage(W.fire_vfx.img, (14 + ff) * 16, 0, 16, 16, Math.round(px - fs * 0.5), Math.round(py - fs * 0.5), fs, fs);
        } else {
          ctx.fillStyle = '#ff6b1a';
          ctx.beginPath();
          ctx.arc(px, py, 4 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        const arrowSh = window.Sprites.sheets && window.Sprites.sheets.arrow;
        if (arrowSh && arrowSh.ready) {
          const ang = Math.atan2((p.ty || p.y) - p.y, (p.tx || p.x) - p.x);
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          const aw = 14 * z;
          ctx.drawImage(arrowSh.img, -aw / 2, -aw / 2, aw, aw);
          ctx.restore();
        } else {
          ctx.fillStyle = p.type === 'fire_arrow' ? '#ff9f1c' : '#f8fafc';
          ctx.fillRect(px - 2, py - 1, 5, 2);
        }
      }
    }

    for (const e of state.effects) {
      const ratio = e.timer / e.maxTimer;
      if (e.type === 'heal_plus') {
        const ip = project(e.x, e.y, M.getElevationWorld(e.x, e.y));
        const lift = (1 - ratio) * 18;
        ctx.globalAlpha = ratio;
        if (W && W.green_vfx && W.green_vfx.ready) {
          const gf = Math.floor((1 - ratio) * 4) % 4;
          const gs = Math.round(14 * z);
          ctx.drawImage(W.green_vfx.img, (14 + gf) * 16, 0, 16, 16, Math.round(ip.x - gs * 0.5), Math.round(ip.y - 14 - lift - gs * 0.5), gs, gs);
        } else {
          ctx.fillStyle = '#4ade80';
          ctx.font = 'bold 12px MedievalSharp, Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText('+', ip.x, ip.y - 12 - lift);
        }
        ctx.globalAlpha = 1;
      } else if (e.type === 'splash' || e.type === 'fusion_burst' || e.type === 'rally_wave' || e.type === 'move_marker') {
        const rad = (e.radius || 16) * (1.15 - ratio * 0.45);
        ctx.globalAlpha = ratio;
        drawGroundCircle(ctx, e.x, e.y, rad, M.getElevationWorld(e.x, e.y), null, e.color || '#67e8f9', 2);
        if ((e.type === 'splash' || e.type === 'fusion_burst') && W) {
          const vImg = e.type === 'fusion_burst' ? W.purple_vfx : W.fire_vfx;
          if (vImg && vImg.ready) {
            const ip = project(e.x, e.y, M.getElevationWorld(e.x, e.y));
            const vf = Math.min(5, Math.floor((1 - ratio) * 6));
            const vs = Math.round(Math.max(18, (e.radius || 18) * 1.4) * z);
            ctx.drawImage(vImg.img, (30 + vf) * 16, 16, 16, 16, Math.round(ip.x - vs * 0.5), Math.round(ip.y - vs * 0.55), vs, vs);
          }
        }
        ctx.globalAlpha = 1;
      }
    }

    for (const st of state.activeStrikes) {
      if (st.type === 'dragon_breath') {
        const ip = project(st.x, st.y, 0);
        const dSprite = window.Sprites.cache.units.dragon;
        if (dSprite) {
          ctx.save();
          ctx.translate(Math.round(ip.x), Math.round(ip.y - 42 * z + Math.sin(state.time * 14) * 4));
          ctx.scale(z, z);
          ctx.rotate(Math.PI / 3);
          ctx.drawImage(dSprite, -Math.round(dSprite.width / 2), -Math.round(dSprite.height / 2));
          ctx.restore();
        }
      } else if (st.type === 'arrow_volley') {
        drawGroundCircle(ctx, st.x, st.y, st.radius, 0, 'rgba(248,250,252,0.1)', 'rgba(248,250,252,0.6)', 1.5, [4, 4]);
      }
    }

    for (const ping of state.pings) {
      const pulse = ((state.time * 2.2) % 1) * 26 + 6;
      drawGroundCircle(ctx, ping.x, ping.y, pulse, M.getElevationWorld(ping.x, ping.y), null, ping.color, 2);
      const ip = project(ping.x, ping.y, M.getElevationWorld(ping.x, ping.y));
      ctx.fillStyle = 'rgba(18, 15, 12, 0.9)';
      ctx.fillRect(ip.x - 42, ip.y - 26, 84, 13);
      ctx.fillStyle = ping.color;
      ctx.font = 'bold 10px MedievalSharp, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(ping.label, ip.x, ip.y - 16);
    }

    // 9. Barres de vie, Moral, Posture & Garnison
    for (const reg of state.regiments) {
      if (!reg.alive) continue;
      if (reg.team === 'enemy' && !M.isVisibleWorld(reg.x, reg.y)) continue;
      const elev = M.getElevationWorld(reg.x, reg.y);
      const rp = project(reg.x, reg.y, elev);
      const stats = window.GameEngine.getRegimentStats(reg);
      const hpRatio = stats.totalHp / stats.maxHp;
      const barW = reg.def.isBoss ? 54 : reg.def.count === 1 ? 28 : 40;
      const bx = Math.round(rp.x - barW / 2);
      const by = Math.round(rp.y - (reg.garrisonId ? 40 : reg.def.isBoss ? 48 : 28) * z);

      const dragonBar = reg.def.isBoss && window.Sprites.sheets && window.Sprites.sheets.dragon_hp_bar;
      if (dragonBar && dragonBar.ready) {
        // Barre de vie Dragon médiévale (8 niveaux de PV) pour les Boss !
        const frameIdx = Math.min(7, Math.max(0, Math.round((1 - hpRatio) * 7)));
        const dwBar = 92;
        const dhBar = 26;
        ctx.drawImage(dragonBar.img, frameIdx * 112, 0, 112, 32, Math.round(rp.x - dwBar / 2), by - 14, dwBar, dhBar);
      } else {
        ctx.fillStyle = 'rgba(18, 14, 10, 0.9)';
        ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
        ctx.fillStyle = reg.team === 'ally' ? (reg.def.isFused ? '#a78bfa' : '#4ade80') : '#f87171';
        ctx.fillRect(bx, by, Math.max(1, Math.round(barW * hpRatio)), 4);
      }

      // Barre claire d'avancement de visée / lancement d'attaque au-dessus du régiment (unités à distance)
      if (reg.def.windup > 0) {
        let maxW = 0;
        for (const s of reg.soldiers) {
          if (s.alive && s.windup > maxW) maxW = s.windup;
        }
        if (maxW > 0.02) {
          const wRatio = Math.min(1, maxW / reg.def.windup);
          const wy = by - 7;
          ctx.fillStyle = 'rgba(16, 11, 7, 0.92)';
          ctx.fillRect(bx - 1, wy - 1, barW + 2, 5);
          ctx.fillStyle = reg.team === 'ally' ? '#facc15' : '#fb923c';
          ctx.fillRect(bx, wy, Math.max(2, Math.round(barW * wRatio)), 3);
        }
      }

      if ((reg.morale ?? 100) < 95) {
        ctx.fillStyle = reg.routed ? '#f97316' : '#38bdf8';
        ctx.fillRect(bx, by + 5, Math.max(1, Math.round(barW * ((reg.morale ?? 100) / 100))), 2);
      }

      if (reg.garrisonId || reg.routed || (reg.isStealthed && reg.team === 'ally') || (reg.cohesionBonus && reg.team === 'ally')) {
        ctx.fillStyle = reg.garrisonId ? '#fde68a' : reg.routed ? '#fb923c' : reg.isStealthed ? '#86efac' : '#facc15';
        ctx.font = 'bold 10px MedievalSharp, Georgia, serif';
        ctx.textAlign = 'center';
        const tag = reg.garrisonId
          ? '🏠 GARNISON'
          : reg.routed
            ? '⚠️ DÉROUTE'
            : reg.isStealthed
              ? '🌿 FURTIF'
              : '🛡️ REMPART';
        ctx.fillText(tag, rp.x, by - 4);
      }

      if (reg.team === 'ally') {
        const badgeColor = reg.stance === 'attack' ? '#b91c1c' : reg.stance === 'defend' ? '#1d4ed8' : '#15803d';
        ctx.fillStyle = badgeColor;
        ctx.fillRect(bx - 11, by - 2, 10, 10);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(reg.stance === 'attack' ? 'A' : reg.stance === 'defend' ? 'D' : 'R', bx - 6, by + 6);
        if (elev > 0) {
          ctx.fillStyle = '#facc15';
          ctx.fillText(elev === 2 ? '▲▲' : '▲', bx + barW + 9, by + 6);
        }
      }
    }

    // 10. Prévisualisation de ciblage (Soutien, Ralliement, Ping)
    if (cursorTool && cursorTool.world) {
      const { mode, world, radius } = cursorTool;
      const col =
        mode === 'dragon_breath' ? '#ff6b1a' :
        mode === 'arrow_volley' ? '#e2e8f0' :
        mode === 'rally_horn' ? '#facc15' :
        mode === 'rally' ? '#f2c14e' : '#60a5fa';
      drawGroundCircle(ctx, world.x, world.y, radius || 16, M.getElevationWorld(world.x, world.y), col + '28', col, 2);
    }

    // 11. Ambiance aléatoire par manche : Normal, Neige ou Nuit (purement visuel, zéro malus de vision ; pluie supprimée)
    if (ambiance === 'night') {
      ctx.fillStyle = 'rgba(10, 16, 44, 0.34)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Halo chaud subtil autour des troupes alliées pour une ambiance nocturne médiévale
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const reg of state.regiments) {
        if (!reg.alive || reg.team !== 'ally') continue;
        const rp = project(reg.x, reg.y, M.getElevationWorld(reg.x, reg.y));
        ctx.fillStyle = 'rgba(255, 190, 95, 0.08)';
        ctx.beginPath();
        ctx.arc(rp.x, rp.y - 6 * z, 28 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (ambiance === 'snow') {
      ctx.fillStyle = 'rgba(235, 246, 255, 0.72)';
      const tY = state.time * 58;
      const tX = state.time * 18;
      ctx.beginPath();
      for (let i = 0; i < 65; i++) {
        const sx = ((i * 113 + tX + Math.sin(state.time * 1.4 + i) * 16) % (canvas.width + 20) + (canvas.width + 20)) % (canvas.width + 20) - 10;
        const sy = ((i * 79 + tY * (0.75 + (i % 3) * 0.2)) % (canvas.height + 20)) - 10;
        const r = (i % 3 === 0 ? 2.4 : 1.6);
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 12. Minimap & Cadre de sélection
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

  // Cache offscreen pour la minimap (évite 5152 fillRect par image -> énorme gain de FPS !)
  let minimapCacheCanvas = null;
  let minimapCacheCtx = null;
  let minimapLastBake = -1;
  let minimapLastAmbiance = '';

  function renderMinimap(canvas, ctx) {
    const M = window.GameMap;
    const state = window.GameEngine.state;
    const mm = getMinimapRect(canvas);
    const ambiance = state.ambiance || 'clear';
    const isSnow = ambiance === 'snow';

    if (!minimapCacheCanvas || minimapCacheCanvas.width !== mm.w || minimapCacheCanvas.height !== mm.h) {
      minimapCacheCanvas = document.createElement('canvas');
      minimapCacheCanvas.width = mm.w;
      minimapCacheCanvas.height = mm.h;
      minimapCacheCtx = minimapCacheCanvas.getContext('2d');
      minimapLastBake = -1;
    }

    // Rafraîchit le fond + brouillard de la minimap 4 fois par seconde (au lieu de 60 fois !)
    if (minimapLastBake < 0 || Math.abs(state.time - minimapLastBake) >= 0.25 || minimapLastAmbiance !== ambiance) {
      minimapLastBake = state.time;
      minimapLastAmbiance = ambiance;
      const mctx = minimapCacheCtx;
      mctx.fillStyle = '#0d1017';
      mctx.fillRect(0, 0, mm.w, mm.h);
      const cell = Math.ceil(mm.scale);
      for (let y = 0; y < M.HEIGHT; y++) {
        for (let x = 0; x < M.WIDTH; x++) {
          const f = M.fog[y][x];
          if (f === 0) continue;
          const g = M.grid[y][x];
          const e = M.elevation[y][x];
          let col = isSnow ? '#d5e2ef' : '#4a8b32';
          if (g === 'water') col = isSnow ? '#3b73a8' : '#4a88c4';
          else if (g.startsWith('bridge')) col = '#b37a45';
          else if (g === 'cobble') col = isSnow ? '#a8b5c4' : '#8c949e';
          else if (g === 'dirt' || g === 'ramp') col = isSnow ? '#cbd5e1' : '#bfa672';
          else if (g === 'evil') col = isSnow ? '#717882' : '#5a514c';
          else if (e === 1) col = isSnow ? '#e8f1fa' : '#7bc456';
          else if (e === 2) col = isSnow ? '#f8fbff' : '#a2d977';
          mctx.fillStyle = col;
          mctx.fillRect(x * mm.scale, y * mm.scale, cell, cell);
          if (f === 1) {
            mctx.fillStyle = 'rgba(10, 14, 22, 0.5)';
            mctx.fillRect(x * mm.scale, y * mm.scale, cell, cell);
          }
        }
      }
    }

    ctx.save();
    ctx.fillStyle = '#14110e';
    ctx.fillRect(mm.x - 4, mm.y - 4, mm.w + 8, mm.h + 8);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2;
    ctx.strokeRect(mm.x - 4, mm.y - 4, mm.w + 8, mm.h + 8);
    ctx.drawImage(minimapCacheCanvas, mm.x, mm.y);

    // Points stratégiques sur la minimap
    for (const cp of state.capturePoints || []) {
      if (M.fog[cp.ty][cp.tx] === 0) continue;
      ctx.fillStyle = cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#ef4444' : '#fde047';
      ctx.fillRect(mm.x + cp.tx * mm.scale - 2, mm.y + cp.ty * mm.scale - 2, 5, 5);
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
    ctx.strokeRect(cx - 18, cy - 11, 36, 22);
    ctx.restore();
  }

  // --- RENDU 3D ISOMÉTRIQUE DU DOMAINE (Backlane) ---
  function getBacklaneIsoTransform(canvas) {
    const B = window.Backlane;
    const spanX = (B.WIDTH + B.HEIGHT) * B.TILE * 0.9;
    const spanY = (B.WIDTH + B.HEIGHT) * B.TILE * 0.45 + 60;
    const scale = Math.max(0.85, Math.min((canvas.width - 36) / spanX, (canvas.height - 36) / spanY));
    const cx = (B.WIDTH * B.TILE) / 2;
    const cy = (B.HEIGHT * B.TILE) / 2;
    return { scale, cx, cy };
  }

  function screenToBacklaneTile(canvas, sx, sy) {
    const B = window.Backlane;
    const tr = getBacklaneIsoTransform(canvas);
    const saved = { x: camera.x, y: camera.y, zoom: camera.zoom, yaw: camera.yaw, pitch: camera.pitch };
    camera.x = tr.cx; camera.y = tr.cy; camera.zoom = tr.scale; camera.yaw = Math.PI / 4; camera.pitch = 0.5;
    const w = screenToWorld(canvas, sx, sy);
    Object.assign(camera, saved);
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

    const saved = { x: camera.x, y: camera.y, zoom: camera.zoom, yaw: camera.yaw, pitch: camera.pitch };
    camera.x = tr.cx; camera.y = tr.cy; camera.zoom = tr.scale; camera.yaw = Math.PI / 4; camera.pitch = 0.5;
    syncTrig(canvas);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#121016';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const ambiance = state.ambiance || 'clear';
    const isSnow = ambiance === 'snow';
    const patterns = getWorldPatterns(ctx);
    const blGrass = [];
    const blFlowers = [];

    for (let y = 0; y < B.HEIGHT; y++) {
      for (let x = 0; x < B.WIDTH; x++) {
        const g = B.grid[y][x];
        let col = isSnow ? ((x + y) % 2 === 0 ? '#dce7f3' : '#d2dfec') : (patterns.grass || ((x + y) % 2 === 0 ? '#5fa843' : '#569c3c'));
        if (g === 'cobble') col = isSnow ? ((x + y) % 2 === 0 ? '#b6c2cf' : '#a4b1bf') : ((x + y) % 2 === 0 ? '#939ba6' : '#838b96');
        else if (g === 'dirt') col = isSnow ? '#cbd5e1' : (patterns.cobble || '#cdb680');
        else if (g === 'gold_vein') col = '#eab308';
        const isEdge = x === B.WIDTH - 1 || y === B.HEIGHT - 1;
        drawPrism3D(ctx, x * T, y * T, T, T, 0, isEdge ? 8 : 0, col, '#4b3b2c', '#33281d', buildTypeId && B.buildable[y][x] ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.08)');

        if (!isSnow && g === 'grass') {
          const rnd = B.seededRandom(x + 19, y + 13);
          if (rnd > 0.65) {
            const p = project(x * T + 8, y * T + 8, 0);
            const sway = Math.sin(state.time * 2.2 + x * 0.8 + y * 0.6) * 1.2 * camera.zoom;
            blGrass.push(p.x, p.y, sway);
            if (rnd > 0.83) {
              blFlowers.push(p.x, p.y, sway, rnd > 0.92 ? '#f472b6' : rnd > 0.87 ? '#fde047' : '#ffffff');
            }
          }
        }
      }
    }

    if (blGrass.length > 0) {
      const bz = camera.zoom;
      ctx.strokeStyle = '#3a7a26';
      ctx.lineWidth = Math.max(1, 1.0 * bz);
      ctx.beginPath();
      for (let i = 0; i < blGrass.length; i += 3) {
        const px = blGrass[i];
        const py = blGrass[i + 1];
        const sway = blGrass[i + 2];
        ctx.moveTo(px - 2.5 * bz, py + 1 * bz);
        ctx.lineTo(px - 3 * bz + sway, py - 4.5 * bz);
        ctx.moveTo(px + 2 * bz, py + 1 * bz);
        ctx.lineTo(px + 2.5 * bz + sway, py - 5 * bz);
      }
      ctx.stroke();
      const fs = Math.max(1.8, 2 * bz);
      for (let i = 0; i < blFlowers.length; i += 4) {
        ctx.fillStyle = blFlowers[i + 3];
        ctx.fillRect(blFlowers[i] - 2.5 * bz + blFlowers[i + 2], blFlowers[i + 1] - 5 * bz, fs, fs);
      }
    }

    const queue = [];
    for (const trp of B.trees) queue.push({ depth: project(trp.tx * T, trp.ty * T, 0).depth, kind: 'tree', trp });
    queue.push({ depth: project(B.PORTAL_WORLD.x, B.PORTAL_WORLD.y, 0).depth, kind: 'portal' });
    for (const b of state.backlaneBuildings) queue.push({ depth: project((b.tx + 1) * T, (b.ty + 1) * T, 0).depth, kind: 'building', b });
    for (const u of state.backlaneUnits) queue.push({ depth: project(u.x, u.y, 0).depth, kind: 'unit', u });
    queue.sort((a, b) => a.depth - b.depth);

    const unitCapped = state.roundUnitsCreated >= window.GameEngine.getEffectiveUnitCap();

    for (const item of queue) {
      if (item.kind === 'tree') {
        drawTree3D(ctx, item.trp.tx * T, item.trp.ty * T, 0, isSnow);
      } else if (item.kind === 'portal') {
        const pt = B.PORTAL_TILE;
        drawBuilding3D(ctx, 'portal', pt.x * T, pt.y * T, 2 * T, 2 * T, 0, false, null, state.time);
        const pw = project(B.PORTAL_WORLD.x, B.PORTAL_WORLD.y, 0);
        ctx.fillStyle = 'rgba(18, 14, 10, 0.9)';
        ctx.fillRect(pw.x - 56, pw.y - 48, 112, 14);
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 10px MedievalSharp, Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌀 PORTAIL VERS LE FRONT', pw.x, pw.y - 38);
      } else if (item.kind === 'building') {
        const b = item.b;
        const def = B.BUILDING_DEFS[b.typeId];
        if (!def) continue;
        drawBuilding3D(ctx, def.sprite, b.tx * T, b.ty * T, def.w * T, def.h * T, 0, false, null, state.time);
        const c = project((b.tx + 1) * T, (b.ty + 1) * T, 0);
        if (b.id === selectedBuildingId) {
          drawGroundCircle(ctx, (b.tx + 1) * T, (b.ty + 1) * T, 22, 0, null, '#facc15', 2);
        }
        const hasForge = B.hasAdjacentForge(b, state.backlaneBuildings);
        if (def.produces && def.interval > 0) {
          if (b.paused) {
            ctx.fillStyle = 'rgba(20, 14, 8, 0.9)';
            ctx.fillRect(c.x - 24, c.y - 45, 48, 13);
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 9.5px MedievalSharp, Georgia, serif';
            ctx.textAlign = 'center';
            ctx.fillText('⏸ PAUSE', c.x, c.y - 35);
          } else {
            const ratio = Math.min(1, b.progress / def.interval);
            ctx.fillStyle = 'rgba(15, 17, 24, 0.9)';
            ctx.fillRect(c.x - 18, c.y - 42, 36, 6);
            ctx.fillStyle = unitCapped ? '#ef4444' : hasForge ? '#facc15' : '#60a5fa';
            ctx.fillRect(c.x - 17, c.y - 41, Math.max(1, Math.round(34 * ratio)), 4);
          }
        } else if (def.goldPerSec > 0) {
          const onVein = B.isOnGoldVein(b.tx, b.ty, def.w, def.h);
          const rate = Math.round((def.goldPerSec * (onVein ? 1.5 : 1) + ((b.level || 1) > 1 ? 1.5 : 0)) * 10) / 10;
          ctx.fillStyle = 'rgba(18, 14, 10, 0.88)';
          ctx.fillRect(c.x - 22, c.y - 44, 44, 12);
          ctx.fillStyle = '#fde047';
          ctx.font = 'bold 10px MedievalSharp, Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText(`+${rate}/s${onVein ? '★' : ''}`, c.x, c.y - 35);
        }
      } else if (item.kind === 'unit') {
        const u = item.u;
        const def = window.UnitDefs.TYPES[u.typeId];
        const sp = def && window.Sprites.cache.units[def.sprite];
        if (!sp) continue;
        const p = project(u.x, u.y, 0);
        const bob = Math.sin(u.walkPhase) * 1.4;
        const drewSheet = window.Sprites.drawAnimatedUnit
          ? window.Sprites.drawAnimatedUnit(ctx, def.sprite, 'walk', state.time + (u.walkPhase || 0) * 0.1, Math.round(p.x - 10), Math.round(p.y - 18 + bob), 20, 20)
          : false;
        if (!drewSheet) {
          ctx.drawImage(sp, Math.round(p.x - sp.width / 2), Math.round(p.y - sp.height + bob));
        }
      }
    }

    if (buildTypeId && mouseScreen) {
      const tilePos = screenToBacklaneTile(canvas, mouseScreen.x, mouseScreen.y);
      const def = B.BUILDING_DEFS[buildTypeId];
      if (tilePos && def) {
        const valid = B.canPlaceBuilding(buildTypeId, tilePos.tx, tilePos.ty, state.backlaneBuildings) && state.gold >= def.cost;
        drawPrism3D(
          ctx, tilePos.tx * T, tilePos.ty * T, def.w * T, def.h * T, 0, 14,
          valid ? 'rgba(74, 222, 128, 0.5)' : 'rgba(248, 113, 113, 0.5)',
          valid ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.45)',
          valid ? 'rgba(21, 128, 61, 0.45)' : 'rgba(185, 28, 28, 0.45)',
          valid ? '#4ade80' : '#f87171'
        );
      }
    }

    Object.assign(camera, saved);

    ctx.fillStyle = 'rgba(28, 22, 16, 0.92)';
    ctx.fillRect(12, 12, 315, 28);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, 315, 28);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 13px MedievalSharp, Georgia, serif';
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
