// Copyright NekrasovLE. All Rights Reserved.
// Shared constants, palettes, DOM references, state, and pure helpers for /capsule

import {
  WRAP_COLORS,
  WRAP_PATTERNS,
  escapeHtml,
  stripEmojis,
} from '/js/shared/catalog.js';

export { WRAP_COLORS, WRAP_PATTERNS, escapeHtml, stripEmojis };

// =========================================================================
// CONSTANTS & VISUAL PALETTES
// =========================================================================
export const BG_IMAGE_URL = '/assets/bg/bg_capsule.jpg';

export const VIRUS_SPRITE_URLS = {
  idle: '/assets/virus/virus_idle.png',
  laugh: '/assets/virus/virus_laugh.png',
  zap: '/assets/virus/virus_zap.png',
  shock: '/assets/virus/virus_shock.png',
};

export const BOW_SPRITE_URLS = {
  classic: '/assets/icons/icon_bow_classic.png',
  star: '/assets/icons/icon_bow_star.png',
  crown: '/assets/icons/icon_bow_crown.png',
};

export const TOPPER_SPRITE_URLS = {
  foton: '/assets/icons/icon_topper_foton.png',
  candy: '/assets/icons/icon_topper_candy.png',
  star: '/assets/icons/icon_topper_star.png',
};

export const NOMINATION_ICON_URLS = {
  trophy: '/assets/icons/icon_nom_trophy.png',
  shield: '/assets/icons/icon_nom_shield.png',
  combo: '/assets/icons/icon_nom_combo.png',
  team: '/assets/icons/icon_nom_team.png',
};

export const BOW_KEYS = ['classic', 'star', 'crown'];
export const TOPPER_KEYS = ['foton', 'candy', 'star'];

export const RIBBON_COLORS = [
  { hex: '#ffd54f', dark: '#b8860b', light: '#fff3b0' }, // Gold
  { hex: '#ff4d6d', dark: '#a31634', light: '#ff99ac' }, // Crimson
  { hex: '#38e8ff', dark: '#0284c7', light: '#bdf6ff' }, // Cyan
  { hex: '#f472b6', dark: '#9d174d', light: '#fbcfe8' }, // Pink
];

export const PATTERN_DEFS = WRAP_PATTERNS.map((p) => ({ id: p.id, url: p.src }));

export const LEGACY_PATTERN_MAP = {
  stars: 2, // foton
  stripes: 8, // trees
  dots: 5, // gingerbread
  snow: 7, // snowflake
  zigzag: 4, // rocket
  grid: 0, // reindeer
};

export const FOTON_SPRITE_URLS = {
  idle: '/assets/foton/foton_idle.png',
  wave: '/assets/foton/foton_wave.png',
  point: '/assets/foton/foton_point.png',
  fly: '/assets/foton/foton_fly.png',
};

export const DEMO_ENGINEERS = [
  { name: 'Алиса', colorIdx: 0, patternIdx: 2 },
  { name: 'Макс', colorIdx: 1, patternIdx: 4 },
  { name: 'Тимур', colorIdx: 2, patternIdx: 0 },
  { name: 'София', colorIdx: 5, patternIdx: 9 },
  { name: 'Артём', colorIdx: 3, patternIdx: 7 },
  { name: 'Кира', colorIdx: 6, patternIdx: 6 },
  { name: 'Даня', colorIdx: 4, patternIdx: 5 },
  { name: 'Мила', colorIdx: 7, patternIdx: 1 },
];

export const MAX_PHYSICAL_BOXES = 32;

// =========================================================================
// DOM REFERENCES
// =========================================================================
const canvas = document.getElementById('workshopCanvas');
const ctx = canvas.getContext('2d');

