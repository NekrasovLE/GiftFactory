// Copyright NekrasovLE. All Rights Reserved.
// Registration UI, zoomed thumbnails, HUD, unobstructed order card, station-bound deck & overlays

import { sfx } from '/js/audio.js';
import { patternCanvases } from './assets.js';
import { STATIONS, WRAP_COLORS, WRAP_PATTERNS } from './config.js';
import {
  getSelectedGift,
  handleOptionClick,
  resetConveyorQueue,
  setBeltDriveMode,
  spawnGiftOnBelt,
  triggerBeltReverse,
  triggerShredder,
} from './conveyor.js';
import { openPixelStampModal } from './minigames.js';
import { sendRegister, wsSend } from './net.js';
import { beltToCanvas, spawnCallout, spawnParticles } from './renderer.js';
import {
  el,
  findStationOption,
  game,
  getSelectedColor,
  getSelectedPattern,
  isJunior,
  isWaitingForStart,
  playerId,
  profile,
  rotatePlayerId,
  serverState,
  writeStorage,
} from './state.js';

let uiHooks = {};
export function setUiHooks(nextHooks) {
  uiHooks = { ...uiHooks, ...nextHooks };
}

const patternThumbCanvases = new Map();

export function setFotonMood(mood, durationMs = 1800) {
  game.fotonMood = mood;
  game.fotonMoodUntil = performance.now() + durationMs;
  game.fotonPop = 1;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function updateWsIndicator() {
  if (!el.wsStatusDot) return;
  el.wsStatusDot.classList.toggle('is-online', serverState.connected);
  el.wsStatusDot.title = serverState.connected
    ? 'Подключено к серверу фабрики'
    : 'Автономный режим (сервер недоступен)';
}

export function updateShiftOverlays() {
  const waiting = game.started && !game.editingProfile && isWaitingForStart();
  if (el.lobbyWaitOverlay) {
    el.lobbyWaitOverlay.hidden = !waiting;
    if (waiting) {
      const heroName = (profile.name || 'Инженер').trim() || 'Инженер';
      if (el.lobbyWaitSubtitle) {
        el.lobbyWaitSubtitle.textContent =
          `Инженер ${heroName}, твой конвейер подключён! Как только преподаватель нажмёт «СТАРТ СМЕНЫ», игра начнётся у всех одновременно.`;
      }
      if (el.lobbyWaitCount) {
        el.lobbyWaitCount.textContent = `Подключено инженеров: ${Math.max(1, serverState.onlineLaptops || 1)}`;
      }
    }
  }
  if (el.pauseOverlay) {
    el.pauseOverlay.hidden = !(game.started && !game.editingProfile && serverState.paused && !waiting);
  }
  if (el.specialOrderVignette) {
    el.specialOrderVignette.hidden = !(
      game.started &&
      !game.editingProfile &&
      serverState.specialOrderActive &&
      !serverState.paused &&
      !waiting
    );
  }
  if (el.challengePill) {
    const ch = serverState.teamChallenge;
    const showCh = Boolean(
      game.started &&
        !game.editingProfile &&
        !waiting &&
        !serverState.paused &&
        serverState.phase === 'PLAYING' &&
        ch &&
        ch.active
    );
    el.challengePill.hidden = !showCh;
    if (showCh && el.challengeText) {
      const prog = Math.max(0, Number(ch.progress) || 0);
      const tgt = Math.max(1, Number(ch.target) || 1);
      const sec = Math.max(0, Math.round(Number(ch.remainingSeconds) || 0));
      const kindLbl = ch.kind === 'gold' ? '✨ Золотые' : '🎯 Подарки';
      el.challengeText.textContent = `${kindLbl}: ${prog}/${tgt} • ${sec}с (+${ch.rewardPct || 8}%)`;
    }
  }
}

export function syncMuteButton() {
  const muted = sfx.isMuted();
  el.btnMute.classList.toggle('is-muted', muted);
  el.iconSoundOn.hidden = muted;
  el.iconSoundOff.hidden = !muted;
}

export function updateHud() {
  const pct = Math.max(0, Math.min(100, Math.round(serverState.progressPct)));
  el.hudCapsuleFill.style.width = `${pct}%`;
  el.hudCapsulePct.textContent = `${pct}%`;

  el.hudTimer.textContent = formatTime(serverState.remainingSeconds);
  el.hudGifts.textContent = String(game.giftsSent);
  el.hudComboVal.textContent = `x${game.combo}`;

  el.hudComboPill.classList.toggle('is-hot', game.combo >= 2 && game.combo < 3);
  el.hudComboPill.classList.toggle('is-gold', game.combo >= 3);

  el.btnShield.disabled = !game.shieldReady;
  el.btnShield.classList.toggle('is-ready', game.shieldReady);

  const bossActive = game.bossStorm.active;
  const isMega = bossActive && Number(game.bossStorm.bossPhase) === 2;
  el.hudBar.classList.toggle('is-boss-storm', bossActive);
  el.hudBar.classList.toggle('is-mega-boss', isMega);
  el.hudNormalWrap.hidden = bossActive;
  el.hudBossWrap.hidden = !bossActive;
  if (bossActive) {
    const hp = Math.max(0, Math.round(game.bossStorm.hp));
    const maxHp = Math.max(1, Math.round(game.bossStorm.maxHp));
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    const contrib = Math.max(0, Number(game.bossStorm.contributorsCount) || 0);
    const req = Math.max(1, Number(game.bossStorm.requiredContributors) || 1);
    const teamReady = Boolean(game.bossStorm.teamReady) || contrib >= req;
    el.hudBossLabel.textContent = isMega
      ? `🔥 ФАЗА 2 • МЕГА-ВИРУС ОМЕГА: ${hp} / ${maxHp} HP`
      : `БОСС ВИРУС: ${hp} / ${maxHp} HP`;
    el.hudBossFill.style.width = `${hpPct}%`;
    if (el.hudBossTeam) {
      el.hudBossTeam.textContent = teamReady ? `👥 ${contrib} / ${req} ✓` : `👥 ${contrib} / ${req}`;
      el.hudBossTeam.classList.toggle('is-ready', teamReady);
      el.hudBossTeam.classList.toggle('is-locked', !teamReady);
    }
    if (el.hudBossHint) {
      if (hp <= 1 && !teamReady) {
        const left = Math.max(1, req - contrib);
        el.hudBossHint.textContent = `ЩИТ! Зови ещё ${left} друзей!`;
      } else if (isMega) {
        el.hudBossHint.textContent = 'Пройди 5 препятствий = −3 HP!';
      } else {
        el.hudBossHint.textContent = 'Кликай мышкой по дронам Вируса!';
      }
    }
  }

  if (serverState.paused) {
    el.hudModePill.hidden = false;
    el.hudModePill.textContent = 'ПАУЗА';
    el.hudModePill.className = 'hud-mode-pill is-paused';
  } else if (serverState.phase === 'FINAL_STORM') {
    el.hudModePill.hidden = false;
    el.hudModePill.textContent = 'ФИНАЛЬНЫЙ ШТУРМ';
    el.hudModePill.className = 'hud-mode-pill is-storm';
  } else if (serverState.phase === 'LOBBY') {
    el.hudModePill.hidden = false;
    el.hudModePill.textContent = 'ОЖИДАНИЕ СТАРТА';
    el.hudModePill.className = 'hud-mode-pill';
  } else {
    el.hudModePill.hidden = true;
  }
}

export function spawnVictoryConfetti() {
  const colors = ['#ffd54f', '#38e8ff', '#5af7d0', '#f472b6', '#4ade80', '#fb923c', '#ffffff'];
  game.victoryConfetti = [];
  for (let i = 0; i < 110; i++) {
    game.victoryConfetti.push({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.6,
      vx: (Math.random() - 0.5) * 90,
      vy: 85 + Math.random() * 140,
      w: 6 + Math.random() * 7,
      h: 8 + Math.random() * 9,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 7,
      color: colors[i % colors.length],
    });
  }
}

export function showVictory(totalCount) {
  uiHooks.onBeforeVictory?.();
  if (el.iceFreezeLayer) el.iceFreezeLayer.hidden = true;
  if (el.challengePill) el.challengePill.hidden = true;
  if (game.iceFreeze) {
    game.iceFreeze.active = false;
    game.iceFreeze.shardsLeft = 0;
  }
  game.editingProfile = false;
  if (el.btnStartShift) el.btnStartShift.textContent = 'НАЧАТЬ СМЕНУ!';
  if (el.regOverlay) el.regOverlay.classList.add('is-hidden');
  if (el.app) el.app.classList.remove('is-registering');
  game.victoryShown = true;
  const pct = Math.max(0, Math.min(100, Math.round(serverState.progressPct || 0)));
  if (el.victoryKicker) {
    el.victoryKicker.textContent =
      pct >= 100
        ? 'ДИПЛОМ ГЕРОЯ ФАБРИКИ • КОЛБА 100%'
        : `ДИПЛОМ ГЕРОЯ ФАБРИКИ • КОЛБА ${pct}%`;
  }
  const heroName = (profile.name || 'Инженер').trim() || 'Инженер';
  el.victoryHeroName.textContent = `Инженер ${heroName}`;
  el.victoryStatGifts.textContent = String(game.giftsSent);
  el.victoryStatCombo.textContent = `x${game.maxCombo}`;
  el.victoryStatViruses.textContent = String(game.virusesDefeated);
  el.victoryStatArts.textContent = String(game.pixelArtsDrawn);
  el.victorySummary.textContent = `Команда собрала ${totalCount} подарков! Спасибо за твой вклад в спасение Нового года!`;
  el.victoryOverlay.hidden = false;
  spawnVictoryConfetti();
  sfx.victoryFanfare();
}

export function resetRegistrationFormForNewGroup() {
  try {
    localStorage.removeItem('gf_last_name');
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem('gf_last_name');
    sessionStorage.removeItem('gf_registered');
    sessionStorage.removeItem('gf_wrap_color');
    sessionStorage.removeItem('gf_wrap_pattern');
  } catch {
    // ignore
  }
  rotatePlayerId();
  profile.name = '';
  profile.registered = false;
  game.editingProfile = false;
  if (el.btnStartShift) el.btnStartShift.textContent = 'НАЧАТЬ СМЕНУ!';
  if (el.regName) {
    el.regName.value = '';
    setTimeout(() => {
      try {
        el.regName.focus();
      } catch {
        // ignore
      }
    }, 60);
  }
  if (el.engineerChip) el.engineerChip.hidden = true;
  if (el.regGreeting) el.regGreeting.textContent = 'ПРИВЕТ, ИНЖЕНЕР!';
  syncRegistrationSelections();
}

export function activateShield() {
  if (!game.shieldReady) return;
  game.shieldReady = false;
  game.shieldWave = 1;
  sfx.shield();
  setFotonMood('fly', 2000);

  wsSend({
    type: 'ASSIST_NEIGHBOR',
    playerId,
  });

  const pt = beltToCanvas(0.54, 0.72);
  spawnParticles(pt.x, pt.y - 30, 32, '#5af7d0');
  spawnCallout(pt.x, pt.y - 75, 'ЩИТ ОТПРАВЛЕН ДРУГУ!', '#5af7d0');
  updateHud();
}

// ==================== REGISTRATION UI ====================

export function initRegistrationUI() {
  el.regName.value = profile.name;
  updateGreeting();

  el.regColorRow.innerHTML = '';
  WRAP_COLORS.forEach((col) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-sphere';
    btn.dataset.colorId = col.id;
    btn.setAttribute('aria-label', col.name);
    btn.title = col.name;
    btn.style.setProperty('--sphere-color', col.hex);
    btn.style.setProperty('--sphere-light', col.light);
    btn.style.setProperty('--sphere-dark', col.dark);
    btn.addEventListener('click', () => {
      profile.wrapColorId = col.id;
      game.previewPulse = 1;
      sfx.select();
      syncRegistrationSelections();
    });
    el.regColorRow.appendChild(btn);
  });

  el.regPatternGrid.innerHTML = '';
  WRAP_PATTERNS.forEach((pat) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'pattern-card';
    card.dataset.patternId = pat.id;

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'pattern-thumb-wrap';

    const canvas = document.createElement('canvas');
    canvas.className = 'pattern-thumb-canvas';
    canvas.width = 160;
    canvas.height = 116;
    patternThumbCanvases.set(pat.id, canvas);

    thumbWrap.appendChild(canvas);

    const lbl = document.createElement('span');
    lbl.className = 'pattern-card-label';
    lbl.textContent = pat.label;

    card.appendChild(thumbWrap);
    card.appendChild(lbl);

    card.addEventListener('click', () => {
      profile.wrapPatternId = pat.id;
      game.previewPulse = 1;
      sfx.select();
      syncRegistrationSelections();
    });

    el.regPatternGrid.appendChild(card);
  });

  el.regName.addEventListener('input', () => {
    profile.name = el.regName.value.slice(0, 16);
    updateGreeting();
  });

  el.regName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (typeof el.regName.blur === 'function') el.regName.blur();
    }
  });

  el.btnStartShift.addEventListener('click', startShift);
  if (el.btnEditProfileLobby) {
    el.btnEditProfileLobby.addEventListener('click', openProfileEditor);
  }
  if (el.engineerChip) {
    el.engineerChip.addEventListener('click', openProfileEditor);
  }
  if (el.btnVictoryClose) {
    el.btnVictoryClose.addEventListener('click', () => {
      el.victoryOverlay.hidden = true;
      sfx.click();
    });
  }

  syncRegistrationSelections();
}

