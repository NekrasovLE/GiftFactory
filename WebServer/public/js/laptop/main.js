// Copyright NekrasovLE. All Rights Reserved.
// Bootstrap, event bindings, module wiring & main requestAnimationFrame loop

import { sfx } from '/js/audio.js';
import { imgReady, loadAllPatterns, workshopBgImage } from './assets.js';
import { SCENE_UV, STATIONS } from './config.js';
import {
  getSelectedGift,
  resetConveyorQueue,
  selectGift,
  setConveyorHooks,
  spawnGiftOnBelt,
  updateConveyor,
} from './conveyor.js';
import {
  attemptWireConnect,
  closeBowDots,
  closeCyberDash,
  closePixelStampModal,
  closeStationHack,
  cycleNextBossGame,
  endBossStorm,
  handleBossArcadePointerMove,
  handleCalibStop,
  handleCyberDashActionClick,
  handleCyberDashCanvasClick,
  handleRebootTap,
  handleSimonPadClick,
  hitBeltVirus,
  openPixelStampModal,
  playSimonSequence,
  renderCyberDash,
  renderWireSvg,
  resetLocalMinigames,
  setMinigameHooks,
  startBeltVirus,
  startBossStorm,
  startIceFreeze,
  startStationHack,
  tryHitBowDot,
  tryZapBossDrone,
  updateBowDotsScreenCoords,
  updateCyberDash,
  updatePixelStampProgress,
  updateWirePointer,
  breachBeltVirus,
} from './minigames.js';
import { connectWS, setNetHandlers } from './net.js';
import {
  beltToCanvas,
  getCanvasSize,
  getSceneMapper,
  renderRegistrationPreview,
  renderVictoryConfetti,
  renderWorkshopFrame,
  resizeWorkshopCanvas,
  spawnCallout,
  spawnParticles,
} from './renderer.js';
import { el, game, isJunior, isWaitingForStart, profile, serverState } from './state.js';
import {
  activateShield,
  initControlDeckStatic,
  initRegistrationUI,
  redrawPatternThumbnails,
  renderControlDeck,
  renderOrderCard,
  resetRegistrationFormForNewGroup,
  setFotonMood,
  setUiHooks,
  showVictory,
  startShift,
  syncMuteButton,
  updateHud,
  updateOrderTimerDom,
  updateShiftOverlays,
  updateWsIndicator,
} from './ui.js';

setUiHooks({
  onBeforeVictory: () => resetLocalMinigames(),
});

// Wire cross-module hooks cleanly (zero circular-execution traps)
setConveyorHooks({
  closeBowDots,
  closeCyberDash,
  closePixelStampModal,
  openPixelStampModal,
  startBowConnectDots: (gift, bowShapeId) => {
    // imported below via minigames
    import('./minigames.js').then((m) => m.startBowConnectDots(gift, bowShapeId));
  },
  hitBeltVirus,
  startBeltVirus,
  startIceFreeze,
  startStationHack,
  setFotonMood,
  renderOrderCard,
  renderControlDeck,
  updateHud,
  showVictory,
});

setMinigameHooks({
  getSelectedGift,
  renderOrderCard,
  renderControlDeck,
  updateHud,
  setFotonMood,
});

let lastServerPhase = serverState.phase;

