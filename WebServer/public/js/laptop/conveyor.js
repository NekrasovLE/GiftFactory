// Copyright NekrasovLE. All Rights Reserved.
// Conveyor queue physics, jam logic, explicit belt drive (◀/СТОП/▶), 2-tier state machine, shredder & completion

import { sfx } from '/js/audio.js';
import {
  BELT_JAM_GAP,
  BELT_SPAWN_SPACING,
  SCENE_UV,
  STATIONS,
  TIER2_REVERSE_STOP_U,
} from './config.js';
import { wsSend } from './net.js';
import { beltToCanvas, spawnCallout, spawnParticles } from './renderer.js';
import {
  drawNextPixelStamp,
  game,
  getMaxSimultaneousGifts,
  getSelectedColor,
  isJunior,
  isWaitingForStart,
  pickRandom,
  playerId,
  profile,
  serverState,
} from './state.js';

/**
 * Dynamic conveyor pace scaled by difficulty, online players, shift duration,
 * target gift count, and current progress percentage.
 */
export function getDynamicPace() {
  const diff = serverState.difficulty || 'middle';
  const players = Math.max(1, Number(serverState.onlineLaptops) || 1);
  const durMin = Math.max(1, Number(serverState.durationMinutes) || 10);
  const target = Math.max(1, Number(serverState.targetCount) || 60);
  const targetPerMin = target / players / durMin;
  const directorMult = Math.max(0.75, Math.min(1.55, Number(serverState.directorIntensity) || 1.0));
  const paceFactor = Math.max(0.85, Math.min(1.45, 0.85 + targetPerMin * 0.22));
  const pct = Math.max(0, Math.min(100, Number(serverState.progressPct) || 0));
  const escalation = 1 + (pct / 100) * 0.15;
  const freezeMult = game.iceFreeze && game.iceFreeze.active ? 0.28 : 1;

  // Do NOT speed up the conveyor belt on overclock/overdrive (prevents faster gift farming).
  // Director intensity increases challenge pressure instead (tighter timers, 2-tier rate, sabotages).
  let beltSpeed;
  let spawnCooldown;
  let twoTierChance;
  if (diff === 'junior') {
    beltSpeed = 0.27 * Math.min(1.12, escalation) * freezeMult;
    spawnCooldown = 0.28;
    twoTierChance = 0;
  } else if (diff === 'overdrive') {
    beltSpeed = 0.44 * Math.min(1.15, escalation) * freezeMult;
    spawnCooldown = 0.12;
    twoTierChance = Math.min(0.88, 0.65 * Math.max(1, directorMult));
  } else if (diff === 'senior') {
    beltSpeed = 0.40 * Math.min(1.15, escalation) * freezeMult;
    spawnCooldown = 0.14;
    twoTierChance = Math.min(0.78, 0.50 * Math.max(1, directorMult));
  } else {
    beltSpeed = 0.34 * Math.min(1.15, escalation) * freezeMult;
    spawnCooldown = 0.18;
    twoTierChance = Math.min(0.65, 0.32 * Math.max(1, directorMult));
  }

  return {
    diff,
    paceFactor,
    directorMult,
    escalation,
    beltSpeed,
    spawnCooldown,
    twoTierChance,
    orderTimeLimit(order) {
      const twoTier = Boolean(order && order.twoTier);
      const isCreative = Boolean(order && order.isCreative);
      let base = diff === 'junior' ? 26 : diff === 'overdrive' ? 11.5 : diff === 'senior' ? 13.5 : 19;
      if (twoTier) base += 4.5;
      if (isCreative) base += 5.5;
      const timerMult = diff === 'junior' ? Math.min(1.1, directorMult) : directorMult;
      let limit = base / Math.sqrt(paceFactor * timerMult);
      if (diff === 'senior' || diff === 'overdrive') {
        limit /= 1 + pct / (diff === 'overdrive' ? 360 : 450);
      }
      if (diff === 'junior') return Math.max(18, Math.min(36, limit));
      if (diff === 'overdrive') return Math.max(8, Math.min(19, limit));
      if (diff === 'senior') return Math.max(9, Math.min(22, limit));
      return Math.max(12, Math.min(28, limit));
    },
  };
}

let hooks = {};

export function setConveyorHooks(nextHooks) {
  hooks = { ...hooks, ...nextHooks };
}

export function getGiftById(giftId) {
  if (giftId === null || giftId === undefined) return null;
  return game.gifts.find((g) => g.id === giftId) || null;
}

export function findFrontGift(gift) {
  let closest = null;
  for (let i = 0; i < game.gifts.length; i++) {
    const other = game.gifts[i];
    if (other.id === gift.id) continue;
    if (other.state !== 'moving' && other.state !== 'topper_drop') continue;
    if (other.x > gift.x + 0.001 || (Math.abs(other.x - gift.x) <= 0.001 && other.id < gift.id)) {
      if (!closest || other.x < closest.x) {
        closest = other;
      }
    }
  }
  return closest;
}