function updateGreeting() {
  const clean = (profile.name || '').trim();
  el.regGreeting.textContent = clean ? `ПРИВЕТ, ${clean.toUpperCase()}!` : 'ПРИВЕТ, ИНЖЕНЕР!';
}

export function syncRegistrationSelections() {
  const color = getSelectedColor();
  const pat = getSelectedPattern();

  el.regColorName.textContent = color.name;
  el.regPatternName.textContent = `Выбрано: ${pat.label}`;
  el.regPreviewCaption.textContent = `${color.name} • ${pat.label} • Золотой бант`;

  el.regColorRow.querySelectorAll('.color-sphere').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.colorId === color.id);
  });

  el.regPatternGrid.querySelectorAll('.pattern-card').forEach((card) => {
    card.classList.toggle('is-selected', card.dataset.patternId === pat.id);
  });

  redrawPatternThumbnails();
}

/**
 * Larger single-hero zoomed view per pattern card so each character is instantly readable at a glance.
 */
export function redrawPatternThumbnails() {
  const color = getSelectedColor();

  WRAP_PATTERNS.forEach((pat) => {
    const canvas = patternThumbCanvases.get(pat.id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, color.light);
    grad.addColorStop(0.28, color.hex);
    grad.addColorStop(1, color.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const pCanvas = patternCanvases.get(pat.id);
    if (pCanvas) {
      const tileSize = Math.round(Math.min(w, h) * 1.18);
      ctx.save();
      ctx.drawImage(pCanvas, (w - tileSize) * 0.5, (h - tileSize) * 0.5, tileSize, tileSize);
      ctx.restore();
    }

    const sheen = ctx.createLinearGradient(0, 0, 0, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.38, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  });
}

export function openProfileEditor() {
  if (!game.started || game.editingProfile || game.victoryShown || serverState.phase === 'VICTORY') return;
  if (
    game.bossStorm.active ||
    game.stationHack.active ||
    game.pixelModal.active ||
    game.beltVirus.active ||
    game.cyberDash.active
  ) {
    return;
  }

  game.editingProfile = true;
  el.regName.value = profile.name && profile.name !== 'Инженер' ? profile.name : '';
  profile.name = el.regName.value;
  updateGreeting();
  syncRegistrationSelections();
  if (el.btnStartShift) el.btnStartShift.textContent = 'СОХРАНИТЬ И ВЕРНУТЬСЯ!';
  el.app.classList.add('is-registering');
  el.regOverlay.classList.remove('is-hidden');
  updateShiftOverlays();
  sfx.click();
  setTimeout(() => {
    try {
      el.regName.focus();
    } catch {
      // ignore
    }
  }, 60);
}

export function startShift(silent = false) {
  if (game.started && !game.editingProfile) return;
  const wasEditing = Boolean(game.editingProfile);
  const wasAlreadyStarted = Boolean(game.started);
  const cleanName = wasEditing
    ? (el.regName.value || '').trim() || 'Инженер'
    : (el.regName.value || '').trim() || profile.name || 'Инженер';
  profile.name = cleanName;
  profile.registered = true;
  writeStorage(sessionStorage, 'gf_last_name', cleanName);
  writeStorage(sessionStorage, 'gf_registered', '1');
  writeStorage(sessionStorage, 'gf_wrap_color', profile.wrapColorId);
  writeStorage(sessionStorage, 'gf_wrap_pattern', profile.wrapPatternId);

  if (!silent) sfx.startShift();
  sendRegister();

  game.editingProfile = false;
  game.started = true;
  if (el.btnStartShift) el.btnStartShift.textContent = 'НАЧАТЬ СМЕНУ!';

  el.regOverlay.classList.add('is-hidden');
  el.app.classList.remove('is-registering');

  const color = getSelectedColor();
  el.engineerChip.hidden = false;
  el.engineerChipName.textContent = cleanName;
  el.engineerChipDot.style.background = color.hex;
  el.engineerChipDot.style.boxShadow = `0 0 8px ${color.hex}`;

  if (!wasAlreadyStarted) {
    setFotonMood('wave', 2200);
    resetConveyorQueue();
    if (serverState.phase === 'VICTORY') {
      showVictory(serverState.sessionCount);
    } else if (!isWaitingForStart()) {
      spawnGiftOnBelt();
    }
  } else if (serverState.phase === 'VICTORY') {
    showVictory(serverState.sessionCount);
  } else if (!isWaitingForStart() && game.gifts.length === 0) {
    spawnGiftOnBelt();
  }
  updateShiftOverlays();
  updateHud();
  renderOrderCard();
  renderControlDeck();
}

// ==================== ORDER CARD (UNOBSTRUCTED HORIZONTAL STRIP) ====================

export function renderOrderCard() {
  const gift = getSelectedGift();
  if (!gift || !gift.order) {
    el.orderCard.classList.remove('is-urgent');
    el.orderUrgentWrap.hidden = true;
    el.orderBadge.textContent = 'ОЖИДАНИЕ';
    if (el.orderSlotTier2Pill) el.orderSlotTier2Pill.hidden = true;
    if (el.orderSlotImg0Top) el.orderSlotImg0Top.hidden = true;
    if (el.orderSlotIcon0) el.orderSlotIcon0.classList.remove('is-stacked');
    el.orderRecipeGrid.querySelectorAll('.order-slot').forEach((slotEl) => {
      slotEl.classList.remove('is-done', 'is-active', 'is-defect', 'is-two-tier', 'is-golden-slot');
    });
    el.orderSlotLabel0.textContent = '—';
    el.orderSlotLabel1.textContent = '—';
    el.orderSlotLabel2.textContent = '—';
    return;
  }

  const ord = gift.order;
  const isGoldOrder = Boolean(ord.isCreative || serverState.specialOrderActive);
  const queueListEl = document.getElementById('order-queue-list');
  const activeOrders = game.gifts
    .filter((g) => g.state === 'moving' && g.step < STATIONS.length)
    .slice()
    .sort((a, b) => a.orderSeq - b.orderSeq)
    .slice(0, 3);
  if (queueListEl) {
    queueListEl.innerHTML = '';
    activeOrders.forEach((g) => {
      const o = g.order;
      if (!o) return;
      const isSelected = g.id === gift.id;
      const isGold = Boolean(o.isCreative || serverState.specialOrderActive);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'order-mini-card';
      if (isSelected) card.classList.add('is-active');
      if (g.isDefective) card.classList.add('is-defect');
      if (isGold) card.classList.add('is-gold');

      const boxOpt = findStationOption(0, o.boxShape);
      const tier2Opt = o.twoTier && o.tier2Shape ? findStationOption(0, o.tier2Shape) : null;
      const bowOpt = findStationOption(1, o.bowShape);
      const topOpt = !o.isCreative ? findStationOption(2, o.topper) : null;

      const stepCls = (idx) => {
        if (g.isDefective && idx === g.step) return 'is-defect';
        if (idx < g.step && !g.isDefective) return 'is-done';
        if (!g.isDefective && idx === g.step && isSelected) return 'is-current';
        return '';
      };

      const stepMark = (idx) => {
        if (g.isDefective && idx === g.step) return '<span class="om-check is-defect">≠</span>';
        if (idx < g.step && !g.isDefective) return '<span class="om-check">✓</span>';
        return '';
      };

      const shapeHtml =
        tier2Opt && boxOpt
          ? `<span class="om-icon om-double"><img src="${boxOpt.iconSrc}" alt="${boxOpt.label}" draggable="false" /><span class="om-plus">+</span><img src="${tier2Opt.iconSrc}" alt="${tier2Opt.label}" draggable="false" /></span>`
          : `<span class="om-icon">${boxOpt ? `<img src="${boxOpt.iconSrc}" alt="${boxOpt.label}" draggable="false" />` : ''}</span>`;

      const decorHtml = o.isCreative
        ? `<span class="om-icon om-pixel">★×2</span>`
        : `<span class="om-icon">${topOpt ? `<img src="${topOpt.iconSrc}" alt="" draggable="false" />` : ''}</span>`;

      card.innerHTML = `
        <span class="om-main-row">
          <span class="om-head">
            <span class="om-num">ЗАКАЗ #${g.orderSeq}</span>
            ${o.twoTier ? '<span class="om-tier-pill">2 ЭТ.</span>' : ''}
            ${isGold ? '<span class="om-gold-pill">×2</span>' : ''}
          </span>
          <span class="om-slots">
            <span class="om-slot ${tier2Opt ? 'is-double-slot' : ''} ${stepCls(0)}">${shapeHtml}${stepMark(0)}</span>
            <span class="om-slot ${stepCls(1)}"><span class="om-icon">${bowOpt ? `<img src="${bowOpt.iconSrc}" alt="" draggable="false" />` : ''}</span>${stepMark(1)}</span>
            <span class="om-slot ${stepCls(2)}">${decorHtml}${stepMark(2)}</span>
          </span>
        </span>
        <span class="om-timer-wrap" data-gift-timer-id="${g.id}">
          <span class="om-timer-track"><span class="om-timer-fill" style="width:100%"></span></span>
          <span class="om-timer-text">—</span>
        </span>
      `;
      card.addEventListener('click', () => {
        selectGift(g.id, true);
      });
      queueListEl.appendChild(card);
    });
    updateOrderTimerDom();
  }

  el.orderCard.classList.toggle('is-urgent', isGoldOrder);
  el.orderUrgentWrap.hidden = !isGoldOrder;
  el.orderBadge.textContent = isGoldOrder ? '★ ЗОЛОТОЙ ×2' : `#${gift.orderSeq}`;
  if (isGoldOrder) {
    el.orderUrgentTime.textContent = '×2';
    el.orderUrgentFill.style.width = '100%';
  }

  const slots = el.orderRecipeGrid.querySelectorAll('.order-slot');
  const slot0 = slots[0];
  const boxOpt = findStationOption(0, ord.boxShape);
  if (ord.twoTier && ord.tier2Shape) {
    const tier2Opt = findStationOption(0, ord.tier2Shape);
    if (el.orderSlotTier2Pill) el.orderSlotTier2Pill.hidden = false;
    if (slot0) slot0.classList.add('is-two-tier');
    if (el.orderSlotIcon0) el.orderSlotIcon0.classList.add('is-stacked');
    if (boxOpt) {
      el.orderSlotImg0.src = boxOpt.iconSrc;
    }
    if (tier2Opt && el.orderSlotImg0Top) {
      el.orderSlotImg0Top.src = tier2Opt.iconSrc;
      el.orderSlotImg0Top.hidden = false;
    }
    if (boxOpt && tier2Opt) {
      el.orderSlotLabel0.textContent =
        ord.boxShape === ord.tier2Shape ? `2× ${boxOpt.label}` : `${boxOpt.label}+${tier2Opt.label}`;
    }
  } else {
    if (el.orderSlotTier2Pill) el.orderSlotTier2Pill.hidden = true;
    if (slot0) slot0.classList.remove('is-two-tier');
    if (el.orderSlotIcon0) el.orderSlotIcon0.classList.remove('is-stacked');
    if (el.orderSlotImg0Top) el.orderSlotImg0Top.hidden = true;
    if (boxOpt) {
      el.orderSlotImg0.src = boxOpt.iconSrc;
      el.orderSlotLabel0.textContent = boxOpt.label;
    }
  }

  const bowOpt = findStationOption(1, ord.bowShape);
  if (bowOpt) {
    el.orderSlotImg1.src = bowOpt.iconSrc;
    el.orderSlotLabel1.textContent = bowOpt.label;
  }

  const slot2 = slots[2];
  if (ord.isCreative) {
    el.orderSlotStep2.textContent = 'АРТ ×2';
    el.orderSlotImg2.hidden = true;
    el.orderSlotPixelBadge.hidden = false;
    el.orderSlotLabel2.textContent = 'АРТ ×2';
    if (slot2) slot2.classList.add('is-golden-slot');
  } else {
    const topOpt = findStationOption(2, ord.topper);
    el.orderSlotStep2.textContent = 'ДЕКОР';
    el.orderSlotImg2.hidden = false;
    el.orderSlotPixelBadge.hidden = true;
    if (topOpt) {
      el.orderSlotImg2.src = topOpt.iconSrc;
      el.orderSlotLabel2.textContent = topOpt.label;
    }
    if (slot2) slot2.classList.remove('is-golden-slot');
  }

  slots.forEach((slotEl, idx) => {
    const isDone = idx < gift.step && !gift.isDefective;
    const isDefect = gift.isDefective && idx === gift.step;
    const isActive = !gift.isDefective && idx === gift.step && gift.state === 'moving';
    slotEl.classList.toggle('is-done', isDone);
    slotEl.classList.toggle('is-active', isActive);
    slotEl.classList.toggle('is-defect', isDefect);
    const checkEl = slotEl.querySelector('.order-slot-check');
    if (checkEl) {
      checkEl.textContent = isDefect ? '≠' : '✓';
    }
  });
}

export function updateOrderTimerDom() {
  const wraps = document.querySelectorAll('.om-timer-wrap[data-gift-timer-id]');
  if (!wraps.length) return;
  wraps.forEach((wrap) => {
    const gid = Number(wrap.dataset.giftTimerId);
    const gift = game.gifts.find((g) => g.id === gid);
    const fill = wrap.querySelector('.om-timer-fill');
    const txt = wrap.querySelector('.om-timer-text');
    if (!gift || !fill || !txt || !gift.orderTimeLimit) return;

    const left = Math.max(0, Number(gift.orderTimeLeft) || 0);
    const ratio = Math.max(0, Math.min(1, left / gift.orderTimeLimit));
    const expired = Boolean(gift.orderExpired || left <= 0);

    fill.style.width = `${(ratio * 100).toFixed(1)}%`;
    fill.classList.toggle('is-expired', expired);
    fill.classList.toggle('is-danger', !expired && ratio < 0.25);
    fill.classList.toggle('is-warn', !expired && ratio >= 0.25 && ratio < 0.5);

    txt.classList.toggle('is-expired', expired);
    txt.classList.toggle('is-danger', !expired && ratio < 0.25);
    txt.classList.toggle('is-warn', !expired && ratio >= 0.25 && ratio < 0.5);
    if (expired) {
      txt.textContent = isJunior() ? 'ДОСОБЕРИ' : 'ПРОСРОЧЕН';
    } else {
      txt.textContent = `${left.toFixed(1)}с`;
    }
  });
}

// ==================== STATION-BOUND CONTROL DECK (4 GROUPS + BELT CONTROLS) ====================

function populateStationGroupButtons(container, stationIdx, isCreativeSlot2 = false, gift = null) {
  container.innerHTML = '';
  if (isCreativeSlot2) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'deck-btn is-golden-action';
    btn.innerHTML = `
      <span class="deck-btn-icon"><img src="/assets/icons/icon_topper_star.png" alt="" draggable="false" /></span>
      <span class="deck-btn-label">★ АРТ ×2</span>
    `;
    const fireArt = () => {
      if (gift) openPixelStampModal(gift);
    };
    btn.addEventListener('pointerdown', (e) => {
      if (btn.disabled || e.button > 0) return;
      e.preventDefault();
      fireArt();
    });
    btn.addEventListener('click', (e) => {
      if (e.detail !== 0) return;
      fireArt();
    });
    container.appendChild(btn);
    return;
  }

  const st = STATIONS[stationIdx];
  st.options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'deck-btn';
    btn.dataset.stationIdx = String(stationIdx);
    btn.dataset.optionId = opt.id;
    btn.title = opt.label;
    btn.innerHTML = `
      <span class="deck-btn-icon"><img src="${opt.iconSrc}" alt="" draggable="false" /></span>
      <span class="deck-btn-label">${opt.label}</span>
    `;
    const fireOpt = () => {
      if (!btn.disabled) handleOptionClick(stationIdx, opt.id, btn);
    };
    btn.addEventListener('pointerdown', (e) => {
      if (btn.disabled || e.button > 0) return;
      e.preventDefault();
      fireOpt();
    });
    btn.addEventListener('click', (e) => {
      if (e.detail !== 0) return;
      fireOpt();
    });
    container.appendChild(btn);
  });
}

