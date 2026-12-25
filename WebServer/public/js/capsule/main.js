// Copyright NekrasovLE. All Rights Reserved.
// Main entry point for /capsule: HUD DOM updates, demo toolbar, animation loop & bootstrap.

import {
  DEMO_ENGINEERS,
  NOMINATION_ICON_URLS,
  RIBBON_COLORS,
  WRAP_COLORS,
  appState,
  dom,
  escapeHtml,
  formatTime,
  particles,
  setFotonPose,
  stripEmojis,
  viewport,
} from './config.js';
import { SoundFX } from './audio.js';
import { loadAllAssets } from './assets.js';
import {
  computeLayout,
  initAmbientScene,
  isPointOverVirus,
  launchFireworkBurst,
  setPhysicsCallbacks,
  setVirusState,
  spawnConfettiBurst,
  spawnGiftBox,
  stepGiftPhysics,
  triggerVirusHit,
  triggerVirusSteal,
  updateParticlesAndCelebration,
  updateVirusAnimation,
} from './physics.js';
import { clearGiftSpriteCache, renderFrame } from './renderer.js';
import { connectWebSocket, sendWsMessage } from './net.js';

// =========================================================================
// HUD DOM HELPERS (ZERO EMOJIS)
// =========================================================================
let assistToastTimer = null;
let bossFlashTimer = null;
let celebrationTimers = [];
let demoTimerIds = [];
let lastLeaderboardKey = '';

function syncVirusButton() {
  if (dom.btnToggleStorm) {
    dom.btnToggleStorm.classList.toggle('active', appState.virusHook.active);
  }
}

function updateBossHpDom() {
  if (!dom.elBossHpPanel) return;
  const active = appState.virusHook.active && appState.virusHook.maxHp > 0;
  dom.elBossHpPanel.classList.toggle('visible', active);
  if (active) {
    const hp = Math.max(0, Math.round(appState.virusHook.hp));
    const maxHp = Math.max(1, Math.round(appState.virusHook.maxHp));
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    const isMega = Number(appState.virusHook.bossPhase) === 2;
    const req = Math.max(1, Number(appState.virusHook.requiredContributors) || 1);
    const contrib = Math.max(0, Number(appState.virusHook.contributorsCount) || 0);
    const teamReady = Boolean(appState.virusHook.teamReady) || contrib >= req;

    dom.elBossHpPanel.classList.toggle('is-mega', isMega);
    if (dom.elBossLabel) {
      dom.elBossLabel.textContent = isMega ? 'МЕГА-ВИРУС ОМЕГА (ФАЗА 2):' : 'БОСС ВИРУС:';
    }
    if (dom.elBossHpText) dom.elBossHpText.textContent = `${hp} / ${maxHp} HP`;
    if (dom.elBossHpFill) dom.elBossHpFill.style.width = `${pct.toFixed(1)}%`;
    if (dom.elBossTeamPill) {
      dom.elBossTeamPill.textContent = teamReady
        ? `КОМАНДА: ${contrib} / ${req} (ЩИТ СНЯТ)`
        : `КОМАНДА: ${contrib} / ${req}`;
      dom.elBossTeamPill.classList.toggle('is-ready', teamReady);
      dom.elBossTeamPill.classList.toggle('is-locked', !teamReady);
    }
    if (dom.elBossHint) {
      if (hp <= 1 && !teamReady) {
        const left = Math.max(1, req - contrib);
        dom.elBossHint.textContent = `ЩИТ! Нужны удары ещё ${left} инженеров!`;
      } else if (isMega) {
        dom.elBossHint.textContent = 'Фаза 2! Проходите Кибер-Рывок на ноутбуках!';
      } else {
        dom.elBossHint.textContent = 'Кликай по Вирусу или чини линию!';
      }
    }
  } else {
    dom.elBossHpPanel.classList.remove('is-mega');
  }
}

function flashBossBar() {
  if (!dom.elBossHpPanel) return;
  dom.elBossHpPanel.classList.add('hit-flash');
  clearTimeout(bossFlashTimer);
  bossFlashTimer = setTimeout(() => {
    dom.elBossHpPanel.classList.remove('hit-flash');
  }, 200);
}