export function autoSelectBestGift(excludeId = null) {
  const candidates = game.gifts.filter((g) => g.state === 'moving' && g.step < STATIONS.length);

  const waitingOther = candidates
    .filter((g) => g.id !== excludeId && (g.arrivedAtStation || g.isDefective))
    .sort((a, b) => b.x - a.x);
  if (waitingOther.length > 0) {
    game.selectedGiftId = waitingOther[0].id;
    return waitingOther[0];
  }

  const anyWaiting = candidates
    .filter((g) => g.arrivedAtStation || g.isDefective)
    .sort((a, b) => b.x - a.x);
  if (anyWaiting.length > 0) {
    game.selectedGiftId = anyWaiting[0].id;
    return anyWaiting[0];
  }

  if (candidates.length > 0) {
    const sorted = candidates.slice().sort((a, b) => b.x - a.x);
    game.selectedGiftId = sorted[0].id;
    return sorted[0];
  }

  const fallback = game.gifts.find((g) => g.state !== 'shredding') || null;
  game.selectedGiftId = fallback ? fallback.id : null;
  return fallback;
}

export function getSelectedGift() {
  const g = getGiftById(game.selectedGiftId);
  if (g && g.state !== 'shredding') return g;
  return autoSelectBestGift();
}

export function selectGift(giftId, fromUserClick = false) {
  const target = getGiftById(giftId);
  if (!target || target.state === 'shredding') return null;

  if (game.bowDots.active && game.bowDots.giftId !== target.id) {
    hooks.closeBowDots?.();
  }

  const changed = game.selectedGiftId !== target.id;
  game.selectedGiftId = target.id;

  if (fromUserClick) {
    sfx.giftSelect();
    target.squashAnim = Math.max(target.squashAnim, 0.55);
  }

  if (changed || fromUserClick) {
    hooks.renderOrderCard?.();
    hooks.renderControlDeck?.();
  }
  return target;
}

export function resetConveyorQueue() {
  hooks.closeBowDots?.();
  hooks.closePixelStampModal?.(false);
  game.gifts = [];
  game.selectedGiftId = null;
  game.pendingRetryOrder = null;
  game.spawnCooldown = 0;
  game.beltDriveMode = 'forward';
  game.beltReversing = false;
  game.stationsAnim.forEach((st) => {
    st.completed = false;
    st.drop = 0;
    st.beam = 0;
    st.flash = 0;
  });
}

export function spawnGiftOnBelt() {
  const now = performance.now();
  const retry = game.pendingRetryOrder;
  game.pendingRetryOrder = null;
  const seq = retry ? retry.orderSeq : game.orderSeq++;
  const reusedOrder = retry ? retry.order : null;
  const pace = getDynamicPace();
  const isCreative = reusedOrder ? reusedOrder.isCreative : seq % 3 === 0 || serverState.specialOrderActive;
  const pixelStamp = reusedOrder ? reusedOrder.pixelStamp : isCreative ? drawNextPixelStamp() : null;
  const twoTier = reusedOrder ? reusedOrder.twoTier : Math.random() < pace.twoTierChance;
  const tier2Shape = reusedOrder ? reusedOrder.tier2Shape : twoTier ? pickRandom(STATIONS[0].options).id : null;
  const orderObj = reusedOrder || {
    boxShape: pickRandom(STATIONS[0].options).id,
    twoTier,
    tier2Shape,
    bowShape: pickRandom(STATIONS[1].options).id,
    topper: pickRandom(STATIONS[2].options).id,
    isCreative,
    pixelStamp,
  };
  const orderTimeLimit = pace.orderTimeLimit(orderObj);

  const gift = {
    id: game.nextGiftId++,
    orderSeq: seq,
    order: orderObj,
    orderTimeLimit,
    orderTimeLeft: orderTimeLimit,
    orderExpired: false,
    step: 0,
    x: SCENE_UV.belt.spawnU,
    v: SCENE_UV.belt.v,
    sendStartU: SCENE_UV.belt.spawnU,
    shredStartU: SCENE_UV.belt.spawnU,
    shredStartV: SCENE_UV.belt.v,
    yDrop: 0,
    scale: 1,
    alpha: 1,
    rotation: 0,
    state: 'moving', // 'moving' | 'topper_drop' | 'sending' | 'shredding'
    arrivedAtStation: false,
    stationArrivedAt: 0,
    orderStartedAt: now,
    boxShape: null,
    tier2Shape: null,
    tierPhase: 'none', // 'none' | 'await_reverse' | 'reversing' | 'print_tier2' | 'done'
    bowShape: null,
    topper: null,
    pixelStamp: null,
    isDefective: false,
    isGold: Boolean(isCreative) || game.combo >= 3,
    scanProg: 1,
    tier2ScanProg: 1,
    squashAnim: 0,
    bowAnim: 0,
    topperDrop: 0,
    topperWait: 0,
    wobble: 0,
    shredTimer: 0,
    isJammed: false,
    jamBounce: 0,
  };

  game.gifts.push(gift);
  game.spawnCooldown = pace.spawnCooldown;

  if (isCreative) {
    sfx.urgentOrder();
    const pt = beltToCanvas(STATIONS[0].beltU, SCENE_UV.belt.v);
    spawnCallout(pt.x, pt.y - 84, '✨ ЗОЛОТОЙ АРТ-ЗАКАЗ ×2!', '#ffd54f');
  } else if (twoTier) {
    const pt = beltToCanvas(STATIONS[0].beltU, SCENE_UV.belt.v);
    spawnCallout(pt.x, pt.y - 84, '2-ЭТАЖНЫЙ ПОДАРОК!', '#38e8ff');
  }

  const currentSel = getGiftById(game.selectedGiftId);
  if (!currentSel || currentSel.state === 'sending' || currentSel.state === 'shredding') {
    game.selectedGiftId = gift.id;
  }

  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
  return gift;
}

