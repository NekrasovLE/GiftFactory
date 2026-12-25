// Copyright NekrasovLE. All Rights Reserved.
// Central configuration: paths, role sets, difficulty presets, MIME types.

const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = process.env.GF_DATA_DIR
  ? path.resolve(process.env.GF_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const STATS_FILE = path.join(DATA_DIR, 'daily_stats.json');

// Difficulty configuration presets pushed to laptops
const DIFFICULTY_PRESETS = {
  junior: {
    id: 'junior',
    label: 'Младшие (6–8 лет)',
    stepsCount: 3, // sticker step skipped
    fotonHintsAfterMs: 4500,
    urgentChance: 0.0,
    urgentDurationMs: 28000,
    virusIntervalMs: [55000, 75000],
    stormVirusMultiplier: 0.65,
    beltSpeed: 1.0,
  },
  middle: {
    id: 'middle',
    label: 'Средние (9–11 лет)',
    stepsCount: 4,
    fotonHintsAfterMs: 9000,
    urgentChance: 0.22,
    urgentDurationMs: 22000,
    virusIntervalMs: [38000, 52000],
    stormVirusMultiplier: 0.5,
    beltSpeed: 1.15,
  },
  senior: {
    id: 'senior',
    label: 'Старшие (12–15 лет)',
    stepsCount: 4,
    fotonHintsAfterMs: 0,
    urgentChance: 0.38,
    urgentDurationMs: 17000,
    virusIntervalMs: [25000, 38000],
    stormVirusMultiplier: 0.42,
    beltSpeed: 1.35,
  },
  overdrive: {
    id: 'overdrive',
    label: 'Овердрайв (Профи)',
    stepsCount: 4,
    fotonHintsAfterMs: 0,
    urgentChance: 0.55,
    urgentDurationMs: 13000,
    virusIntervalMs: [18000, 28000],
    stormVirusMultiplier: 0.35,
    beltSpeed: 1.55,
  },
};

// WebSocket roles accepted by the server (legacy UE5 role names are kept
// for protocol compatibility with external screen clients).
const KNOWN_ROLES = new Set([
  'laptop',
  'player',
  'admin',
  'capsule',
  'ue_main',
  'entrance',
  'entrance_web',
  'ue_entrance',
]);

const LAPTOP_ROLES = new Set(['laptop', 'player']);
const MAIN_SCREEN_ROLES = new Set(['ue_main', 'capsule']);

// MIME map for static assets
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
};

// Pretty URLs -> static files inside public/
const PAGE_ROUTES = {
  '/': '/index.html',
  '/play': '/index.html',
  '/play/': '/index.html',
  '/admin': '/admin.html',
  '/admin/': '/admin.html',
  '/entrance': '/entrance.html',
  '/entrance/': '/entrance.html',
  '/capsule': '/capsule.html',
  '/capsule/': '/capsule.html',
};

module.exports = {
  PORT,
  PUBLIC_DIR,
  DATA_DIR,
  STATS_FILE,
  DIFFICULTY_PRESETS,
  KNOWN_ROLES,
  LAPTOP_ROLES,
  MAIN_SCREEN_ROLES,
  MIME_TYPES,
  PAGE_ROUTES,
};