setNetHandlers({
  onWsStatusChange: updateWsIndicator,
  onAutoResumeShift: () => {
    if (!game.started) startShift(true);
  },
  onServerStateApplied: () => {
    const prevPhase = lastServerPhase;
    const nextPhase = serverState.phase;
    lastServerPhase = nextPhase;

    if (prevPhase === 'LOBBY' && (nextPhase === 'PLAYING' || nextPhase === 'FINAL_STORM') && game.started) {
      if (game.editingProfile) {
        if (nextPhase === 'FINAL_STORM') {
          startShift(true);
        }
      } else {
        resetConveyorQueue();
        spawnGiftOnBelt();
        sfx.startShift();
        setFotonMood('wave', 2200);
        renderOrderCard();
        renderControlDeck();
      }
    }

    if (nextPhase === 'VICTORY' && game.started) {
      if (!game.victoryShown) {
        showVictory(serverState.sessionCount);
      }
    } else if (nextPhase !== 'VICTORY') {
      game.victoryShown = false;
      el.victoryOverlay.hidden = true;
    }
    updateShiftOverlays();
    updateHud();
  },
  onVirusAttackState: () => {
    if (!game.started) return;
    if (serverState.virusAttack.active || serverState.phase === 'FINAL_STORM') {
      if (game.editingProfile) startShift(true);
      const nextPhase = Number(serverState.virusAttack.bossPhase) === 2 ? 2 : 1;
      if (!game.bossStorm.active || (!game.bossStorm.localOnly && Number(game.bossStorm.bossPhase) !== nextPhase)) {
        startBossStorm(false, nextPhase);
      } else if (!game.bossStorm.localOnly) {
        game.bossStorm.hp = serverState.virusAttack.hp;
        game.bossStorm.maxHp = Math.max(1, serverState.virusAttack.maxHp);
        game.bossStorm.contributorsCount = Number(serverState.virusAttack.contributorsCount || 0);
        game.bossStorm.requiredContributors = Math.max(1, Number(serverState.virusAttack.requiredContributors || 1));
        game.bossStorm.teamReady = Boolean(serverState.virusAttack.teamReady);
      }
    } else if (game.bossStorm.active && !game.bossStorm.localOnly) {
      endBossStorm(true, true);
    } else if (!game.bossStorm.localOnly && game.cyberDash.active) {
      closeCyberDash();
    }
  },
  onVirusHitFx: (msg) => {
    if (!game.bossStorm.active || game.bossStorm.localOnly) return;
    if (msg.contributorsCount !== undefined) {
      game.bossStorm.contributorsCount = Number(msg.contributorsCount || 0);
    }
    if (msg.requiredContributors !== undefined) {
      game.bossStorm.requiredContributors = Math.max(1, Number(msg.requiredContributors || 1));
    }
    if (msg.teamReady !== undefined) {
      game.bossStorm.teamReady = Boolean(msg.teamReady);
    }
    if (msg.blockedByTeamShield) {
      const { canvasW, canvasH } = getCanvasSize();
      spawnCallout(
        canvasW * 0.5,
        canvasH * 0.28,
        `ЩИТ! НУЖНА КОМАНДА (${game.bossStorm.contributorsCount}/${game.bossStorm.requiredContributors})`,
        '#ffd54f'
      );
    }
    updateHud();
  },
  onVirusSabotage: (msg) => {
    if (!game.started || serverState.paused) return;
    const busy =
      game.stationHack.active || game.pixelModal.active || game.beltVirus.active || game.bossStorm.active;
    if (msg.reason === 'storm' || msg.reason === 'mega_storm' || Number(msg.bossPhase) === 2) {
      if (game.editingProfile) startShift(true);
      startBossStorm(false, Number(msg.bossPhase) === 2 ? 2 : 1);
    } else if (msg.glitchType === 'catch_virus') {
      if (!busy) startBeltVirus();
    } else if (!busy) {
      startStationHack();
    }
  },
  onVirusCleared: () => {
    if (game.bossStorm.active && !game.bossStorm.localOnly) {
      endBossStorm(true, true);
    } else if (!game.bossStorm.localOnly && game.cyberDash.active) {
      closeCyberDash();
    }
    if (game.beltVirus.active && !game.beltVirus.shredding) {
      game.beltVirus.active = false;
      game.beltVirus.shredding = false;
      if (!game.bossStorm.active && !game.bowDots.active) {
        el.workshopCanvas.classList.remove('is-targeting');
      }
      renderControlDeck();
    }
    if (game.stationHack.active) {
      closeStationHack(false);
    }
  },
  onSessionReset: (msg) => {
    game.giftsSent = 0;
    game.combo = 0;
    game.maxCombo = 0;
    game.virusesDefeated = 0;
    game.pixelArtsDrawn = 0;
    game.shieldReady = false;
    game.victoryShown = false;
    el.victoryOverlay.hidden = true;
    resetLocalMinigames();
    resetConveyorQueue();
    updateHud();
    if (msg.kickPlayers) {
      game.started = false;
      resetRegistrationFormForNewGroup();
      el.app.classList.add('is-registering');
      el.regOverlay.classList.remove('is-hidden');
    }
  },
  onGroupEpochChanged: () => {
    game.giftsSent = 0;
    game.combo = 0;
    game.maxCombo = 0;
    game.virusesDefeated = 0;
    game.pixelArtsDrawn = 0;
    game.shieldReady = false;
    game.victoryShown = false;
    el.victoryOverlay.hidden = true;
    resetLocalMinigames();
    resetConveyorQueue();
    game.started = false;
    resetRegistrationFormForNewGroup();
    el.app.classList.add('is-registering');
    el.regOverlay.classList.remove('is-hidden');
    updateShiftOverlays();
    updateHud();
  },
  onVirusSteal: () => {
    if (!game.started || isWaitingForStart()) return;
    sfx.virusAlarm();
    const { canvasW, canvasH } = getCanvasSize();
    spawnParticles(canvasW * 0.5, canvasH * 0.25, 22, '#4ade80');
    spawnCallout(canvasW * 0.5, canvasH * 0.25, '👾 ВИРУС УКРАЛ ПОДАРОК ИЗ КОЛБЫ!', '#4ade80');
    game.virusPeek = Math.max(game.virusPeek, 2.4);
  },
  onVictoryEvent: (msg) => {
    serverState.phase = 'VICTORY';
    game.victoryShown = false;
    if (msg && msg.state && Number.isFinite(Number(msg.state.progressPct))) {
      serverState.progressPct = Number(msg.state.progressPct);
    }
    showVictory((msg && msg.sessionCount) || serverState.sessionCount);
  },
});