/**
 * Explicit conveyor belt movement control (◀ НАЗАД / СТОП / ДАЛЬШЕ ▶).
 * 100% mouse-only. On junior, belt still gently auto-stops under active station.
 */
export function setBeltDriveMode(mode) {
  if (!game.started || serverState.paused) return;
  if (game.stationHack.active || game.pixelModal.active) return;

  const sel = getSelectedGift();
  if (mode === 'reverse') {
    if (sel && sel.state === 'moving' && !sel.isDefective && sel.tierPhase === 'await_reverse') {
      triggerBeltReverse(sel);
      game.beltDriveMode = 'forward';
      hooks.renderControlDeck?.();
      return;
    }
    game.beltDriveMode = 'reverse';
    sfx.beltReverse();
  } else if (mode === 'stop') {
    game.beltDriveMode = 'stop';
    sfx.click();
  } else {
    game.beltDriveMode = 'forward';
    sfx.select();
  }
  hooks.renderControlDeck?.();
}

export function triggerBeltReverse(gift = null) {
  if (!game.started || serverState.paused || game.stationHack.active || game.pixelModal.active) return;
  if (game.beltVirus.active || game.bowDots.active) return;

  const target = gift || getSelectedGift();
  if (!target || target.state !== 'moving' || target.isDefective || target.tierPhase !== 'await_reverse') return;

  target.tierPhase = 'reversing';
  target.arrivedAtStation = false;
  target.isJammed = false;
  target.squashAnim = 0.65;
  game.beltDriveMode = 'forward';

  sfx.beltReverse();
  const pt = beltToCanvas(target.x, target.v);
  spawnParticles(pt.x, pt.y - 26, 22, '#38e8ff');
  spawnParticles(pt.x, pt.y - 26, 12, '#ffd54f');
  spawnCallout(pt.x, pt.y - 92, '◀ РЕВЕРС НА 2-Й ЭТАЖ!', '#38e8ff');
  hooks.setFotonMood?.('point', 1300);

  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
}

export function applyDefect(gift, stationIdx, wrongOptionId, btnElement) {
  sfx.wrong();
  game.combo = 0;
  gift.isGold = false;
  gift.isDefective = true;
  gift.wobble = 1;
  game.virusPeek = Math.max(game.virusPeek, 2.2);

  if (stationIdx === 0) {
    if (gift.tierPhase === 'print_tier2') {
      gift.tier2Shape = wrongOptionId;
      gift.tier2ScanProg = 0;
    } else {
      gift.boxShape = wrongOptionId;
      gift.scanProg = 0;
    }
  } else if (stationIdx === 1) {
    gift.bowShape = wrongOptionId;
    gift.bowAnim = 1;
  } else if (stationIdx === 2) {
    gift.topper = wrongOptionId;
    gift.topperDrop = 1;
  }

  if (btnElement) {
    btnElement.classList.remove('is-wrong');
    void btnElement.offsetWidth;
    btnElement.classList.add('is-wrong');
    setTimeout(() => btnElement.classList.remove('is-wrong'), 360);
  }

  const pt = beltToCanvas(gift.x, gift.v);
  spawnParticles(pt.x, pt.y - 38, 20, '#f87171');
  spawnCallout(pt.x, pt.y - 90, '≠ БРАК! В ШРЕДЕР!', '#f87171');
  hooks.setFotonMood?.('point', 1600);

  hooks.updateHud?.();
  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
}

