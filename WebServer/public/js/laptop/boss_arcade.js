// Copyright NekrasovLE. All Rights Reserved.
// Phase 2 Mega-Virus 4-Game Boss Arcade with procedural GD & anti-repeat localStorage memory
// Games: 'gd' (Procedural Geometry Dash), 'flappy' (Cyber-Foton), 'arkanoid' (Antivirus Arkanoid), 'dodge' (Meteor Dodge)
// Performance: zero ctx.shadowBlur, zero per-frame ctx.filter, cached pre-tinted Mega-Virus sprite.

import { sfx } from '/js/audio.js';
import { fotonImages, imgReady, virusImages } from './assets.js';
import { wsSend } from './net.js';
import { getCanvasSize, spawnCallout, spawnParticles } from './renderer.js';
import { el, game, playerId, readStorage, serverState, writeStorage } from './state.js';

const ARCADE_STORAGE_KEY = 'gf_boss_arcade_v1';
const GAME_POOL = ['gd', 'flappy', 'arkanoid', 'dodge'];
const GAME_META = {
  gd: { title: 'КИБЕР-РЫВОК ПРОТИВ МЕГА-ВИРУСА!', short: 'Кибер-Рывок', badge: 'is-parkour' },
  flappy: { title: 'КИБЕР-ФОТОН ПРОТИВ МЕГА-ВИРУСА!', short: 'Кибер-Фотон', badge: 'is-flappy' },
  arkanoid: { title: 'АНТИВИРУС-АРКАНОИД!', short: 'Арканоид', badge: 'is-arkanoid' },
  dodge: { title: 'МЕТЕОРИТНЫЙ ДОЖДЬ!', short: 'Метеоритный Дождь', badge: 'is-dodge' },
};

let hooks = {
  updateHud: () => {},
  endBossStorm: () => {},
};

export function setBossArcadeHooks(nextHooks) {
  hooks = { ...hooks, ...nextHooks };
}

// ==================== ANTI-REPEAT MEMORY DECK ====================

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function loadDeckState() {
  const raw = readStorage(localStorage, ARCADE_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const deck = Array.isArray(parsed.deck) ? parsed.deck.filter((g) => GAME_POOL.includes(g)) : [];
        return {
          deck,
          lastGame: GAME_POOL.includes(parsed.lastGame) ? parsed.lastGame : null,
          lastGdStartMode: parsed.lastGdStartMode === 'ceiling' ? 'ceiling' : 'parkour',
        };
      }
    } catch {
      // fall through to fresh state
    }
  }
  return { deck: [], lastGame: null, lastGdStartMode: null };
}

function saveDeckState(st) {
  writeStorage(localStorage, ARCADE_STORAGE_KEY, JSON.stringify(st));
}

function refillDeck(st, avoidGame) {
  let fresh = shuffle(GAME_POOL);
  if (avoidGame && fresh[fresh.length - 1] === avoidGame && fresh.length > 1) {
    const swapIdx = Math.floor(Math.random() * (fresh.length - 1));
    const last = fresh.length - 1;
    [fresh[last], fresh[swapIdx]] = [fresh[swapIdx], fresh[last]];
  }
  st.deck = fresh;
}

function drawNextArcadeGame(avoidGame = null) {
  const st = loadDeckState();
  const avoid = avoidGame || st.lastGame;
  if (st.deck.length === 0) refillDeck(st, avoid);
  let pick = st.deck.pop();
  if (avoid && pick === avoid && st.deck.length > 0) {
    const alt = st.deck.pop();
    st.deck.push(pick);
    pick = alt;
  } else if (avoid && pick === avoid) {
    refillDeck(st, avoid);
    pick = st.deck.pop();
  }
  st.lastGame = pick;
  saveDeckState(st);
  return pick;
}

function peekNextArcadeGame(currentGame) {
  const st = loadDeckState();
  const candidates = st.deck.length > 0 ? st.deck.slice() : GAME_POOL.filter((g) => g !== currentGame);
  for (let i = candidates.length - 1; i >= 0; i--) {
    if (candidates[i] !== currentGame) return candidates[i];
  }
  return GAME_POOL[(GAME_POOL.indexOf(currentGame) + 1) % GAME_POOL.length];
}

// ==================== PROCEDURAL GEOMETRY DASH GENERATOR ====================

function generateProceduralGdTrack(levelIndex) {
  const st = loadDeckState();
  const startMode = st.lastGdStartMode === 'ceiling' ? 'parkour' : st.lastGdStartMode === 'parkour' ? 'ceiling' : Math.random() < 0.5 ? 'parkour' : 'ceiling';
  st.lastGdStartMode = startMode;
  saveDeckState(st);

  const hasPortal = Math.random() < 0.5;
  const flippedMode = startMode === 'parkour' ? 'ceiling' : 'parkour';
  const obstacles = [];
  const portals = [];
  let cursorX = 520;
  let currentMode = startMode;

  for (let z = 1; z <= 5; z++) {
    if (hasPortal && z === 3) {
      portals.push({ x: cursorX - 95, targetMode: flippedMode, used: false });
      currentMode = flippedMode;
      cursorX += 115;
    }

    if (currentMode === 'parkour') {
      const mod = z === 1 ? Math.floor(Math.random() * 2) : Math.floor(Math.random() * 4);
      if (mod === 0) {
        // Single spike
        obstacles.push({ zoneId: z, type: 'spike', x: cursorX, w: 28, h: 30, count: 1 });
        cursorX += 290;
      } else if (mod === 1) {
        // Low block + optional trailing spike
        const bw = 96 + Math.floor(Math.random() * 26);
        const bh = 34 + Math.floor(Math.random() * 6);
        obstacles.push({ zoneId: z, type: 'block', x: cursorX, w: bw, h: bh });
        if (Math.random() < 0.65) {
          obstacles.push({ zoneId: z, type: 'spike', x: cursorX + bw + 5, w: 25, h: 27, count: 1 });
        }
        cursorX += bw + 235;
      } else if (mod === 2) {
        // Double spike
        obstacles.push({ zoneId: z, type: 'spike', x: cursorX, w: 46, h: 28, count: 2 });
        cursorX += 315;
      } else {
        // Elevated platform over spikes
        const pw = 104 + Math.floor(Math.random() * 22);
        const yTop = 150 + Math.floor(Math.random() * 10);
        obstacles.push({ zoneId: z, type: 'platform', x: cursorX, w: pw, yTop, h: 16 });
        obstacles.push({ zoneId: z, type: 'spike', x: cursorX + Math.round((pw - 44) * 0.5), w: 44, h: 26, count: 2 });
        cursorX += pw + 245;
      }
    } else {
      // Ceiling-Stick zone (flip gravity on click!)
      const mod = Math.floor(Math.random() * 4);
      if (mod === 0) {
        obstacles.push({ zoneId: z, type: 'spike', x: cursorX, w: 48, h: 32, count: 2 });
        cursorX += 315;
      } else if (mod === 1) {
        obstacles.push({ zoneId: z, type: 'ceil_spike', x: cursorX, w: 48, h: 32, count: 2 });
        cursorX += 315;
      } else if (mod === 2) {
        const bw = 82 + Math.floor(Math.random() * 18);
        obstacles.push({ zoneId: z, type: 'block', x: cursorX, w: bw, h: 70 });
        cursorX += bw + 255;
      } else {
        const bw = 84 + Math.floor(Math.random() * 18);
        obstacles.push({ zoneId: z, type: 'ceil_block', x: cursorX, w: bw, h: 70 });
        cursorX += bw + 255;
      }
    }
  }

  const label = hasPortal
    ? 'Случайный Грави-Портал'
    : startMode === 'ceiling'
      ? 'Случайный Потолок'
      : 'Случайный Паркур';

  return {
    name: `${label} #${levelIndex + 1}`,
    mode: startMode,
    speed: Math.min(385, 294 + levelIndex * 16),
    finishX: cursorX + 120,
    portals,
    obstacles,
  };
}