function showAssistToast(playerName) {
  if (!dom.elAssistToast || !dom.elAssistToastText) return;
  const clean = stripEmojis(playerName || 'Инженер') || 'Инженер';
  dom.elAssistToastText.textContent = `${clean} помог команде!`;
  dom.elAssistToast.classList.add('visible');
  if (!appState.victoryActive) {
    setFotonPose('wave', 2.6);
  }
  SoundFX.assistChime();
  clearTimeout(assistToastTimer);
  assistToastTimer = setTimeout(() => {
    dom.elAssistToast.classList.remove('visible');
  }, 3500);
}

function updateHudDom() {
  const isLiveBalanced = appState.connected && !appState.demoMode;
  const pct = isLiveBalanced
    ? Math.max(0, Math.min(100, Math.round(Number(appState.progressPct) || 0)))
    : appState.targetCount > 0
      ? Math.min(100, Math.round((appState.sessionCount / appState.targetCount) * 100))
      : 0;
  appState.targetCharge = pct / 100;

  dom.elChargePct.textContent = `${pct}%`;
  dom.elGiftCounter.textContent =
    isLiveBalanced && appState.autoBalance
      ? `${appState.sessionCount} подарков`
      : `${appState.sessionCount} / ${appState.targetCount}`;
  dom.elChargeBarFill.style.width = `${pct}%`;
  dom.elShiftTimer.textContent = formatTime(appState.remainingSeconds);

  if (appState.remainingSeconds <= 60 && !appState.victoryActive) {
    dom.elTimerPill.classList.add('urgent');
  } else {
    dom.elTimerPill.classList.remove('urgent');
  }

  dom.elWsDot.classList.toggle('online', appState.connected);

  if (dom.elChallengeBanner) {
    const ch = appState.teamChallenge;
    const showCh = Boolean(ch && ch.active && appState.phase === 'PLAYING');
    dom.elChallengeBanner.hidden = !showCh;
    if (showCh) {
      const prog = Math.max(0, Number(ch.progress) || 0);
      const tgt = Math.max(1, Number(ch.target) || 1);
      const ratio = Math.max(0, Math.min(100, (prog / tgt) * 100));
      if (dom.elChallengeBannerTitle) {
        dom.elChallengeBannerTitle.textContent = stripEmojis(ch.title || 'КВЕСТ ФОТОНА');
      }
      if (dom.elChallengeBannerProgress) {
        dom.elChallengeBannerProgress.textContent = `${prog} / ${tgt}`;
      }
      if (dom.elChallengeBannerTimer) {
        dom.elChallengeBannerTimer.textContent = `${Math.max(0, Math.round(Number(ch.remainingSeconds) || 0))}с`;
      }
      if (dom.elChallengeBannerFill) {
        dom.elChallengeBannerFill.style.width = `${ratio.toFixed(1)}%`;
      }
    }
  }

  // Leaderboard (Top 5) — only rebuild DOM when data actually changed
  const top5 = appState.leaderboard.slice(0, 5);
  const lbKey = top5
    .map((p) => `${p.name || ''}:${Number(p.giftsSent) || 0}:${p.wrapColor || ''}`)
    .join('|');
  if (lbKey !== lastLeaderboardKey) {
    lastLeaderboardKey = lbKey;
    if (top5.length === 0) {
      dom.elLeaderboard.innerHTML = '<li class="lb-empty">Ожидаем подключения инженеров...</li>';
    } else {
      const maxGifts = Math.max(1, Number(top5[0].giftsSent) || 1);
      dom.elLeaderboard.innerHTML = top5
        .map((p, idx) => {
          const rank = idx + 1;
          const gifts = Math.max(0, Number(p.giftsSent) || 0);
          const pctBar = Math.max(8, Math.min(100, Math.round((gifts / maxGifts) * 100)));
          // Never trust server data inside an HTML attribute: only a strict hex color.
          const rawColor = String(p.wrapColor || '');
          const swatch = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#38e8ff';
          const safeName = escapeHtml(stripEmojis(p.name || 'Инженер'));
          return `
            <li class="lb-item rank-${rank}">
              <div class="lb-row">
                <div class="lb-left">
                  <span class="lb-rank">${rank}</span>
                  <span class="lb-swatch" style="background:${swatch};color:${swatch}"></span>
                  <span class="lb-name">${safeName}</span>
                </div>
                <span class="lb-score">${gifts}</span>
              </div>
              <div class="lb-bar-track">
                <div class="lb-bar-fill" style="width:${pctBar}%"></div>
              </div>
            </li>`;
        })
        .join('');
    }
  }
}