export function handleOptionClick(stationIdxFromDeck, optionId, btnElement = null) {
  if (!game.started || isWaitingForStart() || serverState.paused || game.stationHack.active || game.pixelModal.active) return;
  if (game.beltVirus.active || game.bowDots.active) return;

  const isReadyForStation = (g) =>
    Boolean(
      g &&
        g.order &&
        g.state === 'moving' &&
        !g.isDefective &&
        g.step === stationIdxFromDeck &&
        !(g.step === 0 && (g.tierPhase === 'await_reverse' || g.tierPhase === 'reversing'))
    );

  // ALWAYS target the gift physically closest to THIS station's nozzle (no manual selection needed!)
  const stationU = STATIONS[stationIdxFromDeck].beltU;
  const readyGifts = game.gifts
    .filter((g) => isReadyForStation(g) && !g.isJammed)
    .sort((a, b) => Math.abs(a.x - stationU) - Math.abs(b.x - stationU));

  let gift = readyGifts[0] || null;
  if (!gift) {
    const jammedMatch = game.gifts
      .filter((g) => isReadyForStation(g) && g.isJammed)
      .sort((a, b) => Math.abs(a.x - stationU) - Math.abs(b.x - stationU))[0];
    if (jammedMatch) {
      sfx.jamBump();
      jammedMatch.jamBounce = 1;
      const pt = beltToCanvas(jammedMatch.x, jammedMatch.v);
      spawnCallout(pt.x, pt.y - 88, 'ЗАТОР! СНАЧАЛА ПЕРЕДНИЙ!', '#fbbf24');
      return;
    }
    sfx.early();
    return;
  }
  game.selectedGiftId = gift.id;

  if (gift.isJammed) {
    sfx.jamBump();
    gift.jamBounce = 1;
    const pt = beltToCanvas(gift.x, gift.v);
    spawnCallout(pt.x, pt.y - 88, 'ЗАТОР! СНАЧАЛА ПЕРЕДНИЙ!', '#fbbf24');
    return;
  }

  const stationIdx = gift.step;
  const station = STATIONS[stationIdx];

  if (stationIdx === 2 && gift.order.isCreative) {
    hooks.openPixelStampModal?.(gift);
    return;
  }

  const isPrintingTier2 = stationIdx === 0 && gift.tierPhase === 'print_tier2';
  const expectedId = isPrintingTier2 ? gift.order.tier2Shape : gift.order[station.key];

  if (optionId !== expectedId) {
    if (isJunior()) {
      sfx.wrong();
      gift.wobble = 0.85;
      if (btnElement) {
        btnElement.classList.remove('is-wrong');
        void btnElement.offsetWidth;
        btnElement.classList.add('is-wrong');
        setTimeout(() => btnElement.classList.remove('is-wrong'), 360);
      }
      const pt = beltToCanvas(gift.x, gift.v);
      spawnCallout(pt.x, pt.y - 84, 'ПОПРОБУЙ ЕЩЁ!', '#7dd3fc');
      return;
    }
    applyDefect(gift, stationIdx, optionId, btnElement);
    return;
  }

  const frontGift = findFrontGift(gift);
  const maxAllowedX = frontGift ? frontGift.x - BELT_JAM_GAP : 1.0;
  if (station.beltU <= maxAllowedX + 0.002) {
    gift.x = station.beltU;
  }
  gift.arrivedAtStation = true;
  game.beltDriveMode = 'forward';

  if (btnElement) {
    btnElement.classList.add('is-correct');
    setTimeout(() => btnElement.classList.remove('is-correct'), 240);
  }

  if (stationIdx === 0) {
    sfx.laserScan();
    const stAnim = game.stationsAnim[0];
    stAnim.drop = 1;
    stAnim.beam = 1;
    stAnim.flash = 1;
    stAnim.completed = true;

    const pt = beltToCanvas(gift.x, gift.v);

    if (isPrintingTier2) {
      gift.tier2Shape = optionId;
      gift.tier2ScanProg = 0;
      gift.squashAnim = 1;
      gift.tierPhase = 'done';
      gift.arrivedAtStation = false;
      gift.step = 1;
      gift.stationArrivedAt = 0;

      spawnParticles(pt.x, pt.y - 52, 34, '#ffd54f');
      spawnParticles(pt.x, pt.y - 52, 22, '#38e8ff');
      spawnCallout(pt.x, pt.y - 104, '2-Й ЭТАЖ ГОТОВ!', '#ffd54f');

      // Stay locked on the current gift while moving to Station 1 (Bow)
      hooks.setFotonMood?.('wave', 1400);
      hooks.renderOrderCard?.();
      hooks.renderControlDeck?.();
    } else if (gift.order.twoTier) {
      gift.boxShape = optionId;
      gift.scanProg = 0;
      gift.squashAnim = 1;
      gift.tierPhase = 'print_tier2';
      gift.arrivedAtStation = true;
      gift.step = 0;
      gift.stationArrivedAt = performance.now();

      spawnParticles(pt.x, pt.y - 26, 26, '#38e8ff');
      spawnCallout(pt.x, pt.y - 88, '1-Й ЭТАЖ! ПЕЧАТАЙ 2-Й!', '#ffd54f');

      hooks.setFotonMood?.('point', 1400);
      hooks.renderOrderCard?.();
      hooks.renderControlDeck?.();
    } else {
      gift.boxShape = optionId;
      gift.scanProg = 0;
      gift.squashAnim = 1;
      gift.arrivedAtStation = false;
      gift.step = 1;
      gift.stationArrivedAt = 0;

      spawnParticles(pt.x, pt.y - 26, 26, '#38e8ff');
      spawnCallout(pt.x, pt.y - 88, 'ФОРМА ГОТОВА!', '#67e8f9');

      // Stay locked on the current gift while moving to Station 1 (Bow)
      hooks.setFotonMood?.('point', 1200);
      hooks.renderOrderCard?.();
      hooks.renderControlDeck?.();
    }
  } else if (stationIdx === 1) {
    hooks.startBowConnectDots?.(gift, optionId);
  } else if (stationIdx === 2) {
    sfx.tractorBeam();
    const stAnim = game.stationsAnim[2];
    stAnim.drop = 1;
    stAnim.beam = 1;
    stAnim.flash = 1;
    stAnim.completed = true;

    gift.topper = optionId;
    gift.topperDrop = 1;
    gift.squashAnim = 0.75;
    gift.state = 'topper_drop';
    gift.topperWait = 0.48;
    gift.step = 3;

    const pt = beltToCanvas(gift.x, gift.v);
    spawnParticles(pt.x, pt.y - 68, 28, '#ffd54f');
    spawnParticles(pt.x, pt.y - 68, 16, '#38e8ff');
    spawnCallout(pt.x, pt.y - 98, 'ОТЛИЧНО!', '#5af7d0');
    hooks.setFotonMood?.(game.combo >= 2 ? 'fly' : 'wave', 2200);

    autoSelectBestGift(gift.id);
    hooks.renderOrderCard?.();
    hooks.renderControlDeck?.();
  }
}

