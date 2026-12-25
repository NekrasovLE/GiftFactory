// Copyright NekrasovLE. All Rights Reserved.
// Bow Connect-the-Dots, Pixel-Art Holo-Stamp, Belt Virus, 4 Station Hacks & Boss Storm

import { sfx } from '/js/audio.js';
import { imgReady, virusImages } from './assets.js';
import {
  BOW_PATTERNS,
  SCENE_UV,
  SPAM_POPUP_TEMPLATES,
  STATIONS,
  WIRE_COLORS,
} from './config.js';
import { autoSelectBestGift, getGiftById } from './conveyor.js';
import { wsSend } from './net.js';
import { beltToCanvas, getCanvasSize, spawnCallout, spawnParticles } from './renderer.js';
import {
  closeBossArcade,
  cycleNextBossGame,
  handleBossArcadeActionClick,
  handleBossArcadeCanvasClick,
  handleBossArcadePointerMove,
  renderBossArcade,
  setBossArcadeHooks,
  startBossArcade,
  updateBossArcade,
} from './boss_arcade.js';
import { el, game, isJunior, pickRandom, playerId, serverState } from './state.js';

let hooks = {};

export function setMinigameHooks(nextHooks) {
  hooks = { ...hooks, ...nextHooks };
  setBossArcadeHooks({
    updateHud: () => hooks.updateHud?.(),
    endBossStorm: (defeated, fromServer) => endBossStorm(defeated, fromServer),
  });
}

// ==================== CONVEYOR ICE FREEZE (4 CLICKABLE SHARDS) ====================

export function closeIceFreeze() {
  if (!game.iceFreeze) return;
  game.iceFreeze.active = false;
  game.iceFreeze.shardsLeft = 0;
  if (el.iceShardsStage) el.iceShardsStage.innerHTML = '';
  if (el.iceFreezeLayer) el.iceFreezeLayer.hidden = true;
}

export function startIceFreeze() {
  if (!game.started || serverState.paused || !el.iceFreezeLayer || !el.iceShardsStage) return;
  if (game.iceFreeze.active || game.bossStorm.active || game.stationHack.active || game.pixelModal.active) return;

  game.iceFreeze.active = true;
  game.iceFreeze.shardsLeft = 4;
  el.iceShardsStage.innerHTML = '';
  const spots = [
    { left: 22, top: 62 },
    { left: 41, top: 56 },
    { left: 60, top: 63 },
    { left: 78, top: 55 },
  ];
  spots.forEach((pt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ice-shard-btn';
    btn.style.left = `${pt.left + (Math.random() - 0.5) * 4}%`;
    btn.style.top = `${pt.top + (Math.random() - 0.5) * 6}%`;
    btn.setAttribute('aria-label', `Льдинка ${idx + 1}`);
    btn.innerHTML = '❄<span>КЛИК!</span>';
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!game.iceFreeze.active || btn.dataset.broken === '1') return;
      btn.dataset.broken = '1';
      btn.style.opacity = '0';
      btn.style.transform = 'translate(-50%, -50%) scale(1.28)';
      setTimeout(() => btn.remove(), 140);
      game.iceFreeze.shardsLeft = Math.max(0, game.iceFreeze.shardsLeft - 1);
      sfx.dotHit(Math.min(2, 3 - game.iceFreeze.shardsLeft));
      const { canvasW, canvasH } = getCanvasSize();
      spawnParticles((pt.left / 100) * canvasW, (pt.top / 100) * canvasH, 16, '#7dd3fc');
      if (game.iceFreeze.shardsLeft <= 0) {
        closeIceFreeze();
        sfx.shield();
        spawnCallout(canvasW * 0.5, canvasH * 0.42, '❄ ЛЁД РАЗБИТ! КОНВЕЙЕР СВОБОДЕН!', '#7dd3fc');
      }
    });
    el.iceShardsStage.appendChild(btn);
  });
  el.iceFreezeLayer.hidden = false;
  sfx.wrong();
  const { canvasW, canvasH } = getCanvasSize();
  spawnCallout(canvasW * 0.5, canvasH * 0.36, '❄ ЗАМОРОЗКА! РАЗБЕЙ 4 ЛЬДИНКИ!', '#bae6fd');
}

// ==================== STATION 1: BOW CONNECT-THE-DOTS ====================

export function closeBowDots() {
  game.bowDots.active = false;
  game.bowDots.giftId = null;
  game.bowDots.pendingBowShape = null;
  game.bowDots.dragging = false;
  game.bowDots.dots = [];
  if (!game.bossStorm.active && !game.beltVirus.active) {
    el.workshopCanvas.classList.remove('is-targeting');
  }
}

export function startBowConnectDots(gift, bowShapeId) {
  const pattern = BOW_PATTERNS[bowShapeId] || BOW_PATTERNS.classic;
  const rels = isJunior() ? pattern.juniorPoints : pattern.points;

  const isTwoTier = Boolean(gift.tier2Shape);
  const spread = isTwoTier ? 1.24 : 1.0;
  game.bowDots = {
    active: true,
    giftId: gift.id,
    pendingBowShape: bowShapeId,
    patternKey: bowShapeId,
    patternName: isTwoTier ? `${pattern.name} (2 ЭТ.)` : pattern.name,
    isTwoTier,
    ribbonColor: pattern.ribbonColor,
    coreColor: isTwoTier ? '#67e8f9' : pattern.coreColor,
    glowColor: pattern.glowColor,
    guideColor: pattern.guideColor,
    count: rels.length,
    nextIndex: 0,
    dots: rels.map((r) => ({ relX: r.relX * spread, relY: r.relY * (isTwoTier ? 1.18 : 1.0), x: 0, y: 0, hit: false })),
    dragging: false,
    pointerX: 0,
    pointerY: 0,
    snapBurst: 0,
  };

  sfx.select();
  el.workshopCanvas.classList.add('is-targeting');
  const pt = beltToCanvas(gift.x, gift.v);
  spawnCallout(
    pt.x,
    pt.y - (isTwoTier ? 176 : 136),
    isTwoTier ? `2-ЭТАЖНЫЙ БАНТ: ${pattern.name}` : `УЗОР: ${pattern.name}`,
    isTwoTier ? '#67e8f9' : pattern.ribbonColor
  );
  hooks.renderControlDeck?.();
}