// =========================================================================
// NOMINATIONS & VICTORY CELEBRATION ORCHESTRATION
// =========================================================================
function resolveNominationIconUrl(nom, idx) {
  const title = String(nom && nom.title ? nom.title : '').toLowerCase();
  if (title.includes('вирус') || title.includes('щит') || title.includes('гроза')) return NOMINATION_ICON_URLS.shield;
  if (title.includes('комбо') || title.includes('золот')) return NOMINATION_ICON_URLS.combo;
  if (title.includes('команд') || title.includes('помощ') || title.includes('турбо') || title.includes('скор')) {
    return NOMINATION_ICON_URLS.team;
  }
  if (title.includes('инженер') || title.includes('главн') || title.includes('лидер')) return NOMINATION_ICON_URLS.trophy;
  const order = [NOMINATION_ICON_URLS.trophy, NOMINATION_ICON_URLS.shield, NOMINATION_ICON_URLS.combo, NOMINATION_ICON_URLS.team];
  return order[idx % order.length];
}

function buildNominationCards(liveNoms) {
  const lb = appState.leaderboard || [];
  const fallbackNames = [
    lb[0]?.name || 'Алиса',
    lb[1]?.name || lb[0]?.name || 'Макс',
    lb[2]?.name || lb[0]?.name || 'Тимур',
    lb[3]?.name || lb[1]?.name || 'София',
  ];
  const defaults = [
    {
      title: 'Главный инженер',
      playerName: fallbackNames[0],
      value: `${lb[0]?.giftsSent || Math.max(4, Math.round(appState.sessionCount * 0.3))} подарков`,
      iconUrl: NOMINATION_ICON_URLS.trophy,
    },
    {
      title: 'Гроза Вирусов',
      playerName: fallbackNames[1],
      value: 'Антивирус-герой',
      iconUrl: NOMINATION_ICON_URLS.shield,
    },
    {
      title: 'Мастер комбо',
      playerName: fallbackNames[2],
      value: 'Золотая серия',
      iconUrl: NOMINATION_ICON_URLS.combo,
    },
    {
      title: 'Душа команды',
      playerName: fallbackNames[3],
      value: 'Командная мощь',
      iconUrl: NOMINATION_ICON_URLS.team,
    },
  ];

  const list = Array.isArray(liveNoms) && liveNoms.length > 0 ? liveNoms : appState.nominations;
  const cards = [];
  for (let i = 0; i < 4; i++) {
    const src = list && list[i];
    if (src) {
      cards.push({
        title: stripEmojis(src.title) || defaults[i].title,
        playerName: stripEmojis(src.playerName) || defaults[i].playerName,
        value: stripEmojis(src.value) || defaults[i].value,
        iconUrl: resolveNominationIconUrl(src, i),
      });
    } else {
      cards.push(defaults[i]);
    }
  }
  return cards;
}

function renderNominations(liveNoms) {
  if (!dom.elNominationsStrip) return;
  const cards = buildNominationCards(liveNoms);
  dom.elNominationsStrip.innerHTML = cards
    .map(
      (c) => `
        <div class="nom-card">
          <img class="nom-icon-img" src="${c.iconUrl}" alt="${escapeHtml(c.title)}" />
          <div class="nom-body">
            <div class="nom-title">${escapeHtml(c.title)}</div>
            <div class="nom-winner">${escapeHtml(c.playerName)}</div>
            <div class="nom-value">${escapeHtml(c.value)}</div>
          </div>
        </div>`
    )
    .join('');
}

function clearCelebrationTimers() {
  celebrationTimers.forEach((id) => clearTimeout(id));
  celebrationTimers = [];
}