export function triggerShredder() {
  if (!game.started || isWaitingForStart() || serverState.paused) return;
  if (game.beltVirus.active && !game.beltVirus.shredding) {
    hooks.hitBeltVirus?.();
    return;
  }

  const gift = getSelectedGift();
  if (!gift || gift.state === 'shredding') return;

  if (game.bowDots.active && game.bowDots.giftId === gift.id) {
    hooks.closeBowDots?.();
  }
  if (game.pixelModal.active && game.pixelModal.giftId === gift.id) {
    hooks.closePixelStampModal?.(false);
  }

  // Keep the SAME order so the player retries and completes it after shredding a mistake
  if (gift.order) {
    game.pendingRetryOrder = { order: gift.order, orderSeq: gift.orderSeq };
  }

  sfx.shred();
  game.combo = 0;
  game.shredderFlare = 1;
  gift.state = 'shredding';
  gift.shredTimer = 0.58;
  gift.shredStartU = gift.x;
  gift.shredStartV = gift.v;
  gift.isJammed = false;

  const pt = beltToCanvas(SCENE_UV.belt.shredU, SCENE_UV.belt.v);
  spawnParticles(pt.x, pt.y - 24, 30, '#f87171');
  spawnParticles(pt.x, pt.y - 24, 16, '#f97316');
  spawnCallout(pt.x, pt.y - 82, 'В ШРЕДЕР! ПОПРОБУЙ СНОВА', '#f87171');
  hooks.setFotonMood?.('point', 1400);

  autoSelectBestGift(gift.id);
  hooks.updateHud?.();
  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();
}