export function updateBowDotsScreenCoords(map) {
  if (!game.bowDots.active) return;
  const gift = getGiftById(game.bowDots.giftId);
  if (!gift || gift.state !== 'moving') {
    closeBowDots();
    return;
  }
  const px = map.ix(gift.x);
  const py = map.iy(gift.v);
  const boxSize = Math.min(118, Math.max(64, map.sh * 0.118));
  const cy = py - boxSize * (gift.tier2Shape ? 0.68 : 0.44);
  game.bowDots.dots.forEach((d) => {
    d.x = px + d.relX * boxSize;
    d.y = cy + d.relY * boxSize;
  });
}

export function tryHitBowDot(mx, my) {
  const bd = game.bowDots;
  if (!bd.active) return false;
  const target = bd.dots[bd.nextIndex];
  if (!target) return false;

  // Generous snap radius so laptop trackpads & 6-year-olds feel great
  const hitRadius = isJunior() ? 46 : 40;
  const dist = Math.hypot(mx - target.x, my - target.y);
  if (dist <= hitRadius) {
    target.hit = true;
    sfx.dotHit(bd.nextIndex);
    spawnParticles(target.x, target.y, 16, bd.ribbonColor);
    bd.nextIndex += 1;

    if (bd.nextIndex >= bd.count) {
      const bowId = bd.pendingBowShape;
      const gift = getGiftById(bd.giftId);
      closeBowDots();
      if (gift) {
        commitBowComplete(gift, bowId);
      }
    }
    return true;
  }
  return false;
}

export function commitBowComplete(gift, bowShapeId) {
  sfx.bowSnap();
  const stAnim = game.stationsAnim[1];
  stAnim.drop = 1;
  stAnim.beam = 1;
  stAnim.flash = 1;
  stAnim.completed = true;

  gift.bowShape = bowShapeId;
  gift.bowAnim = 1;
  gift.squashAnim = 0.85;
  gift.arrivedAtStation = false;
  gift.step = 2;
  gift.stationArrivedAt = 0;

  const boxPt = beltToCanvas(gift.x, gift.v);
  spawnParticles(boxPt.x, boxPt.y - 54, 34, '#ffd54f');
  spawnParticles(boxPt.x, boxPt.y - 54, 18, '#38e8ff');
  spawnCallout(boxPt.x, boxPt.y - 96, 'БАНТ ЗАВЯЗАН!', '#ffd54f');

  // Stay locked on the current gift while moving to Station 2 (Decor / Pixel-Art)
  hooks.setFotonMood?.('point', 1200);
  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
}

// ==================== STATION 2: PIXEL-ART HOLO-STAMP MODAL ====================

export function openPixelStampModal(gift = null) {
  const targetGift = gift || hooks.getSelectedGift?.();
  if (!targetGift || !targetGift.order || !targetGift.order.pixelStamp || game.pixelModal.active) return;
  const stamp = targetGift.order.pixelStamp;
  const targetGrid = isJunior() ? stamp.juniorGrid : stamp.grid;

  game.pixelModal = {
    active: true,
    giftId: targetGift.id,
    stamp,
    targetGrid,
    paintGrid: new Array(16).fill(false),
    dragging: false,
    paintValue: true,
    completing: false,
    sessionId: (game.pixelModal.sessionId || 0) + 1,
    closeTimer: null,
  };

  el.pixelStampTitle.textContent = stamp.name;
  buildPixelStampGrids();
  updatePixelStampProgress();
  el.pixelStampModal.hidden = false;
  sfx.select();
}

export function closePixelStampModal(completed = false) {
  if (!game.pixelModal.active) return;
  clearTimeout(game.pixelModal.closeTimer);
  game.pixelModal.closeTimer = null;
  const modalGiftId = game.pixelModal.giftId;
  const modalGrid = game.pixelModal.targetGrid;
  game.pixelModal.active = false;
  game.pixelModal.giftId = null;
  game.pixelModal.dragging = false;
  el.pixelStampModal.hidden = true;

  const gift = getGiftById(modalGiftId);
  if (completed && gift && gift.order && gift.order.pixelStamp) {
    game.pixelArtsDrawn += 1;
    const stAnim = game.stationsAnim[2];
    stAnim.drop = 1;
    stAnim.beam = 1;
    stAnim.flash = 1;
    stAnim.completed = true;

    gift.pixelStamp = {
      name: gift.order.pixelStamp.name,
      grid: modalGrid,
    };
    gift.isGold = true;
    gift.squashAnim = 1;
    gift.step = 3;
    gift.state = 'sending';
    gift.sendStartU = gift.x;

    const pt = beltToCanvas(gift.x, gift.v);
    spawnParticles(pt.x, pt.y - 44, 48, '#ffd54f');
    spawnParticles(pt.x, pt.y - 44, 24, '#38e8ff');
    spawnCallout(pt.x, pt.y - 96, `✨ ШТАМП «${gift.order.pixelStamp.name}» ×2!`, '#ffd54f');
    hooks.setFotonMood?.('fly', 2200);
    autoSelectBestGift(gift.id);
    hooks.renderOrderCard?.();
    hooks.renderControlDeck?.();
  }
}

function buildPixelStampGrids() {
  const pm = game.pixelModal;
  el.pixelTargetGrid.innerHTML = '';
  el.pixelPaintGrid.innerHTML = '';

  const nudgeRightGrid = () => {
    sfx.early();
    el.pixelPaintGrid.classList.remove('is-nudge');
    void el.pixelPaintGrid.offsetWidth;
    el.pixelPaintGrid.classList.add('is-nudge');
    if (el.pixelStampProgress) {
      el.pixelStampProgress.textContent = '👉 Кликай СПРАВА в «ТВОЙ ШТАМП»!';
    }
  };

  for (let i = 0; i < 16; i++) {
    const tCell = document.createElement('div');
    tCell.className = 'pixel-cell' + (pm.targetGrid[i] ? ' is-on' : '');
    tCell.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      nudgeRightGrid();
    });
    el.pixelTargetGrid.appendChild(tCell);

    const pCell = document.createElement('button');
    pCell.type = 'button';
    pCell.className = 'pixel-cell' + (pm.targetGrid[i] ? ' is-ghost' : '');
    pCell.dataset.idx = String(i);
    pCell.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (!pm.active || pm.completing) return;
      pm.dragging = true;
      pm.paintValue = !pm.paintGrid[i];
      applyPixelPaint(i, pm.paintValue);
    });
    pCell.addEventListener('pointerenter', () => {
      if (!pm.active || !pm.dragging || pm.completing) return;
      applyPixelPaint(i, pm.paintValue);
    });
    el.pixelPaintGrid.appendChild(pCell);
  }
}