export function initControlDeckStatic() {
  populateStationGroupButtons(el.stationBtns0, 0, false, null);
  populateStationGroupButtons(el.stationBtns1, 1, false, null);
  populateStationGroupButtons(el.stationBtns2, 2, false, null);

  el.btnBeltBack.addEventListener('click', () => setBeltDriveMode('reverse'));
  el.btnBeltStop.addEventListener('click', () => setBeltDriveMode('stop'));
  el.btnBeltFwd.addEventListener('click', () => setBeltDriveMode('forward'));
  el.btnQuickReverse.addEventListener('pointerdown', (e) => {
    if (el.btnQuickReverse.disabled || e.button > 0) return;
    e.preventDefault();
    triggerBeltReverse();
  });
  el.btnQuickReverse.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    triggerBeltReverse();
  });
  el.btnShredder.addEventListener('pointerdown', (e) => {
    if (el.btnShredder.disabled || e.button > 0) return;
    e.preventDefault();
    triggerShredder();
  });
  el.btnShredder.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    triggerShredder();
  });
}

export function renderControlDeck() {
  el.deckJamBar.hidden = true;
  el.controlDeck.classList.remove('is-jammed');

  // Sync explicit conveyor belt movement buttons
  const mode = game.beltReversing ? 'reverse' : game.beltDriveMode;
  el.btnBeltBack.classList.toggle('is-active', mode === 'reverse');
  el.btnBeltStop.classList.toggle('is-active', mode === 'stop');
  el.btnBeltFwd.classList.toggle('is-active', mode === 'forward');

  const groups = [el.stationGroup0, el.stationGroup1, el.stationGroup2];
  const gift = getSelectedGift();
  const beltVirusActive = game.beltVirus.active && !game.beltVirus.shredding;
  const isDefective = Boolean(gift && gift.isDefective && gift.state === 'moving');
  const awaitReverse = Boolean(gift && gift.step === 0 && gift.tierPhase === 'await_reverse' && !gift.isDefective);
  const reversing = Boolean(gift && gift.step === 0 && gift.tierPhase === 'reversing');

  // Quick reverse button shown cleanly when 2-tier gift awaits returning to printer
  el.btnQuickReverse.hidden = !awaitReverse;

  // Update Station 2 group content dynamically (normal 3 toppers vs glowing ★ АРТ ×2)
  const creativeAtSt2 = game.gifts.find(
    (g) => g.state === 'moving' && !g.isDefective && g.step === 2 && g.order && g.order.isCreative
  );
  const creativeTarget =
    gift && gift.step === 2 && gift.order && gift.order.isCreative && !gift.isDefective ? gift : creativeAtSt2 || null;
  const isCreative = Boolean(creativeTarget);
  const wasCreative = el.stationBtns2.dataset.creative === '1';
  if (isCreative !== wasCreative || el.stationBtns2.children.length === 0) {
    el.stationBtns2.dataset.creative = isCreative ? '1' : '0';
    populateStationGroupButtons(el.stationBtns2, 2, isCreative, creativeTarget);
  } else if (isCreative && creativeTarget) {
    const artBtn = el.stationBtns2.querySelector('.is-golden-action');
    if (artBtn) {
      artBtn.onclick = () => openPixelStampModal(creativeTarget);
    }
  }

  // Clear hint highlights
  el.controlDeck.querySelectorAll('.deck-btn.is-foton-hint').forEach((b) => b.classList.remove('is-foton-hint'));

  // Every station group that has ANY gift ready to act on it is ACTIVE & clickable simultaneously!
  const canActAtStation = (idx) => {
    if (beltVirusActive || game.bowDots.active) return false;
    return game.gifts.some(
      (g) =>
        g.state === 'moving' &&
        !g.isDefective &&
        g.step === idx &&
        !(g.step === 0 && (g.tierPhase === 'await_reverse' || g.tierPhase === 'reversing'))
    );
  };

  groups.forEach((grp, idx) => {
    const isAct = canActAtStation(idx);
    grp.classList.toggle('is-active-group', isAct);
    grp.classList.toggle('is-dimmed', !isAct);
    grp.querySelectorAll('.deck-btn').forEach((btn) => {
      btn.disabled = !isAct;
    });
  });

  // Shredder group styling (lit if ANY gift is defective or belt virus active)
  const anyDefective = game.gifts.some((g) => g.isDefective && g.state === 'moving');
  const shredAlert = beltVirusActive || anyDefective;
  el.stationGroup3.classList.toggle('is-active-group', shredAlert);
  el.stationGroup3.classList.toggle('is-dimmed', false);
  el.btnShredder.classList.toggle('is-shred-alert', shredAlert);
  el.btnShredder.disabled = !beltVirusActive && (!gift || gift.state === 'shredding');

  if (beltVirusActive) {
    el.btnShredderLabel.textContent = `В ШРЕДЕР! (${game.beltVirus.hp})`;
    el.deckStatusHint.textContent = '⚠ Вирус на ленте! Кликай по кубу или В ШРЕДЕР!';
  } else if (isDefective) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '≠ Брак! Отправь коробку в шредер!';
  } else if (game.bowDots.active) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = `Обведи узор «${game.bowDots.patternName}» над подарком!`;
  } else if (awaitReverse) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '2-й этаж! Нажми «◀ ВЕРНУТЬ НА 2-Й ЭТАЖ»';
  } else if (reversing) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '◀ Лента возвращает подарок под принтер...';
  } else if (!gift) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = 'Новый подарок выезжает на ленту...';
  } else if (gift.step >= STATIONS.length || gift.state === 'sending' || gift.state === 'topper_drop') {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = 'Подарок летит в портал! Переключись на другой.';
  } else if (gift.step === 0 && gift.tierPhase === 'print_tier2') {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '1 · Выбери форму 2-го этажа!';
  } else if (gift.step === 0) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '1 · Выбери форму коробки';
  } else if (gift.step === 1) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '2 · Выбери бант и обведи узор';
  } else if (gift.step === 2 && gift.order && gift.order.isCreative) {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '3 · Нажми ★ АРТ ×2 для штампа!';
  } else {
    el.btnShredderLabel.textContent = 'В ШРЕДЕР!';
    el.deckStatusHint.textContent = '3 · Выбери финальный декор';
  }
}