function triggerCelebration(subtitle, nominations) {
  const { W, H } = viewport;
  const pct = appState.targetCount > 0
    ? Math.min(100, Math.round((appState.sessionCount / appState.targetCount) * 100))
    : 0;
  appState.victoryActive = true;
  appState.phase = 'VICTORY';
  appState.targetCharge = Math.min(1, appState.sessionCount / Math.max(1, appState.targetCount));
  if (Array.isArray(nominations) && nominations.length > 0) {
    appState.nominations = nominations;
  }
  setFotonPose('fly', 999);
  dom.elVictoryBanner.classList.add('visible');
  dom.elChargePct.classList.add('victory');
  dom.elChargeBarFill.classList.add('victory');
  if (dom.elVictoryKicker) {
    dom.elVictoryKicker.textContent =
      pct >= 100 ? 'ЭНЕРГИЯ МАКСИМАЛЬНА // 100%' : `СМЕНА ЗАВЕРШЕНА // ${pct}%`;
  }
  if (subtitle) {
    dom.elVictorySub.textContent = stripEmojis(subtitle);
  } else {
    dom.elVictorySub.textContent = `Собрано ${appState.sessionCount} подарков — энергия Нового года на максимуме!`;
  }
  renderNominations(appState.nominations);

  // Multi-wave celebratory fireworks + booms
  clearCelebrationTimers();
  launchFireworkBurst(W * 0.28, H * 0.28, true);
  launchFireworkBurst(W * 0.70, H * 0.26, false);
  launchFireworkBurst(W * 0.49, H * 0.22, false);
  spawnConfettiBurst(95);

  celebrationTimers.push(
    setTimeout(() => {
      if (!appState.victoryActive) return;
      launchFireworkBurst(viewport.W * 0.20, viewport.H * 0.22, true);
      launchFireworkBurst(viewport.W * 0.80, viewport.H * 0.24, false);
    }, 380),
    setTimeout(() => {
      if (!appState.victoryActive) return;
      launchFireworkBurst(viewport.W * 0.38, viewport.H * 0.18, true);
      launchFireworkBurst(viewport.W * 0.62, viewport.H * 0.19, false);
    }, 820)
  );
}

function clearCelebration() {
  appState.victoryActive = false;
  clearCelebrationTimers();
  dom.elVictoryBanner.classList.remove('visible');
  dom.elChargePct.classList.remove('victory');
  dom.elChargeBarFill.classList.remove('victory');
  particles.fireworks.length = 0;
  particles.confetti.length = 0;
  setFotonPose('idle', 0);
}

// =========================================================================
// DEMO MODE HELPERS & INTERACTIVE TOOLBAR
// =========================================================================
function rebuildDemoLeaderboard() {
  appState.leaderboard = Array.from(appState.demoPlayers.values())
    .sort((a, b) => b.giftsSent - a.giftsSent)
    .slice(0, 5);
}

function addDemoGift(isGold = false) {
  const pick = DEMO_ENGINEERS[Math.floor(Math.random() * DEMO_ENGINEERS.length)];
  const colorObj = WRAP_COLORS[pick.colorIdx];
  const ribbonObj = RIBBON_COLORS[Math.floor(Math.random() * RIBBON_COLORS.length)];

  let rec = appState.demoPlayers.get(pick.name);
  if (!rec) {
    rec = { name: pick.name, wrapColor: colorObj.hex, giftsSent: 0 };
    appState.demoPlayers.set(pick.name, rec);
  }
  const delta = isGold ? 2 : 1;
  rec.giftsSent += delta;
  appState.sessionCount = Math.min(appState.targetCount, appState.sessionCount + delta);

  spawnGiftBox({
    playerName: pick.name,
    wrapColor: colorObj.hex,
    wrapPattern: pick.patternIdx,
    ribbonColor: ribbonObj.hex,
    isGold,
  });

  rebuildDemoLeaderboard();
  updateHudDom();

  if (appState.sessionCount >= appState.targetCount && !appState.victoryActive) {
    triggerCelebration(`Команда собрала ${appState.sessionCount} подарков — Новый год спасён!`);
  }
}

function stopDemoTimers() {
  demoTimerIds.forEach((id) => clearTimeout(id));
  demoTimerIds = [];
}

function isLiveServerMode() {
  return appState.connected && !appState.demoMode;
}

function seedInitialDemo() {
  stopDemoTimers();
  appState.demoMode = true;
  appState.sessionCount = 0;
  appState.targetCount = 24;
  appState.remainingSeconds = 540;
  appState.demoPlayers.clear();
  particles.giftBoxes.length = 0;
  particles.stolenBoxes.length = 0;
  clearCelebration();
  setVirusState(false, 0, 0, 'none');

  // Drop 6 staggered gifts so the screen immediately looks alive
  const starters = [
    { idx: 0, gold: false },
    { idx: 1, gold: false },
    { idx: 2, gold: true },
    { idx: 3, gold: false },
    { idx: 4, gold: false },
    { idx: 5, gold: false },
  ];

  starters.forEach((item, i) => {
    demoTimerIds.push(setTimeout(() => {
      if (!appState.demoMode) return;
      const eng = DEMO_ENGINEERS[item.idx];
      const colorObj = WRAP_COLORS[eng.colorIdx];
      const ribbonObj = RIBBON_COLORS[i % RIBBON_COLORS.length];
      let rec = appState.demoPlayers.get(eng.name);
      if (!rec) {
        rec = { name: eng.name, wrapColor: colorObj.hex, giftsSent: 0 };
        appState.demoPlayers.set(eng.name, rec);
      }
      const add = item.gold ? 2 : 1;
      rec.giftsSent += add;
      appState.sessionCount = Math.min(appState.targetCount, appState.sessionCount + add);

      spawnGiftBox({
        playerName: eng.name,
        wrapColor: colorObj.hex,
        wrapPattern: eng.patternIdx,
        ribbonColor: ribbonObj.hex,
        isGold: item.gold,
      });

      rebuildDemoLeaderboard();
      updateHudDom();
    }, 220 + i * 260));
  });
}