function applyPixelPaint(idx, val) {
  const pm = game.pixelModal;
  if (!pm.active || pm.completing) return;

  if (isJunior() && val && !pm.targetGrid[idx]) {
    sfx.early();
    return;
  }

  if (pm.paintGrid[idx] === val) return;
  pm.paintGrid[idx] = val;

  const cell = el.pixelPaintGrid.children[idx];
  if (cell) {
    const isTarget = Boolean(pm.targetGrid[idx]);
    cell.classList.toggle('is-on', val && isTarget);
    cell.classList.toggle('is-extra', val && !isTarget);
  }

  if (val) {
    const lit = pm.paintGrid.filter(Boolean).length;
    if (pm.targetGrid[idx]) sfx.pixelNote(lit - 1);
    else sfx.early();
  } else {
    sfx.click();
  }

  updatePixelStampProgress();
  checkPixelStampCompletion();
}

export function updatePixelStampProgress() {
  const pm = game.pixelModal;
  let targetTotal = 0;
  let matched = 0;
  let extra = 0;
  for (let i = 0; i < 16; i++) {
    if (pm.targetGrid[i]) {
      targetTotal += 1;
      if (pm.paintGrid[i]) matched += 1;
    } else if (pm.paintGrid[i]) {
      extra += 1;
    }
  }
  el.pixelStampProgress.textContent =
    extra > 0
      ? `Пиксели: ${matched} / ${targetTotal} (убери лишние красные!)`
      : `Пиксели: ${matched} / ${targetTotal}`;
}

function schedulePixelStampClose(delayMs) {
  const pm = game.pixelModal;
  if (!pm.active) return;
  clearTimeout(pm.closeTimer);
  const sid = pm.sessionId;
  pm.closeTimer = setTimeout(() => {
    if (game.pixelModal.active && game.pixelModal.sessionId === sid) {
      closePixelStampModal(true);
    }
  }, delayMs);
}

function checkPixelStampCompletion() {
  const pm = game.pixelModal;
  if (!pm.active || pm.completing) return;
  for (let i = 0; i < 16; i++) {
    if (Boolean(pm.paintGrid[i]) !== Boolean(pm.targetGrid[i])) {
      return;
    }
  }
  pm.completing = true;
  pm.dragging = false;
  sfx.stampSeal();
  schedulePixelStampClose(240);
}

// ==================== MINI-GAME 1: BELT VIRUS (3D GLITCH CUBE) ====================

export function startBeltVirus() {
  if (!game.started || serverState.paused || game.beltVirus.active) return;
  if (game.stationHack.active || game.pixelModal.active || game.bossStorm.active) return;
  const maxHp = isJunior() ? 2 : serverState.difficulty === 'overdrive' ? 4 : 3;
  game.beltVirus = {
    active: true,
    x: SCENE_UV.belt.spawnU,
    v: SCENE_UV.belt.v,
    hp: maxHp,
    maxHp,
    hitFlash: 0,
    shredding: false,
    shredTimer: 0,
    yDrop: 0,
  };
  sfx.virusAlarm();
  const pt = beltToCanvas(SCENE_UV.belt.spawnU + 0.08, SCENE_UV.belt.v);
  spawnCallout(pt.x, pt.y - 88, 'ВИРУС НА КОНВЕЙЕРЕ!', '#4ade80');
  el.workshopCanvas.classList.add('is-targeting');
  hooks.renderControlDeck?.();
}

export function hitBeltVirus(clickX = null, clickY = null) {
  const bv = game.beltVirus;
  if (!bv.active || bv.shredding) return;
  bv.hp -= 1;
  bv.hitFlash = 1;
  bv.x = Math.max(SCENE_UV.belt.spawnU, bv.x - 0.042);

  const pt = beltToCanvas(bv.x, bv.v);
  const tx = clickX !== null ? clickX : pt.x;
  const ty = clickY !== null ? clickY : pt.y - 36;

  const emitterPt = beltToCanvas(STATIONS[1].nozzleU, STATIONS[1].nozzleV);
  game.bossStorm.bolts.push({
    x1: emitterPt.x,
    y1: emitterPt.y,
    x2: pt.x,
    y2: pt.y - 34,
    life: 0.22,
    maxLife: 0.22,
  });

  sfx.virusHit();
  spawnParticles(tx, ty, 22, '#4ade80');
  spawnParticles(tx, ty, 12, '#38e8ff');

  if (bv.hp <= 0) {
    bv.shredding = true;
    bv.shredTimer = 0.55;
    game.shredderFlare = 1;
    game.virusesDefeated += 1;
    sfx.virusDefeat();
    spawnParticles(pt.x, pt.y - 32, 36, '#4ade80');
    spawnParticles(pt.x, pt.y - 32, 20, '#f87171');
    spawnCallout(pt.x, pt.y - 86, 'ВИРУС В ШРЕДЕРЕ!', '#4ade80');
    hooks.setFotonMood?.('wave', 1800);
    wsSend({ type: 'VIRUS_CLEARED', playerId, kind: 'belt_virus' });
    hooks.renderControlDeck?.();
  } else {
    spawnCallout(pt.x, pt.y - 76, `ПОПАДАНИЕ! (${bv.hp} HP)`, '#38e8ff');
    hooks.renderControlDeck?.();
  }
}

export function breachBeltVirus() {
  const bv = game.beltVirus;
  bv.active = false;
  bv.shredding = false;
  game.combo = 0;
  game.screenGlitchUntil = performance.now() + 1800;
  el.virusGlitchOverlay.hidden = false;
  sfx.virusAlarm();
  if (!game.bossStorm.active && !game.bowDots.active) {
    el.workshopCanvas.classList.remove('is-targeting');
  }
  hooks.updateHud?.();
  hooks.renderControlDeck?.();
}