// ==================== SHARED UI HELPERS ====================

function syncArcadePips() {
  if (!el.dashPips) return;
  const cd = game.cyberDash;
  const total = cd.stage === 'track' ? cd.totalObstacles : cd.rechargeTarget;
  const done =
    cd.stage === 'track'
      ? cd.passedCount
      : cd.stage === 'ready'
        ? cd.rechargeTarget
        : cd.rechargeClicks;

  if (el.dashPips.children.length !== total) {
    el.dashPips.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = 'dash-pip';
      el.dashPips.appendChild(pip);
    }
  }
  el.dashPips.querySelectorAll('.dash-pip').forEach((pip, idx) => {
    pip.classList.toggle('is-done', idx < done);
  });
}

function syncArcadeControlsUI() {
  const cd = game.cyberDash;
  const levelNum = cd.levelIndex + 1;
  const meta = GAME_META[cd.gameType] || GAME_META.gd;

  if (el.cyberDashTitle) {
    el.cyberDashTitle.textContent = meta.title;
  }

  if (el.dashModeBadge) {
    if (cd.stage === 'recharge') {
      el.dashModeBadge.textContent = '⚡ ПЕРЕЗАРЯДКА АТАКИ';
      el.dashModeBadge.className = 'dash-mode-badge is-recharge';
    } else if (cd.stage === 'ready') {
      el.dashModeBadge.textContent = '⚔ АТАКА ГОТОВА!';
      el.dashModeBadge.className = 'dash-mode-badge is-ready';
    } else if (cd.gameType === 'gd') {
      const isCeil = cd.mode === 'ceiling';
      el.dashModeBadge.textContent = isCeil ? `УР. ${levelNum} • 🟣 ПОТОЛОК` : `УР. ${levelNum} • 🟢 ПАРКУР`;
      el.dashModeBadge.className = `dash-mode-badge ${isCeil ? 'is-ceiling' : 'is-parkour'}`;
    } else if (cd.gameType === 'flappy') {
      el.dashModeBadge.textContent = `УР. ${levelNum} • 🐦 КИБЕР-ФОТОН`;
      el.dashModeBadge.className = 'dash-mode-badge is-flappy';
    } else if (cd.gameType === 'arkanoid') {
      el.dashModeBadge.textContent = `УР. ${levelNum} • 🧱 АРКАНОИД`;
      el.dashModeBadge.className = 'dash-mode-badge is-arkanoid';
    } else {
      el.dashModeBadge.textContent = `УР. ${levelNum} • ☄ ДОДЖ`;
      el.dashModeBadge.className = 'dash-mode-badge is-dodge';
    }
  }

  if (el.dashSubtitle) {
    if (cd.stage === 'recharge') {
      el.dashSubtitle.innerHTML = 'Кликай прямо по <strong>Мега-Вирусу</strong> на экране, чтобы перезарядить атаку!';
    } else if (cd.stage === 'ready') {
      const nextMeta = GAME_META[cd.nextGameType] || GAME_META.gd;
      el.dashSubtitle.innerHTML = `Энергия полна! Жми <strong>«АТАКОВАТЬ!»</strong> → ${nextMeta.short}`;
    } else if (cd.gameType === 'flappy') {
      el.dashSubtitle.innerHTML = 'Кликай мышкой, чтобы <strong>летать между 5 лазерами</strong> и нанести −3 HP!';
    } else if (cd.gameType === 'arkanoid') {
      el.dashSubtitle.innerHTML = 'Двигай мышкой платформу и <strong>разбей 5 ядер щита</strong> Вируса (−3 HP)!';
    } else if (cd.gameType === 'dodge') {
      el.dashSubtitle.innerHTML = 'Веди Фотона мышкой: <strong>собери 5 золотых сфер</strong> и уворачивайся от бомб!';
    } else if (cd.mode === 'ceiling') {
      el.dashSubtitle.innerHTML = `Трасса «${cd.levelName}»: кликай мышкой, чтобы <strong>прилипать к потолку и полу</strong>!`;
    } else {
      el.dashSubtitle.innerHTML = `Трасса «${cd.levelName}»: прыгай по блокам и через <strong>5 препятствий</strong> на −3 HP!`;
    }
  }

  if (el.btnDashJump) {
    el.btnDashJump.classList.remove('is-ceiling', 'is-recharging', 'is-attack-ready');
    if (cd.stage === 'recharge') {
      el.btnDashJump.disabled = true;
      el.btnDashJump.classList.add('is-recharging');
      el.btnDashJump.textContent = `⏳ ПЕРЕЗАРЯДКА: ${cd.rechargeClicks} / ${cd.rechargeTarget} — КЛИКАЙ ПО ВИРУСУ!`;
    } else if (cd.stage === 'ready') {
      const nextMeta = GAME_META[cd.nextGameType] || GAME_META.gd;
      el.btnDashJump.disabled = false;
      el.btnDashJump.classList.add('is-attack-ready');
      el.btnDashJump.textContent = `⚔ АТАКОВАТЬ! → ${nextMeta.short.toUpperCase()}`;
    } else if (cd.gameType === 'flappy') {
      el.btnDashJump.disabled = false;
      el.btnDashJump.textContent = '🚀 ВЗМАХ! (клик мышкой)';
    } else if (cd.gameType === 'arkanoid') {
      el.btnDashJump.disabled = false;
      el.btnDashJump.textContent = cd.ballLaunched ? '↔ ДВИГАЙ МЫШКОЙ ПЛАТФОРМУ' : '⚡ ЗАПУСТИТЬ ШАР! (клик)';
    } else if (cd.gameType === 'dodge') {
      el.btnDashJump.disabled = true;
      el.btnDashJump.textContent = '🖱 ВОДИ МЫШКОЙ ПО ЭКРАНУ И СОБИРАЙ ЗОЛОТО!';
    } else if (cd.mode === 'ceiling') {
      el.btnDashJump.disabled = false;
      el.btnDashJump.classList.add('is-ceiling');
      el.btnDashJump.textContent = '⇅ ПЕРЕВЕРНУТЬ ГРАВИТАЦИЮ! (клик мышкой)';
    } else {
      el.btnDashJump.disabled = false;
      el.btnDashJump.textContent = '⬆ ПРЫЖОК! (клик мышкой)';
    }
  }
}

function setArcadeStatus(text, durationSec = 1.6) {
  game.cyberDash.statusText = text;
  game.cyberDash.statusTimer = durationSec;
  if (el.dashStatusText) el.dashStatusText.textContent = text;
}

// ==================== GAME LOADERS ====================

function initGdGame(isRetry = false) {
  const cd = game.cyberDash;
  const tpl = generateProceduralGdTrack(cd.levelIndex);
  cd.levelName = tpl.name;
  cd.mode = tpl.mode;
  cd.gravityDir = 1;
  cd.cubeY = cd.groundY;
  cd.vy = 0;
  cd.angle = 0;
  cd.onSurface = true;
  cd.coyoteTimer = 0;
  cd.jumpBuffer = 0;
  cd.speed = tpl.speed;
  cd.worldX = 0;
  cd.finishX = tpl.finishX;
  cd.obstacles = tpl.obstacles.map((o) => ({ ...o, passed: false }));
  cd.portals = tpl.portals.map((p) => ({ ...p, used: false }));
  cd.trail = [];
  cd.invulnTimer = isRetry ? 0.5 : 0.25;
  setArcadeStatus(
    isRetry
      ? 'Ой! Новая случайная трасса!'
      : cd.mode === 'ceiling'
        ? `0 / 5 • Прилипай к потолку!`
        : `0 / 5 • Прыгай по блокам!`,
    isRetry ? 1.4 : 0
  );
}