// =========================================================================
// EVENT BINDINGS
// =========================================================================
// Toolbar bindings. Demo controls only work while no live server is
// connected; pressing them during a real shift must never flip the screen
// back into fake demo state or wipe the live gift stack.
dom.btnAddGift.addEventListener('click', () => {
  if (isLiveServerMode()) return;
  appState.demoMode = true;
  addDemoGift(false);
});

dom.btnAddGold.addEventListener('click', () => {
  if (isLiveServerMode()) return;
  appState.demoMode = true;
  addDemoGift(true);
});

if (dom.btnToggleStorm) {
  dom.btnToggleStorm.addEventListener('click', () => {
    if (isLiveServerMode()) return;
    const next = !appState.virusHook.active;
    setVirusState(next, next ? 12 : 0, next ? 12 : 0, next ? 'storm' : 'none');
    if (!next) {
      setFotonPose('wave', 2.2);
    }
  });
}

if (dom.btnVirusSteal) {
  dom.btnVirusSteal.addEventListener('click', () => {
    if (isLiveServerMode()) return;
    const stealAmt = Math.max(1, Math.round(appState.targetCount * 0.1));
    appState.sessionCount = Math.max(0, appState.sessionCount - stealAmt);
    triggerVirusSteal(stealAmt);
    updateHudDom();
  });
}

dom.btnFireworks.addEventListener('click', () => {
  if (isLiveServerMode()) return;
  appState.sessionCount = appState.targetCount;
  updateHudDom();
  triggerCelebration(`Колба заряжена на 100%! Собрано ${appState.sessionCount} подарков!`);
});

dom.btnReset.addEventListener('click', () => {
  if (isLiveServerMode()) return;
  particles.stolenBoxes.length = 0;
  particles.lightningBolts.length = 0;
  particles.floatingTexts.length = 0;
  seedInitialDemo();
});

if (dom.btnSoundToggle) {
  dom.btnSoundToggle.addEventListener('click', () => {
    const on = SoundFX.toggle();
    dom.btnSoundToggle.classList.toggle('active', on);
    dom.btnSoundToggle.setAttribute('aria-pressed', String(on));
    if (dom.elSoundIcon) dom.elSoundIcon.textContent = on ? '🔊' : '🔇';
  });
}

// Click directly on Virus on /capsule to fire an antivirus lightning bolt
dom.canvas.addEventListener('pointerdown', (e) => {
  if (isPointOverVirus(e.clientX, e.clientY)) {
    if (isLiveServerMode()) {
      sendWsMessage({ type: 'VIRUS_HIT', damage: 1 });
    } else {
      triggerVirusHit(1, 'Клик', true);
    }
  }
});

dom.canvas.addEventListener('pointermove', (e) => {
  dom.canvas.style.cursor = isPointOverVirus(e.clientX, e.clientY) ? 'pointer' : 'default';
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
    dom.elDemoToolbar.classList.toggle('hidden');
  } else if (e.key === 'p' || e.key === 'P' || e.key === 'з' || e.key === 'З') {
    if (dom.elPerfBadge) dom.elPerfBadge.hidden = !dom.elPerfBadge.hidden;
  }
});

// =========================================================================
// MAIN ANIMATION LOOP (60 FPS) + LIGHTWEIGHT PERF TELEMETRY
// =========================================================================
let lastTime = performance.now();
const perf = {
  frames: 0,
  sampleStart: performance.now(),
  physicsMsSum: 0,
  renderMsSum: 0,
  frameMsSum: 0,
  lowFpsStreakSec: 0,
  lastReportAt: 0,
};