// ==================== MINI-GAME 2: STATION HACK MODAL ====================

function getHackPoolForDifficulty(diff) {
  if (diff === 'junior') return ['reboot', 'spam_popups'];
  if (diff === 'senior' || diff === 'overdrive') return ['wires', 'spam_popups', 'simon_code', 'calib'];
  return ['calib', 'spam_popups', 'simon_code', 'wires'];
}

function pickNextHackMode(diff) {
  const pool = getHackPoolForDifficulty(diff);
  const candidates = pool.length > 1 ? pool.filter((m) => m !== game.lastHackMode) : pool;
  return pickRandom(candidates);
}

export function clearSimonTimers() {
  const timers = game.stationHack.simonTimers;
  if (Array.isArray(timers)) {
    timers.forEach((id) => clearTimeout(id));
  }
  game.stationHack.simonTimers = [];
}

function shuffleNonIdentity(arr) {
  const copy = arr.slice();
  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    if (copy.some((item, idx) => item.id !== arr[idx].id)) break;
  }
  return copy;
}

function flashHackVirusShock() {
  game.stationHack.shockUntil = performance.now() + 340;
  if (el.hackVirusMascot) {
    el.hackVirusMascot.src = '/assets/virus/virus_shock.png';
    setTimeout(() => {
      if (performance.now() >= game.stationHack.shockUntil && el.hackVirusMascot) {
        el.hackVirusMascot.src = '/assets/virus/virus_zap.png';
      }
    }, 350);
  }
}

export function startStationHack(forcedMode = null) {
  if (!game.started || serverState.paused || game.stationHack.active) return;
  if (game.bossStorm.active || game.beltVirus.active || game.pixelModal.active) return;

  const diff = serverState.difficulty;
  const mode = forcedMode || pickNextHackMode(diff);
  game.lastHackMode = mode;

  clearSimonTimers();

  const spamCount = isJunior() ? 3 : diff === 'overdrive' ? 6 : 5 + Math.floor(Math.random() * 2);
  const simonLen = diff === 'overdrive' ? 5 : diff === 'senior' ? 4 : 3;
  const target =
    mode === 'calib' ? 2 : mode === 'spam_popups' ? spamCount : mode === 'simon_code' ? simonLen : 3;

  game.stationHack = {
    active: true,
    mode,
    progress: 0,
    target,
    selectedLeft: null,
    draggingLeft: null,
    selectedRight: null,
    draggingRight: null,
    dragPointer: null,
    connected: {},
    rightOrder: shuffleNonIdentity(WIRE_COLORS),
    calibPos: 0.15,
    calibDir: 1,
    simonSeq: [],
    simonInputIdx: 0,
    simonPlaying: false,
    simonTimers: [],
    shockUntil: 0,
    sessionId: (game.stationHack.sessionId || 0) + 1,
    closeTimer: null,
  };

  if (el.hackVirusMascot) {
    el.hackVirusMascot.src = '/assets/virus/virus_zap.png';
  }

  sfx.virusAlarm();
  wsSend({ type: 'VIRUS_BROKEN_STATE', playerId, broken: true });

  el.hackWiresStage.hidden = mode !== 'wires';
  el.hackCalibStage.hidden = mode !== 'calib';
  el.hackRebootStage.hidden = mode !== 'reboot';
  el.hackSimonStage.hidden = mode !== 'simon_code';

  if (mode === 'spam_popups') {
    el.stationHackModal.hidden = true;
    buildSpamPopupsUI(spamCount);
    el.spamPopupsLayer.hidden = false;
    return;
  }

  el.spamPopupsLayer.hidden = true;
  el.spamPopupsStage.innerHTML = '';

  if (mode === 'wires') {
    el.hackSubtitle.textContent = 'Соедини цветные провода (кликом или перетаскиванием)!';
    buildWireHackUI();
  } else if (mode === 'calib') {
    el.hackSubtitle.textContent = 'Кликай мышкой, чтобы остановить бегунок в зелёной зоне 2 раза!';
    updateCalibPips();
  } else if (mode === 'simon_code') {
    el.hackSubtitle.textContent = `Запомни код Вируса из ${simonLen} сигналов и повтори его!`;
    startSimonCodeHack(simonLen);
  } else {
    el.hackSubtitle.textContent = 'Кликни по кнопке 3 раза, чтобы перезапустить станцию!';
    updateRebootPips();
  }

  updateHackProgressText();
  el.stationHackModal.hidden = false;
}

function updateHackProgressText() {
  const h = game.stationHack;
  el.hackProgressText.textContent = `Прогресс ремонта: ${h.progress} / ${h.target}`;
}

function buildWireHackUI() {
  const h = game.stationHack;
  el.hackWiresLeft.innerHTML = '';
  el.hackWiresRight.innerHTML = '';

  WIRE_COLORS.forEach((col, idx) => {
    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'wire-socket';
    leftBtn.dataset.side = 'left';
    leftBtn.dataset.colorId = col.id;
    leftBtn.dataset.row = String(idx);
    leftBtn.style.setProperty('--wire-color', col.hex);
    leftBtn.title = col.label;
    leftBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (h.connected[col.id]) return;
      if (h.selectedRight) {
        attemptWireConnect(col.id, h.selectedRight, leftBtn);
        return;
      }
      h.selectedLeft = col.id;
      h.draggingLeft = col.id;
      h.selectedRight = null;
      h.draggingRight = null;
      updateWirePointer(ev);
      syncWireSocketsUI();
      renderWireSvg();
    });
    el.hackWiresLeft.appendChild(leftBtn);
  });

  h.rightOrder.forEach((col, idx) => {
    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'wire-socket';
    rightBtn.dataset.side = 'right';
    rightBtn.dataset.colorId = col.id;
    rightBtn.dataset.row = String(idx);
    rightBtn.style.setProperty('--wire-color', col.hex);
    rightBtn.title = col.label;
    rightBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (h.connected[col.id]) return;
      if (h.selectedLeft) {
        attemptWireConnect(h.selectedLeft, col.id, rightBtn);
        return;
      }
      h.selectedRight = col.id;
      h.draggingRight = col.id;
      h.selectedLeft = null;
      h.draggingLeft = null;
      updateWirePointer(ev);
      syncWireSocketsUI();
      renderWireSvg();
    });
    rightBtn.addEventListener('click', () => {
      if (!h.selectedLeft || h.connected[col.id]) return;
      attemptWireConnect(h.selectedLeft, col.id, rightBtn);
    });
    el.hackWiresRight.appendChild(rightBtn);
  });

  syncWireSocketsUI();
  renderWireSvg();
}