export function completeGiftAtPortal(gift) {
  const isTwoTier = Boolean(gift.order && gift.order.twoTier);
  game.giftsSent += 1;
  game.combo += isTwoTier ? 2 : 1;
  if (game.combo > game.maxCombo) {
    game.maxCombo = game.combo;
  }
  const isCreative = Boolean(gift.order && gift.order.isCreative);
  const inTime = !gift.orderExpired;
  const isTurbo = inTime && gift.orderTimeLimit > 0 && gift.orderTimeLeft / gift.orderTimeLimit >= 0.4;
  const isGold =
    (isCreative && inTime) || serverState.specialOrderActive || (inTime && game.combo >= 3);
  const countAdded = (isCreative && inTime) || serverState.specialOrderActive ? 2 : 1;
  if (game.combo >= 3) {
    game.shieldReady = true;
  }

  const assemblyMs = Math.round(performance.now() - gift.orderStartedAt);
  const color = getSelectedColor();

  sfx.portalSend(isGold || isTwoTier);
  game.portalFlare = 1;

  const portalPt = beltToCanvas(SCENE_UV.portal.u, SCENE_UV.portal.v);
  spawnParticles(portalPt.x, portalPt.y, isGold || isTwoTier || isTurbo ? 56 : 30, isGold || isTurbo ? '#ffd54f' : '#38e8ff');
  if (isTurbo) {
    spawnParticles(portalPt.x, portalPt.y, 18, '#ffffff');
  }
  const turboPrefix = isTurbo ? '⚡ ТУРБО! ' : '';
  const portalCalloutText =
    turboPrefix +
    (countAdded === 2 && isTwoTier
      ? '2-ЭТАЖНЫЙ ×2! +2 КОМБО!'
      : countAdded === 2
        ? 'ЗОЛОТОЙ ×2 ЗАРЯД!'
        : isTwoTier
          ? '2-ЭТАЖНЫЙ! +2 КОМБО!'
          : isGold
            ? 'ЗОЛОТОЙ ПОДАРОК!'
            : '+1 ПОДАРОК');
  spawnCallout(
    portalPt.x - 62,
    portalPt.y - 54,
    portalCalloutText,
    isGold || isTwoTier ? '#ffd54f' : '#5af7d0'
  );

  wsSend({
    type: 'GIFT_COMPLETED',
    playerId,
    wrapColor: color.hex,
    wrapPattern: profile.wrapPatternId,
    boxShape: gift.boxShape || 'cube',
    twoTier: isTwoTier,
    tier2Shape: gift.tier2Shape || null,
    bowShape: gift.bowShape || 'classic',
    topper: gift.topper || null,
    pixelStampName: gift.pixelStamp ? gift.pixelStamp.name : null,
    innerToy: gift.topper || 'foton_mini',
    ribbonColor: '#ffd54f',
    isGold,
    combo: game.combo,
    assemblyMs,
    countAdded,
  });

  if (!serverState.connected) {
    serverState.sessionCount += countAdded;
    const target = Math.max(1, serverState.targetCount || 1);
    serverState.progressPct = Math.min(100, Math.round((serverState.sessionCount / target) * 100));
    if (serverState.progressPct >= 100 && !game.victoryShown) {
      hooks.showVictory?.(serverState.sessionCount);
    }
  }

  const idx = game.gifts.findIndex((g) => g.id === gift.id);
  if (idx >= 0) {
    game.gifts.splice(idx, 1);
  }
  if (game.selectedGiftId === gift.id) {
    autoSelectBestGift();
  }

  hooks.updateHud?.();
  hooks.renderOrderCard?.();
  hooks.renderControlDeck?.();

  const epoch = game.sessionEpoch || 0;
  const diff = serverState.difficulty || 'middle';
  const directorMult = Math.max(0.75, Math.min(1.55, Number(serverState.directorIntensity) || 1.0));
  let hackStep =
    diff === 'junior'
      ? 5 + Math.floor(Math.random() * 2)
      : diff === 'overdrive'
        ? 2 + Math.floor(Math.random() * 2)
        : diff === 'senior'
          ? 3
          : 4;
  if (diff !== 'junior' && directorMult >= 1.1) {
    hackStep = Math.max(2, hackStep - 1);
  }
  const beltVirusModulo = diff === 'junior' ? 4 : diff === 'senior' || diff === 'overdrive' ? 2 : 3;
  if (serverState.virusEnabled && !game.bossStorm.active && !game.stationHack.active && !game.beltVirus.active) {
    if (game.giftsSent >= game.nextStationHackAt) {
      game.nextStationHackAt = game.giftsSent + hackStep;
      setTimeout(() => {
        if (
          game.sessionEpoch === epoch &&
          game.started &&
          !isWaitingForStart() &&
          !serverState.paused &&
          !game.stationHack.active &&
          !game.bossStorm.active &&
          !game.beltVirus.active &&
          !game.pixelModal.active
        ) {
          hooks.startStationHack?.();
        }
      }, 480);
    } else if (game.giftsSent % beltVirusModulo === 0) {
      setTimeout(() => {
        if (
          game.sessionEpoch === epoch &&
          game.started &&
          !isWaitingForStart() &&
          !serverState.paused &&
          !game.beltVirus.active &&
          !game.stationHack.active &&
          !game.bossStorm.active &&
          !game.pixelModal.active
        ) {
          hooks.startBeltVirus?.();
        }
      }, 420);
    } else if (
      diff !== 'junior' &&
      game.iceFreeze &&
      !game.iceFreeze.active &&
      game.giftsSent >= game.iceFreeze.nextFreezeAt
    ) {
      const baseFreezeGap = diff === 'overdrive' ? 6 : 8;
      const freezeGap = directorMult >= 1.1 ? Math.max(4, baseFreezeGap - 2) : baseFreezeGap;
      game.iceFreeze.nextFreezeAt = game.giftsSent + freezeGap + Math.floor(Math.random() * 3);
      setTimeout(() => {
        if (
          game.sessionEpoch === epoch &&
          game.started &&
          !isWaitingForStart() &&
          !serverState.paused &&
          !game.beltVirus.active &&
          !game.stationHack.active &&
          !game.bossStorm.active &&
          !game.pixelModal.active &&
          !(game.iceFreeze && game.iceFreeze.active)
        ) {
          hooks.startIceFreeze?.();
        }
      }, 360);
    }
  }
}