export const dom = {
  canvas,
  ctx,
  elWsDot: document.getElementById('wsStatusDot'),
  elChargePct: document.getElementById('chargePct'),
  elGiftCounter: document.getElementById('giftCounter'),
  elShiftTimer: document.getElementById('shiftTimer'),
  elTimerPill: document.getElementById('timerPill'),
  elChargeBarFill: document.getElementById('chargeBarFill'),
  elLeaderboard: document.getElementById('leaderboardList'),
  elVictoryBanner: document.getElementById('victoryBanner'),
  elVictoryKicker: document.getElementById('victoryKicker'),
  elVictorySub: document.getElementById('victorySub'),
  elNominationsStrip: document.getElementById('nominationsStrip'),
  elBossHpPanel: document.getElementById('bossHpPanel'),
  elBossLabel: document.getElementById('bossLabel'),
  elBossHint: document.getElementById('bossHint'),
  elBossTeamPill: document.getElementById('bossTeamPill'),
  elBossHpText: document.getElementById('bossHpText'),
  elBossHpFill: document.getElementById('bossHpFill'),
  elAssistToast: document.getElementById('assistToast'),
  elAssistToastText: document.getElementById('assistToastText'),
  elChallengeBanner: document.getElementById('challengeBanner'),
  elChallengeBannerTitle: document.getElementById('challengeBannerTitle'),
  elChallengeBannerProgress: document.getElementById('challengeBannerProgress'),
  elChallengeBannerTimer: document.getElementById('challengeBannerTimer'),
  elChallengeBannerFill: document.getElementById('challengeBannerFill'),
  elDemoToolbar: document.getElementById('demoToolbar'),
  btnAddGift: document.getElementById('btnAddGift'),
  btnAddGold: document.getElementById('btnAddGold'),
  btnToggleStorm: document.getElementById('btnToggleStorm'),
  btnVirusSteal: document.getElementById('btnVirusSteal'),
  btnFireworks: document.getElementById('btnFireworks'),
  btnReset: document.getElementById('btnReset'),
  btnSoundToggle: document.getElementById('btnSoundToggle'),
  elSoundIcon: document.getElementById('soundIcon'),
  elPerfBadge: document.getElementById('perfBadge'),
};

// =========================================================================
// SHARED APPLICATION STATE
// =========================================================================
export const appState = {
  connected: false,
  demoMode: true,
  phase: 'PLAYING', // LOBBY | PLAYING | FINAL_STORM | VICTORY
  sessionCount: 0,
  targetCount: 40,
  progressPct: 0,
  autoBalance: true,
  remainingSeconds: 600,
  displayCharge: 0, // smooth animated 0..1
  targetCharge: 0,
  victoryActive: false,
  portalFlash: 0, // 0..1 flash when a gift teleports in
  goldPulse: 0, // 0..1 golden glow when a gold gift drops
  specialOrderActive: false,

  // Virus state & emerald portal emergence animation
  virusHook: {
    active: false,
    hp: 0,
    maxHp: 0,
    reason: 'none',
    bossPhase: 0,
    contributorsCount: 0,
    requiredContributors: 1,
    teamReady: false,
  },
  virusAnim: {
    progress: 0, // 0 = hidden, 1 = fully emerged from emerald portal
    pose: 'idle', // idle | laugh | zap | shock
    shockTimer: 0,
    zapTimer: 0,
    tempShowTimer: 0,
    defeatRetreatTimer: 0,
    recoilX: 0,
    recoilY: 0,
    glitchCooldown: 0,
    glitchBurst: 0,
    glitchOffsetX: 0,
    glitchOffsetY: 0,
    sparkAccum: 0,
    lastHitAt: 0,
    lastStealAt: 0,
    tractorBeam: {
      timer: 0,
      duration: 1.9,
    },
  },

  // Foton animation state
  foton: {
    pose: 'idle', // idle | wave | point | fly
    poseTimer: 0,
    prevPose: 'idle',
    blend: 1,
    bobPhase: 0,
  },

  // HUD data
  teamChallenge: null,
  leaderboard: [],
  nominations: [],
  demoPlayers: new Map(),
};

// =========================================================================
// SHARED VIEWPORT, LAYOUT & PARTICLE COLLECTIONS
// =========================================================================
export const viewport = {
  W: window.innerWidth,
  H: window.innerHeight,
  DPR: Math.min(window.devicePixelRatio || 1, 2),
  bgRect: { ox: 0, oy: 0, sw: window.innerWidth, sh: window.innerHeight },
};

export const layout = {
  capsule: {
    cx: 0,
    glassLeft: 0,
    glassRight: 0,
    glassTop: 0,
    glassBottom: 0,
    glassWidth: 0,
    glassHeight: 0,
    innerLeft: 0,
    innerRight: 0,
    innerWidth: 0,
    floorY: 0,
    portalX: 0,
    portalY: 0,
    spawnX: 0,
    spawnY: 0,
    scaleX: 0,
    scaleBotY: 0,
    scaleTopY: 0,
  },
  leftWin: { x: 0, y: 0, w: 0, h: 0 },
  rightWin: { x: 0, y: 0, w: 0, h: 0 },
  foton: { cx: 0, cy: 0, height: 0 },
  virus: { cx: 0, cy: 0, height: 0 },
};