export function updateWirePointer(ev) {
  const rect = el.hackWiresSvg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  game.stationHack.dragPointer = {
    x: ((ev.clientX - rect.left) / rect.width) * 420,
    y: ((ev.clientY - rect.top) / rect.height) * 220,
  };
}

export function attemptWireConnect(leftColorId, rightColorId, rightEl = null) {
  const h = game.stationHack;
  if (h.connected[leftColorId]) return;

  if (leftColorId === rightColorId) {
    h.connected[leftColorId] = true;
    h.progress = Object.keys(h.connected).length;
    h.selectedLeft = null;
    h.draggingLeft = null;
    h.selectedRight = null;
    h.draggingRight = null;
    h.dragPointer = null;
    sfx.wireSnap(h.progress - 1);
    flashHackVirusShock();
    syncWireSocketsUI();
    renderWireSvg();
    updateHackProgressText();

    if (h.progress >= h.target) {
      scheduleStationHackClose(280);
    }
  } else {
    h.selectedLeft = null;
    h.selectedRight = null;
    h.draggingLeft = null;
    h.draggingRight = null;
    h.dragPointer = null;
    syncWireSocketsUI();
    renderWireSvg();
    sfx.wireError();
    if (rightEl) {
      rightEl.classList.remove('is-wrong');
      void rightEl.offsetWidth;
      rightEl.classList.add('is-wrong');
      setTimeout(() => rightEl.classList.remove('is-wrong'), 360);
    }
  }
}

function syncWireSocketsUI() {
  const h = game.stationHack;
  el.hackWiresLeft.querySelectorAll('.wire-socket').forEach((btn) => {
    const id = btn.dataset.colorId;
    btn.classList.toggle('is-selected', h.selectedLeft === id && !h.connected[id]);
    btn.classList.toggle('is-connected', Boolean(h.connected[id]));
  });
  el.hackWiresRight.querySelectorAll('.wire-socket').forEach((btn) => {
    const id = btn.dataset.colorId;
    btn.classList.toggle('is-selected', h.selectedRight === id && !h.connected[id]);
    btn.classList.toggle('is-connected', Boolean(h.connected[id]));
  });
}

export function renderWireSvg() {
  const h = game.stationHack;
  const rowY = [34, 110, 186];
  let paths = '';

  WIRE_COLORS.forEach((col, leftIdx) => {
    if (!h.connected[col.id]) return;
    const rightIdx = h.rightOrder.findIndex((c) => c.id === col.id);
    if (rightIdx < 0) return;
    const y1 = rowY[leftIdx];
    const y2 = rowY[rightIdx];
    paths += `
      <path d="M 4 ${y1} C 150 ${y1}, 270 ${y2}, 416 ${y2}" fill="none" stroke="${col.hex}" stroke-width="11" stroke-linecap="round" opacity="0.28" />
      <path d="M 4 ${y1} C 150 ${y1}, 270 ${y2}, 416 ${y2}" fill="none" stroke="${col.hex}" stroke-width="5" stroke-linecap="round" />
      <path d="M 4 ${y1} C 150 ${y1}, 270 ${y2}, 416 ${y2}" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
    `;
  });

  if (h.draggingLeft && h.dragPointer) {
    const leftIdx = WIRE_COLORS.findIndex((c) => c.id === h.draggingLeft);
    const col = WIRE_COLORS[leftIdx];
    if (col) {
      const y1 = rowY[leftIdx];
      const { x, y } = h.dragPointer;
      const midX = Math.max(40, x * 0.5);
      paths += `
        <path d="M 4 ${y1} C ${midX} ${y1}, ${midX} ${y}, ${x} ${y}" fill="none" stroke="${col.hex}" stroke-width="6" stroke-linecap="round" stroke-dasharray="10 6" opacity="0.9" />
      `;
    }
  } else if (h.draggingRight && h.dragPointer) {
    const rightIdx = h.rightOrder.findIndex((c) => c.id === h.draggingRight);
    const col = h.rightOrder[rightIdx];
    if (col) {
      const y1 = rowY[rightIdx];
      const { x, y } = h.dragPointer;
      const midX = Math.min(380, (420 + x) * 0.5);
      paths += `
        <path d="M 416 ${y1} C ${midX} ${y1}, ${midX} ${y}, ${x} ${y}" fill="none" stroke="${col.hex}" stroke-width="6" stroke-linecap="round" stroke-dasharray="10 6" opacity="0.9" />
      `;
    }
  }

  el.hackWiresSvg.innerHTML = paths;
}

function updateCalibPips() {
  const h = game.stationHack;
  el.hackCalibPips.querySelectorAll('.calib-pip').forEach((pip, idx) => {
    pip.classList.toggle('is-done', idx < h.progress);
  });
}

export function handleCalibStop() {
  const h = game.stationHack;
  if (!h.active || h.mode !== 'calib') return;
  const inZone = h.calibPos >= 0.37 && h.calibPos <= 0.63;
  if (inZone) {
    h.progress += 1;
    sfx.wireSnap(h.progress - 1);
    flashHackVirusShock();
    updateCalibPips();
    updateHackProgressText();
    if (h.progress >= h.target) {
      scheduleStationHackClose(240);
    }
  } else {
    sfx.wireError();
    el.btnCalibStop.classList.remove('is-wrong');
    void el.btnCalibStop.offsetWidth;
    el.btnCalibStop.classList.add('is-wrong');
    setTimeout(() => el.btnCalibStop.classList.remove('is-wrong'), 340);
  }
}

function updateRebootPips() {
  const h = game.stationHack;
  el.hackRebootPips.querySelectorAll('.calib-pip').forEach((pip, idx) => {
    pip.classList.toggle('is-done', idx < h.progress);
  });
}