// ==================== SIMULATION TICK ====================

let lastFrameTs = performance.now();

function update(dt, nowMs) {
  game.previewPulse = Math.max(0, game.previewPulse - dt * 3.8);

  game.snowflakes.forEach((sf) => {
    sf.y += sf.speed * dt;
    sf.x += sf.drift * dt;
    if (sf.y > 1.03) {
      sf.y = -0.03;
      sf.x = Math.random();
    }
  });

  const anyGliding = game.gifts.some(
    (g) => g.state === 'sending' || (g.state === 'moving' && !g.arrivedAtStation && !g.isDefective && !g.isJammed)
  );
  const anySending = game.gifts.some((g) => g.state === 'sending');
  game.beltReversing = game.gifts.some((g) => g.state === 'moving' && g.tierPhase === 'reversing');
  const conveyorPaused =
    serverState.paused ||
    game.editingProfile ||
    game.stationHack.active ||
    game.pixelModal.active ||
    game.beltDriveMode === 'stop' ||
    !anyGliding;
  const beltSpeedVisual = conveyorPaused
    ? game.beltDriveMode === 'stop'
      ? 0
      : 0.08
    : game.beltReversing || game.beltDriveMode === 'reverse'
      ? -1.9
      : anySending
        ? 2.6
        : 1.5;
  game.beltOffset += dt * beltSpeedVisual;

  game.stationsAnim.forEach((st) => {
    st.drop = Math.max(0, st.drop - dt * 2.8);
    st.beam = Math.max(0, st.beam - dt * 2.1);
    st.flash = Math.max(0, st.flash - dt * 3.0);
  });

  game.portalFlare = Math.max(0, game.portalFlare - dt * 2.0);
  game.shredderFlare = Math.max(0, game.shredderFlare - dt * 2.0);
  game.shieldWave = Math.max(0, game.shieldWave - dt * 1.4);
  game.fotonPop = Math.max(0, game.fotonPop - dt * 4.0);
  game.virusPeek = Math.max(0, game.virusPeek - dt);
  game.bossStorm.hurtFlash = Math.max(0, game.bossStorm.hurtFlash - dt * 3.6);

  if (game.fotonMood !== 'idle' && nowMs > game.fotonMoodUntil) {
    game.fotonMood = 'idle';
  }

  if (game.screenGlitchUntil > 0 && nowMs >= game.screenGlitchUntil) {
    game.screenGlitchUntil = 0;
    el.virusGlitchOverlay.hidden = true;
  }

  for (let i = game.bossStorm.bolts.length - 1; i >= 0; i--) {
    game.bossStorm.bolts[i].life -= dt;
    if (game.bossStorm.bolts[i].life <= 0) {
      game.bossStorm.bolts.splice(i, 1);
    }
  }

  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 320 * dt;
    if (p.life <= 0) {
      game.particles.splice(i, 1);
    }
  }

  for (let i = game.callouts.length - 1; i >= 0; i--) {
    const c = game.callouts[i];
    c.life -= dt;
    c.y -= 42 * dt;
    if (c.life <= 0) {
      game.callouts.splice(i, 1);
    }
  }

  if (!game.started || game.editingProfile || serverState.paused || isWaitingForStart()) return;

  // Calibration hack bar oscillation (faster on senior / overdrive)
  if (game.stationHack.active && game.stationHack.mode === 'calib') {
    const h = game.stationHack;
    const calibSpeed =
      serverState.difficulty === 'overdrive' ? 1.42 : serverState.difficulty === 'senior' ? 1.24 : 0.96;
    h.calibPos += h.calibDir * dt * calibSpeed;
    if (h.calibPos >= 0.95) {
      h.calibPos = 0.95;
      h.calibDir = -1;
    } else if (h.calibPos <= 0.05) {
      h.calibPos = 0.05;
      h.calibDir = 1;
    }
    el.hackCalibMarker.style.left = `${(h.calibPos * 100).toFixed(1)}%`;
  }

  // Boss Storm drones + Cyber-Dash (Phase 2) + local timer
  if (game.bossStorm.active) {
    if (game.cyberDash.active) {
      updateCyberDash(dt);
    } else {
      const t = nowMs * 0.001;
      const { canvasW, canvasH } = getCanvasSize();
      game.bossStorm.drones.forEach((d) => {
        if (d.respawnTimer > 0) {
          d.respawnTimer = Math.max(0, d.respawnTimer - dt);
          return;
        }
        d.x = (d.baseX + Math.sin(t * d.freqX + d.phase) * d.ampX) * canvasW;
        d.y = (d.baseY + Math.cos(t * d.freqY + d.phase * 1.3) * d.ampY) * canvasH;
      });
    }
    if (game.bossStorm.localOnly && game.bossStorm.endsAt > 0 && nowMs >= game.bossStorm.endsAt) {
      endBossStorm(false);
    }
  }

  // Belt Virus motion
  if (game.beltVirus.active) {
    const bv = game.beltVirus;
    bv.hitFlash = Math.max(0, bv.hitFlash - dt * 5);
    if (bv.shredding) {
      bv.shredTimer -= dt;
      bv.yDrop += 120 * dt;
      if (bv.shredTimer <= 0) {
        bv.active = false;
        bv.shredding = false;
        if (!game.bossStorm.active && !game.bowDots.active) {
          el.workshopCanvas.classList.remove('is-targeting');
        }
        renderControlDeck();
      }
    } else if (!game.stationHack.active) {
      const bvSpeed =
        serverState.difficulty === 'junior'
          ? 0.055
          : serverState.difficulty === 'overdrive'
            ? 0.13
            : serverState.difficulty === 'senior'
              ? 0.105
              : 0.078;
      bv.x += bvSpeed * dt;
      if (bv.x >= SCENE_UV.portal.u - 0.02) {
        breachBeltVirus();
      }
    }
  }

  // Foton soft button highlight (junior: 3.5s, middle: 8.5s, senior: disabled)
  const hintDelayMs =
    serverState.difficulty === 'junior' ? 3500 : serverState.difficulty === 'middle' ? 8500 : 0;
  const selGiftForHint = getSelectedGift();
  if (
    hintDelayMs > 0 &&
    selGiftForHint &&
    selGiftForHint.state === 'moving' &&
    selGiftForHint.arrivedAtStation &&
    !selGiftForHint.isDefective &&
    !game.bowDots.active &&
    !game.beltVirus.active &&
    !game.stationHack.active &&
    selGiftForHint.step < STATIONS.length &&
    selGiftForHint.stationArrivedAt > 0 &&
    nowMs - selGiftForHint.stationArrivedAt >= hintDelayMs
  ) {
    const st = STATIONS[selGiftForHint.step];
    const expectedId = selGiftForHint.order ? selGiftForHint.order[st.key] : null;
    if (expectedId) {
      const targetBtn = el.controlDeck.querySelector(
        `.deck-btn[data-station-idx="${selGiftForHint.step}"][data-option-id="${expectedId}"]`
      );
      if (targetBtn && !targetBtn.classList.contains('is-foton-hint')) {
        targetBtn.classList.add('is-foton-hint');
      }
    }
  }

  if (game.stationHack.active || game.pixelModal.active || game.cyberDash.active) return;

  updateConveyor(dt, nowMs);
  if (nowMs - lastTimerDomAt >= 100) {
    lastTimerDomAt = nowMs;
    updateOrderTimerDom();
  }
}