export const particles = {
  snowFlakes: [],
  bokehLights: [],
  energyBubbles: [],
  portalSparks: [],
  virusSparks: [],
  hitSparks: [],
  lightningBolts: [],
  floatingTexts: [],
  stolenBoxes: [],
  fireworks: [],
  confetti: [],
  giftBoxes: [],
};

// =========================================================================
// SHARED STATE & FORMATTING HELPERS
// =========================================================================
export function setFotonPose(pose, durationSec = 2.4) {
  if (!FOTON_SPRITE_URLS[pose]) return;
  if (appState.foton.pose !== pose) {
    appState.foton.prevPose = appState.foton.pose;
    appState.foton.pose = pose;
    appState.foton.blend = 0;
  }
  appState.foton.poseTimer = durationSec;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function resolveColor(hexOrId) {
  if (typeof hexOrId === 'number') {
    return WRAP_COLORS[((hexOrId % WRAP_COLORS.length) + WRAP_COLORS.length) % WRAP_COLORS.length];
  }
  const str = String(hexOrId || '').toLowerCase();
  const byId = WRAP_COLORS.find((c) => c.id === str || c.hex.toLowerCase() === str);
  if (byId) return byId;
  if (/^#[0-9a-f]{6}$/i.test(str)) {
    return {
      id: 'custom',
      hex: str,
      dark: shadeHex(str, -36),
      light: shadeHex(str, 42),
    };
  }
  return WRAP_COLORS[Math.floor(Math.random() * WRAP_COLORS.length)];
}

export function shadeHex(hex, amount) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (num & 255) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

export function resolvePatternIndex(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return ((Math.floor(val) % PATTERN_DEFS.length) + PATTERN_DEFS.length) % PATTERN_DEFS.length;
  }
  const str = String(val || '').toLowerCase();
  if (LEGACY_PATTERN_MAP[str] !== undefined) return LEGACY_PATTERN_MAP[str];
  const directIdx = PATTERN_DEFS.findIndex((p) => str.includes(p.id));
  if (directIdx >= 0) return directIdx;
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) % PATTERN_DEFS.length;
}

export function resolveRibbon(hexOrIdx) {
  if (typeof hexOrIdx === 'number') {
    return RIBBON_COLORS[hexOrIdx % RIBBON_COLORS.length];
  }
  const str = String(hexOrIdx || '').toLowerCase();
  if (str.includes('fde047') || str.includes('ffd54f') || str.includes('gold')) return RIBBON_COLORS[0];
  if (str.includes('ef4444') || str.includes('ff4d6d') || str.includes('red')) return RIBBON_COLORS[1];
  if (str.includes('38bdf8') || str.includes('38e8ff') || str.includes('cyan')) return RIBBON_COLORS[2];
  if (str.includes('ec4899') || str.includes('f472b6') || str.includes('pink')) return RIBBON_COLORS[3];
  return RIBBON_COLORS[Math.floor(Math.random() * RIBBON_COLORS.length)];
}

export function resolveBowStyle(val, isGold = false) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return BOW_KEYS[((Math.floor(val) % BOW_KEYS.length) + BOW_KEYS.length) % BOW_KEYS.length];
  }
  const str = String(val || '').toLowerCase();
  if (str.includes('crown') || str.includes('корон')) return 'crown';
  if (str.includes('star') || str.includes('звезд')) return 'star';
  if (str.includes('classic') || str.includes('классик') || str.includes('bow')) return 'classic';
  if (isGold) return Math.random() < 0.6 ? 'crown' : 'star';
  return BOW_KEYS[Math.floor(Math.random() * BOW_KEYS.length)];
}

export function resolveTopper(val, fallbackVal = '') {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return TOPPER_KEYS[((Math.floor(val) % TOPPER_KEYS.length) + TOPPER_KEYS.length) % TOPPER_KEYS.length];
  }
  const str = `${val || ''} ${fallbackVal || ''}`.toLowerCase();
  if (str.includes('foton') || str.includes('фотон')) return 'foton';
  if (str.includes('candy') || str.includes('cane') || str.includes('леден') || str.includes('snow')) return 'candy';
  if (str.includes('star') || str.includes('звезд')) return 'star';
  return TOPPER_KEYS[Math.floor(Math.random() * TOPPER_KEYS.length)];
}

export function hexToRgba(hex, alpha) {
  const num = parseInt(hex.slice(1), 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha.toFixed(3)})`;
}