export function handleRebootTap() {
  const h = game.stationHack;
  if (!h.active || h.mode !== 'reboot') return;
  h.progress += 1;
  sfx.wireSnap(h.progress - 1);
  flashHackVirusShock();
  updateRebootPips();
  updateHackProgressText();
  if (h.progress >= h.target) {
    scheduleStationHackClose(220);
  }
}

function buildSpamPopupsUI(count) {
  const h = game.stationHack;
  el.spamPopupsStage.innerHTML = '';
  el.spamBannerText.textContent = `Закрой все спам-окна Вируса! (0 / ${count})`;

  const slots = isJunior()
    ? [
        { left: 16, top: 24 },
        { left: 42, top: 40 },
        { left: 66, top: 24 },
      ]
    : [
        { left: 12, top: 18 },
        { left: 40, top: 16 },
        { left: 68, top: 19 },
        { left: 18, top: 48 },
        { left: 46, top: 49 },
        { left: 70, top: 47 },
      ];

  const shuffledSlots = slots.slice().sort(() => Math.random() - 0.5);
  const shuffledTemplates = SPAM_POPUP_TEMPLATES.slice().sort(() => Math.random() - 0.5);

  for (let i = 0; i < count; i++) {
    const slot = shuffledSlots[i % shuffledSlots.length];
    const tpl = shuffledTemplates[i % shuffledTemplates.length];
    const jitterX = (Math.random() - 0.5) * 6;
    const jitterY = (Math.random() - 0.5) * 7;
    const rot = (Math.random() - 0.5) * 5;

    const popup = document.createElement('div');
    popup.className = 'virus-spam-popup' + (isJunior() ? ' is-junior' : '');
    popup.style.left = `${Math.max(4, Math.min(64, slot.left + jitterX)).toFixed(1)}%`;
    popup.style.top = `${Math.max(16, Math.min(56, slot.top + jitterY)).toFixed(1)}%`;
    popup.style.animationDelay = `${i * 55}ms`;
    popup.style.transform = `rotate(${rot.toFixed(1)}deg)`;
    popup.innerHTML = `
      <div class="virus-spam-header">
        <img class="virus-spam-icon" src="/assets/virus/virus_laugh.png" alt="" draggable="false" />
        <span class="virus-spam-title">${tpl.title}</span>
        <button type="button" class="virus-spam-close" aria-label="Закрыть окно">✕</button>
      </div>
      <div class="virus-spam-body">
        <div class="virus-spam-msg">${tpl.msg}</div>
        <div class="virus-spam-hint">Кликни, чтобы закрыть!</div>
      </div>
    `;

    let popped = false;
    popup.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (popped || !h.active || h.mode !== 'spam_popups') return;
      popped = true;

      const rect = popup.getBoundingClientRect();
      const canvasRect = el.workshopCanvas.getBoundingClientRect();
      const px = rect.left + rect.width * 0.5 - canvasRect.left;
      const py = rect.top + rect.height * 0.5 - canvasRect.top;

      h.progress += 1;
      sfx.popupPop(h.progress - 1);
      flashHackVirusShock();
      spawnParticles(px, py, 24, '#4ade80');
      spawnParticles(px, py, 14, '#38e8ff');

      popup.classList.add('is-popping');
      el.spamBannerText.textContent = `Закрой все спам-окна Вируса! (${h.progress} / ${h.target})`;

      setTimeout(() => popup.remove(), 160);

      if (h.progress >= h.target) {
        scheduleStationHackClose(170);
      }
    });

    el.spamPopupsStage.appendChild(popup);
  }
}

function startSimonCodeHack(seqLen) {
  const h = game.stationHack;
  const seq = [];
  for (let i = 0; i < seqLen; i++) {
    let pick = Math.floor(Math.random() * 4);
    if (i >= 2 && seq[i - 1] === pick && seq[i - 2] === pick) {
      pick = (pick + 1 + Math.floor(Math.random() * 3)) % 4;
    }
    seq.push(pick);
  }
  h.simonSeq = seq;
  h.simonInputIdx = 0;
  h.progress = 0;

  el.hackSimonPips.innerHTML = '';
  for (let i = 0; i < seqLen; i++) {
    const pip = document.createElement('span');
    pip.className = 'calib-pip';
    el.hackSimonPips.appendChild(pip);
  }

  playSimonSequence();
}

function updateSimonPips() {
  const h = game.stationHack;
  el.hackSimonPips.querySelectorAll('.calib-pip').forEach((pip, idx) => {
    pip.classList.toggle('is-done', idx < h.progress);
  });
}

function setSimonPadsDisabled(disabled) {
  el.hackSimonGrid.querySelectorAll('.simon-pad').forEach((pad) => {
    pad.disabled = disabled;
    if (disabled) pad.classList.remove('is-lit');
  });
}

function flashSimonPad(padIdx, durationMs = 380) {
  const pad = el.hackSimonGrid.querySelector(`.simon-pad[data-pad="${padIdx}"]`);
  if (!pad) return;
  pad.classList.add('is-lit');
  const tid = setTimeout(() => {
    pad.classList.remove('is-lit');
  }, durationMs);
  game.stationHack.simonTimers.push(tid);
}

export function playSimonSequence() {
  const h = game.stationHack;
  if (!h.active || h.mode !== 'simon_code') return;

  clearSimonTimers();
  h.simonPlaying = true;
  h.simonInputIdx = 0;
  h.progress = 0;
  updateSimonPips();
  updateHackProgressText();
  setSimonPadsDisabled(true);
  if (el.btnSimonReplay) el.btnSimonReplay.disabled = true;

  el.hackSimonStatus.textContent = 'СМОТРИ КОД...';
  el.hackSimonStatus.className = 'simon-status-pill';

  const stepMs = 560;
  const startDelay = 750;

  h.simonSeq.forEach((padIdx, idx) => {
    const tid = setTimeout(() => {
      if (!h.active || h.mode !== 'simon_code') return;
      sfx.simonNote(padIdx);
      flashSimonPad(padIdx, 360);
    }, startDelay + idx * stepMs);
    h.simonTimers.push(tid);
  });

  const doneTid = setTimeout(() => {
    if (!h.active || h.mode !== 'simon_code') return;
    h.simonPlaying = false;
    setSimonPadsDisabled(false);
    if (el.btnSimonReplay) el.btnSimonReplay.disabled = false;
    el.hackSimonStatus.textContent = 'ПОВТОРИ КОД!';
    el.hackSimonStatus.className = 'simon-status-pill is-input';
  }, startDelay + h.simonSeq.length * stepMs + 140);
  h.simonTimers.push(doneTid);
}