function initFlappyGame(isRetry = false) {
  const cd = game.cyberDash;
  cd.flappyX = 130;
  cd.flappyY = 120;
  cd.flappyVy = -110;
  cd.worldX = 0;
  cd.speed = Math.min(235, 192 + cd.levelIndex * 10);
  cd.flappyGates = [];
  let lastCenter = 120;
  for (let i = 0; i < 5; i++) {
    const delta = (Math.random() - 0.5) * 110;
    const minC = cd.ceilingY + 52;
    const maxC = cd.groundY - 52;
    const clampedDelta = Math.max(-68, Math.min(68, delta));
    const center = Math.max(minC, Math.min(maxC, lastCenter + clampedDelta));
    lastCenter = center;
    cd.flappyGates.push({
      x: 420 + i * 245,
      gapY: center - 44,
      gapH: 88,
      w: 36,
      passed: false,
    });
  }
  cd.trail = [];
  cd.invulnTimer = isRetry ? 0.55 : 0.3;
  setArcadeStatus(isRetry ? 'Ой! Ещё полёт!' : 'Кликай, чтобы летать!', isRetry ? 1.2 : 0);
}

function initArkanoidGame(keepCores = false) {
  const cd = game.cyberDash;
  cd.paddleW = 112;
  cd.paddleX = Math.max(cd.paddleW * 0.5, Math.min(700 - cd.paddleW * 0.5, cd.paddleX || 350));
  cd.ballX = cd.paddleX;
  cd.ballY = 196;
  cd.ballVx = (Math.random() < 0.5 ? -1 : 1) * (175 + Math.random() * 45);
  cd.ballVy = -225;
  cd.ballLaunched = false;
  if (!keepCores || !Array.isArray(cd.cores) || cd.cores.length === 0) {
    const cores = [];
    const xs = [110, 225, 350, 475, 590];
    const palette = ['#f43f5e', '#fb923c', '#facc15', '#d946ef', '#38e8ff'];
    for (let i = 0; i < 5; i++) {
      cores.push({
        x: xs[i] + (Math.random() - 0.5) * 28 - 32,
        y: 52 + (i % 2) * 34 + Math.floor(Math.random() * 14),
        w: 64,
        h: 22,
        alive: true,
        color: palette[i % palette.length],
      });
    }
    cd.cores = cores;
    cd.passedCount = 0;
  }
  setArcadeStatus(keepCores ? 'Шар упал — ядра сохранены!' : 'Кликни, чтобы запустить шар!', 0);
}

function spawnNextDodgeStar() {
  const cd = game.cyberDash;
  let sx = 120 + Math.random() * 460;
  let sy = 64 + Math.random() * 116;
  if (Math.hypot(sx - cd.orbX, sy - cd.orbY) < 95) {
    sx = sx > 350 ? 130 + Math.random() * 150 : 420 + Math.random() * 150;
  }
  cd.starObj = { x: sx, y: sy, r: 15, phase: Math.random() * Math.PI * 2 };
}

function initDodgeGame() {
  const cd = game.cyberDash;
  cd.orbX = 350;
  cd.orbY = 160;
  cd.orbTargetX = 350;
  cd.orbTargetY = 160;
  cd.bombs = [];
  cd.bombSpawnTimer = 0.35;
  cd.invulnTimer = 0.35;
  spawnNextDodgeStar();
  setArcadeStatus('Собирай золотые сферы: 0 / 5', 0);
}

function loadArcadeGame(gameType, levelIndex, isRetry = false) {
  const cd = game.cyberDash;
  cd.gameType = GAME_POOL.includes(gameType) ? gameType : 'gd';
  cd.levelIndex = levelIndex;
  cd.nextGameType = peekNextArcadeGame(cd.gameType);
  cd.stage = 'track';
  cd.totalObstacles = 5;
  cd.passedCount = 0;
  cd.victoryPauseTimer = 0;
  cd.beamFlash = 0;

  if (cd.gameType === 'gd') initGdGame(isRetry);
  else if (cd.gameType === 'flappy') initFlappyGame(isRetry);
  else if (cd.gameType === 'arkanoid') initArkanoidGame(false);
  else initDodgeGame();

  syncArcadePips();
  syncArcadeControlsUI();
}

function enterRechargeArena() {
  const cd = game.cyberDash;
  cd.stage = 'recharge';
  cd.nextGameType = peekNextArcadeGame(cd.gameType);
  cd.rechargeClicks = 0;
  cd.rechargeTarget = 6;
  cd.virusX = 350;
  cd.virusY = 120;
  cd.virusPhase = 0;
  cd.virusShockTimer = 0;
  cd.virusRecoilX = 0;
  cd.virusRecoilY = 0;
  cd.arenaBolts = [];
  cd.arenaSparks = [];
  cd.arenaTexts = [];
  syncArcadePips();
  syncArcadeControlsUI();
  setArcadeStatus(`Кликай по Вирусу: 0 / ${cd.rechargeTarget}`, 0);
}

function fireMegaBeamAndRecharge() {
  const cd = game.cyberDash;
  cd.passedCount = cd.totalObstacles;
  cd.beamsFired += 1;
  cd.beamFlash = 1;
  cd.victoryPauseTimer = 0.56;
  syncArcadePips();
  sfx.portalSend(true);
  setArcadeStatus('⚡ ПОБЕДА! МЕГА-УДАР −3 HP!', 1.2);

  const bs = game.bossStorm;
  bs.hurtFlash = 1;
  bs.playerContributed = true;
  if (!bs.localOnly) {
    wsSend({ type: 'VIRUS_HIT', playerId, damage: 3 });
  }
  const canKillLocally = bs.localOnly || bs.teamReady || bs.contributorsCount >= bs.requiredContributors;
  bs.hp = canKillLocally ? Math.max(0, bs.hp - 3) : Math.max(1, bs.hp - 3);
  const { canvasW, canvasH } = getCanvasSize();
  spawnParticles(canvasW * 0.5, canvasH * 0.35, 42, '#f472b6');
  spawnCallout(canvasW * 0.5, canvasH * 0.25, '⚡ МЕГА-УДАР −3 HP!', '#fde047');
  hooks.updateHud?.();
  if (bs.hp <= 0) {
    hooks.endBossStorm?.(true);
  }
}

export function startBossArcade(requestedGame = null) {
  const cd = game.cyberDash;
  cd.active = true;
  cd.beamsFired = 0;
  cd.shakeTimer = 0;
  const chosen = GAME_POOL.includes(requestedGame) ? requestedGame : drawNextArcadeGame(cd.gameType);
  loadArcadeGame(chosen, 0, false);
  if (el.cyberDashOverlay) el.cyberDashOverlay.hidden = false;
  renderBossArcade(performance.now() * 0.001);
}

export function cycleNextBossGame() {
  const cd = game.cyberDash;
  const idx = (GAME_POOL.indexOf(cd.gameType) + 1) % GAME_POOL.length;
  const next = GAME_POOL[idx];
  if (!cd.active) {
    cd.active = true;
    if (el.cyberDashOverlay) el.cyberDashOverlay.hidden = false;
  }
  loadArcadeGame(next, cd.levelIndex, false);
  renderBossArcade(performance.now() * 0.001);
}