let lastTimerDomAt = 0;
let regBgReady = false;

function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastFrameTs) / 1000);
  lastFrameTs = nowMs;
  const timeSec = nowMs * 0.001;

  update(dt, nowMs);
  const regOpen = (!game.started || game.editingProfile) && el.regOverlay && !el.regOverlay.classList.contains('is-hidden');
  const fullOverlayOpen =
    game.cyberDash.active ||
    game.pixelModal.active ||
    (game.stationHack.active && game.stationHack.mode !== 'spam_popups') ||
    (el.pauseOverlay && !el.pauseOverlay.hidden) ||
    (el.lobbyWaitOverlay && !el.lobbyWaitOverlay.hidden);

  if (game.cyberDash.active) {
    renderCyberDash(timeSec);
  } else if (regOpen) {
    if (!regBgReady && imgReady(workshopBgImage)) {
      renderWorkshopFrame(timeSec, dt, { getSelectedGift, updateBowDotsScreenCoords });
      regBgReady = true;
    } else {
      renderRegistrationPreview(timeSec);
    }
  } else if (!fullOverlayOpen) {
    regBgReady = false;
    renderWorkshopFrame(timeSec, dt, { getSelectedGift, updateBowDotsScreenCoords });
  }
  if (el.victoryOverlay && !el.victoryOverlay.hidden) {
    renderVictoryConfetti(dt);
  }
  requestAnimationFrame(frame);
}

