// Copyright NekrasovLE. All Rights Reserved.
// Shared mutable state, DOM refs, storage helpers, and stamp deck

import { PIXEL_STAMPS, SCENE_UV, STATIONS, WRAP_COLORS, WRAP_PATTERNS } from './config.js';

const storageKey = 'gf_player_token';

export function readStorage(store, key) {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(store, key, value) {
  try {
    store.setItem(key, value);
  } catch {
    // storage may be blocked — keep in-memory only
  }
}

let resolvedPlayerId = readStorage(sessionStorage, storageKey);
if (!resolvedPlayerId) {
  resolvedPlayerId = 'p_' + Math.random().toString(36).slice(2, 10);
  writeStorage(sessionStorage, storageKey, resolvedPlayerId);
}
export let playerId = resolvedPlayerId;

export function rotatePlayerId() {
  playerId = 'p_' + Math.random().toString(36).slice(2, 10);
  writeStorage(sessionStorage, storageKey, playerId);
  return playerId;
}

export const profile = {
  name: readStorage(sessionStorage, 'gf_last_name') || '',
  wrapColorId: readStorage(sessionStorage, 'gf_wrap_color') || 'crimson',
  wrapPatternId: readStorage(sessionStorage, 'gf_wrap_pattern') || 'foton',
  registered: false,
};

export function getSelectedColor() {
  return WRAP_COLORS.find((c) => c.id === profile.wrapColorId) || WRAP_COLORS[0];
}

export function getSelectedPattern() {
  return WRAP_PATTERNS.find((p) => p.id === profile.wrapPatternId) || WRAP_PATTERNS[2];
}

export const serverState = {
  connected: false,
  phase: 'LOBBY',
  paused: false,
  difficulty: 'middle', // 'junior' | 'middle' | 'senior' | 'overdrive'
  virusEnabled: true,
  urgentOrdersEnabled: true,
  specialOrderActive: false,
  specialOrderRemainingSeconds: 0,
  virusAttack: {
    active: false,
    hp: 0,
    maxHp: 0,
    reason: 'none',
    bossPhase: 0,
    contributorsCount: 0,
    requiredContributors: 1,
    teamReady: false,
  },
  progressPct: 0,
  sessionCount: 0,
  targetCount: 60,
  durationMinutes: 10,
  onlineLaptops: 1,
  remainingSeconds: 600,
  directorIntensity: 1.0,
  directorMode: 'normal',
  teamChallenge: null,
  groupEpoch: readStorage(sessionStorage, 'gf_group_epoch') || '',
};

export function setKnownGroupEpoch(epoch) {
  const val = epoch ? String(epoch) : '';
  serverState.groupEpoch = val;
  if (val) {
    writeStorage(sessionStorage, 'gf_group_epoch', val);
  } else {
    try {
      sessionStorage.removeItem('gf_group_epoch');
    } catch {
      // ignore
    }
  }
}

export const game = {
  started: false,
  editingProfile: false,
  giftsSent: 0,
  combo: 0,
  maxCombo: 0,
  virusesDefeated: 0,
  pixelArtsDrawn: 0,
  orderSeq: 1,
  nextGiftId: 1,
  shieldReady: false,
  nextStationHackAt: 4,

  // Multi-gift conveyor queue & explicit drive mode ('forward' | 'stop' | 'reverse')
  beltOffset: 0,
  beltReversing: false,
  beltDriveMode: 'forward',
  gifts: [],
  selectedGiftId: null,
  spawnCooldown: 0,
  lastJamSfxAt: 0,

  // Registration preview gentle pop pulse when switching pattern/color
  previewPulse: 0,

  // Station 1 Connect-the-Dots overlay over the active gift
  bowDots: {
    active: false,
    giftId: null,
    pendingBowShape: null,
    patternKey: 'classic',
    patternName: 'БАБОЧКА ⋈',
    ribbonColor: '#ffd54f',
    coreColor: '#fffbeb',
    glowColor: 'rgba(255, 213, 79, 0.45)',
    guideColor: 'rgba(255, 224, 130, 0.75)',
    count: 5,
    nextIndex: 0,
    dots: [],
    dragging: false,
    pointerX: 0,
    pointerY: 0,
    snapBurst: 0,
  },

  // Station 2 Creative Golden Order Pixel-Art Holo-Stamp modal
  pixelModal: {
    active: false,
    giftId: null,
    stamp: null,
    targetGrid: [],
    paintGrid: new Array(16).fill(false),
    dragging: false,
    paintValue: true,
    completing: false,
    sessionId: 0,
    closeTimer: null,
  },

  // 3 Overhead Holo-Assemblers animation state
  stationsAnim: [
    { drop: 0, beam: 0, flash: 0, completed: false },
    { drop: 0, beam: 0, flash: 0, completed: false },
    { drop: 0, beam: 0, flash: 0, completed: false },
  ],

  // Mini-Game 1: Belt Virus glitch cube
  beltVirus: {
    active: false,
    x: SCENE_UV.belt.spawnU,
    v: SCENE_UV.belt.v,
    hp: 3,
    maxHp: 3,
    hitFlash: 0,
    shredding: false,
    shredTimer: 0,
    yDrop: 0,
  },
  screenGlitchUntil: 0,

  // Mini-Game 2: Station Hack modal & Spam Popups
  lastHackMode: null,
  devHackCycleIdx: 0,
  stationHack: {
    active: false,
    mode: 'wires',
    progress: 0,
    target: 3,
    selectedLeft: null,
    draggingLeft: null,
    selectedRight: null,
    draggingRight: null,
    dragPointer: null,
    connected: {},
    rightOrder: [],
    calibPos: 0.2,
    calibDir: 1,
    simonSeq: [],
    simonInputIdx: 0,
    simonPlaying: false,
    simonTimers: [],
    shockUntil: 0,
    sessionId: 0,
    closeTimer: null,
  },

  // Mini-Game 3: Boss Storm (Phase 1 drones + Phase 2 Cyber-Dash)
  bossStorm: {
    active: false,
    localOnly: false,
    bossPhase: 1,
    hp: 12,
    maxHp: 12,
    contributorsCount: 0,
    requiredContributors: 1,
    teamReady: false,
    playerContributed: false,
    endsAt: 0,
    drones: [],
    bolts: [],
    hurtFlash: 0,
  },

  // Phase 2 Mega-Virus 4-Game Boss Arcade (Geometry Dash, Flappy Bird, Arkanoid, Dodge)
  cyberDash: {
    active: false,
    gameType: 'gd', // 'gd' | 'flappy' | 'arkanoid' | 'dodge'
    nextGameType: 'flappy',
    stage: 'track', // 'track' | 'recharge' | 'ready'
    levelIndex: 0,
    levelName: 'Неоновый Паркур',
    mode: 'parkour', // 'parkour' | 'ceiling'
    gravityDir: 1, // 1 = down (floor), -1 = up (ceiling)
    ceilingY: 36,
    groundY: 204,
    cubeX: 110,
    cubeY: 204,
    cubeSize: 32,
    vy: 0,
    angle: 0,
    onSurface: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    speed: 295,
    worldX: 0,
    finishX: 2380,
    obstacles: [],
    portals: [],
    passedCount: 0,
    totalObstacles: 5,
    trail: [],
    beamsFired: 0,
    invulnTimer: 0,
    shakeTimer: 0,
    beamFlash: 0,
    victoryPauseTimer: 0,
    statusTimer: 0,
    statusText: 'Кликай мышкой, чтобы прыгать!',
    rechargeClicks: 0,
    rechargeTarget: 6,
    virusX: 350,
    virusY: 120,
    virusPhase: 0,
    virusShockTimer: 0,
    virusRecoilX: 0,
    virusRecoilY: 0,
    arenaBolts: [],
    arenaSparks: [],
    arenaTexts: [],
    // Flappy Bird state
    flappyX: 130,
    flappyY: 120,
    flappyVy: 0,
    flappyGates: [],
    // Arkanoid state
    paddleX: 350,
    paddleW: 112,
    ballX: 350,
    ballY: 196,
    ballVx: 185,
    ballVy: -225,
    ballLaunched: false,
    cores: [],
    // Dodge state
    orbX: 350,
    orbY: 168,
    orbTargetX: 350,
    orbTargetY: 168,
    starObj: null,
    bombs: [],
    bombSpawnTimer: 0.4,
  },

  // Conveyor Ice Freeze micro-event (4 clickable ice shards)
  iceFreeze: {
    active: false,
    shardsLeft: 0,
    nextFreezeAt: 7,
  },

  // Foton CRT mood & Virus peek
  fotonMood: 'idle',
  fotonMoodUntil: 0,
  fotonPop: 0,
  virusPeek: 0,

  // Visual FX
  portalFlare: 0,
  shredderFlare: 0,
  shieldWave: 0,
  particles: [],
  callouts: [],
  snowflakes: [],
  victoryConfetti: [],
  victoryShown: false,
  sessionEpoch: 0,
};

for (let i = 0; i < 64; i++) {
  game.snowflakes.push({
    x: Math.random(),
    y: Math.random(),
    r: 1.1 + Math.random() * 2.4,
    speed: 0.032 + Math.random() * 0.055,
    drift: (Math.random() - 0.5) * 0.024,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.35 + Math.random() * 0.55,
  });
}

let pixelStampDeck = [];
let lastDrawnStampId = null;

export function drawNextPixelStamp() {
  if (pixelStampDeck.length === 0) {
    pixelStampDeck = PIXEL_STAMPS.map((_, idx) => idx);
    for (let i = pixelStampDeck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pixelStampDeck[i], pixelStampDeck[j]] = [pixelStampDeck[j], pixelStampDeck[i]];
    }
    if (lastDrawnStampId && PIXEL_STAMPS[pixelStampDeck[pixelStampDeck.length - 1]].id === lastDrawnStampId) {
      const swapIdx = Math.floor(Math.random() * (pixelStampDeck.length - 1));
      const last = pixelStampDeck.length - 1;
      [pixelStampDeck[last], pixelStampDeck[swapIdx]] = [pixelStampDeck[swapIdx], pixelStampDeck[last]];
    }
  }
  const stamp = PIXEL_STAMPS[pixelStampDeck.pop()];
  lastDrawnStampId = stamp.id;
  return stamp;
}

