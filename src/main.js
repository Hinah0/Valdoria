// Contrôles joueur Étape 3 : Solo + Multijoueur en ligne par code de salle, verrouillage des rôles & Switch synchronisé
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // Top bar
  const elRoundBadge = document.getElementById('round-badge');
  const elRolesBanner = document.getElementById('roles-banner');
  const elGold = document.getElementById('stat-gold');
  const elGoldRate = document.getElementById('stat-gold-rate');
  const elGoldCap = document.getElementById('stat-gold-cap');
  const elUnitCap = document.getElementById('stat-unit-cap');
  const elBanner = document.getElementById('banner');
  const elDeployBar = document.getElementById('deploy-bar');
  const elDeployTimerText = document.getElementById('deploy-timer-text');
  const btnSkipDeploy = document.getElementById('btn-skip-deploy');
  const elNetPill = document.getElementById('net-pill');

  const btnViewCmd = document.getElementById('view-commander');
  const btnViewStw = document.getElementById('view-steward');
  const btnSound = document.getElementById('btn-sound');
  const btnSettings = document.getElementById('btn-settings');
  const elSettingsDropdown = document.getElementById('settings-dropdown');
  const btnLobby = document.getElementById('btn-lobby');
  const btnPause = document.getElementById('btn-pause');
  const btnSave = document.getElementById('btn-save');
  const btnLoad = document.getElementById('btn-load');
  const btnReset = document.getElementById('btn-reset');

  // Lobby
  const elLobbyOverlay = document.getElementById('lobby-overlay');
  const btnHostRoom = document.getElementById('btn-host-room');
  const elHostCodeBox = document.getElementById('host-code-box');
  const elHostCodeValue = document.getElementById('host-code-value');
  const btnCopyCode = document.getElementById('btn-copy-code');
  const inputRoomCode = document.getElementById('input-room-code');
  const btnJoinRoom = document.getElementById('btn-join-room');
  const elLobbyStatus = document.getElementById('lobby-status');
  const btnPlaySolo = document.getElementById('btn-play-solo');
  const btnPlayPvp = document.getElementById('btn-play-pvp');

  // Overlays
  const elSwitchOverlay = document.getElementById('switch-overlay');
  const elSwitchTitle = document.getElementById('switch-title');
  const elSwitchRolesBox = document.getElementById('switch-roles-box');
  const elDraftWrap = document.getElementById('roguelike-draft-wrap');
  const elDraftCards = document.getElementById('roguelike-cards');
  const elSwitchObjective = document.getElementById('switch-objective');
  const btnNextRound = document.getElementById('btn-next-round');

  const elEndOverlay = document.getElementById('end-overlay');
  const elEndTitle = document.getElementById('end-title');
  const elEndDesc = document.getElementById('end-desc');
  const btnEndRestart = document.getElementById('btn-end-restart');

  // Barres inférieures
  const barCommander = document.getElementById('bar-commander');
  const barSteward = document.getElementById('bar-steward');

  // Commandant (Bloc Unifié bas-droite : Portrait + Stats + Passifs + Postures)
  const elPortraitCanvas = document.getElementById('unit-portrait');
  const portraitCtx = elPortraitCanvas.getContext('2d');
  const elPortraitHpText = document.getElementById('portrait-hp-text');
  const elPortraitHpFill = document.getElementById('portrait-hp-fill');
  const elSelectionInfo = document.getElementById('selection-info');
  const elUnitStatsRow = document.getElementById('unit-stats-row');
  const elUnitPassivesList = document.getElementById('unit-passives-list');
  const btnPing = document.getElementById('btn-ping');
  const stanceButtons = Array.from(document.querySelectorAll('.stance-btn'));

  // Infobulle médiévale personnalisée au survol
  const elTooltip = document.getElementById('hud-tooltip');
  const elTipTitle = document.getElementById('tip-title');
  const elTipMeta = document.getElementById('tip-meta');
  const elTipDesc = document.getElementById('tip-desc');

  function bindTooltip(el, title, meta, desc) {
    el.addEventListener('mouseenter', (ev) => {
      elTipTitle.textContent = title || '';
      elTipMeta.textContent = meta || '';
      elTipMeta.classList.toggle('hidden', !meta);
      elTipDesc.textContent = desc || '';
      elTooltip.classList.remove('hidden');
      positionTooltip(ev);
    });
    el.addEventListener('mousemove', positionTooltip);
    el.addEventListener('mouseleave', () => elTooltip.classList.add('hidden'));
  }

  function positionTooltip(ev) {
    const pad = 12;
    const tw = elTooltip.offsetWidth || 240;
    const th = elTooltip.offsetHeight || 80;
    let x = ev.clientX - tw - pad;
    let y = ev.clientY - th - pad;
    if (x < 8) x = ev.clientX + pad;
    if (y < 8) y = ev.clientY + pad;
    elTooltip.style.left = `${x}px`;
    elTooltip.style.top = `${y}px`;
  }

  // Lie les tooltips statiques (Postures & Ping)
  for (const el of [...stanceButtons, btnPing]) {
    if (el && el.dataset.tipTitle) {
      bindTooltip(el, el.dataset.tipTitle, '', el.dataset.tipDesc || '');
    }
  }

  // Intendant
  const elTrainGrid = document.getElementById('train-grid');
  const elTrainQueueBar = document.getElementById('train-queue-bar');
  const elUpgradeList = document.getElementById('upgrade-list');
  const elFusionList = document.getElementById('fusion-list');
  const elSupportList = document.getElementById('support-list');
  const btnRallyPoint = document.getElementById('btn-rally-point');
  const btnStewardMapToggle = document.getElementById('btn-steward-map-toggle');
  const btnSendCart = document.getElementById('btn-send-cart');

  const keys = {};
  let dragBox = null;
  let isPanning = false;
  let isMinimapDragging = false;
  let rightDrag = null; // { startX, startY, lastX, lastY, moved } pour rotation 3D clic droit façon Broken Arrow
  let panLast = { x: 0, y: 0 };
  let hudTimer = 0;
  let netSyncTimer = 0;
  let lobbyOpen = true;

  let cursorTool = null;
  let inspectedEnemyId = null; // ID d'une unité adverse cliquée pour inspection (lecture seule)
  let lastMouseWorld = null;
  let lastMouseScreen = null;
  let stewardMapMode = 'backlane'; // 'backlane' (Domaine) | 'front' (Champ de bataille)
  let selectedBuildType = null; // 'mine' | 'forge' | 'barracks' | ...
  let selectedBacklaneBuildingId = null; // pour Améliorer / Vendre un bâtiment existant

  let lastRosterSig = '';
  let lastDraftSig = '';
  let lastPassivesSig = '';
  let lastTrainSig = '';
  let lastUpgradeSig = '';
  let lastFusionSig = '';
  let lastSupportSig = '';

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(320, Math.floor(rect.width));
    canvas.height = Math.max(240, Math.floor(rect.height));
  }

  function dispatchCommand(cmd) {
    if (window.Network.net.mode === 'client') {
      window.Network.sendCommand(cmd);
    } else {
      window.GameEngine.applyCommand(cmd);
    }
  }

  function setCursorTool(mode, radius) {
    if (cursorTool && cursorTool.mode === mode) {
      cursorTool = null;
    } else {
      selectedBuildType = null;
      if (window.GameEngine.state.activeViewRole === 'steward') {
        stewardMapMode = 'front'; // Bascule automatiquement sur le Front pour viser un soutien ou le ralliement !
      }
      cursorTool = { mode, radius: radius || 16, world: lastMouseWorld };
    }
    btnRallyPoint.classList.toggle('active', cursorTool?.mode === 'rally');
    refreshHUD(true);
  }

  function applyRoleUI(role) {
    window.GameEngine.state.activeViewRole = role;
    cursorTool = null;
    selectedBuildType = null;
    if (role === 'steward') {
      stewardMapMode = 'backlane'; // L'Intendant arrive directement sur sa carte Domaine !
    }
    btnRallyPoint.classList.remove('active');
    btnViewCmd.classList.toggle('active', role === 'commander');
    btnViewStw.classList.toggle('active', role === 'steward');
    barCommander.classList.toggle('hidden', role !== 'commander');
    barSteward.classList.toggle('hidden', role !== 'steward');
    elTooltip.classList.add('hidden');
    requestAnimationFrame(resize);
  }

  function isViewingBacklane() {
    return window.GameEngine.state.activeViewRole === 'steward' && stewardMapMode === 'backlane';
  }

  // En multijoueur, verrouille automatiquement le rôle selon le joueur (J1 ou J2) et la manche
  function syncRoleForMultiplayer() {
    if (!window.Network.isMultiplayer()) {
      btnViewCmd.disabled = false;
      btnViewStw.disabled = false;
      return;
    }
    const st = window.GameEngine.state;
    const myNum = window.Network.net.localPlayerNum;
    const myRole = st.commanderPlayer === myNum ? 'commander' : 'steward';
    if (st.activeViewRole !== myRole) {
      applyRoleUI(myRole);
    }
    btnViewCmd.disabled = myRole !== 'commander';
    btnViewStw.disabled = myRole !== 'steward';
  }

  function setActiveViewRole(role) {
    if (window.Network.isMultiplayer()) return; // Verrouillé en multi !
    applyRoleUI(role);
    refreshHUD(true);
  }

  function getSelectedAllies() {
    return window.GameEngine.state.regiments.filter((r) => r.alive && r.team === 'ally' && r.selected);
  }

  function drawUnitPortrait(reg) {
    portraitCtx.imageSmoothingEnabled = false;
    portraitCtx.clearRect(0, 0, 56, 56);
    if (!reg) return;
    const sprite = window.Sprites.cache.units[reg.def.sprite];
    if (!sprite) return;
    const scale = Math.min(3.5, Math.floor(46 / Math.max(sprite.width, sprite.height)));
    const dw = Math.round(sprite.width * scale);
    const dh = Math.round(sprite.height * scale);
    const dx = Math.round((56 - dw) / 2);
    const dy = Math.round((56 - dh) / 2);
    const drewSheet = window.Sprites.drawAnimatedUnit
      ? window.Sprites.drawAnimatedUnit(portraitCtx, reg.def.sprite, 'idle', window.GameEngine.state.time || 0, dx, dy, dw, dh)
      : false;
    if (!drewSheet) {
      portraitCtx.drawImage(sprite, dx, dy, dw, dh);
    }
    if (reg.team === 'ally' && window.Sprites.drawUpgradeOverlays) {
      window.Sprites.drawUpgradeOverlays(portraitCtx, reg.typeId, window.GameEngine.state.unlockedPassives, dx, dy, dw, dh);
    }
  }

  function applyStanceToSelected(stanceId) {
    const sel = getSelectedAllies();
    if (sel.length === 0) return;
    if (window.SoundFX) window.SoundFX.playOrder(stanceId);
    dispatchCommand({
      type: 'stance',
      regIds: sel.map((r) => r.id),
      stance: stanceId,
    });
    refreshHUD(true);
  }

  function selectRegimentOnly(reg, centerCamera = false) {
    for (const r of window.GameEngine.state.regiments) {
      r.selected = r.id === reg.id;
    }
    if (window.SoundFX) window.SoundFX.playUnitSelect(reg.typeId);
    if (centerCamera) {
      window.Renderer.camera.x = reg.x;
      window.Renderer.camera.y = reg.y;
    }
    refreshHUD(true);
  }

  function updateNetworkBadge(status, text) {
    elLobbyStatus.textContent = text;
    elNetPill.className = 'net-pill';
    if (status === 'connected') {
      elNetPill.classList.add('online');
      elNetPill.textContent = `🟢 J${window.Network.net.localPlayerNum} • ${window.Network.net.roomCode}`;
    } else if (status === 'waiting' || status === 'connecting') {
      elNetPill.classList.add('waiting');
      elNetPill.textContent = `🟡 Salle ${window.Network.net.roomCode || '...'}`;
    } else if (status === 'error') {
      elNetPill.classList.add('error');
      elNetPill.textContent = '🔴 Hors ligne';
    } else {
      elNetPill.textContent = '💻 Solo';
    }
  }

  function refreshHUD(force = false) {
    const E = window.GameEngine;
    const state = E.state;
    const { TYPES, TRAINABLE_IDS, FUSION_RECIPES, UPGRADES, SUPPORTS, STANCES } = window.UnitDefs;

    syncRoleForMultiplayer();

    const allies = state.regiments.filter((r) => r.alive && r.team === 'ally');
    const enemies = state.regiments.filter((r) => r.alive && r.team === 'enemy');
    const visibleEnemies = enemies.filter((r) => window.GameMap.isVisibleWorld(r.x, r.y));
    const allySoldiers = allies.reduce((acc, r) => acc + E.getRegimentStats(r).aliveCount, 0);
    const visEnemySoldiers = visibleEnemies.reduce((acc, r) => acc + E.getRegimentStats(r).aliveCount, 0);
    const hiddenCount = enemies.length - visibleEnemies.length;

    elRoundBadge.textContent =
      state.gameMode === 'coop'
        ? `Manche ${state.round} ∞ (Record : ${state.bestRound}) • ✨${state.activeRelics.length}`
        : `PvP Manche ${state.round} / ${state.maxRounds}`;
    const myTag = window.Network.isMultiplayer() ? ` (Vous = J${window.Network.net.localPlayerNum})` : '';
    elRolesBanner.textContent = `J${state.commanderPlayer} : Commandant • J${state.stewardPlayer} : Intendant${myTag}`;
    elGold.textContent = `${Math.floor(state.gold)}`;
    elGoldRate.textContent = `+${E.getGoldIncomePerSec()} / s`;
    const effGoldCap = E.getEffectiveGoldCap();
    const capped = state.roundGoldEarned >= effGoldCap;
    elGoldCap.textContent = capped ? `MAX (${effGoldCap})` : `${Math.floor(state.roundGoldEarned)}/${effGoldCap}`;
    elGoldCap.classList.toggle('capped', capped);

    const effUnitCap = E.getEffectiveUnitCap();
    const unitCapped = state.roundUnitsCreated >= effUnitCap;
    elUnitCap.textContent = `${state.roundUnitsCreated} / ${effUnitCap}`;
    elUnitCap.classList.toggle('capped', unitCapped);

    const isClient = window.Network.net.mode === 'client';
    btnSave.disabled = isClient;
    btnLoad.disabled = isClient || !E.hasSave();
    btnReset.disabled = isClient;
    btnPause.textContent = state.paused ? '▶ Reprendre' : '⏸ Pause';

    if (state.phase === 'deployment') {
      elDeployBar.classList.remove('hidden');
      elDeployTimerText.textContent = `⏳ DÉPLOIEMENT (Manche ${state.round}) : ${Math.max(0, Math.ceil(state.deployTimer))}s — Placez vos troupes & bâtiments !`;
    } else {
      elDeployBar.classList.add('hidden');
    }

    if (state.bannerTimer > 0 && state.bannerText && state.phase !== 'deployment') {
      elBanner.textContent = state.bannerText;
      elBanner.classList.remove('hidden');
    } else {
      elBanner.classList.add('hidden');
    }

    if (state.phase === 'round_transition') {
      const nextRoundDef = E.getRoundConfig(state.round);
      elSwitchOverlay.classList.remove('hidden');
      elSwitchTitle.textContent = `Manche ${state.round - 1} remportée !`;
      elSwitchRolesBox.innerHTML = `
        <div class="role-box-item">
          <strong>⚔️ Nouveau Commandant</strong>
          Joueur ${state.commanderPlayer} dirige les troupes au front
        </div>
        <div class="role-box-item">
          <strong>🏰 Nouvel Intendant</strong>
          Joueur ${state.stewardPlayer} gère le Domaine, les fusions &amp; les soutiens
        </div>
      `;
      elSwitchObjective.textContent = nextRoundDef ? `${nextRoundDef.title} — ${nextRoundDef.objective}` : '';

      // Draft Roguelike (Mode PvE uniquement : 3 cartes, 1 choix, 1 Roll par carte)
      if (state.gameMode === 'coop' && state.roguelikeDraft) {
        elDraftWrap.classList.remove('hidden');
        const d = state.roguelikeDraft;
        const dSig = `${d.choices.join(',')}|${d.rerolled.join(',')}|${d.pickedIndex}`;
        if (force || dSig !== lastDraftSig) {
          lastDraftSig = dSig;
          elDraftCards.innerHTML = '';
          d.choices.forEach((cardId, idx) => {
            const card = window.UnitDefs.ROGUELIKE_CARDS.find((c) => c.id === cardId);
            if (!card) return;
            const isPicked = d.pickedIndex === idx;
            const isDimmed = d.pickedIndex !== -1 && !isPicked;
            const slot = document.createElement('div');
            slot.className = `draft-slot${isPicked ? ' picked' : ''}${isDimmed ? ' dimmed' : ''}${d.pickedIndex !== -1 ? ' locked' : ''}`;
            slot.innerHTML = `
              <div class="draft-cat">${card.cat}</div>
              <div class="draft-icon">${card.icon}</div>
              <div class="draft-name">${card.name}</div>
              <div class="draft-desc">${card.desc}</div>
              <div class="draft-actions">
                <button class="hud-btn accent btn-pick-card" ${d.pickedIndex !== -1 ? 'disabled' : ''}>${isPicked ? '✅ Choisi' : 'Choisir'}</button>
                <button class="hud-btn btn-roll-card" ${d.pickedIndex !== -1 || d.rerolled[idx] ? 'disabled' : ''} title="Relancer cette carte (1 fois)">🎲 ${d.rerolled[idx] ? '0' : '1'}</button>
              </div>
            `;
            slot.querySelector('.btn-pick-card').addEventListener('click', () => {
              dispatchCommand({ type: 'pickDraft', slotIndex: idx });
              refreshHUD(true);
            });
            slot.querySelector('.btn-roll-card').addEventListener('click', () => {
              dispatchCommand({ type: 'rerollDraft', slotIndex: idx });
              refreshHUD(true);
            });
            elDraftCards.appendChild(slot);
          });
        }
        btnNextRound.disabled = d.pickedIndex === -1;
        btnNextRound.textContent = d.pickedIndex === -1 ? 'Choisissez 1 carte ci-dessus' : `Lancer la Manche ${state.round} →`;
      } else {
        elDraftWrap.classList.add('hidden');
        btnNextRound.disabled = false;
        btnNextRound.textContent = `Lancer la Manche ${state.round} →`;
      }
    } else {
      elSwitchOverlay.classList.add('hidden');
    }

    if (state.outcome) {
      elEndOverlay.classList.remove('hidden');
      if (state.outcome === 'victory') {
        elEndTitle.textContent = 'Victoire Totale !';
        elEndDesc.textContent = 'Vous avez remporté la partie !';
      } else {
        elEndTitle.textContent = `Fin de l'expédition — Manche ${state.round}`;
        elEndDesc.textContent = `Vous avez tenu jusqu'à la Manche ${state.round} avec ${state.activeRelics.length} relique(s) ! Meilleur record : Manche ${state.bestRound}.`;
      }
      btnEndRestart.disabled = isClient;
    } else {
      elEndOverlay.classList.add('hidden');
    }

    // --- HUD COMMANDANT (Bloc unifié en bas à droite : Portrait + Stats + Passifs OU Inspection ennemie en lecture seule) ---
    if (state.activeViewRole === 'commander') {
      const selected = getSelectedAllies();
      const inspectedEnemy =
        selected.length === 0 && inspectedEnemyId
          ? state.regiments.find((r) => r.id === inspectedEnemyId && r.alive && r.team === 'enemy' && window.GameMap.isVisibleWorld(r.x, r.y))
          : null;
      if (!inspectedEnemy && selected.length === 0) inspectedEnemyId = null;

      barCommander.classList.toggle('enemy-inspect', !!inspectedEnemy);

      if (inspectedEnemy) {
        const st = E.getRegimentStats(inspectedEnemy);
        const pct = Math.round((st.totalHp / st.maxHp) * 100);
        const elev = window.GameMap.getElevationWorld(inspectedEnemy.x, inspectedEnemy.y);
        const effRange = Math.round(E.getRegimentEffectiveRange(inspectedEnemy));
        const effArmor = Math.round((inspectedEnemy.def.armor + STANCES[inspectedEnemy.stance].armorBonus) * 100);
        const moralVal = Math.round(inspectedEnemy.morale ?? 100);

        drawUnitPortrait(inspectedEnemy);
        elPortraitHpText.textContent = `${Math.round(st.totalHp)} / ${Math.round(st.maxHp)} PV`;
        elPortraitHpFill.style.width = `${pct}%`;
        elPortraitHpFill.classList.add('low');
        elSelectionInfo.innerHTML = `<b style="color:#fca5a5;">☠️ ${inspectedEnemy.def.name}</b> (${st.aliveCount}/${st.maxCount}) — ${inspectedEnemy.def.roleText}`;
        elUnitStatsRow.innerHTML = `
          <span class="stat-chip">⚔️ ${Math.round(inspectedEnemy.def.damage * E.getRoundConfig(state.round).enemyDmgMult)}</span>
          <span class="stat-chip">🛡️ ${effArmor}%</span>
          <span class="stat-chip">👟 ${Math.round(inspectedEnemy.def.speed)}</span>
          <span class="stat-chip">🎯 ${effRange}</span>
          <span class="stat-chip">💙 ${moralVal}%</span>
          ${elev > 0 ? `<span class="stat-chip high">▲ +${elev}</span>` : ''}
        `;
        stanceButtons.forEach((b) => {
          b.disabled = true;
          b.classList.remove('active');
        });
        if (lastPassivesSig !== 'ENEMY_INSPECT') {
          lastPassivesSig = 'ENEMY_INSPECT';
          elUnitPassivesList.innerHTML = '<span class="enemy-readonly-tag">Unité adverse — Inspection uniquement</span>';
        }
      } else if (selected.length === 0) {
        drawUnitPortrait(null);
        elPortraitHpText.textContent = '—';
        elPortraitHpFill.style.width = '0%';
        elSelectionInfo.innerHTML = 'Cliquez sur un régiment pour afficher son portrait, ses PV et ses passifs.';
        elUnitStatsRow.innerHTML = '';
        stanceButtons.forEach((b) => {
          b.disabled = true;
          b.classList.remove('active');
        });
      } else {
        const lead = selected[0];
        const st = E.getRegimentStats(lead);
        const pct = Math.round((st.totalHp / st.maxHp) * 100);
        const pMods = E.getUnitPassiveMods(lead.typeId);
        const elev = window.GameMap.getElevationWorld(lead.x, lead.y);
        const effDmg = Math.round(lead.def.damage * (1 + state.upgrades.weapons * 0.15) * pMods.damageMult);
        const effArmor = Math.min(82, Math.round((lead.def.armor + state.upgrades.armor * 0.08 + pMods.armorBonus + STANCES[lead.stance].armorBonus) * 100));
        const effSpeed = Math.round(lead.def.speed * pMods.speedMult * STANCES[lead.stance].speedMult);
        const effRange = Math.round(E.getRegimentEffectiveRange(lead));
        const effVis = Math.round((lead.def.vision || 9) + pMods.visionBonus + elev * 3.5);

        drawUnitPortrait(lead);
        elPortraitHpText.textContent = `${Math.round(st.totalHp)} / ${Math.round(st.maxHp)} PV`;
        elPortraitHpFill.style.width = `${pct}%`;
        elPortraitHpFill.classList.toggle('low', pct < 35);

        if (selected.length === 1) {
          elSelectionInfo.innerHTML = `<b>${lead.def.name}</b> (${st.aliveCount}/${st.maxCount})`;
        } else {
          elSelectionInfo.innerHTML = `<b>${selected.length} régiments</b> (${lead.def.name})`;
        }

        const moralVal = Math.round(lead.morale ?? 100);
        elUnitStatsRow.innerHTML = `
          <span class="stat-chip">⚔️ ${effDmg}</span>
          <span class="stat-chip">🛡️ ${effArmor}%</span>
          <span class="stat-chip">👟 ${effSpeed}</span>
          <span class="stat-chip">🎯 ${effRange}</span>
          <span class="stat-chip">👁️ ${effVis}</span>
          <span class="stat-chip">💙 ${moralVal}%</span>
          ${elev > 0 ? `<span class="stat-chip high">▲ +${elev}</span>` : ''}
          ${lead.garrisonId ? '<span class="stat-chip high">🏠 Garnison</span>' : ''}
          ${lead.isStealthed ? '<span class="stat-chip high">🌿 Furtif</span>' : ''}
          ${lead.cohesionBonus ? '<span class="stat-chip high">🛡️ Rempart</span>' : ''}
        `;

        const sameStance = selected.every((r) => r.stance === lead.stance) ? lead.stance : null;
        stanceButtons.forEach((b) => {
          b.disabled = false;
          b.classList.toggle('active', b.dataset.stance === sameStance);
        });
      }

      // Boutons compacts des Passifs d'Unité intégrés dans le bloc Portrait + Tooltip au survol !
      if (!inspectedEnemy) {
      const leadType = selected.length > 0 ? selected[0].typeId : '';
      const passivesList = leadType ? window.UnitDefs.UNIT_PASSIVES[leadType] || [] : [];
      const passSig =
        `${leadType}:${Math.floor(state.gold / 5)}:` +
        passivesList
          .map((p) => {
            const unl = state.unlockedPassives[p.id] ? 'U' : '';
            const res = state.researchingPassives.find((r) => r.passiveId === p.id);
            return `${p.id}:${unl}:${res ? Math.ceil(res.remaining) : ''}`;
          })
          .join('|');

      if (force || passSig !== lastPassivesSig) {
        lastPassivesSig = passSig;
        elUnitPassivesList.innerHTML = '';
        if (passivesList.length === 0) {
          elUnitPassivesList.innerHTML = '<span class="row-sub">Aucun passif disponible</span>';
        } else {
          for (const p of passivesList) {
            const isUnlocked = !!state.unlockedPassives[p.id];
            const resItem = state.researchingPassives.find((r) => r.passiveId === p.id);
            const btn = document.createElement('button');
            btn.className = `passive-chip-btn${isUnlocked ? ' unlocked' : resItem ? ' researching' : ''}`;
            btn.disabled = isUnlocked || !!resItem || state.gold < p.cost;
            const statusText = isUnlocked
              ? '✅'
              : resItem
                ? `⏳${Math.ceil(resItem.remaining)}s`
                : `🪙${p.cost}`;
            btn.innerHTML = `<span>${p.icon} ${p.name}</span><span>${statusText}</span>`;

            const tipMeta = isUnlocked
              ? '✅ Passif déjà actif'
              : resItem
                ? `⏳ Recherche en cours (${Math.ceil(resItem.remaining)}s restantes)`
                : `Coût : ${p.cost} Or • Temps de recherche : ${p.researchTime}s`;
            bindTooltip(btn, `${p.icon} ${p.name}`, tipMeta, p.desc);

            btn.addEventListener('click', () => {
              elTooltip.classList.add('hidden');
              dispatchCommand({ type: 'researchPassive', passiveId: p.id });
              refreshHUD(true);
            });
            elUnitPassivesList.appendChild(btn);
          }
        }
      }
      }
    }

    // --- HUD INTENDANT (Construction Backlane + Forge/Fusions + Soutiens Front) ---
    if (state.activeViewRole === 'steward') {
      btnStewardMapToggle.textContent = stewardMapMode === 'backlane' ? '🗺️ Voir le Front' : '🏰 Retour Domaine';
      btnStewardMapToggle.classList.toggle('active', stewardMapMode === 'front');

      const BDEFS = window.Backlane.BUILDING_DEFS;
      const buildSig = `${Math.floor(state.gold / 5)}:${selectedBuildType || ''}:${state.backlaneBuildings.length}`;
      if (force || buildSig !== lastTrainSig) {
        lastTrainSig = buildSig;
        elTrainGrid.innerHTML = '';
        for (const def of Object.values(BDEFS)) {
          const btn = document.createElement('button');
          const isSel = selectedBuildType === def.id;
          btn.className = `train-btn${isSel ? ' active-build' : ''}`;
          btn.disabled = state.gold < def.cost;
          btn.title = def.desc;
          btn.innerHTML = `<span>${def.icon} ${def.name}</span><span class="cost-tag">🪙 ${def.cost}</span>`;
          btn.addEventListener('click', () => {
            selectedBuildType = isSel ? null : def.id;
            cursorTool = null;
            if (selectedBuildType) stewardMapMode = 'backlane';
            refreshHUD(true);
          });
          elTrainGrid.appendChild(btn);
        }
      }

      const bCount = state.backlaneBuildings.length;
      const uCount = state.backlaneUnits.length;
      btnSendCart.disabled = state.gold < window.UnitDefs.TYPES.supply_cart.cost;

      const selB = selectedBacklaneBuildingId
        ? state.backlaneBuildings.find((b) => b.id === selectedBacklaneBuildingId)
        : null;

      if (selB) {
        const bDef = BDEFS[selB.typeId];
        const lvl = selB.level || 1;
        const canUpg = lvl < 2 && state.gold >= 65;
        const pauseBtnHtml = bDef.produces
          ? `<button id="btn-pause-b" class="mini-btn${selB.paused ? '' : ' active'}">${selB.paused ? '▶ Lancer' : '⏸ Pause'}</button>`
          : '';
        elTrainQueueBar.innerHTML = `
          <span><b>${bDef.icon} ${bDef.name} (Nv.${lvl})${bDef.produces ? (selB.paused ? ' • ⏸ En pause' : ' • ▶ Actif') : ''}</b></span>
          <span style="float:right;display:inline-flex;gap:5px;">
            ${pauseBtnHtml}
            <button id="btn-upg-b" class="mini-btn" ${canUpg ? '' : 'disabled'}>${lvl >= 2 ? 'MAX' : '⬆️ Nv.2 (65 Or)'}</button>
            <button id="btn-sell-b" class="mini-btn">💰 Vendre</button>
          </span>
        `;
        const bPause = document.getElementById('btn-pause-b');
        const bUpg = document.getElementById('btn-upg-b');
        const bSell = document.getElementById('btn-sell-b');
        if (bPause) bPause.onclick = () => { dispatchCommand({ type: 'toggleBuildingPause', buildingId: selB.id }); refreshHUD(true); };
        if (bUpg) bUpg.onclick = () => { dispatchCommand({ type: 'upgradeBuilding', buildingId: selB.id }); refreshHUD(true); };
        if (bSell) bSell.onclick = () => { dispatchCommand({ type: 'sellBuilding', buildingId: selB.id }); selectedBacklaneBuildingId = null; refreshHUD(true); };
      } else if (selectedBuildType) {
        const bDef = BDEFS[selectedBuildType];
        elTrainQueueBar.textContent = `Placement : ${bDef.icon} ${bDef.name} — Cliquez sur le Domaine (Clic droit pour annuler).`;
      } else {
        const capInfo = state.roundUnitsCreated >= state.roundUnitCap ? ' • ⚠️ CAP ATTEINT' : '';
        const prodBuildings = state.backlaneBuildings.filter((b) => BDEFS[b.typeId] && BDEFS[b.typeId].produces);
        const anyActive = prodBuildings.some((b) => !b.paused);
        const globalToggle = prodBuildings.length > 0
          ? `<button id="btn-toggle-all-prod" class="mini-btn${anyActive ? ' active' : ''}" style="float:right;">${anyActive ? '⏸ Pause recrutement' : '▶ Lancer recrutement'}</button>`
          : '';
        elTrainQueueBar.innerHTML = `<span>Domaine : ${bCount} bât. • ${uCount} en route vers 🌀${capInfo}</span>${globalToggle}`;
        const btnAll = document.getElementById('btn-toggle-all-prod');
        if (btnAll) btnAll.onclick = () => { dispatchCommand({ type: 'toggleAllProduction', paused: anyActive }); refreshHUD(true); };
      }

      const upgSig = `${Math.floor(state.gold / 10)}:${state.upgrades.economy}:${state.upgrades.weapons}:${state.upgrades.armor}`;
      if (force || upgSig !== lastUpgradeSig) {
        lastUpgradeSig = upgSig;
        elUpgradeList.innerHTML = '';
        for (const upg of Object.values(UPGRADES)) {
          const lvl = state.upgrades[upg.id];
          const cost = E.getUpgradeCost(upg.id);
          const btn = document.createElement('button');
          btn.className = 'action-row-btn';
          btn.disabled = cost === null || state.gold < cost;
          btn.title = upg.desc;
          btn.innerHTML = `
            <div>
              <div class="row-main">${upg.icon} ${upg.name} (${lvl}/${upg.maxLevel})</div>
              <div class="row-sub">${upg.desc}</div>
            </div>
            <span class="cost-tag">${cost === null ? 'MAX' : '🪙 ' + cost}</span>
          `;
          btn.addEventListener('click', () => {
            dispatchCommand({ type: 'buyUpgrade', upgId: upg.id });
            refreshHUD(true);
          });
          elUpgradeList.appendChild(btn);
        }
      }

      const fusionSig =
        `${Math.floor(state.gold / 10)}:` +
        FUSION_RECIPES.map((r) => (E.findFusionPair(r) ? '1' : '0')).join('');
      if (force || fusionSig !== lastFusionSig) {
        lastFusionSig = fusionSig;
        elFusionList.innerHTML = '';
        for (const recipe of FUSION_RECIPES) {
          const pair = E.findFusionPair(recipe);
          const canAfford = state.gold >= (recipe.goldCost || 0);
          const btn = document.createElement('button');
          btn.className = 'action-row-btn fusion';
          btn.disabled = !pair || !canAfford;
          btn.title = recipe.desc;
          btn.innerHTML = `
            <div>
              <div class="row-main">✨ ${recipe.name}</div>
              <div class="row-sub">${recipe.recipeLabel}</div>
            </div>
            <span class="cost-tag">${pair ? '🪙 ' + recipe.goldCost : 'Indispo'}</span>
          `;
          btn.addEventListener('click', () => {
            dispatchCommand({ type: 'fusion', recipeId: recipe.id });
            refreshHUD(true);
          });
          elFusionList.appendChild(btn);
        }
      }

      const supSig =
        `${cursorTool?.mode || ''}:` +
        Object.keys(SUPPORTS)
          .map((k) => Math.ceil(state.supportCooldowns[k] || 0))
          .join(',');
      if (force || supSig !== lastSupportSig) {
        lastSupportSig = supSig;
        elSupportList.innerHTML = '';
        for (const sup of Object.values(SUPPORTS)) {
          const cd = Math.ceil(state.supportCooldowns[sup.id] || 0);
          const ready = E.canUseSupport(sup.id);
          const isTargeting = cursorTool?.mode === sup.id;
          const mins = Math.floor(cd / 60);
          const secs = String(cd % 60).padStart(2, '0');
          const cdLabel = cd > 0 ? `${mins}:${secs}` : 'PRÊT';
          const btn = document.createElement('button');
          btn.className = `support-btn${isTargeting ? ' active-target' : ''}`;
          btn.disabled = !ready;
          btn.title = sup.desc;
          btn.innerHTML = `
            <div>
              <div class="row-main">${sup.icon} ${sup.name}</div>
              <div class="row-sub">${isTargeting ? 'Cliquez sur la carte pour déclencher !' : sup.desc}</div>
            </div>
            <span class="support-pill">${cdLabel}</span>
          `;
          btn.addEventListener('click', () => {
            setCursorTool(sup.id, sup.radius);
          });
          elSupportList.appendChild(btn);
        }
      }
    }
  }

  // --- ÉVÉNEMENTS RÉSEAU ---
  window.Network.net.onStatusChange = (status, text) => {
    updateNetworkBadge(status, text);
  };

  window.Network.net.onCommandReceived = (cmd) => {
    window.GameEngine.applyCommand(cmd);
  };

  window.Network.net.onSnapshotReceived = (snap) => {
    window.GameEngine.applyNetworkSnapshot(snap);
  };

  window.Network.net.onConnected = () => {
    lobbyOpen = false;
    elLobbyOverlay.classList.add('hidden');
    if (window.Network.net.mode === 'host') {
      window.GameEngine.resetBattle();
      window.GameEngine.state.paused = false;
      window.Network.sendSnapshot(window.GameEngine.getNetworkSnapshot());
    }
    window.Renderer.camera.x = 340;
    window.Renderer.camera.y = 340;
    syncRoleForMultiplayer();
    refreshHUD(true);
  };

  window.Network.net.onDisconnected = () => {
    window.GameEngine.showBanner('⚠️ Connexion interrompue avec ton ami.', 4.0);
    refreshHUD(true);
  };

  // --- BOUTONS LOBBY ---
  btnHostRoom.addEventListener('click', () => {
    const code = window.Network.hostRoom();
    if (code) {
      elHostCodeValue.textContent = code;
      elHostCodeBox.classList.remove('hidden');
    }
  });

  btnCopyCode.addEventListener('click', () => {
    const code = elHostCodeValue.textContent;
    if (navigator.clipboard && code) {
      navigator.clipboard.writeText(code).catch(() => {});
      btnCopyCode.textContent = '✅ Copié !';
      setTimeout(() => (btnCopyCode.textContent = '📋 Copier'), 1500);
    }
  });

  btnJoinRoom.addEventListener('click', () => {
    window.Network.joinRoom(inputRoomCode.value);
  });

  inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') window.Network.joinRoom(inputRoomCode.value);
  });

  btnPlaySolo.addEventListener('click', () => {
    window.Network.disconnect();
    elHostCodeBox.classList.add('hidden');
    lobbyOpen = false;
    elLobbyOverlay.classList.add('hidden');
    window.GameEngine.resetBattle('coop');
    window.GameEngine.state.paused = false;
    applyRoleUI('commander');
    refreshHUD(true);
  });

  btnPlayPvp.addEventListener('click', () => {
    window.Network.disconnect();
    elHostCodeBox.classList.add('hidden');
    lobbyOpen = false;
    elLobbyOverlay.classList.add('hidden');
    window.GameEngine.resetBattle('pvp');
    window.GameEngine.state.paused = false;
    applyRoleUI('commander');
    refreshHUD(true);
  });

  btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    elSettingsDropdown.classList.toggle('hidden');
  });

  window.addEventListener('click', (e) => {
    if (!elSettingsDropdown.classList.contains('hidden') && !elSettingsDropdown.contains(e.target) && e.target !== btnSettings) {
      elSettingsDropdown.classList.add('hidden');
    }
  });

  btnLobby.addEventListener('click', () => {
    elSettingsDropdown.classList.add('hidden');
    lobbyOpen = !lobbyOpen;
    elLobbyOverlay.classList.toggle('hidden', !lobbyOpen);
  });

  // --- SOURIS SUR LE CANVAS ---
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    if (lobbyOpen) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Clics sur la Carte Backlane ("Le Domaine" de l'Intendant)
    if (isViewingBacklane()) {
      if (e.button === 2) {
        selectedBuildType = null;
        selectedBacklaneBuildingId = null;
        refreshHUD(true);
        return;
      }
      if (e.button === 0) {
        const tilePos = window.Renderer.screenToBacklaneTile(canvas, sx, sy);
        if (!tilePos) return;
        if (selectedBuildType) {
          dispatchCommand({
            type: 'placeBuilding',
            typeId: selectedBuildType,
            tx: tilePos.tx,
            ty: tilePos.ty,
          });
          selectedBacklaneBuildingId = null;
          refreshHUD(true);
        } else {
          // Sélectionne un bâtiment existant pour l'Améliorer ou le Vendre !
          const BDEFS = window.Backlane.BUILDING_DEFS;
          const hit = window.GameEngine.state.backlaneBuildings.find((b) => {
            const d = BDEFS[b.typeId];
            return d && tilePos.tx >= b.tx && tilePos.tx < b.tx + d.w && tilePos.ty >= b.ty && tilePos.ty < b.ty + d.h;
          });
          selectedBacklaneBuildingId = hit ? hit.id : null;
          refreshHUD(true);
        }
      }
      return;
    }

    const world = window.Renderer.screenToWorld(canvas, sx, sy);

    if (e.button === 1) {
      isPanning = true;
      panLast = { x: sx, y: sy };
      return;
    }

    // Clic gauche sur la minimap : déplace la caméra directement
    if (e.button === 0) {
      const mmWorld = window.Renderer.minimapClickToWorld(canvas, sx, sy);
      if (mmWorld) {
        isMinimapDragging = true;
        window.Renderer.camera.x = mmWorld.x;
        window.Renderer.camera.y = mmWorld.y;
        return;
      }
    }

    // Clic droit : démarre un potentiel glissé de rotation 3D (Broken Arrow) ; si relâché sans glisser -> ordre tactique !
    if (e.button === 2) {
      if (cursorTool) {
        cursorTool = null;
        btnRallyPoint.classList.remove('active');
        refreshHUD(true);
        return;
      }
      rightDrag = { startX: sx, startY: sy, lastX: sx, lastY: sy, moved: false };
      return;
    }

    // Si un outil de ciblage est actif (Soutien Intendant, Ralliement ou Ping)
    if (e.button === 0 && cursorTool) {
      const mode = cursorTool.mode;
      if (mode === 'rally') {
        dispatchCommand({ type: 'setRally', x: world.x, y: world.y });
      } else if (mode === 'ping') {
        dispatchCommand({
          type: 'ping',
          x: world.x,
          y: world.y,
          label: window.GameEngine.state.activeViewRole === 'commander' ? 'Besoin de soutien !' : 'Frappe / Renfort ici !',
          color: window.GameEngine.state.activeViewRole === 'commander' ? '#60a5fa' : '#f2c14e',
        });
      } else {
        dispatchCommand({ type: 'support', supportId: mode, x: world.x, y: world.y });
      }
      cursorTool = null;
      btnRallyPoint.classList.remove('active');
      refreshHUD(true);
      return;
    }

    if (e.button === 0 && e.altKey) {
      dispatchCommand({
        type: 'ping',
        x: world.x,
        y: world.y,
        label: window.GameEngine.state.activeViewRole === 'commander' ? 'Besoin de soutien !' : 'Renfort ici !',
        color: window.GameEngine.state.activeViewRole === 'commander' ? '#60a5fa' : '#f2c14e',
      });
      return;
    }

    if (window.GameEngine.state.activeViewRole === 'commander' && e.button === 0) {
      dragBox = { x1: sx, y1: sy, x2: sx, y2: sy, shift: e.shiftKey };
    }
  });

  function handleRightClickOrder(sx, sy, appendQueue = false) {
    const world = window.Renderer.screenToWorld(canvas, sx, sy);
    if (window.GameEngine.state.activeViewRole === 'commander') {
      const selected = getSelectedAllies();
      if (selected.length === 0) return;

      if (!appendQueue) {
        const clickedBld = window.GameMap.findBuildingAt(world.x, world.y);
        if (clickedBld) {
          if (clickedBld.garrisonable && clickedBld.team === 'ally') {
            const garrisonable = selected.find((r) => r.def.canGarrison);
            if (garrisonable) {
              if (window.SoundFX) window.SoundFX.playOrder('defend');
              dispatchCommand({ type: 'garrison', regId: garrisonable.id, buildingId: clickedBld.id });
              refreshHUD(true);
              return;
            }
          } else if (clickedBld.team === 'enemy') {
            if (window.SoundFX) window.SoundFX.playOrder('attack');
            for (const reg of selected) {
              dispatchCommand({ type: 'attackBuilding', regId: reg.id, buildingId: clickedBld.id });
            }
            refreshHUD(true);
            return;
          }
        }

        let clickedEnemy = null;
        let bestDist = 30;
        for (const reg of window.GameEngine.state.regiments) {
          if (!reg.alive || reg.team !== 'enemy') continue;
          const d = Math.hypot(reg.x - world.x, reg.y - world.y);
          if (d < bestDist) { bestDist = d; clickedEnemy = reg; }
        }

        if (clickedEnemy) {
          if (window.SoundFX) window.SoundFX.playOrder('attack');
          for (const reg of selected) {
            dispatchCommand({ type: 'target', regId: reg.id, targetId: clickedEnemy.id });
          }
          refreshHUD(true);
          return;
        }
      }

      if (window.SoundFX) window.SoundFX.playOrder('move');
      const count = selected.length;
      selected.forEach((reg, idx) => {
        const angle = (idx / Math.max(1, count)) * Math.PI * 2;
        const spread = count === 1 ? 0 : 20;
        dispatchCommand({
          type: 'move',
          regId: reg.id,
          x: world.x + Math.cos(angle) * spread,
          y: world.y + Math.sin(angle) * spread,
          append: appendQueue,
        });
      });
      refreshHUD(true);
    } else {
      dispatchCommand({ type: 'setRally', x: world.x, y: world.y });
    }
  }

  window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    lastMouseScreen = { x: sx, y: sy };
    lastMouseWorld = window.Renderer.screenToWorld(canvas, sx, sy);
    if (cursorTool) cursorTool.world = lastMouseWorld;

    if (isMinimapDragging) {
      const mmWorld = window.Renderer.minimapClickToWorld(canvas, sx, sy);
      if (mmWorld) {
        window.Renderer.camera.x = mmWorld.x;
        window.Renderer.camera.y = mmWorld.y;
      }
      return;
    }

    // Rotation & Inclinaison 3D de la caméra (Clic droit glissé façon Broken Arrow)
    if (rightDrag) {
      const dx = sx - rightDrag.lastX;
      const dy = sy - rightDrag.lastY;
      if (Math.hypot(sx - rightDrag.startX, sy - rightDrag.startY) > 9) {
        rightDrag.moved = true;
      }
      if (rightDrag.moved) {
        // Sens naturel : glisser vers la droite tourne la vue vers la droite
        window.Renderer.camera.yaw -= dx * 0.008;
        window.Renderer.camera.pitch = Math.max(
          window.Renderer.camera.minPitch,
          Math.min(window.Renderer.camera.maxPitch, window.Renderer.camera.pitch + dy * 0.003)
        );
      }
      rightDrag.lastX = sx;
      rightDrag.lastY = sy;
      return;
    }

    if (isPanning) {
      const cam = window.Renderer.camera;
      const dRx = -(sx - panLast.x) / cam.zoom;
      const dRy = -(sy - panLast.y) / (cam.pitch * cam.zoom);
      const cY = Math.cos(cam.yaw);
      const sY = Math.sin(cam.yaw);
      cam.x += dRx * cY + dRy * sY;
      cam.y += -dRx * sY + dRy * cY;
      panLast = { x: sx, y: sy };
      return;
    }

    if (dragBox) {
      dragBox.x2 = sx;
      dragBox.y2 = sy;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2 && rightDrag) {
      const wasDrag = rightDrag.moved;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      rightDrag = null;
      if (!wasDrag) {
        handleRightClickOrder(sx, sy, e.shiftKey);
      }
      return;
    }
    if (e.button === 0 && isMinimapDragging) {
      isMinimapDragging = false;
      return;
    }
    if (e.button === 1) {
      isPanning = false;
      return;
    }
    if (e.button === 0 && dragBox) {
      const w = Math.abs(dragBox.x2 - dragBox.x1);
      const h = Math.abs(dragBox.y2 - dragBox.y1);
      const allies = window.GameEngine.state.regiments.filter((r) => r.alive && r.team === 'ally');

      if (!dragBox.shift) {
        allies.forEach((r) => (r.selected = false));
      }

      if (w < 6 && h < 6) {
        const world = window.Renderer.screenToWorld(canvas, dragBox.x2, dragBox.y2);
        let best = null;
        let bestDist = 32;
        for (const r of allies) {
          const d = Math.hypot(r.x - world.x, r.y - world.y);
          if (d < bestDist) {
            bestDist = d;
            best = r;
          }
        }
        if (best) {
          inspectedEnemyId = null;
          best.selected = true;
          if (window.SoundFX) window.SoundFX.playUnitSelect(best.typeId);
        } else {
          // Aucun allié cliqué -> vérifie si on clique sur une unité ennemie visible pour l'inspecter (lecture seule) !
          let bestEnemy = null;
          let bestEDist = 32;
          for (const r of window.GameEngine.state.regiments) {
            if (!r.alive || r.team !== 'enemy') continue;
            if (!window.GameMap.isVisibleWorld(r.x, r.y)) continue;
            const d = Math.hypot(r.x - world.x, r.y - world.y);
            if (d < bestEDist) { bestEDist = d; bestEnemy = r; }
          }
          inspectedEnemyId = bestEnemy ? bestEnemy.id : null;
        }
      } else {
        inspectedEnemyId = null;
        // Sélection par cadre en coordonnées écran (100% précise en 3D isométrique !)
        const minX = Math.min(dragBox.x1, dragBox.x2);
        const maxX = Math.max(dragBox.x1, dragBox.x2);
        const minY = Math.min(dragBox.y1, dragBox.y2);
        const maxY = Math.max(dragBox.y1, dragBox.y2);
        let firstSelected = null;
        for (const r of allies) {
          const elev = window.GameMap.getElevationWorld(r.x, r.y);
          const sp = window.Renderer.worldToScreen(canvas, r.x, r.y, elev);
          if (sp.x >= minX && sp.x <= maxX && sp.y >= minY && sp.y <= maxY) {
            r.selected = true;
            if (!firstSelected) firstSelected = r;
          }
        }
        if (firstSelected && window.SoundFX) window.SoundFX.playUnitSelect(firstSelected.typeId);
      }

      dragBox = null;
      refreshHUD(true);
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const cam = window.Renderer.camera;
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom * factor));
  }, { passive: false });

  // --- CLAVIER ---
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === inputRoomCode) return;
    keys[e.code] = true;
    if (e.code === 'Tab' && !window.Network.isMultiplayer()) {
      e.preventDefault();
      const next = window.GameEngine.state.activeViewRole === 'commander' ? 'steward' : 'commander';
      setActiveViewRole(next);
    }
    if (e.code === 'Escape' && (cursorTool || selectedBuildType)) {
      cursorTool = null;
      selectedBuildType = null;
      btnRallyPoint.classList.remove('active');
      refreshHUD(true);
    }
    if (window.GameEngine.state.activeViewRole === 'commander') {
      if (e.code === 'Digit1' || e.code === 'Numpad1') applyStanceToSelected('attack');
      if (e.code === 'Digit2' || e.code === 'Numpad2') applyStanceToSelected('defend');
      if (e.code === 'Digit3' || e.code === 'Numpad3') applyStanceToSelected('retreat');
    }
    if (e.code === 'KeyC' && !lobbyOpen) {
      window.Renderer.camera.yaw = Math.PI / 4;
      window.Renderer.camera.pitch = 0.52;
    }
    if (e.code === 'Space' && !lobbyOpen) {
      e.preventDefault();
      dispatchCommand({ type: 'togglePause' });
      refreshHUD(true);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  // --- BOUTONS HUD ---
  btnSound.addEventListener('click', () => {
    const muted = window.SoundFX.toggleMute();
    btnSound.textContent = muted ? '🔇' : '🔊';
  });
  btnViewCmd.addEventListener('click', () => setActiveViewRole('commander'));
  btnViewStw.addEventListener('click', () => setActiveViewRole('steward'));
  btnPing.addEventListener('click', () => setCursorTool('ping', 18));
  btnRallyPoint.addEventListener('click', () => setCursorTool('rally', 14));
  btnStewardMapToggle.addEventListener('click', () => {
    stewardMapMode = stewardMapMode === 'backlane' ? 'front' : 'backlane';
    selectedBuildType = null;
    selectedBacklaneBuildingId = null;
    cursorTool = null;
    refreshHUD(true);
  });
  btnSendCart.addEventListener('click', () => {
    dispatchCommand({ type: 'sendSupplyCart' });
    refreshHUD(true);
  });
  btnSkipDeploy.addEventListener('click', () => {
    dispatchCommand({ type: 'skipDeploy' });
    refreshHUD(true);
  });

  stanceButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyStanceToSelected(btn.dataset.stance));
  });

  btnPause.addEventListener('click', () => {
    elSettingsDropdown.classList.add('hidden');
    dispatchCommand({ type: 'togglePause' });
    refreshHUD(true);
  });

  btnSave.addEventListener('click', () => {
    elSettingsDropdown.classList.add('hidden');
    window.GameEngine.saveGame(false);
    refreshHUD(true);
  });

  btnLoad.addEventListener('click', () => {
    elSettingsDropdown.classList.add('hidden');
    if (window.GameEngine.loadGame()) {
      if (window.Network.net.mode === 'host') {
        window.Network.sendSnapshot(window.GameEngine.getNetworkSnapshot());
      }
      refreshHUD(true);
    }
  });

  btnNextRound.addEventListener('click', () => {
    dispatchCommand({ type: 'nextRound' });
    refreshHUD(true);
  });

  function restart() {
    dispatchCommand({ type: 'reset' });
    window.Renderer.camera.x = 340;
    window.Renderer.camera.y = 340;
    if (!window.Network.isMultiplayer()) {
      applyRoleUI('commander');
    }
    refreshHUD(true);
  }

  btnReset.addEventListener('click', () => {
    elSettingsDropdown.classList.add('hidden');
    restart();
  });
  btnEndRestart.addEventListener('click', restart);

  // --- INIT & BOUCLE ---
  window.Sprites.init();
  window.GameMap.build();
  window.Backlane.buildMap();
  window.Renderer.bakeStaticMap();
  resize();
  window.addEventListener('resize', resize);

  window.GameEngine.resetBattle();
  window.GameEngine.state.paused = true; // En pause tant que le Lobby est ouvert
  window.Renderer.camera.x = 310;
  window.Renderer.camera.y = 240;
  applyRoleUI('commander');
  refreshHUD(true);

  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!lobbyOpen) {
      // Déplacement caméra parfaitement aligné avec l'angle yaw actuel de la caméra 3D !
      const cam = window.Renderer.camera;
      const camSpeed = (240 / cam.zoom) * dt;
      let moveRight = 0;
      let moveDown = 0;
      if (keys.KeyW || keys.ArrowUp) moveDown -= 1;
      if (keys.KeyS || keys.ArrowDown) moveDown += 1;
      if (keys.KeyA || keys.ArrowLeft) moveRight -= 1;
      if (keys.KeyD || keys.ArrowRight) moveRight += 1;
      if (moveRight !== 0 || moveDown !== 0) {
        const cY = Math.cos(cam.yaw);
        const sY = Math.sin(cam.yaw);
        const rx = moveRight * camSpeed;
        const ry = (moveDown * camSpeed) / cam.pitch;
        cam.x += rx * cY + ry * sY;
        cam.y += -rx * sY + ry * cY;
      }
    }

    // L'Invité (client) reçoit l'état depuis l'Hôte ; Solo & Hôte simulent localement
    if (window.Network.net.mode !== 'client') {
      window.GameEngine.update(dt);
    }

    // L'Hôte diffuse un snapshot compact (~15 Hz) à l'Invité
    if (window.Network.net.mode === 'host' && window.Network.net.status === 'connected') {
      netSyncTimer += dt;
      if (netSyncTimer >= 0.065) {
        netSyncTimer = 0;
        window.Network.sendSnapshot(window.GameEngine.getNetworkSnapshot());
      }
    }

    if (isViewingBacklane()) {
      window.Renderer.renderBacklane(canvas, ctx, selectedBuildType, lastMouseScreen, selectedBacklaneBuildingId);
    } else {
      window.Renderer.render(canvas, ctx, dragBox, cursorTool);
    }

    hudTimer += dt;
    if (hudTimer >= 0.2) {
      hudTimer = 0;
      refreshHUD(false);
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