// ==================== EVENT BINDINGS ====================

el.btnMute.addEventListener('click', () => {
  sfx.toggleMute();
  syncMuteButton();
});

el.btnShield.addEventListener('click', activateShield);
el.btnCalibStop.addEventListener('click', handleCalibStop);
if (el.hackCalibTrack) {
  el.hackCalibTrack.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handleCalibStop();
  });
}
if (el.btnSimonReplay) {
  el.btnSimonReplay.addEventListener('click', () => {
    if (!game.stationHack.active || game.stationHack.mode !== 'simon_code' || game.stationHack.simonPlaying) return;
    playSimonSequence();
  });
}
el.btnRebootTap.addEventListener('click', handleRebootTap);

// Cyber-Dash (Phase 2 Mega-Virus) mouse-only jump, Virus-click recharge & next-level attack bindings
if (el.cyberDashCanvas) {
  el.cyberDashCanvas.addEventListener('pointerdown', (e) => {
    if (!game.cyberDash.active) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = el.cyberDashCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * el.cyberDashCanvas.width;
    const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * el.cyberDashCanvas.height;
    handleCyberDashCanvasClick(mx, my);
  });
  el.cyberDashCanvas.addEventListener('pointermove', (e) => {
    if (!game.cyberDash.active) return;
    const rect = el.cyberDashCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * el.cyberDashCanvas.width;
    const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * el.cyberDashCanvas.height;
    handleBossArcadePointerMove(mx, my);
  });
}
if (el.btnDashJump) {
  el.btnDashJump.addEventListener('pointerdown', (e) => {
    if (!game.cyberDash.active) return;
    e.preventDefault();
    e.stopPropagation();
    handleCyberDashActionClick();
  });
}
if (el.cyberDashOverlay) {
  el.cyberDashOverlay.addEventListener('pointerdown', (e) => {
    if (!game.cyberDash.active || game.cyberDash.stage !== 'track') return;
    e.preventDefault();
    e.stopPropagation();
    handleCyberDashActionClick();
  });
}

window.addEventListener('keydown', (e) => {
  if (
    e.code === 'Space' &&
    game.cyberDash.active &&
    (game.cyberDash.stage === 'track' || game.cyberDash.stage === 'ready') &&
    document.activeElement !== el.regName
  ) {
    e.preventDefault();
    handleCyberDashActionClick();
  }
});

el.btnPixelClear.addEventListener('click', () => {
  if (!game.pixelModal.active || game.pixelModal.completing) return;
  game.pixelModal.paintGrid.fill(false);
  el.pixelPaintGrid.querySelectorAll('.pixel-cell').forEach((cell) => {
    cell.classList.remove('is-on', 'is-extra');
  });
  sfx.click();
  updatePixelStampProgress();
});