export function handleSimonPadClick(padIdx, padEl) {
  const h = game.stationHack;
  if (!h.active || h.mode !== 'simon_code' || h.simonPlaying || serverState.paused) return;

  const expected = h.simonSeq[h.simonInputIdx];
  if (padIdx === expected) {
    sfx.simonNote(padIdx);
    flashSimonPad(padIdx, 200);
    flashHackVirusShock();
    h.simonInputIdx += 1;
    h.progress = h.simonInputIdx;
    updateSimonPips();
    updateHackProgressText();

    if (h.simonInputIdx >= h.simonSeq.length) {
      h.simonPlaying = true;
      setSimonPadsDisabled(true);
      el.hackSimonStatus.textContent = 'КОД ВЗЛОМАН!';
      scheduleStationHackClose(260);
    }
  } else {
    sfx.wireError();
    h.simonPlaying = true;
    setSimonPadsDisabled(true);
    if (padEl) {
      padEl.classList.remove('is-wrong');
      void padEl.offsetWidth;
      padEl.classList.add('is-wrong');
      const clearWrong = setTimeout(() => padEl.classList.remove('is-wrong'), 360);
      h.simonTimers.push(clearWrong);
    }
    el.hackSimonStatus.textContent = 'НЕ ТОТ КОД! СМОТРИ ЕЩЁ РАЗ...';
    el.hackSimonStatus.className = 'simon-status-pill is-error';
    const replayTid = setTimeout(() => playSimonSequence(), 720);
    h.simonTimers.push(replayTid);
  }
}

function scheduleStationHackClose(delayMs) {
  const h = game.stationHack;
  if (!h.active) return;
  clearTimeout(h.closeTimer);
  const sid = h.sessionId;
  h.closeTimer = setTimeout(() => {
    if (game.stationHack.active && game.stationHack.sessionId === sid) {
      closeStationHack(true);
    }
  }, delayMs);
}

export function closeStationHack(repairedByPlayer = true) {
  if (!game.stationHack.active) return;
  clearTimeout(game.stationHack.closeTimer);
  game.stationHack.closeTimer = null;
  clearSimonTimers();
  game.stationHack.active = false;
  game.stationHack.draggingLeft = null;
  game.stationHack.selectedLeft = null;
  game.stationHack.draggingRight = null;
  game.stationHack.selectedRight = null;
  game.stationHack.simonPlaying = false;
  el.stationHackModal.hidden = true;
  el.spamPopupsLayer.hidden = true;
  el.spamPopupsStage.innerHTML = '';

  wsSend({ type: 'VIRUS_BROKEN_STATE', playerId, broken: false });
  if (repairedByPlayer) {
    game.virusesDefeated += 1;
    sfx.virusDefeat();
    wsSend({ type: 'VIRUS_CLEARED', playerId, kind: 'station_hack' });
    const pt = beltToCanvas(STATIONS[1].nozzleU, STATIONS[1].nozzleV + 0.16);
    spawnParticles(pt.x, pt.y, 40, '#4ade80');
    spawnCallout(pt.x, pt.y - 40, 'СТАНЦИЯ ПОЧИНЕНА!', '#4ade80');
    hooks.setFotonMood?.('wave', 1800);
  }
}

// ==================== MINI-GAME 3: BOSS STORM ====================

function spawnBossDrones(count = 5) {
  const drones = [];
  for (let i = 0; i < count; i++) {
    drones.push({
      id: 'd_' + i + '_' + Math.random().toString(36).slice(2, 6),
      baseX: 0.24 + (i / Math.max(1, count - 1)) * 0.54,
      baseY: 0.28 + (i % 2) * 0.22,
      ampX: 0.08 + Math.random() * 0.07,
      ampY: 0.06 + Math.random() * 0.06,
      freqX: 0.85 + Math.random() * 0.65,
      freqY: 1.15 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      radius: 36,
      x: 0,
      y: 0,
      respawnTimer: 0,
    });
  }
  return drones;
}

// ==================== MINI-GAME 3B: 4-GAME BOSS ARCADE (boss_arcade.js) ====================

export {
  startBossArcade as startCyberDash,
  closeBossArcade as closeCyberDash,
  handleBossArcadeActionClick as handleCyberDashActionClick,
  handleBossArcadeCanvasClick as handleCyberDashCanvasClick,
  handleBossArcadePointerMove,
  cycleNextBossGame,
  updateBossArcade as updateCyberDash,
  renderBossArcade as renderCyberDash,
};