export function closeBossArcade() {
  const cd = game.cyberDash;
  cd.active = false;
  cd.obstacles = [];
  cd.portals = [];
  cd.flappyGates = [];
  cd.cores = [];
  cd.bombs = [];
  cd.starObj = null;
  cd.trail = [];
  cd.arenaBolts = [];
  cd.arenaSparks = [];
  cd.arenaTexts = [];
  if (el.cyberDashOverlay) el.cyberDashOverlay.hidden = true;
}

function advanceNextBossGame() {
  const cd = game.cyberDash;
  const nextGame = drawNextArcadeGame(cd.gameType);
  loadArcadeGame(nextGame, cd.levelIndex + 1, false);
  sfx.startShift();
}

// ==================== INPUT HANDLERS ====================

function triggerTrackPrimaryAction() {
  const cd = game.cyberDash;
  if (!cd.active || cd.stage !== 'track' || cd.victoryPauseTimer > 0) return;
  if (!game.started || serverState.paused) return;

  if (cd.gameType === 'gd') {
    cd.jumpBuffer = 0.14;
    if (cd.onSurface || cd.coyoteTimer > 0) {
      if (cd.mode === 'ceiling') {
        cd.gravityDir = -cd.gravityDir;
        cd.vy = cd.gravityDir * 280;
        cd.onSurface = false;
        cd.coyoteTimer = 0;
        cd.jumpBuffer = 0;
        sfx.dotHit(cd.gravityDir < 0 ? 2 : 0);
      } else {
        cd.vy = -540;
        cd.onSurface = false;
        cd.coyoteTimer = 0;
        cd.jumpBuffer = 0;
        sfx.dotHit(0);
      }
    }
  } else if (cd.gameType === 'flappy') {
    cd.flappyVy = -290;
    sfx.dotHit(1);
  } else if (cd.gameType === 'arkanoid' && !cd.ballLaunched) {
    cd.ballLaunched = true;
    cd.ballVx = (Math.random() < 0.5 ? -1 : 1) * (175 + Math.random() * 40);
    cd.ballVy = -230;
    sfx.select();
    syncArcadeControlsUI();
  }
}

export function handleBossArcadeActionClick() {
  const cd = game.cyberDash;
  if (!cd.active || !game.started || serverState.paused) return;
  if (cd.stage === 'track') triggerTrackPrimaryAction();
  else if (cd.stage === 'ready') advanceNextBossGame();
}

export function handleBossArcadePointerMove(mx, my) {
  const cd = game.cyberDash;
  if (!cd.active || cd.stage !== 'track') return;
  if (cd.gameType === 'arkanoid') {
    const half = cd.paddleW * 0.5;
    cd.paddleX = Math.max(half, Math.min(700 - half, mx));
    if (!cd.ballLaunched) cd.ballX = cd.paddleX;
  } else if (cd.gameType === 'dodge') {
    cd.orbTargetX = Math.max(22, Math.min(678, mx));
    cd.orbTargetY = Math.max(cd.ceilingY + 20, Math.min(cd.groundY - 20, my));
  }
}

export function handleBossArcadeCanvasClick(mx, my) {
  const cd = game.cyberDash;
  if (!cd.active || !game.started || serverState.paused) return;

  if (cd.stage === 'track') {
    if (cd.gameType === 'arkanoid' || cd.gameType === 'dodge') {
      handleBossArcadePointerMove(mx, my);
    }
    triggerTrackPrimaryAction();
    return;
  }
  if (cd.stage === 'ready') {
    advanceNextBossGame();
    return;
  }
  if (cd.stage !== 'recharge') return;

  const dist = Math.hypot(mx - cd.virusX, my - cd.virusY);
  if (dist > 84) {
    cd.arenaTexts.push({
      x: mx,
      y: my - 10,
      text: 'Кликай прямо по Вирусу!',
      color: '#fde68a',
      life: 0.7,
      maxLife: 0.7,
    });
    return;
  }

  cd.rechargeClicks += 1;
  cd.virusShockTimer = 0.24;
  cd.virusRecoilX = (cd.virusX < 350 ? -1 : 1) * 14;
  cd.virusRecoilY = -8;
  sfx.virusHit();

  cd.arenaBolts.push({ x1: 350, y1: 232, x2: cd.virusX, y2: cd.virusY, life: 0.2, maxLife: 0.2 });
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 70 + Math.random() * 165;
    cd.arenaSparks.push({
      x: cd.virusX,
      y: cd.virusY,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.32 + Math.random() * 0.22,
      maxLife: 0.54,
      color: i % 2 === 0 ? '#38e8ff' : '#f472b6',
      r: 2 + Math.random() * 3,
    });
  }

  const isBonusHit = cd.rechargeClicks % 3 === 0;
  cd.arenaTexts.push({
    x: cd.virusX,
    y: cd.virusY - 38,
    text: isBonusHit ? '⚡ ЗАРЯД + −1 HP!' : '+ЗАРЯД!',
    color: isBonusHit ? '#fde047' : '#67f3ff',
    life: 0.8,
    maxLife: 0.8,
  });

  if (isBonusHit) {
    const bs = game.bossStorm;
    bs.hurtFlash = 1;
    bs.playerContributed = true;
    if (!bs.localOnly) {
      wsSend({ type: 'VIRUS_HIT', playerId, damage: 1 });
    }
    const canKillLocally = bs.localOnly || bs.teamReady || bs.contributorsCount >= bs.requiredContributors;
    bs.hp = canKillLocally ? Math.max(0, bs.hp - 1) : Math.max(1, bs.hp - 1);
    hooks.updateHud?.();
    if (bs.hp <= 0) {
      hooks.endBossStorm?.(true);
      return;
    }
  }

  syncArcadePips();
  syncArcadeControlsUI();

  if (cd.rechargeClicks >= cd.rechargeTarget) {
    cd.stage = 'ready';
    cd.nextGameType = peekNextArcadeGame(cd.gameType);
    sfx.shield();
    syncArcadePips();
    syncArcadeControlsUI();
    setArcadeStatus('Атака заряжена! Жми «АТАКОВАТЬ!»', 0);
  } else {
    setArcadeStatus(`Кликай по Вирусу: ${cd.rechargeClicks} / ${cd.rechargeTarget}`, 0);
  }
}

// ==================== UPDATE LOOPS ====================