export function updateConveyor(dt, nowMs) {
  // Explicit belt stop pauses moving gifts (sending/shredding still complete smoothly)
  const driveMode = game.beltDriveMode;
  const pace = getDynamicPace();
  const timerActive =
    !serverState.paused &&
    !isWaitingForStart() &&
    !game.stationHack.active &&
    !game.bossStorm.active &&
    !game.beltVirus.active;

  game.spawnCooldown = Math.max(0, game.spawnCooldown - dt);
  const maxSimultaneous = getMaxSimultaneousGifts();
  const activeOnBelt = game.gifts.filter((g) => g.state !== 'done');
  if (activeOnBelt.length < maxSimultaneous && game.spawnCooldown <= 0 && driveMode !== 'reverse') {
    const leftmostX = activeOnBelt.reduce((min, g) => Math.min(min, g.x), 1);
    if (activeOnBelt.length === 0 || leftmostX >= SCENE_UV.belt.spawnU + BELT_SPAWN_SPACING) {
      spawnGiftOnBelt();
    }
  }

  const sortedGifts = game.gifts.slice().sort((a, b) => b.x - a.x);
  const completedGifts = [];
  const shreddedGiftIds = [];
  let jammedCount = 0;

  sortedGifts.forEach((b) => {
    b.scanProg = Math.min(1, b.scanProg + dt * 2.8);
    if (typeof b.tier2ScanProg === 'number' && b.tier2ScanProg < 1) {
      b.tier2ScanProg = Math.min(1, b.tier2ScanProg + dt * 2.8);
    }
    b.squashAnim = Math.max(0, b.squashAnim - dt * 3.2);
    b.bowAnim = Math.max(0, b.bowAnim - dt * 2.6);
    b.topperDrop = Math.max(0, b.topperDrop - dt * 2.4);
    b.wobble = Math.max(0, b.wobble - dt * 3.4);
    b.jamBounce = Math.max(0, b.jamBounce - dt * 4.5);

    if (b.state === 'moving') {
      // Live per-order countdown timer
      if (timerActive && !b.orderExpired && b.orderTimeLimit > 0) {
        b.orderTimeLeft = Math.max(0, b.orderTimeLeft - dt);
        if (b.orderTimeLeft <= 0) {
          b.orderExpired = true;
          b.orderTimeLeft = 0;
          if (!isJunior()) {
            game.combo = 0;
            if (!serverState.specialOrderActive) {
              b.isGold = false;
            }
            sfx.wrong();
            wsSend({ type: 'ORDER_EXPIRED', playerId });
            const pt = beltToCanvas(b.x, b.v);
            spawnCallout(pt.x, pt.y - 98, '⏰ НЕ УСПЕЛ! −1% ЗАРЯДА', '#f87171');
            hooks.updateHud?.();
            hooks.renderOrderCard?.();
          }
        }
      }

      const tracingThisGift = game.bowDots.active && game.bowDots.giftId === b.id;
      if (b.isDefective || tracingThisGift) {
        b.isJammed = false;
        return;
      }

      if (b.step >= STATIONS.length) {
        b.state = 'sending';
        b.sendStartU = b.x;
        b.isJammed = false;
        return;
      }

      // Dedicated reverse motion when player triggered 2-tier reverse or clicked ◀ НАЗАД
      if (b.tierPhase === 'reversing' || (driveMode === 'reverse' && b.id === game.selectedGiftId)) {
        const rearCount = game.gifts.filter(
          (g) => g !== b && g.x < b.x && (g.state === 'moving' || g.state === 'topper_drop')
        ).length;
        const reverseTarget =
          b.tierPhase === 'reversing'
            ? Math.max(STATIONS[0].beltU, 0.1 + rearCount * BELT_JAM_GAP)
            : Math.max(SCENE_UV.belt.spawnU, 0.1 + rearCount * BELT_JAM_GAP);
        b.isJammed = false;
        b.v = SCENE_UV.belt.v;
        if (b.x > reverseTarget + 0.002) {
          b.x = Math.max(reverseTarget, b.x - 0.26 * dt);
          b.arrivedAtStation = false;
        } else {
          b.x = reverseTarget;
          if (b.tierPhase === 'reversing') {
            b.tierPhase = 'print_tier2';
            b.arrivedAtStation = true;
            b.stationArrivedAt = nowMs;
            const pt = beltToCanvas(b.x, b.v);
            spawnCallout(pt.x, pt.y - 96, 'ПЕЧАТАЙ 2-Й ЭТАЖ!', '#ffd54f');
            if (game.selectedGiftId !== b.id) game.selectedGiftId = b.id;
            hooks.renderOrderCard?.();
            hooks.renderControlDeck?.();
          } else if (driveMode === 'reverse') {
            game.beltDriveMode = 'stop';
            hooks.renderControlDeck?.();
          }
        }
        return;
      }

      // Explicit stop pauses moving gifts
      if (driveMode === 'stop') {
        return;
      }

      const activeSt = STATIONS[b.step];
      const desiredU = b.tierPhase === 'await_reverse' ? TIER2_REVERSE_STOP_U : activeSt.beltU;
      const frontGift = findFrontGift(b);
      const maxAllowedU = frontGift ? frontGift.x - BELT_JAM_GAP : 1.0;
      const stopU = Math.min(desiredU, maxAllowedU);

      if (b.x < stopU - 0.002) {
        b.x = Math.min(stopU, b.x + pace.beltSpeed * dt);
        b.v = SCENE_UV.belt.v;
        b.arrivedAtStation = false;
        b.isJammed = false;
      } else {
        b.x = Math.min(b.x, stopU);
        b.v = SCENE_UV.belt.v;
        const blockedByFront = Boolean(frontGift && maxAllowedU < desiredU - 0.004 && b.x >= maxAllowedU - 0.004);
        if (blockedByFront) {
          if (!b.isJammed) {
            b.jamBounce = 1;
            if (nowMs - game.lastJamSfxAt > 650) {
              game.lastJamSfxAt = nowMs;
              sfx.jamBump();
            }
          }
          b.isJammed = true;
          b.arrivedAtStation = false;
          jammedCount += 1;
        } else {
          b.isJammed = false;
          if (!b.arrivedAtStation) {
            b.arrivedAtStation = true;
            b.stationArrivedAt = nowMs;
            if (b.id === game.selectedGiftId && b.step === 2 && b.order && b.order.isCreative && !b.pixelStamp) {
              hooks.openPixelStampModal?.(b);
            }
          }
        }
      }
    } else if (b.state === 'topper_drop') {
      b.isJammed = false;
      b.topperWait -= dt;
      if (b.topperWait <= 0) {
        b.state = 'sending';
        b.sendStartU = b.x;
      }
    } else if (b.state === 'sending') {
      b.isJammed = false;
      b.x += 0.30 * dt;
      const startU = b.sendStartU || STATIONS[2].beltU;
      const span = Math.max(0.05, SCENE_UV.portal.u - startU);
      const prog = Math.max(0, Math.min(1, (b.x - startU) / span));
      const ease = prog * prog * (3 - 2 * prog);
      b.v = SCENE_UV.belt.v + (SCENE_UV.portal.v - SCENE_UV.belt.v) * ease - Math.sin(prog * Math.PI) * 0.032;

      if (prog > 0.55) {
        const t = (prog - 0.55) / 0.45;
        b.scale = Math.max(0.14, 1 - t * 0.86);
        b.alpha = Math.max(0, 1 - t);
      }
      if (b.x >= SCENE_UV.portal.u) {
        completedGifts.push(b);
      }
    } else if (b.state === 'shredding') {
      b.isJammed = false;
      b.shredTimer -= dt;
      const prog = Math.max(0, Math.min(1, 1 - b.shredTimer / 0.58));
      b.x = b.shredStartU + (SCENE_UV.belt.shredU - b.shredStartU) * prog;
      b.v = b.shredStartV - Math.sin(prog * Math.PI) * 0.09 + prog * 0.08;
      b.rotation = prog * 1.1;
      b.scale = Math.max(0.15, 1 - prog * 0.85);
      b.alpha = Math.max(0, 1 - prog * 1.1);
      if (b.shredTimer <= 0) {
        shreddedGiftIds.push(b.id);
      }
    }
  });

  if (jammedCount >= 2 || (activeOnBelt.length >= 3 && jammedCount >= 1)) {
    game.fotonMood = 'point';
    game.fotonMoodUntil = Math.max(game.fotonMoodUntil, nowMs + 450);
  }

  completedGifts.forEach((g) => completeGiftAtPortal(g));

  if (shreddedGiftIds.length > 0) {
    game.gifts = game.gifts.filter((g) => !shreddedGiftIds.includes(g.id));
    if (!getGiftById(game.selectedGiftId)) {
      autoSelectBestGift();
    }
    hooks.renderOrderCard?.();
    hooks.renderControlDeck?.();
  }
}