el.workshopCanvas.addEventListener('pointerdown', (e) => {
  if (!game.started || game.editingProfile || isWaitingForStart() || serverState.paused || game.stationHack.active || game.pixelModal.active) return;
  const rect = el.workshopCanvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;

  if (game.bossStorm.active && tryZapBossDrone(mx, my)) return;

  if (game.beltVirus.active && !game.beltVirus.shredding) {
    const pt = beltToCanvas(game.beltVirus.x, game.beltVirus.v);
    if (Math.hypot(mx - pt.x, my - (pt.y - 36)) <= 76) {
      hitBeltVirus(mx, my);
      return;
    }
  }

  if (game.bowDots.active) {
    e.preventDefault();
    game.bowDots.dragging = true;
    game.bowDots.pointerX = mx;
    game.bowDots.pointerY = my;
    if (tryHitBowDot(mx, my)) return;
  }

  const map = getSceneMapper();
  const baseSize = Math.min(118, Math.max(64, map.sh * 0.118));
  let bestGift = null;
  let bestDist = Infinity;
  game.gifts.forEach((g) => {
    if (g.state !== 'moving') return;
    const gx = map.ix(g.x);
    const gy = map.iy(g.v) - baseSize * 0.44;
    const dist = Math.hypot(mx - gx, my - gy);
    if (dist <= baseSize * 0.72 && dist < bestDist) {
      bestDist = dist;
      bestGift = g;
    }
  });
  if (bestGift && bestGift.id !== game.selectedGiftId) {
    selectGift(bestGift.id, true);
  }
});

el.workshopCanvas.addEventListener('pointermove', (e) => {
  if (!game.bowDots.active || !game.bowDots.dragging) return;
  const rect = el.workshopCanvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  game.bowDots.pointerX = mx;
  game.bowDots.pointerY = my;
  tryHitBowDot(mx, my);
});

window.addEventListener('pointermove', (ev) => {
  if (!game.stationHack.active || (!game.stationHack.draggingLeft && !game.stationHack.draggingRight)) return;
  updateWirePointer(ev);
  renderWireSvg();
});

window.addEventListener('pointerup', (ev) => {
  game.bowDots.dragging = false;
  game.pixelModal.dragging = false;

  if (!game.stationHack.active) return;
  if (game.stationHack.draggingLeft) {
    const leftId = game.stationHack.draggingLeft;
    const target = document.elementFromPoint(ev.clientX, ev.clientY);
    const rightBtn = target ? target.closest('.wire-socket[data-side="right"]') : null;
    game.stationHack.draggingLeft = null;
    game.stationHack.dragPointer = null;
    if (rightBtn) {
      attemptWireConnect(leftId, rightBtn.dataset.colorId, rightBtn);
    } else {
      renderWireSvg();
    }
  } else if (game.stationHack.draggingRight) {
    const rightId = game.stationHack.draggingRight;
    const target = document.elementFromPoint(ev.clientX, ev.clientY);
    const leftBtn = target ? target.closest('.wire-socket[data-side="left"]') : null;
    game.stationHack.draggingRight = null;
    game.stationHack.dragPointer = null;
    if (leftBtn) {
      attemptWireConnect(leftBtn.dataset.colorId, rightId, leftBtn);
    } else {
      renderWireSvg();
    }
  }
});

// Dev-test shortcuts (localhost + ?dev=1 only)
const IS_LOCAL_DEV_HOST = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname);
const DEV_SHORTCUTS_ENABLED = IS_LOCAL_DEV_HOST && new URLSearchParams(location.search).has('dev');
window.addEventListener('keydown', (e) => {
  if (!DEV_SHORTCUTS_ENABLED || e.repeat) return;
  if (document.activeElement === el.regName || !game.started) return;

  if (e.code === 'KeyV') startBeltVirus();
  else if (e.code === 'KeyR') startStationHack();
  else if (e.code === 'KeyN' && e.shiftKey) {
    if (!game.bossStorm.active) startBossStorm(true, 2);
    else cycleNextBossGame();
  } else if (e.code === 'KeyB') {
    if (e.shiftKey) {
      if (game.bossStorm.active && Number(game.bossStorm.bossPhase) === 2) endBossStorm(false);
      else startBossStorm(true, 2);
    } else if (game.bossStorm.active) endBossStorm(false);
    else startBossStorm(true, 1);
  }
});

el.hackSimonGrid.addEventListener('click', (e) => {
  const pad = e.target.closest('.simon-pad');
  if (!pad) return;
  handleSimonPadClick(Number(pad.dataset.pad), pad);
});

window.addEventListener('resize', () => {
  regBgReady = false;
  resizeWorkshopCanvas();
});

// ==================== BOOT ====================

syncMuteButton();
initRegistrationUI();
initControlDeckStatic();
loadAllPatterns(() => {
  redrawPatternThumbnails();
});
resizeWorkshopCanvas();
updateHud();
renderControlDeck();
connectWS();
requestAnimationFrame(frame);
