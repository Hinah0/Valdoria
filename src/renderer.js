// Rendu Pixel Art net (nearest-neighbor) : carte pré-rendue + rivière animée + unités + effets + HUD sur carte
window.Renderer = (function () {
  const P = window.PALETTE;
  const { STANCES } = window.UnitDefs;

  let mapCanvas = null;
  let mapCtx = null;

  const camera = {
    x: 360, // centre initial côté village allié
    y: 340,
    zoom: 2.0,
    minZoom: 1.0,
    maxZoom: 3.6,
  };

  // Rectangle de la minimap (en bas à gauche du canvas)
  function getMinimapRect(canvas) {
    const M = window.GameMap;
    const scale = 3; // 72*3 = 216, 44*3 = 132
    const w = M.WIDTH * scale;
    const h = M.HEIGHT * scale;
    return { x: 12, y: canvas.height - h - 12, w, h, scale };
  }

  function minimapClickToWorld(canvas, sx, sy) {
    const mm = getMinimapRect(canvas);
    if (sx < mm.x || sy < mm.y || sx > mm.x + mm.w || sy > mm.y + mm.h) return null;
    const tx = (sx - mm.x) / mm.scale;
    const ty = (sy - mm.y) / mm.scale;
    return { x: tx * window.GameMap.TILE, y: ty * window.GameMap.TILE };
  }

  function bakeStaticMap() {
    const M = window.GameMap;
    const T = M.TILE;
    const tiles = window.Sprites.cache.tiles;
    const buildings = window.Sprites.cache.buildings;

    mapCanvas = document.createElement('canvas');
    mapCanvas.width = M.WIDTH * T;
    mapCanvas.height = M.HEIGHT * T;
    mapCtx = mapCanvas.getContext('2d');
    mapCtx.imageSmoothingEnabled = false;

    // 1. Sol + Topographie (collines, crêtes, rampes et falaises)
    for (let y = 0; y < M.HEIGHT; y++) {
      for (let x = 0; x < M.WIDTH; x++) {
        const type = M.grid[y][x];
        const elev = M.elevation[y][x];
        let img = tiles.grass_0;
        if (type === 'grass') {
          const r = M.seededRandom(x, y);
          const v = r < 0.6 ? 0 : r < 0.78 ? 1 : r < 0.9 ? 2 : 3;
          img = tiles['grass_' + v];
        } else if (type === 'water') {
          img = tiles.water_0;
        } else if (type === 'ramp') {
          img = tiles.dirt;
        } else if (tiles[type]) {
          img = tiles[type];
        }
        mapCtx.drawImage(img, x * T, y * T);

        // Teinte d'altitude sur les collines (niveau 1) et crêtes (niveau 2)
        if (elev === 1 && type !== 'ramp') {
          mapCtx.fillStyle = 'rgba(255, 250, 210, 0.14)';
          mapCtx.fillRect(x * T, y * T, T, T);
        } else if (elev === 2 && type !== 'ramp') {
          mapCtx.fillStyle = 'rgba(255, 245, 190, 0.28)';
          mapCtx.fillRect(x * T, y * T, T, T);
        }

        // Marches de pierre visuelles sur les rampes d'accès aux collines
        if (type === 'ramp') {
          mapCtx.fillStyle = '#8b7355';
          mapCtx.fillRect(x * T + 2, y * T + 2, T - 4, 2);
          mapCtx.fillRect(x * T + 2, y * T + 7, T - 4, 2);
          mapCtx.fillRect(x * T + 2, y * T + 12, T - 4, 2);
        }

        // Falaises rocheuses sur les bordures de relief (hors rampes)
        if (elev > 0 && type !== 'ramp') {
          const southLow = y < M.HEIGHT - 1 && M.elevation[y + 1][x] < elev && M.grid[y + 1][x] !== 'ramp';
          const northLow = y > 0 && M.elevation[y - 1][x] < elev && M.grid[y - 1][x] !== 'ramp';
          const westLow = x > 0 && M.elevation[y][x - 1] < elev && M.grid[y][x - 1] !== 'ramp';
          const eastLow = x < M.WIDTH - 1 && M.elevation[y][x + 1] < elev && M.grid[y][x + 1] !== 'ramp';

          if (southLow) {
            mapCtx.fillStyle = '#5c534a';
            mapCtx.fillRect(x * T, y * T + T - 5, T, 5);
            mapCtx.fillStyle = '#3d3630';
            mapCtx.fillRect(x * T, y * T + T - 2, T, 2);
            mapCtx.fillStyle = '#8a7f74';
            mapCtx.fillRect(x * T, y * T + T - 6, T, 1);
          }
          if (northLow) {
            mapCtx.fillStyle = '#3d3630';
            mapCtx.fillRect(x * T, y * T, T, 2);
          }
          if (westLow) {
            mapCtx.fillStyle = '#4a433c';
            mapCtx.fillRect(x * T, y * T, 2, T);
          }
          if (eastLow) {
            mapCtx.fillStyle = '#4a433c';
            mapCtx.fillRect(x * T + T - 2, y * T, 2, T);
          }
        }

        // Bordure écume blanche sur les rives de la rivière
        if (type === 'water') {
          mapCtx.fillStyle = P.waterFoam;
          if (x > 0 && M.grid[y][x - 1] !== 'water' && !M.grid[y][x - 1].startsWith('bridge')) {
            mapCtx.fillRect(x * T, y * T, 2, T);
          }
          if (x < M.WIDTH - 1 && M.grid[y][x + 1] !== 'water' && !M.grid[y][x + 1].startsWith('bridge')) {
            mapCtx.fillRect(x * T + T - 2, y * T, 2, T);
          }
        }
      }
    }

    // 2. Bâtiments
    for (const b of M.buildings) {
      const img = buildings[b.type];
      if (img) {
        mapCtx.drawImage(img, b.tx * T, b.ty * T);
      }
    }

    // 3. Décors (murs, rochers, arbres triés en Y)
    const sortedProps = [...M.props].sort((a, b) => a.ty - b.ty);
    for (const pr of sortedProps) {
      const img = tiles[pr.type];
      if (!img) continue;
      if (pr.type === 'tree') {
        mapCtx.drawImage(img, pr.tx * T, pr.ty * T - 6);
      } else {
        mapCtx.drawImage(img, pr.tx * T, pr.ty * T);
      }
    }
  }

  function screenToWorld(canvas, sx, sy) {
    const wx = (sx - canvas.width / 2) / camera.zoom + camera.x;
    const wy = (sy - canvas.height / 2) / camera.zoom + camera.y;
    return { x: wx, y: wy };
  }

  function clampCamera(canvas) {
    const M = window.GameMap;
    const worldW = M.WIDTH * M.TILE;
    const worldH = M.HEIGHT * M.TILE;
    const halfW = canvas.width / (2 * camera.zoom);
    const halfH = canvas.height / (2 * camera.zoom);
    if (halfW * 2 >= worldW) {
      camera.x = worldW / 2;
    } else {
      camera.x = Math.max(halfW - 20, Math.min(worldW - halfW + 20, camera.x));
    }
    if (halfH * 2 >= worldH) {
      camera.y = worldH / 2;
    } else {
      camera.y = Math.max(halfH - 20, Math.min(worldH - halfH + 20, camera.y));
    }
  }

  function render(canvas, ctx, dragBox, cursorTool) {
    const state = window.GameEngine.state;
    const M = window.GameMap;
    const T = M.TILE;

    clampCamera(canvas);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#11151a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(Math.round(canvas.width / 2), Math.round(canvas.height / 2));
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-Math.round(camera.x), -Math.round(camera.y));

    // 1. Carte statique
    if (mapCanvas) {
      ctx.drawImage(mapCanvas, 0, 0);
    }

    // 2. Animation douce de la rivière
    const waterFrame = Math.floor(state.time * 2) % 2;
    if (waterFrame === 1) {
      const wTile = window.Sprites.cache.tiles.water_1;
      for (let y = 0; y < M.HEIGHT; y++) {
        for (let x = 0; x < M.WIDTH; x++) {
          if (M.grid[y][x] === 'water') {
            ctx.drawImage(wTile, x * T, y * T);
            ctx.fillStyle = P.waterFoam;
            if (x > 0 && M.grid[y][x - 1] !== 'water' && !M.grid[y][x - 1].startsWith('bridge')) {
              ctx.fillRect(x * T, y * T, 2, T);
            }
            if (x < M.WIDTH - 1 && M.grid[y][x + 1] !== 'water' && !M.grid[y][x + 1].startsWith('bridge')) {
              ctx.fillRect(x * T + T - 2, y * T, 2, T);
            }
          }
        }
      }
    }

    // 3. Zones de feu au sol (Archers Incendiaires)
    for (const f of state.fireZones) {
      const pulse = 0.75 + Math.sin(state.time * 14 + f.x) * 0.25;
      ctx.fillStyle = `rgba(255, 110, 20, ${0.28 * pulse})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      for (let k = 0; k < 4; k++) {
        const a = state.time * 5 + k * 1.6;
        ctx.fillRect(Math.round(f.x + Math.cos(a) * 6), Math.round(f.y + Math.sin(a) * 5 - 2), 2, 3);
      }
    }

    // 3b. Portail Arcanique sur le Front (arrivée des renforts de la Backlane) + Drapeau de ralliement
    if (window.GameEngine.FRONT_PORTAL) {
      const fp = window.GameEngine.FRONT_PORTAL;
      const pSprite = window.Sprites.cache.buildings.portal;
      const pulse = 0.7 + Math.sin(state.time * 6) * 0.3;
      ctx.strokeStyle = `rgba(103, 232, 249, ${0.55 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(fp.x, fp.y + 4, 18, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (pSprite) {
        ctx.drawImage(pSprite, Math.round(fp.x - 16), Math.round(fp.y - 20));
      }
    }

    if (state.rallyPoint) {
      const rx = Math.round(state.rallyPoint.x);
      const ry = Math.round(state.rallyPoint.y);
      ctx.strokeStyle = 'rgba(242, 193, 78, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(rx, ry + 2, 10, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1e1b24';
      ctx.fillRect(rx - 1, ry - 14, 2, 16);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(rx + 1, ry - 14, 9, 6);
      ctx.fillStyle = '#2f78d6';
      ctx.fillRect(rx + 3, ry - 13, 5, 4);
    }

    // 3c. 3 Points Stratégiques à capturer sur le Front
    for (const cp of state.capturePoints || []) {
      const col = cp.owner === 'ally' ? '#3b82f6' : cp.owner === 'enemy' ? '#ef4444' : '#cbd5e1';
      ctx.fillStyle = col + '24';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, cp.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Arc de progression de capture
      if (Math.abs(cp.progress) > 2 && Math.abs(cp.progress) < 100) {
        ctx.strokeStyle = cp.progress > 0 ? '#60a5fa' : '#f87171';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, cp.radius + 3, -Math.PI / 2, -Math.PI / 2 + (Math.abs(cp.progress) / 100) * Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(15, 17, 24, 0.85)';
      ctx.fillRect(cp.x - 32, cp.y - 16, 64, 11);
      ctx.fillStyle = col;
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${cp.icon} ${cp.name}`, cp.x, cp.y - 8.5);
    }

    // 3d. Attaques télégraphiées au sol du Boss (cercle rouge qui se remplit -> esquive !)
    for (const tg of state.telegraphs || []) {
      const fillRatio = 1 - Math.max(0, tg.timer) / tg.maxTimer;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, tg.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, tg.radius * fillRatio, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Chemins d'ordre des régiments alliés sélectionnés
    for (const reg of state.regiments) {
      if (!reg.alive || reg.team !== 'ally' || !reg.selected) continue;
      if (reg.path.length > 0) {
        ctx.strokeStyle =
          reg.stance === 'retreat' ? 'rgba(74,222,128,0.85)' :
          reg.stance === 'defend' ? 'rgba(96,165,250,0.85)' :
          'rgba(248,113,113,0.85)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(reg.x, reg.y);
        for (const wp of reg.path) {
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const last = reg.path[reg.path.length - 1];
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fillRect(last.x - 2, last.y - 2, 4, 4);
      }

      // Halo de sélection sous le régiment
      const haloR = reg.def.count === 1 ? 12 : 24;
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(reg.x, reg.y + 3, haloR, haloR * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Soldats triés par Y (masqués si en garnison ou ennemis dans le brouillard)
    const allSoldiers = [];
    for (const reg of state.regiments) {
      if (!reg.alive || reg.garrisonId) continue;
      for (const s of reg.soldiers) {
        if (!s.alive) continue;
        if (reg.team === 'enemy' && !M.isVisibleWorld(s.x, s.y)) continue;
        allSoldiers.push({ s, reg });
      }
    }
    allSoldiers.sort((a, b) => a.s.y - b.s.y);

    for (const { s, reg } of allSoldiers) {
      const sprite = window.Sprites.cache.units[reg.def.sprite];
      if (!sprite) continue;

      const bob = Math.sin(s.walkPhase) * 0.8;
      const w = sprite.width;
      const h = sprite.height;

      // Ombre au sol
      ctx.fillStyle = P.shadow;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 4, w * 0.36, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aura magique pour unités fusionnées / boost Cor de Ralliement
      if (reg.def.isFused) {
        ctx.strokeStyle = reg.typeId === 'runic_knight' ? 'rgba(103,232,249,0.55)' : reg.typeId === 'royal_guard' ? 'rgba(242,193,78,0.65)' : 'rgba(255,140,40,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y + 3, w * 0.45, 3.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (reg.rallyBuffTimer > 0) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y + 3, w * 0.52, 3.8, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      if (reg.isStealthed) ctx.globalAlpha = 0.55; // Effet visuel furtivité en forêt
      ctx.translate(Math.round(s.x), Math.round(s.y - 2 + bob));
      if (s.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(sprite, -Math.round(w / 2), -Math.round(h / 2));
      if (s.hitFlash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(-Math.round(w / 2), -Math.round(h / 2), w, h);
      }
      ctx.restore();
    }

    // 6. Projectiles (masqués si hors vision)
    for (const p of state.projectiles) {
      if (!M.isVisibleWorld(p.x, p.y)) continue;
      if (p.type === 'boulder') {
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(p.x - 1, p.y - 1, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'fireball') {
        ctx.fillStyle = '#ff6b1a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff08a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'fire_arrow') {
        ctx.fillStyle = '#ff7b29';
        ctx.fillRect(p.x - 2, p.y - 1, 5, 2);
        ctx.fillStyle = '#ffe066';
        ctx.fillRect(p.x + 1, p.y - 1, 2, 2);
      } else {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(p.x - 2, p.y - 1, 4, 1.5);
      }
    }

    // 7. Effets (coups d'épée, explosions, fusions, marqueurs d'ordre)
    for (const e of state.effects) {
      const ratio = e.timer / e.maxTimer;
      if (e.type === 'slash') {
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(e.x - 4, e.y - 4);
        ctx.lineTo(e.x + 4, e.y + 4);
        ctx.stroke();
      } else if (e.type === 'splash') {
        ctx.strokeStyle = e.color;
        ctx.globalAlpha = ratio;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * (1.15 - ratio * 0.4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.type === 'fusion_burst') {
        ctx.strokeStyle = '#c4b5fd';
        ctx.globalAlpha = ratio;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 38 * (1 - ratio) + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 24 * (1 - ratio) + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.type === 'move_marker') {
        ctx.strokeStyle = e.color;
        ctx.globalAlpha = ratio;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 12 * (1 - ratio) + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.type === 'death_poof') {
        ctx.fillStyle = e.color;
        ctx.globalAlpha = ratio;
        ctx.fillRect(e.x - 2, e.y - 2, 4, 4);
        ctx.globalAlpha = 1;
      } else if (e.type === 'rally_wave') {
        ctx.strokeStyle = '#facc15';
        ctx.globalAlpha = ratio;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * (1.1 - ratio * 0.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 7b. Soutiens actifs sur la carte (Volée de flèches & Dragon en vol)
    for (const st of state.activeStrikes) {
      if (st.type === 'arrow_volley') {
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (st.type === 'dragon_breath') {
        // Ombre du dragon au sol
        ctx.fillStyle = 'rgba(10, 12, 18, 0.38)';
        ctx.beginPath();
        ctx.ellipse(st.x, st.y + 18, 22, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dragon pixel art en plein vol (orienté vers la droite)
        const dSprite = window.Sprites.cache.units.dragon;
        if (dSprite) {
          ctx.save();
          ctx.translate(Math.round(st.x), Math.round(st.y - 26 + Math.sin(state.time * 14) * 3));
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(dSprite, -Math.round(dSprite.width / 2), -Math.round(dSprite.height / 2));
          ctx.restore();
        }
      }
    }

    // 7c. Pings tactiques partagés entre Commandant et Intendant
    for (const ping of state.pings) {
      const ratio = ping.timer / ping.maxTimer;
      const pulse = ((state.time * 2.2) % 1) * 26 + 6;
      ctx.strokeStyle = ping.color;
      ctx.globalAlpha = Math.min(1, ratio * 1.4);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ping.x, ping.y, pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 17, 24, 0.86)';
      ctx.fillRect(ping.x - 36, ping.y - 22, 72, 11);
      ctx.fillStyle = ping.color;
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ping.label, ping.x, ping.y - 14.5);
      ctx.globalAlpha = 1;
    }

    // 7d. Prévisualisation de ciblage (Soutien Intendant, Ralliement ou Ping)
    if (cursorTool && cursorTool.world) {
      const { mode, world, radius } = cursorTool;
      const col =
        mode === 'dragon_breath' ? '#ff6b1a' :
        mode === 'arrow_volley' ? '#e2e8f0' :
        mode === 'rally_horn' ? '#facc15' :
        mode === 'rally' ? '#f2c14e' :
        '#60a5fa';
      ctx.fillStyle = col + '26';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(world.x, world.y, radius || 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 8. Barres de vie, badges de posture & indicateur de hauteur (masque les ennemis dans le brouillard)
    for (const reg of state.regiments) {
      if (!reg.alive) continue;
      if (reg.team === 'enemy' && !M.isVisibleWorld(reg.x, reg.y)) continue;
      const stats = window.GameEngine.getRegimentStats(reg);
      const hpRatio = stats.totalHp / stats.maxHp;
      const barW = reg.def.count === 1 ? 22 : 34;
      const bx = Math.round(reg.x - barW / 2);
      const by = Math.round(reg.y - (reg.def.count === 1 ? 16 : 22));

      // Fond barre de vie
      ctx.fillStyle = 'rgba(15, 17, 24, 0.85)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      ctx.fillStyle = reg.team === 'ally' ? (reg.def.isFused ? '#a78bfa' : '#4ade80') : '#f87171';
      ctx.fillRect(bx, by, Math.max(1, Math.round(barW * hpRatio)), 3);

      // Barre de moral fine sous la barre de vie (si < 95)
      if ((reg.morale ?? 100) < 95) {
        ctx.fillStyle = reg.routed ? '#f97316' : '#38bdf8';
        ctx.fillRect(bx, by + 4, Math.max(1, Math.round(barW * ((reg.morale ?? 100) / 100))), 1.5);
      }

      // Badge Garnison / Furtivité / Déroute
      if (reg.garrisonId) {
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🏠 GARNISON', reg.x, by - 4);
      } else if (reg.routed) {
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚠️ DÉROUTE', reg.x, by - 4);
      } else if (reg.isStealthed && reg.team === 'ally') {
        ctx.fillStyle = '#86efac';
        ctx.font = 'bold 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌿 FURTIF', reg.x, by - 4);
      }

      // Aura de soin du Chariot de Ravitaillement
      if (reg.def.isLogistics && reg.def.healAuraRadius) {
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(reg.x, reg.y, reg.def.healAuraRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Badge posture (alliés) + badge hauteur ▲ si sur colline
      if (reg.team === 'ally') {
        const badgeColor =
          reg.stance === 'attack' ? '#d94c4c' :
          reg.stance === 'defend' ? '#3f88d6' :
          '#3ba56c';
        ctx.fillStyle = badgeColor;
        ctx.fillRect(bx - 8, by - 2, 7, 7);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(reg.stance === 'attack' ? 'A' : reg.stance === 'defend' ? 'D' : 'R', bx - 4.5, by + 3.5);

        const elev = M.getElevationWorld(reg.x, reg.y);
        if (elev > 0) {
          ctx.fillStyle = '#facc15';
          ctx.font = 'bold 7px sans-serif';
          ctx.fillText(elev === 2 ? '▲▲' : '▲', bx + barW + 7, by + 4);
        }
      }
    }

    // 8b. Brouillard de guerre (0 = inconnu noir, 1 = exploré assombri, 2 = visible)
    const viewMinX = Math.max(0, Math.floor((camera.x - canvas.width / (2 * camera.zoom)) / T) - 1);
    const viewMaxX = Math.min(M.WIDTH - 1, Math.ceil((camera.x + canvas.width / (2 * camera.zoom)) / T) + 1);
    const viewMinY = Math.max(0, Math.floor((camera.y - canvas.height / (2 * camera.zoom)) / T) - 1);
    const viewMaxY = Math.min(M.HEIGHT - 1, Math.ceil((camera.y + canvas.height / (2 * camera.zoom)) / T) + 1);

    for (let y = viewMinY; y <= viewMaxY; y++) {
      for (let x = viewMinX; x <= viewMaxX; x++) {
        const f = M.fog[y][x];
        if (f === 2) continue;
        ctx.fillStyle = f === 0 ? 'rgba(11, 14, 21, 0.96)' : 'rgba(13, 17, 26, 0.52)';
        ctx.fillRect(x * T, y * T, T, T);
      }
    }

    // 8c. Ambiance Nuit (Manche 3) avec halos chauds de torches autour des alliés et feux
    const roundDef = window.GameEngine.ROUNDS[state.round - 1];
    if (roundDef && roundDef.weather === 'night') {
      ctx.fillStyle = 'rgba(10, 16, 38, 0.32)';
      ctx.fillRect(viewMinX * T, viewMinY * T, (viewMaxX - viewMinX + 2) * T, (viewMaxY - viewMinY + 2) * T);
      for (const reg of state.regiments) {
        if (!reg.alive || reg.team !== 'ally') continue;
        const grad = ctx.createRadialGradient(reg.x, reg.y, 4, reg.x, reg.y, 46);
        grad.addColorStop(0, 'rgba(255, 200, 100, 0.22)');
        grad.addColorStop(1, 'rgba(255, 200, 100, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(reg.x, reg.y, 46, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // 8d. Ambiance Pluie animée (Manche 2)
    if (roundDef && roundDef.weather === 'rain') {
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

    // 9. Minimap tactique cliquable (en bas à gauche)
    renderMinimap(canvas, ctx);

    // 10. Cadre de sélection souris (en coordonnées écran)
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
    ctx.fillStyle = '#0c0f16';
    ctx.fillRect(mm.x - 3, mm.y - 3, mm.w + 6, mm.h + 6);
    ctx.strokeStyle = '#535b73';
    ctx.lineWidth = 2;
    ctx.strokeRect(mm.x - 3, mm.y - 3, mm.w + 6, mm.h + 6);

    for (let y = 0; y < M.HEIGHT; y++) {
      for (let x = 0; x < M.WIDTH; x++) {
        const f = M.fog[y][x];
        if (f === 0) continue; // reste noir (non exploré)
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

    // Unités sur la minimap (ennemis seulement si visibles !)
    for (const reg of state.regiments) {
      if (!reg.alive) continue;
      if (reg.team === 'enemy' && !M.isVisibleWorld(reg.x, reg.y)) continue;
      const mx = mm.x + (reg.x / M.TILE) * mm.scale;
      const my = mm.y + (reg.y / M.TILE) * mm.scale;
      ctx.fillStyle = reg.team === 'ally' ? (reg.selected ? '#facc15' : '#60a5fa') : '#ff4d4d';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Cadre de caméra actuel
    const camLeft = (camera.x - canvas.width / (2 * camera.zoom)) / M.TILE;
    const camTop = (camera.y - canvas.height / (2 * camera.zoom)) / M.TILE;
    const camW = canvas.width / camera.zoom / M.TILE;
    const camH = canvas.height / camera.zoom / M.TILE;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(mm.x + camLeft * mm.scale, mm.y + camTop * mm.scale, camW * mm.scale, camH * mm.scale);

    ctx.restore();
  }

  // --- RENDU DE LA CARTE BACKLANE ("LE DOMAINE" DE L'INTENDANT) ---
  function getBacklaneTransform(canvas) {
    const B = window.Backlane;
    const worldW = B.WIDTH * B.TILE;
    const worldH = B.HEIGHT * B.TILE;
    const scale = Math.max(1.2, Math.min((canvas.width - 24) / worldW, (canvas.height - 24) / worldH));
    const offsetX = Math.floor((canvas.width - worldW * scale) / 2);
    const offsetY = Math.floor((canvas.height - worldH * scale) / 2);
    return { scale, offsetX, offsetY, worldW, worldH };
  }

  function screenToBacklaneTile(canvas, sx, sy) {
    const B = window.Backlane;
    const tr = getBacklaneTransform(canvas);
    const wx = (sx - tr.offsetX) / tr.scale;
    const wy = (sy - tr.offsetY) / tr.scale;
    const tx = Math.floor(wx / B.TILE);
    const ty = Math.floor(wy / B.TILE);
    if (tx < 0 || ty < 0 || tx >= B.WIDTH || ty >= B.HEIGHT) return null;
    return { tx, ty, wx, wy };
  }

  function renderBacklane(canvas, ctx, buildTypeId, mouseScreen, selectedBuildingId) {
    const B = window.Backlane;
    const T = B.TILE;
    const state = window.GameEngine.state;
    const tiles = window.Sprites.cache.tiles;
    const buildings = window.Sprites.cache.buildings;
    const tr = getBacklaneTransform(canvas);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#12161f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(tr.offsetX, tr.offsetY);
    ctx.scale(tr.scale, tr.scale);

    // 1. Sol du Domaine
    for (let y = 0; y < B.HEIGHT; y++) {
      for (let x = 0; x < B.WIDTH; x++) {
        const g = B.grid[y][x];
        let img = tiles.grass_0;
        if (g === 'grass') {
          const r = B.seededRandom(x, y);
          const v = r < 0.65 ? 0 : r < 0.8 ? 1 : r < 0.92 ? 2 : 3;
          img = tiles['grass_' + v];
        } else if (tiles[g]) {
          img = tiles[g];
        }
        ctx.drawImage(img, x * T, y * T);

        // Grille légère visible quand l'Intendant place un bâtiment
        if (buildTypeId && B.buildable[y][x]) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(x * T, y * T, T, T);
        }
      }
    }

    // 2. Arbres en bordure
    for (const trp of B.trees) {
      if (tiles.tree) ctx.drawImage(tiles.tree, trp.tx * T, trp.ty * T - 6);
    }

    // 3. Portail Arcanique vers le Front (à l'est)
    const pt = B.PORTAL_TILE;
    const pw = B.PORTAL_WORLD;
    const pulse = 0.7 + Math.sin(state.time * 6) * 0.3;
    ctx.fillStyle = `rgba(124, 58, 237, ${0.24 * pulse})`;
    ctx.beginPath();
    ctx.arc(pw.x, pw.y, 24, 0, Math.PI * 2);
    ctx.fill();
    if (buildings.portal) {
      ctx.drawImage(buildings.portal, pt.x * T, pt.y * T);
    }
    ctx.fillStyle = 'rgba(15, 17, 24, 0.85)';
    ctx.fillRect(pw.x - 44, pt.y * T - 13, 88, 10);
    ctx.fillStyle = '#67e8f9';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌀 PORTAIL VERS LE FRONT', pw.x, pt.y * T - 6);

    // 4. Bâtiments placés par l'Intendant (synergie Forge ★, Filon d'Or, Niveau 2, Cap Unités)
    const sortedB = [...state.backlaneBuildings].sort((a, b) => a.ty - b.ty);
    const unitCapped = state.roundUnitsCreated >= state.roundUnitCap;
    for (const b of sortedB) {
      const def = B.BUILDING_DEFS[b.typeId];
      if (!def) continue;
      if (b.id === selectedBuildingId) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.tx * T - 2, b.ty * T - 2, def.w * T + 4, def.h * T + 4);
      }
      const img = buildings[def.sprite];
      if (img) ctx.drawImage(img, b.tx * T, b.ty * T);

      const bx = b.tx * T + 2;
      const by = b.ty * T - 6;
      const hasForge = B.hasAdjacentForge(b, state.backlaneBuildings);
      if (def.produces && def.interval > 0) {
        const ratio = Math.min(1, b.progress / def.interval);
        ctx.fillStyle = 'rgba(15, 17, 24, 0.88)';
        ctx.fillRect(bx - 1, by - 1, 30, 5);
        ctx.fillStyle = unitCapped ? '#ef4444' : hasForge ? '#facc15' : '#60a5fa';
        ctx.fillRect(bx, by, Math.max(1, Math.round(28 * ratio)), 3);
        if (hasForge || (b.level || 1) > 1) {
          ctx.fillStyle = '#fde68a';
          ctx.font = 'bold 5.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${hasForge ? '★' : ''}${(b.level || 1) > 1 ? 'Nv2' : ''}`, bx + 14, by - 2);
        }
      } else if (def.goldPerSec > 0) {
        const onVein = B.isOnGoldVein(b.tx, b.ty, def.w, def.h);
        const rate = Math.round((def.goldPerSec * (onVein ? 1.5 : 1) + ((b.level || 1) > 1 ? 1.5 : 0)) * 10) / 10;
        ctx.fillStyle = 'rgba(15, 17, 24, 0.82)';
        ctx.fillRect(bx - 2, by - 2, 32, 7);
        ctx.fillStyle = onVein ? '#fde047' : '#facc15';
        ctx.font = 'bold 5.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`+${rate}/s${onVein ? '★' : ''}`, bx + 14, by + 3.5);
      }
    }

    // 5. Unités physiques en marche vers le Portail
    for (const u of state.backlaneUnits) {
      const def = window.UnitDefs.TYPES[u.typeId];
      const sp = def && window.Sprites.cache.units[def.sprite];
      if (!sp) continue;
      const bob = Math.sin(u.walkPhase) * 1.1;
      ctx.fillStyle = P.shadow;
      ctx.beginPath();
      ctx.ellipse(u.x, u.y + 4, 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(sp, Math.round(u.x - sp.width / 2), Math.round(u.y - sp.height / 2 + bob));
    }

    // 6. Flashs de téléportation au Portail
    for (const e of state.backlaneEffects) {
      const ratio = e.timer / e.maxTimer;
      ctx.strokeStyle = '#67e8f9';
      ctx.globalAlpha = ratio;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 28 * (1 - ratio) + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 7. Fantôme de placement sous la souris (vert si valide, rouge si bloqué)
    if (buildTypeId && mouseScreen) {
      const tilePos = screenToBacklaneTile(canvas, mouseScreen.x, mouseScreen.y);
      const def = B.BUILDING_DEFS[buildTypeId];
      if (tilePos && def) {
        const valid =
          B.canPlaceBuilding(buildTypeId, tilePos.tx, tilePos.ty, state.backlaneBuildings) &&
          state.gold >= def.cost;
        ctx.fillStyle = valid ? 'rgba(74, 222, 128, 0.35)' : 'rgba(248, 113, 113, 0.38)';
        ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
        ctx.lineWidth = 1.5;
        ctx.fillRect(tilePos.tx * T, tilePos.ty * T, def.w * T, def.h * T);
        ctx.strokeRect(tilePos.tx * T, tilePos.ty * T, def.w * T, def.h * T);
        const img = buildings[def.sprite];
        if (img) {
          ctx.globalAlpha = 0.72;
          ctx.drawImage(img, tilePos.tx * T, tilePos.ty * T);
          ctx.globalAlpha = 1;
        }
      }
    }

    ctx.restore();

    // Titre discret en haut à gauche
    ctx.fillStyle = 'rgba(20, 23, 32, 0.88)';
    ctx.fillRect(12, 12, 290, 26);
    ctx.strokeStyle = '#f0c04a';
    ctx.lineWidth = 1;
    ctx.strokeRect(12, 12, 290, 26);
    ctx.fillStyle = '#fff4d2';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🏰 DOMAINE (Backlane) — Placez vos bâtiments', 20, 29);
  }

  return {
    camera,
    bakeStaticMap,
    screenToWorld,
    minimapClickToWorld,
    screenToBacklaneTile,
    render,
    renderBacklane,
  };
})();