export function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function isJunior() {
  return serverState.difficulty === 'junior';
}

export function isWaitingForStart() {
  return Boolean(serverState.connected && serverState.phase === 'LOBBY');
}

export function getMaxSimultaneousGifts() {
  return 1;
}

export function findStationOption(stationIdx, optionId) {
  const st = STATIONS[stationIdx];
  if (!st) return null;
  return st.options.find((o) => o.id === optionId) || st.options[0];
}

export const el = {
  app: document.getElementById('app'),
  regOverlay: document.getElementById('registration-overlay'),
  regName: document.getElementById('reg-name'),
  regColorRow: document.getElementById('reg-color-row'),
  regColorName: document.getElementById('reg-color-name'),
  regPatternGrid: document.getElementById('reg-pattern-grid'),
  regPatternName: document.getElementById('reg-pattern-name'),
  regGreeting: document.getElementById('reg-greeting'),
  regPreviewCanvas: document.getElementById('reg-preview-canvas'),
  regPreviewCaption: document.getElementById('reg-preview-caption'),
  btnStartShift: document.getElementById('btn-start-shift'),

  hudBar: document.getElementById('hud-bar'),
  hudNormalWrap: document.getElementById('hud-normal-wrap'),
  hudBossWrap: document.getElementById('hud-boss-wrap'),
  hudBossLabel: document.getElementById('hud-boss-label'),
  hudBossFill: document.getElementById('hud-boss-fill'),
  hudBossTeam: document.getElementById('hud-boss-team'),
  hudBossHint: document.getElementById('hud-boss-hint'),
  cyberDashOverlay: document.getElementById('cyber-dash-overlay'),
  cyberDashCanvas: document.getElementById('cyber-dash-canvas'),
  cyberDashTitle: document.getElementById('cyber-dash-title'),
  btnDashJump: document.getElementById('btn-dash-jump'),
  dashPips: document.getElementById('dash-pips'),
  dashStatusText: document.getElementById('dash-status-text'),
  dashModeBadge: document.getElementById('dash-mode-badge'),
  dashSubtitle: document.getElementById('dash-subtitle'),
  challengePill: document.getElementById('challenge-pill'),
  challengeText: document.getElementById('challenge-text'),
  iceFreezeLayer: document.getElementById('ice-freeze-layer'),
  iceShardsStage: document.getElementById('ice-shards-stage'),
  hudCapsuleFill: document.getElementById('hud-capsule-fill'),
  hudCapsulePct: document.getElementById('hud-capsule-pct'),
  hudModePill: document.getElementById('hud-mode-pill'),
  hudTimer: document.getElementById('hud-timer'),
  hudGifts: document.getElementById('hud-gifts'),
  hudComboPill: document.getElementById('hud-combo-pill'),
  hudComboVal: document.getElementById('hud-combo-val'),
  btnShield: document.getElementById('btn-shield'),
  btnMute: document.getElementById('btn-mute'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  wsStatusDot: document.getElementById('ws-status-dot'),

  orderCard: document.getElementById('order-card'),
  orderBadge: document.getElementById('order-badge'),
  orderUrgentWrap: document.getElementById('order-urgent-wrap'),
  orderUrgentTime: document.getElementById('order-urgent-time'),
  orderUrgentFill: document.getElementById('order-urgent-fill'),
  orderRecipeGrid: document.getElementById('order-recipe-grid'),
  orderSlotTier2Pill: document.getElementById('order-slot-tier2-pill'),
  orderSlotIcon0: document.getElementById('order-slot-icon-0'),
  orderSlotImg0: document.getElementById('order-slot-img-0'),
  orderSlotImg0Top: document.getElementById('order-slot-img-0-top'),
  orderSlotLabel0: document.getElementById('order-slot-label-0'),
  orderSlotImg1: document.getElementById('order-slot-img-1'),
  orderSlotLabel1: document.getElementById('order-slot-label-1'),
  orderSlotStep2: document.getElementById('order-slot-step-2'),
  orderSlotImg2: document.getElementById('order-slot-img-2'),
  orderSlotPixelBadge: document.getElementById('order-slot-pixel-badge'),
  orderSlotLabel2: document.getElementById('order-slot-label-2'),
  specialOrderVignette: document.getElementById('special-order-vignette'),
  virusGlitchOverlay: document.getElementById('virus-glitch-overlay'),
  spamPopupsLayer: document.getElementById('spam-popups-layer'),
  spamBannerText: document.getElementById('spam-banner-text'),
  spamPopupsStage: document.getElementById('spam-popups-stage'),
  engineerChip: document.getElementById('engineer-chip'),
  engineerChipDot: document.getElementById('engineer-chip-dot'),
  engineerChipName: document.getElementById('engineer-chip-name'),

  controlDeck: document.getElementById('control-deck'),
  deckJamBar: document.getElementById('deck-jam-bar'),
  beltControlsBar: document.getElementById('belt-controls-bar'),
  btnBeltBack: document.getElementById('btn-belt-back'),
  btnBeltStop: document.getElementById('btn-belt-stop'),
  btnBeltFwd: document.getElementById('btn-belt-fwd'),
  btnQuickReverse: document.getElementById('btn-quick-reverse'),
  deckStatusHint: document.getElementById('deck-status-hint'),
  stationGroup0: document.getElementById('station-group-0'),
  stationGroup1: document.getElementById('station-group-1'),
  stationGroup2: document.getElementById('station-group-2'),
  stationGroup3: document.getElementById('station-group-3'),
  stationBtns0: document.getElementById('station-btns-0'),
  stationBtns1: document.getElementById('station-btns-1'),
  stationBtns2: document.getElementById('station-btns-2'),
  btnShredder: document.getElementById('btn-shredder'),
  btnShredderLabel: document.getElementById('btn-shredder-label'),

  pixelStampModal: document.getElementById('pixel-stamp-modal'),
  pixelStampTitle: document.getElementById('pixel-stamp-title'),
  pixelTargetGrid: document.getElementById('pixel-target-grid'),
  pixelPaintGrid: document.getElementById('pixel-paint-grid'),
  pixelStampProgress: document.getElementById('pixel-stamp-progress'),
  btnPixelClear: document.getElementById('btn-pixel-clear'),

  stationHackModal: document.getElementById('station-hack-modal'),
  hackVirusMascot: document.getElementById('hack-virus-mascot'),
  hackSubtitle: document.getElementById('hack-subtitle'),
  hackWiresStage: document.getElementById('hack-wires-stage'),
  hackWiresLeft: document.getElementById('hack-wires-left'),
  hackWiresRight: document.getElementById('hack-wires-right'),
  hackWiresSvg: document.getElementById('hack-wires-svg'),
  hackCalibStage: document.getElementById('hack-calib-stage'),
  hackCalibTrack: document.getElementById('hack-calib-track'),
  hackCalibPips: document.getElementById('hack-calib-pips'),
  hackCalibZone: document.getElementById('hack-calib-zone'),
  hackCalibMarker: document.getElementById('hack-calib-marker'),
  btnCalibStop: document.getElementById('btn-calib-stop'),
  hackRebootStage: document.getElementById('hack-reboot-stage'),
  hackRebootPips: document.getElementById('hack-reboot-pips'),
  btnRebootTap: document.getElementById('btn-reboot-tap'),
  hackSimonStage: document.getElementById('hack-simon-stage'),
  hackSimonStatus: document.getElementById('hack-simon-status'),
  btnSimonReplay: document.getElementById('btn-simon-replay'),
  hackSimonPips: document.getElementById('hack-simon-pips'),
  hackSimonGrid: document.getElementById('hack-simon-grid'),
  hackProgressText: document.getElementById('hack-progress-text'),

  lobbyWaitOverlay: document.getElementById('lobby-wait-overlay'),
  lobbyWaitSubtitle: document.getElementById('lobby-wait-subtitle'),
  lobbyWaitCount: document.getElementById('lobby-wait-count'),
  btnEditProfileLobby: document.getElementById('btn-edit-profile-lobby'),
  pauseOverlay: document.getElementById('pause-overlay'),
  workshopCanvas: document.getElementById('workshop-canvas'),

  victoryOverlay: document.getElementById('victory-overlay'),
  victoryKicker: document.getElementById('victory-kicker'),
  victoryConfettiCanvas: document.getElementById('victory-confetti-canvas'),
  victoryHeroName: document.getElementById('victory-hero-name'),
  victoryStatGifts: document.getElementById('victory-stat-gifts'),
  victoryStatCombo: document.getElementById('victory-stat-combo'),
  victoryStatViruses: document.getElementById('victory-stat-viruses'),
  victoryStatArts: document.getElementById('victory-stat-arts'),
  victorySummary: document.getElementById('victory-summary'),
  btnVictoryClose: document.getElementById('btn-victory-close'),
};