function updateGd(dt) {
  const cd = game.cyberDash;
  if (cd.onSurface) cd.coyoteTimer = 0.09;
  else cd.coyoteTimer = Math.max(0, cd.coyoteTimer - dt);

  if (cd.jumpBuffer > 0) {
    cd.jumpBuffer = Math.max(0, cd.jumpBuffer - dt);
    if (cd.onSurface || cd.coyoteTimer > 0) {
      if (cd.mode === 'ceiling') {
        cd.gravityDir = -cd.gravityDir;
        cd.vy = cd.gravityDir * 280;
        cd.onSurface = false;
        cd.coyoteTimer = 0;
        cd.jumpBuffer = 0;
        sfx.dotHit(cd.gravityDir < 0 ? 2 : 0);
      } else {
        cd.vy = -540;
        cd.onSurface = false;
        cd.coyoteTimer = 0;
        cd.jumpBuffer = 0;
        sfx.dotHit(0);
      }
    }
  }

  cd.worldX += cd.speed * dt;
  const prevBottom = cd.cubeY;
  const prevTop = cd.cubeY - cd.cubeSize;
  const grav = cd.mode === 'ceiling' ? 2250 * cd.gravityDir : 1950;
  cd.vy += grav * dt;
  cd.cubeY += cd.vy * dt;

  let landedOnSurface = false;
  if (cd.cubeY >= cd.groundY) {
    cd.cubeY = cd.groundY;
    if (cd.vy > 0) cd.vy = 0;
    if (cd.mode !== 'ceiling' || cd.gravityDir === 1) landedOnSurface = true;
  }
  if (cd.cubeY - cd.cubeSize <= cd.ceilingY) {
    cd.cubeY = cd.ceilingY + cd.cubeSize;
    if (cd.vy < 0) cd.vy = 0;
    if (cd.mode === 'ceiling' && cd.gravityDir === -1) landedOnSurface = true;
  }

  for (let i = 0; i < cd.portals.length; i++) {
    const p = cd.portals[i];
    if (p.used) continue;
    const screenX = p.x - cd.worldX;
    if (screenX <= cd.cubeX + cd.cubeSize && screenX + 26 >= cd.cubeX) {
      p.used = true;
      cd.mode = p.targetMode;
      if (cd.mode === 'ceiling') {
        cd.gravityDir = -1;
        cd.vy = -280;
        cd.onSurface = false;
        setArcadeStatus('🟣 РЕЖИМ ПОТОЛКА!', 1.6);
      } else {
        cd.gravityDir = 1;
        cd.vy = 240;
        setArcadeStatus('🟢 РЕЖИМ ПАРКУРА!', 1.6);
      }
      sfx.select();
      syncArcadeControlsUI();
    }
  }

  const cx1 = cd.cubeX + 4;
  const cx2 = cd.cubeX + cd.cubeSize - 4;
  let crashed = false;

  for (let i = 0; i < cd.obstacles.length; i++) {
    const ob = cd.obstacles[i];
    const ox = ob.x - cd.worldX;
    if (ox > 760 || ox + ob.w < -80) continue;

    if (ob.type === 'block' || ob.type === 'platform') {
      const topY = ob.type === 'block' ? cd.groundY - ob.h : ob.yTop;
      const botY = ob.type === 'block' ? cd.groundY : ob.yTop + ob.h;
      if (cx2 > ox + 2 && cx1 < ox + ob.w - 2) {
        if (prevBottom <= topY + 14 && cd.cubeY >= topY && cd.vy >= 0) {
          cd.cubeY = topY;
          cd.vy = 0;
          if (cd.mode !== 'ceiling' || cd.gravityDir === 1) landedOnSurface = true;
        } else if (cd.invulnTimer <= 0 && cd.cubeY - 4 > topY + 10 && cd.cubeY - cd.cubeSize + 4 < botY - 4) {
          crashed = true;
        }
      }
    } else if (ob.type === 'ceil_block') {
      const topY = cd.ceilingY;
      const botY = cd.ceilingY + ob.h;
      if (cx2 > ox + 2 && cx1 < ox + ob.w - 2) {
        if (prevTop >= botY - 14 && cd.cubeY - cd.cubeSize <= botY && cd.vy <= 0) {
          cd.cubeY = botY + cd.cubeSize;
          cd.vy = 0;
          if (cd.mode === 'ceiling' && cd.gravityDir === -1) landedOnSurface = true;
        } else if (cd.invulnTimer <= 0 && cd.cubeY - cd.cubeSize + 4 < botY - 10 && cd.cubeY - 4 > topY + 2) {
          crashed = true;
        }
      }
    } else if (ob.type === 'spike' && cd.invulnTimer <= 0) {
      if (cx2 > ox + 6 && cx1 < ox + ob.w - 6 && cd.cubeY - 4 > cd.groundY - ob.h + 10 && cd.cubeY - cd.cubeSize + 5 < cd.groundY) {
        crashed = true;
      }
    } else if (ob.type === 'ceil_spike' && cd.invulnTimer <= 0) {
      if (cx2 > ox + 6 && cx1 < ox + ob.w - 6 && cd.cubeY - cd.cubeSize + 4 < cd.ceilingY + ob.h - 10 && cd.cubeY - 5 > cd.ceilingY) {
        crashed = true;
      }
    }
  }

  cd.onSurface = landedOnSurface;
  if (landedOnSurface) cd.angle = Math.round(cd.angle / (Math.PI * 0.5)) * (Math.PI * 0.5);
  else cd.angle += dt * Math.PI * (cd.mode === 'ceiling' ? 2.1 * cd.gravityDir : 2.35);

  if (crashed) {
    cd.shakeTimer = 0.28;
    sfx.wrong();
    cd.passedCount = 0;
    initGdGame(true);
    syncArcadePips();
    syncArcadeControlsUI();
    return;
  }

  cd.trail.push({ x: cd.cubeX + cd.cubeSize * 0.4, y: cd.cubeY - cd.cubeSize * 0.5, life: 0.24 });
  for (let i = cd.trail.length - 1; i >= 0; i--) {
    cd.trail[i].x -= cd.speed * dt;
    cd.trail[i].life -= dt;
    if (cd.trail[i].life <= 0) cd.trail.splice(i, 1);
  }

  let maxClearedZone = 0;
  for (let z = 1; z <= cd.totalObstacles; z++) {
    const zoneObs = cd.obstacles.filter((o) => o.zoneId === z);
    if (zoneObs.length > 0 && zoneObs.every((o) => o.x + o.w - cd.worldX < cd.cubeX)) maxClearedZone = z;
  }
  if (maxClearedZone > cd.passedCount) {
    cd.passedCount = maxClearedZone;
    syncArcadePips();
    sfx.dotHit(Math.min(2, cd.passedCount - 1));
    setArcadeStatus(`Прогресс: ${cd.passedCount} / 5`, 0.9);
  }

  if (cd.finishX - cd.worldX <= cd.cubeX + cd.cubeSize) {
    fireMegaBeamAndRecharge();
  }
}

function updateFlappy(dt) {
  const cd = game.cyberDash;
  cd.worldX += cd.speed * dt;
  cd.flappyVy = Math.min(430, cd.flappyVy + 860 * dt);
  cd.flappyY += cd.flappyVy * dt;

  cd.trail.push({ x: cd.flappyX - 8, y: cd.flappyY, life: 0.26 });
  for (let i = cd.trail.length - 1; i >= 0; i--) {
    cd.trail[i].x -= cd.speed * dt;
    cd.trail[i].life -= dt;
    if (cd.trail[i].life <= 0) cd.trail.splice(i, 1);
  }

  let hit = cd.flappyY - 13 < cd.ceilingY || cd.flappyY + 13 > cd.groundY;
  for (let i = 0; i < cd.flappyGates.length; i++) {
    const g = cd.flappyGates[i];
    const gx = g.x - cd.worldX;
    if (gx + g.w < cd.flappyX - 10 && !g.passed) {
      g.passed = true;
      cd.passedCount += 1;
      syncArcadePips();
      sfx.dotHit(Math.min(2, cd.passedCount - 1));
      setArcadeStatus(`Лазеры: ${cd.passedCount} / 5`, 0.9);
    }
    if (cd.invulnTimer <= 0 && cd.flappyX + 11 > gx + 2 && cd.flappyX - 11 < gx + g.w - 2) {
      if (cd.flappyY - 11 < g.gapY || cd.flappyY + 11 > g.gapY + g.gapH) {
        hit = true;
      }
    }
  }

  if (hit && cd.invulnTimer <= 0) {
    cd.shakeTimer = 0.26;
    sfx.wrong();
    cd.passedCount = 0;
    initFlappyGame(true);
    syncArcadePips();
    return;
  }

  if (cd.passedCount >= 5) {
    fireMegaBeamAndRecharge();
  }
}