export function startBossStorm(localOnly = false, bossPhase = 1) {
  if (!game.started) return;
  const phaseNum = Number(bossPhase) === 2 ? 2 : 1;
  if (!localOnly && phaseNum === 1 && (game.stationHack.active || game.pixelModal.active || game.beltVirus.active)) return;
  if (game.bossStorm.active && !localOnly && Number(game.bossStorm.bossPhase) === phaseNum) return;

  // Phase 2 interrupts any active local hack/stamp/belt-virus so every player jumps straight into the Boss Arcade!
  if (phaseNum === 2) {
    if (game.stationHack.active) closeStationHack(false);
    if (game.pixelModal.active) closePixelStampModal(false);
    if (game.bowDots.active) closeBowDots();
    if (game.iceFreeze && game.iceFreeze.active) closeIceFreeze();
    if (game.beltVirus.active) {
      game.beltVirus.active = false;
      game.beltVirus.shredding = false;
    }
  }

  const { canvasW, canvasH } = getCanvasSize();
  const defaultMax = phaseNum === 2 ? 15 : 12;
  const hp = localOnly ? defaultMax : Math.max(1, serverState.virusAttack.hp || defaultMax);
  const maxHp = localOnly ? defaultMax : Math.max(hp, serverState.virusAttack.maxHp || defaultMax);

  game.bossStorm = {
    active: true,
    localOnly,
    bossPhase: phaseNum,
    hp,
    maxHp,
    contributorsCount: localOnly ? 1 : Number(serverState.virusAttack.contributorsCount || 0),
    requiredContributors: localOnly ? 1 : Math.max(1, Number(serverState.virusAttack.requiredContributors || 1)),
    teamReady: localOnly ? true : Boolean(serverState.virusAttack.teamReady),
    playerContributed: false,
    endsAt: localOnly ? performance.now() + 30000 : 0,
    drones: phaseNum === 2 ? [] : spawnBossDrones(5),
    bolts: [],
    hurtFlash: 0,
  };

  sfx.virusAlarm();
  if (phaseNum === 2) {
    el.workshopCanvas.classList.remove('is-targeting');
    startBossArcade();
    spawnCallout(canvasW * 0.5, canvasH * 0.18, '🔥 ТРАНСФОРМАЦИЯ! МЕГА-ВИРУС ОМЕГА!', '#f472b6');
  } else {
    closeBossArcade();
    el.workshopCanvas.classList.add('is-targeting');
    spawnCallout(canvasW * 0.5, canvasH * 0.22, '⚠ ШТУРМ БОССА ВИРУСА! КЛИКАЙ ПО ДРОНАМ!', '#4ade80');
  }
  hooks.updateHud?.();
}

export function tryZapBossDrone(mx, my) {
  const bs = game.bossStorm;
  if (!bs.active) return false;
  const { canvasW, canvasH } = getCanvasSize();

  for (let i = 0; i < bs.drones.length; i++) {
    const d = bs.drones[i];
    if (d.respawnTimer > 0) continue;
    const dist = Math.hypot(mx - d.x, my - d.y);
    if (dist <= d.radius + 18) {
      sfx.virusHit();
      bs.hurtFlash = 1;
      bs.playerContributed = true;
      bs.bolts.push({
        x1: canvasW * 0.5,
        y1: canvasH * 0.88,
        x2: d.x,
        y2: d.y,
        life: 0.26,
        maxLife: 0.26,
      });
      spawnParticles(d.x, d.y, 28, '#4ade80');
      spawnParticles(d.x, d.y, 18, '#38e8ff');
      const blockedLocally = !bs.localOnly && !bs.teamReady && bs.hp <= 1;
      spawnCallout(
        d.x,
        d.y - 34,
        blockedLocally ? 'ЩИТ! НУЖНА КОМАНДА!' : '-1 HP!',
        blockedLocally ? '#ffd54f' : '#38e8ff'
      );

      if (!bs.localOnly) {
        wsSend({ type: 'VIRUS_HIT', playerId, damage: 1 });
      }

      const canKillLocally = bs.localOnly || bs.teamReady || bs.contributorsCount >= bs.requiredContributors;
      bs.hp = canKillLocally ? Math.max(0, bs.hp - 1) : Math.max(1, bs.hp - 1);
      d.respawnTimer = 0.65;
      d.baseX = 0.22 + Math.random() * 0.56;
      d.baseY = 0.24 + Math.random() * 0.34;
      d.phase = Math.random() * Math.PI * 2;

      hooks.updateHud?.();
      if (bs.hp <= 0) {
        endBossStorm(true);
      }
      return true;
    }
  }
  return false;
}

export function endBossStorm(defeated = true, fromServer = false) {
  if (!game.bossStorm.active) {
    if (game.cyberDash.active) closeBossArcade();
    return;
  }
  const { canvasW, canvasH } = getCanvasSize();
  const localOnly = game.bossStorm.localOnly;
  game.bossStorm.active = false;
  game.bossStorm.drones = [];
  closeBossArcade();
  if (!game.beltVirus.active && !game.bowDots.active) {
    el.workshopCanvas.classList.remove('is-targeting');
  }

  if (defeated) {
    if (!fromServer && !localOnly) {
      game.virusesDefeated += 1;
      wsSend({ type: 'VIRUS_CLEARED', playerId, kind: 'boss_storm' });
    }
    if (!fromServer) {
      sfx.virusDefeat();
      spawnParticles(canvasW * 0.5, canvasH * 0.42, 60, '#4ade80');
      spawnParticles(canvasW * 0.5, canvasH * 0.42, 42, '#ffd54f');
      spawnCallout(canvasW * 0.5, canvasH * 0.24, 'БОСС ВИРУС ПОВЕРЖЕН!', '#ffd54f');
      hooks.setFotonMood?.('fly', 2400);
    }
  }
  hooks.updateHud?.();
  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
}

export function resetLocalMinigames() {
  game.sessionEpoch = (game.sessionEpoch || 0) + 1;
  clearSimonTimers();
  if (game.stationHack.active) {
    closeStationHack(false);
  }
  clearTimeout(game.stationHack.closeTimer);
  game.stationHack.closeTimer = null;
  el.stationHackModal.hidden = true;
  el.spamPopupsLayer.hidden = true;
  el.spamPopupsStage.innerHTML = '';
  clearTimeout(game.pixelModal.closeTimer);
  game.pixelModal.closeTimer = null;
  el.pixelStampModal.hidden = true;
  game.pixelModal.active = false;
  game.pixelModal.giftId = null;
  game.pixelModal.dragging = false;

  game.bossStorm.active = false;
  game.bossStorm.localOnly = false;
  game.bossStorm.bossPhase = 1;
  game.bossStorm.drones = [];
  game.bossStorm.bolts = [];
  closeBossArcade();
  closeIceFreeze();
  if (game.iceFreeze) {
    game.iceFreeze.nextFreezeAt = 7;
  }

  game.beltVirus.active = false;
  game.beltVirus.shredding = false;
  game.beltVirus.hp = game.beltVirus.maxHp;
  game.beltVirus.yDrop = 0;
  game.beltVirus.shredTimer = 0;

  game.screenGlitchUntil = 0;
  el.virusGlitchOverlay.hidden = true;
  el.workshopCanvas.classList.remove('is-targeting');
  game.nextStationHackAt = 4;
  game.lastHackMode = null;
  game.fotonMood = 'idle';
  game.fotonMoodUntil = 0;
  game.particles.length = 0;
  game.callouts.length = 0;
}