function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const t = now * 0.001;
  const frameStart = performance.now();

  // 1. Smooth charge level, flashes, Foton pose timer & Virus portal state
  appState.displayCharge += (appState.targetCharge - appState.displayCharge) * Math.min(1, dt * 3.8);
  appState.portalFlash = Math.max(0, appState.portalFlash - dt * 1.5);
  appState.goldPulse = Math.max(0, appState.goldPulse - dt * 0.9);

  if (appState.foton.blend < 1) {
    appState.foton.blend = Math.min(1, appState.foton.blend + dt * 5.5);
  }
  if (!appState.victoryActive && appState.foton.pose !== 'idle') {
    appState.foton.poseTimer -= dt;
    if (appState.foton.poseTimer <= 0) {
      setFotonPose('idle', 0);
    }
  }

  updateVirusAnimation(dt);
  updateParticlesAndCelebration(dt, t);

  const p0 = performance.now();
  stepGiftPhysics(dt);
  const p1 = performance.now();
  renderFrame(t);
  const r1 = performance.now();

  perf.frames += 1;
  perf.physicsMsSum += p1 - p0;
  perf.renderMsSum += r1 - p1;
  perf.frameMsSum += r1 - frameStart;

  const elapsed = r1 - perf.sampleStart;
  if (elapsed >= 1000) {
    const fps = Math.round((perf.frames * 1000) / elapsed);
    const avgPhys = perf.physicsMsSum / perf.frames;
    const avgRend = perf.renderMsSum / perf.frames;
    const avgFrame = perf.frameMsSum / perf.frames;
    const totalParticles =
      particles.portalSparks.length +
      particles.virusSparks.length +
      particles.hitSparks.length +
      particles.fireworks.length +
      particles.confetti.length;

    if (dom.elPerfBadge && !dom.elPerfBadge.hidden) {
      dom.elPerfBadge.textContent =
        `FPS ${fps} | phys ${avgPhys.toFixed(1)}ms | ren ${avgRend.toFixed(1)}ms | box ${particles.giftBoxes.length} | pt ${totalParticles}`;
      dom.elPerfBadge.classList.toggle('is-slow', fps < 30);
    }

    if (!document.hidden && fps < 30) {
      perf.lowFpsStreakSec += elapsed / 1000;
      if (perf.lowFpsStreakSec >= 3 && r1 - perf.lastReportAt >= 15000) {
        perf.lastReportAt = r1;
        console.warn('[PERF] Capsule low FPS:', fps, { avgPhys, avgRend, boxes: particles.giftBoxes.length, totalParticles });
        if (isLiveServerMode()) {
          sendWsMessage({
            type: 'CLIENT_PERF',
            fps,
            frameMs: avgFrame,
            physicsMs: avgPhys,
            renderMs: avgRend,
            boxes: particles.giftBoxes.length,
            particles: totalParticles,
          });
        }
      }
    } else {
      perf.lowFpsStreakSec = 0;
    }

    perf.frames = 0;
    perf.sampleStart = r1;
    perf.physicsMsSum = 0;
    perf.renderMsSum = 0;
    perf.frameMsSum = 0;
  }

  requestAnimationFrame(tick);
}

// Demo timer countdown (1s tick when running in local demo mode)
setInterval(() => {
  if (appState.demoMode && !appState.victoryActive && appState.remainingSeconds > 0) {
    appState.remainingSeconds -= 1;
    dom.elShiftTimer.textContent = formatTime(appState.remainingSeconds);
  }
}, 1000);

// =========================================================================
// BOOTSTRAP
// =========================================================================
setPhysicsCallbacks({
  syncVirusButton,
  updateBossHpDom,
  flashBossBar,
});

window.addEventListener('resize', () => {
  clearGiftSpriteCache();
  computeLayout();
});
computeLayout();
initAmbientScene();
loadAllAssets(computeLayout);
seedInitialDemo();
connectWebSocket({
  updateHudDom,
  showAssistToast,
  triggerCelebration,
  clearCelebration,
  renderNominations,
  stopDemoTimers,
});
requestAnimationFrame(tick);

// Expose clean debug / Virus hooks on window
window.GiftFactoryCapsule = {
  spawnGiftBox,
  setFotonPose,
  setVirusState,
  triggerVirusHit,
  triggerVirusSteal,
  showAssistToast,
  triggerCelebration,
  clearCelebration,
};