function updateArkanoid(dt) {
  const cd = game.cyberDash;
  if (!cd.ballLaunched) {
    cd.ballX = cd.paddleX;
    cd.ballY = 196;
    return;
  }

  cd.ballX += cd.ballVx * dt;
  cd.ballY += cd.ballVy * dt;

  // Walls
  if (cd.ballX <= 12) {
    cd.ballX = 12;
    cd.ballVx = Math.abs(cd.ballVx);
    sfx.click();
  } else if (cd.ballX >= 688) {
    cd.ballX = 688;
    cd.ballVx = -Math.abs(cd.ballVx);
    sfx.click();
  }
  if (cd.ballY <= cd.ceilingY + 10) {
    cd.ballY = cd.ceilingY + 10;
    cd.ballVy = Math.abs(cd.ballVy);
    sfx.click();
  }

  // Paddle bounce
  const pLeft = cd.paddleX - cd.paddleW * 0.5;
  const pRight = cd.paddleX + cd.paddleW * 0.5;
  if (cd.ballVy > 0 && cd.ballY + 9 >= 208 && cd.ballY - 9 <= 222 && cd.ballX >= pLeft - 6 && cd.ballX <= pRight + 6) {
    cd.ballY = 199;
    const hitOffset = (cd.ballX - cd.paddleX) / (cd.paddleW * 0.5);
    const speed = Math.min(340, Math.hypot(cd.ballVx, cd.ballVy) * 1.03);
    cd.ballVx = Math.max(-240, Math.min(240, hitOffset * speed * 0.78));
    cd.ballVy = -Math.sqrt(Math.max(18000, speed * speed - cd.ballVx * cd.ballVx));
    sfx.dotHit(0);
  }

  // Cores collision
  for (let i = 0; i < cd.cores.length; i++) {
    const c = cd.cores[i];
    if (!c.alive) continue;
    if (cd.ballX + 9 > c.x && cd.ballX - 9 < c.x + c.w && cd.ballY + 9 > c.y && cd.ballY - 9 < c.y + c.h) {
      c.alive = false;
      cd.ballVy = -cd.ballVy;
      cd.passedCount += 1;
      syncArcadePips();
      sfx.dotHit(Math.min(2, cd.passedCount - 1));
      setArcadeStatus(`Ядра щита: ${cd.passedCount} / 5`, 0.9);
      break;
    }
  }

  if (cd.passedCount >= 5) {
    fireMegaBeamAndRecharge();
    return;
  }

  // Drop below bottom: keep broken cores!
  if (cd.ballY > 246) {
    sfx.wrong();
    initArkanoidGame(true);
    syncArcadeControlsUI();
  }
}

function updateDodge(dt) {
  const cd = game.cyberDash;
  // Fast crisp cursor following
  const follow = 1 - Math.pow(0.0005, dt);
  cd.orbX += (cd.orbTargetX - cd.orbX) * follow;
  cd.orbY += (cd.orbTargetY - cd.orbY) * follow;

  // Spawn bombs
  cd.bombSpawnTimer -= dt;
  if (cd.bombSpawnTimer <= 0) {
    cd.bombSpawnTimer = Math.max(0.36, 0.72 - cd.levelIndex * 0.05);
    cd.bombs.push({
      x: 34 + Math.random() * 632,
      y: cd.ceilingY - 12,
      vy: 128 + Math.random() * 78 + cd.levelIndex * 10,
      r: 13,
    });
  }

  for (let i = cd.bombs.length - 1; i >= 0; i--) {
    const b = cd.bombs[i];
    b.y += b.vy * dt;
    if (cd.invulnTimer <= 0 && Math.hypot(b.x - cd.orbX, b.y - cd.orbY) < b.r + 14) {
      cd.bombs.splice(i, 1);
      cd.invulnTimer = 0.85;
      cd.shakeTimer = 0.24;
      cd.passedCount = Math.max(0, cd.passedCount - 1);
      sfx.wrong();
      syncArcadePips();
      setArcadeStatus('Бомба! −1 сфера! Берегись!', 1.1);
      continue;
    }
    if (b.y > cd.groundY + 26) cd.bombs.splice(i, 1);
  }

  if (cd.starObj) {
    cd.starObj.phase += dt * 4.2;
    if (Math.hypot(cd.starObj.x - cd.orbX, cd.starObj.y - cd.orbY) < cd.starObj.r + 18) {
      cd.passedCount += 1;
      syncArcadePips();
      sfx.dotHit(Math.min(2, cd.passedCount - 1));
      if (cd.passedCount >= 5) {
        cd.starObj = null;
        fireMegaBeamAndRecharge();
        return;
      }
      setArcadeStatus(`Сферы: ${cd.passedCount} / 5`, 0.9);
      spawnNextDodgeStar();
    }
  }
}

export function updateBossArcade(dt) {
  const cd = game.cyberDash;
  if (!cd.active) return;

  if (cd.invulnTimer > 0) cd.invulnTimer = Math.max(0, cd.invulnTimer - dt);
  if (cd.shakeTimer > 0) cd.shakeTimer = Math.max(0, cd.shakeTimer - dt);
  if (cd.beamFlash > 0) cd.beamFlash = Math.max(0, cd.beamFlash - dt * 2.0);
  if (cd.statusTimer > 0) {
    cd.statusTimer = Math.max(0, cd.statusTimer - dt);
    if (cd.statusTimer <= 0 && el.dashStatusText) {
      if (cd.stage === 'track') {
        el.dashStatusText.textContent = `Прогресс: ${cd.passedCount} / ${cd.totalObstacles}`;
      } else if (cd.stage === 'recharge') {
        el.dashStatusText.textContent = `Кликай по Вирусу: ${cd.rechargeClicks} / ${cd.rechargeTarget}`;
      }
    }
  }

  if (cd.stage === 'recharge' || cd.stage === 'ready') {
    cd.virusPhase += dt * 1.45;
    cd.virusX = 350 + Math.sin(cd.virusPhase) * 185;
    cd.virusY = 120 + Math.sin(cd.virusPhase * 2) * 32;
    cd.virusShockTimer = Math.max(0, cd.virusShockTimer - dt);
    cd.virusRecoilX *= Math.pow(0.02, dt);
    cd.virusRecoilY *= Math.pow(0.02, dt);

    for (let i = cd.arenaBolts.length - 1; i >= 0; i--) {
      cd.arenaBolts[i].life -= dt;
      if (cd.arenaBolts[i].life <= 0) cd.arenaBolts.splice(i, 1);
    }
    for (let i = cd.arenaSparks.length - 1; i >= 0; i--) {
      const sp = cd.arenaSparks[i];
      sp.life -= dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.life <= 0) cd.arenaSparks.splice(i, 1);
    }
    for (let i = cd.arenaTexts.length - 1; i >= 0; i--) {
      const ft = cd.arenaTexts[i];
      ft.life -= dt;
      ft.y -= 34 * dt;
      if (ft.life <= 0) cd.arenaTexts.splice(i, 1);
    }
    return;
  }

  if (cd.victoryPauseTimer > 0) {
    cd.victoryPauseTimer = Math.max(0, cd.victoryPauseTimer - dt);
    if (cd.victoryPauseTimer <= 0) enterRechargeArena();
    return;
  }

  if (cd.gameType === 'gd') updateGd(dt);
  else if (cd.gameType === 'flappy') updateFlappy(dt);
  else if (cd.gameType === 'arkanoid') updateArkanoid(dt);
  else updateDodge(dt);
}

// ==================== RENDERING (ZERO SHADOWBLUR, ZERO PER-FRAME FILTER) ====================

const cyberMegaVirusCache = new Map();
function getTintedMegaVirus(key, img) {
  if (cyberMegaVirusCache.has(key)) return cyberMegaVirusCache.get(key);
  const maxH = 160;
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const c = document.createElement('canvas');
  c.height = maxH;
  c.width = Math.max(1, Math.round(maxH * aspect));
  const octx = c.getContext('2d');
  if (octx) {
    octx.filter = 'hue-rotate(155deg) saturate(1.85) contrast(1.15)';
    octx.drawImage(img, 0, 0, c.width, c.height);
    octx.filter = 'none';
  }
  cyberMegaVirusCache.set(key, c);
  return c;
}

function drawMegaBeam(ctx, W, beamY, flash) {
  if (flash <= 0) return;
  ctx.save();
  ctx.globalAlpha = flash;
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
  ctx.lineWidth = 42 * flash;
  ctx.beginPath();
  ctx.moveTo(40, beamY);
  ctx.lineTo(W, beamY);
  ctx.stroke();
  ctx.strokeStyle = '#38e8ff';
  ctx.lineWidth = 22 * flash;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8 * flash;
  ctx.stroke();
  ctx.restore();
}

function renderRechargeArena(ctx, W, timeSec) {
  const cd = game.cyberDash;
  const vx = cd.virusX + cd.virusRecoilX;
  const vy = cd.virusY + cd.virusRecoilY;

  ctx.save();
  ctx.translate(vx, vy);
  ctx.strokeStyle = cd.stage === 'ready' ? '#34d399' : '#fde047';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 7]);
  ctx.rotate(timeSec * 1.6);
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const poseKey = cd.virusShockTimer > 0 ? 'shock' : 'laugh';
  const vImg = virusImages[poseKey];
  ctx.save();
  ctx.translate(vx, vy);
  ctx.fillStyle = cd.virusShockTimer > 0 ? 'rgba(56, 232, 255, 0.24)' : 'rgba(217, 70, 239, 0.2)';
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();
  if (imgReady(vImg)) {
    const sprite = getTintedMegaVirus(poseKey, vImg);
    const h = 112;
    const w = h * (sprite.width / Math.max(1, sprite.height));
    ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
  } else {
    ctx.fillStyle = cd.virusShockTimer > 0 ? '#38e8ff' : '#d946ef';
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  for (let i = 0; i < cd.arenaBolts.length; i++) {
    const b = cd.arenaBolts[i];
    const a = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.45)';
    ctx.lineWidth = 11 * a + 3;
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    ctx.lineTo((b.x1 + b.x2) * 0.5 + (Math.random() - 0.5) * 32, (b.y1 + b.y2) * 0.5);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 5 * a + 1.5;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * a + 1;
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < cd.arenaSparks.length; i++) {
    const sp = cd.arenaSparks[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
  for (let i = 0; i < cd.arenaTexts.length; i++) {
    const ft = cd.arenaTexts[i];
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.strokeStyle = '#090314';
    ctx.lineWidth = 4;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = cd.stage === 'ready' ? '#6ee7b7' : '#fde047';
  ctx.fillText(
    cd.stage === 'ready'
      ? `✓ ЗАРЯД 100%! НАЖМИ «АТАКОВАТЬ!» ВНИЗУ!`
      : `КЛИКАЙ ПО МЕГА-ВИРУСУ! (${cd.rechargeClicks} / ${cd.rechargeTarget})`,
    W * 0.5,
    24
  );
  ctx.restore();
}

function renderGd(ctx, W) {
  const cd = game.cyberDash;
  const isCeil = cd.mode === 'ceiling';

  for (let i = 0; i < cd.portals.length; i++) {
    const p = cd.portals[i];
    const px = p.x - cd.worldX;
    if (px < -50 || px > W + 50) continue;
    const isToCeil = p.targetMode === 'ceiling';
    ctx.save();
    ctx.fillStyle = isToCeil ? 'rgba(217, 70, 239, 0.22)' : 'rgba(52, 211, 153, 0.22)';
    ctx.strokeStyle = isToCeil ? '#d946ef' : '#34d399';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(px + 13, (cd.ceilingY + cd.groundY) * 0.5, 13, (cd.groundY - cd.ceilingY) * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isToCeil ? 'ПОТОЛОК' : 'ПАРКУР', px + 13, cd.ceilingY - 8);
    ctx.restore();
  }

  const fx = cd.finishX - cd.worldX;
  if (fx > -60 && fx < W + 60) {
    ctx.save();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(fx + 18, (cd.ceilingY + cd.groundY) * 0.5, 18, (cd.groundY - cd.ceilingY) * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('УДАР −3 HP', fx + 18, cd.ceilingY - 8);
    ctx.restore();
  }

  for (let i = 0; i < cd.obstacles.length; i++) {
    const ob = cd.obstacles[i];
    const ox = ob.x - cd.worldX;
    if (ox > W + 40 || ox + ob.w < -40) continue;
    if (ob.type === 'block' || ob.type === 'platform' || ob.type === 'ceil_block') {
      const topY = ob.type === 'block' ? cd.groundY - ob.h : ob.type === 'ceil_block' ? cd.ceilingY : ob.yTop;
      ctx.fillStyle = ob.type === 'platform' ? '#0ea5e9' : ob.type === 'ceil_block' ? '#6b21a8' : '#312e81';
      ctx.strokeStyle = ob.type === 'platform' ? '#a5f3fc' : '#f472b6';
      ctx.lineWidth = 2.2;
      ctx.fillRect(ox, topY, ob.w, ob.h);
      ctx.strokeRect(ox, topY, ob.w, ob.h);
    } else {
      const count = ob.count || 1;
      const sw = ob.w / count;
      const isUp = ob.type === 'ceil_spike';
      ctx.fillStyle = '#f43f5e';
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 2;
      for (let k = 0; k < count; k++) {
        const sx = ox + k * sw;
        ctx.beginPath();
        if (isUp) {
          ctx.moveTo(sx, cd.ceilingY);
          ctx.lineTo(sx + sw * 0.5, cd.ceilingY + ob.h);
          ctx.lineTo(sx + sw, cd.ceilingY);
        } else {
          ctx.moveTo(sx, cd.groundY);
          ctx.lineTo(sx + sw * 0.5, cd.groundY - ob.h);
          ctx.lineTo(sx + sw, cd.groundY);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  for (let i = 0; i < cd.trail.length; i++) {
    const tr = cd.trail[i];
    const alpha = Math.max(0, tr.life / 0.24) * 0.55;
    ctx.fillStyle = isCeil ? `rgba(217,70,239,${alpha.toFixed(3)})` : `rgba(56,232,255,${alpha.toFixed(3)})`;
    const sz = 14 * (tr.life / 0.24) + 6;
    ctx.fillRect(tr.x - sz * 0.5, tr.y - sz * 0.5, sz, sz);
  }

  drawMegaBeam(ctx, W, cd.cubeY - cd.cubeSize * 0.5, cd.beamFlash);

  const visible = cd.invulnTimer <= 0 || Math.floor(cd.invulnTimer * 18) % 2 === 0;
  if (visible) {
    ctx.save();
    ctx.translate(cd.cubeX + cd.cubeSize * 0.5, cd.cubeY - cd.cubeSize * 0.5);
    ctx.rotate(cd.angle);
    const hs = cd.cubeSize * 0.5;
    ctx.fillStyle = isCeil ? 'rgba(217, 70, 239, 0.32)' : 'rgba(56, 232, 255, 0.32)';
    ctx.fillRect(-hs - 4, -hs - 4, cd.cubeSize + 8, cd.cubeSize + 8);
    ctx.fillStyle = isCeil ? '#e879f9' : '#38e8ff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-hs, -hs, cd.cubeSize, cd.cubeSize);
    ctx.strokeRect(-hs, -hs, cd.cubeSize, cd.cubeSize);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-hs + 6, -5, 6, 6);
    ctx.fillRect(hs - 12, -5, 6, 6);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-hs + 8, -3, 3, 3);
    ctx.fillRect(hs - 10, -3, 3, 3);
    ctx.restore();
  }

  ctx.save();
  ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`Трасса: ${cd.levelName}  •  ${Math.min(100, Math.round((cd.worldX / Math.max(1, cd.finishX)) * 100))}%`, 14, 22);
  ctx.restore();
}

function renderFlappy(ctx, W) {
  const cd = game.cyberDash;
  for (let i = 0; i < cd.flappyGates.length; i++) {
    const g = cd.flappyGates[i];
    const gx = g.x - cd.worldX;
    if (gx > W + 40 || gx + g.w < -40) continue;
    ctx.fillStyle = g.passed ? 'rgba(52, 211, 153, 0.65)' : '#e11d48';
    ctx.strokeStyle = g.passed ? '#a7f3d0' : '#fecdd3';
    ctx.lineWidth = 2.2;
    ctx.fillRect(gx, cd.ceilingY, g.w, g.gapY - cd.ceilingY);
    ctx.strokeRect(gx, cd.ceilingY, g.w, g.gapY - cd.ceilingY);
    const botY = g.gapY + g.gapH;
    ctx.fillRect(gx, botY, g.w, cd.groundY - botY);
    ctx.strokeRect(gx, botY, g.w, cd.groundY - botY);
  }

  for (let i = 0; i < cd.trail.length; i++) {
    const tr = cd.trail[i];
    const a = Math.max(0, tr.life / 0.26) * 0.55;
    ctx.fillStyle = `rgba(56, 232, 255, ${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, 4 + 7 * a, 0, Math.PI * 2);
    ctx.fill();
  }

  drawMegaBeam(ctx, W, cd.flappyY, cd.beamFlash);

  const visible = cd.invulnTimer <= 0 || Math.floor(cd.invulnTimer * 18) % 2 === 0;
  if (visible) {
    ctx.save();
    ctx.translate(cd.flappyX, cd.flappyY);
    ctx.rotate(Math.max(-0.45, Math.min(0.55, cd.flappyVy / 540)));
    ctx.fillStyle = 'rgba(56, 232, 255, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    const fImg = fotonImages && fotonImages.fly;
    if (imgReady(fImg)) {
      ctx.drawImage(fImg, -20, -20, 40, 40);
    } else {
      ctx.fillStyle = '#38e8ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText(`Кибер-Фотон  •  Лазеров пройдено: ${cd.passedCount} / 5`, 14, 22);
  ctx.restore();
}

function renderArkanoid(ctx, W) {
  const cd = game.cyberDash;
  for (let i = 0; i < cd.cores.length; i++) {
    const c = cd.cores[i];
    if (!c.alive) continue;
    ctx.fillStyle = c.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeRect(c.x, c.y, c.w, c.h);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(c.x + 4, c.y + 3, c.w - 8, 5);
  }

  drawMegaBeam(ctx, W, 120, cd.beamFlash);

  // Paddle
  const pLeft = cd.paddleX - cd.paddleW * 0.5;
  ctx.fillStyle = '#0ea5e9';
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2.5;
  ctx.fillRect(pLeft, 208, cd.paddleW, 13);
  ctx.strokeRect(pLeft, 208, cd.paddleW, 13);

  // Ball
  ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
  ctx.beginPath();
  ctx.arc(cd.ballX, cd.ballY, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cd.ballX, cd.ballY, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#fed7aa';
  ctx.fillText(`Антивирус-Арканоид  •  Разбито ядер: ${cd.passedCount} / 5`, 14, 22);
  ctx.restore();
}

function renderDodge(ctx, W) {
  const cd = game.cyberDash;

  if (cd.starObj) {
    const pulse = 1 + Math.sin(cd.starObj.phase) * 0.14;
    ctx.save();
    ctx.translate(cd.starObj.x, cd.starObj.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, cd.starObj.r + 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, cd.starObj.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < cd.bombs.length; i++) {
    const b = cd.bombs[i];
    ctx.fillStyle = 'rgba(244, 63, 94, 0.26)';
    ctx.fillRect(b.x - 2, cd.ceilingY, 4, Math.max(0, b.y - cd.ceilingY));
    ctx.fillStyle = '#e11d48';
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(b.x - 2, b.y - b.r - 4, 4, 5);
  }

  drawMegaBeam(ctx, W, cd.orbY, cd.beamFlash);

  const visible = cd.invulnTimer <= 0 || Math.floor(cd.invulnTimer * 18) % 2 === 0;
  if (visible) {
    ctx.save();
    ctx.translate(cd.orbX, cd.orbY);
    ctx.fillStyle = 'rgba(56, 232, 255, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    const fImg = fotonImages && fotonImages.idle;
    if (imgReady(fImg)) {
      ctx.drawImage(fImg, -20, -20, 40, 40);
    } else {
      ctx.fillStyle = '#38e8ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(`Метеоритный Дождь  •  Золотых сфер: ${cd.passedCount} / 5`, 14, 22);
  ctx.restore();
}

export function renderBossArcade(timeSec = 0) {
  const canvas = el.cyberDashCanvas;
  if (!canvas || !game.cyberDash.active) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const cd = game.cyberDash;
  const W = canvas.width;
  const H = canvas.height;

  ctx.save();
  if (cd.shakeTimer > 0) {
    ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6);
  }

  const isCeil = cd.gameType === 'gd' && cd.mode === 'ceiling';
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, isCeil ? '#1e083b' : '#10142e');
  bg.addColorStop(0.55, '#2b0938');
  bg.addColorStop(1, '#4c0528');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const scroll = (cd.stage === 'track' && (cd.gameType === 'gd' || cd.gameType === 'flappy') ? cd.worldX * 0.45 : timeSec * 36) % 44;
  ctx.strokeStyle = isCeil ? 'rgba(217, 70, 239, 0.28)' : 'rgba(56, 232, 255, 0.14)';
  ctx.lineWidth = 1;
  for (let x = -scroll; x < W; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, cd.ceilingY);
    ctx.lineTo(x, cd.groundY);
    ctx.stroke();
  }
  for (let y = cd.ceilingY + 28; y < cd.groundY; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#190628';
  ctx.fillRect(0, 0, W, cd.ceilingY);
  ctx.fillRect(0, cd.groundY, W, H - cd.groundY);

  ctx.strokeStyle = isCeil ? '#d946ef' : 'rgba(244, 114, 182, 0.62)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, cd.ceilingY);
  ctx.lineTo(W, cd.ceilingY);
  ctx.stroke();
  ctx.strokeStyle = '#f472b6';
  ctx.beginPath();
  ctx.moveTo(0, cd.groundY);
  ctx.lineTo(W, cd.groundY);
  ctx.stroke();

  if (cd.stage === 'recharge' || cd.stage === 'ready') {
    renderRechargeArena(ctx, W, timeSec);
  } else if (cd.gameType === 'gd') {
    renderGd(ctx, W);
  } else if (cd.gameType === 'flappy') {
    renderFlappy(ctx, W);
  } else if (cd.gameType === 'arkanoid') {
    renderArkanoid(ctx, W);
  } else {
    renderDodge(ctx, W);
  }

  ctx.restore();
}
