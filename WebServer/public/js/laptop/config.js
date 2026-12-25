// Copyright NekrasovLE. All Rights Reserved.
// Shared configuration & catalog data for the Laptop Workshop Game (/)

export { WRAP_COLORS, WRAP_PATTERNS } from '/js/shared/catalog.js';

// Exact normalized UV coordinates aligned to 2K studio photo (/assets/bg/bg_workshop.jpg)
export const SCENE_UV = {
  window: { u0: 0.335, u1: 0.665, v0: 0.265, v1: 0.700 },
  belt: { uStart: 0.165, uEnd: 0.910, spawnU: 0.175, shredU: 0.870, v: 0.812 },
  crt: { u0: 0.088, u1: 0.188, v0: 0.592, v1: 0.748 },
  portal: { u: 0.922, v: 0.640 },
};

export const BELT_SPAWN_SPACING = 0.145;
export const BELT_JAM_GAP = 0.135;
export const TIER2_REVERSE_STOP_U = 0.388;

export const STATIONS = [
  {
    key: 'boxShape',
    shortTitle: 'ФОРМА',
    fullTitle: 'ГОЛО-ПРИНТЕР ФОРМЫ',
    beltU: 0.275,
    nozzleU: 0.275,
    nozzleV: 0.342,
    options: [
      { id: 'cube', label: 'Куб', iconSrc: '/assets/icons/icon_box_cube.png' },
      { id: 'cylinder', label: 'Цилиндр', iconSrc: '/assets/icons/icon_box_cylinder.png' },
      { id: 'hex', label: 'Призма', iconSrc: '/assets/icons/icon_box_hex.png' },
    ],
  },
  {
    key: 'bowShape',
    shortTitle: 'БАНТ',
    fullTitle: 'ВИХРЕВОЙ ОБВЯЗЧИК БАНТА',
    beltU: 0.500,
    nozzleU: 0.500,
    nozzleV: 0.358,
    options: [
      { id: 'classic', label: 'Классика', iconSrc: '/assets/icons/icon_bow_classic.png' },
      { id: 'star', label: 'Звезда', iconSrc: '/assets/icons/icon_bow_star.png' },
      { id: 'crown', label: 'Корона', iconSrc: '/assets/icons/icon_bow_crown.png' },
    ],
  },
  {
    key: 'topper',
    shortTitle: 'ДЕКОР',
    fullTitle: 'ФИНАЛЬНЫЙ ШТРИХ',
    beltU: 0.736,
    nozzleU: 0.736,
    nozzleV: 0.326,
    options: [
      { id: 'foton_mini', label: 'Фотон', iconSrc: '/assets/icons/icon_topper_foton.png' },
      { id: 'candy', label: 'Леденец', iconSrc: '/assets/icons/icon_topper_candy.png' },
      { id: 'star', label: 'Звезда', iconSrc: '/assets/icons/icon_topper_star.png' },
    ],
  },
];

// 3 Distinct Geometric Bow-Tying Patterns for Station 1 (БАНТ)
export const BOW_PATTERNS = {
  classic: {
    name: 'БАБОЧКА ⋈',
    ribbonColor: '#ffd54f',
    coreColor: '#fffbeb',
    glowColor: 'rgba(255, 213, 79, 0.45)',
    guideColor: 'rgba(255, 224, 130, 0.75)',
    points: [
      { relX: -0.92, relY: -0.98 },
      { relX: -0.92, relY: -0.22 },
      { relX: 0.0, relY: -0.60 },
      { relX: 0.92, relY: -0.98 },
      { relX: 0.92, relY: -0.22 },
    ],
    juniorPoints: [
      { relX: -0.88, relY: -0.95 },
      { relX: -0.88, relY: -0.24 },
      { relX: 0.88, relY: -0.95 },
      { relX: 0.88, relY: -0.24 },
    ],
  },
  star: {
    name: 'ЗВЕЗДА ★',
    ribbonColor: '#fb7185',
    coreColor: '#fde047',
    glowColor: 'rgba(251, 113, 133, 0.48)',
    guideColor: 'rgba(253, 186, 116, 0.76)',
    points: [
      { relX: 0.0, relY: -1.16 },
      { relX: 0.64, relY: -0.14 },
      { relX: -0.94, relY: -0.78 },
      { relX: 0.94, relY: -0.78 },
      { relX: -0.64, relY: -0.14 },
    ],
    juniorPoints: [
      { relX: 0.0, relY: -1.12 },
      { relX: 0.86, relY: -0.60 },
      { relX: 0.0, relY: -0.12 },
      { relX: -0.86, relY: -0.60 },
    ],
  },
  crown: {
    name: 'КОРОНА 👑',
    ribbonColor: '#38e8ff',
    coreColor: '#fde047',
    glowColor: 'rgba(56, 232, 255, 0.48)',
    guideColor: 'rgba(125, 211, 252, 0.78)',
    points: [
      { relX: -0.96, relY: -0.18 },
      { relX: -0.58, relY: -0.88 },
      { relX: 0.0, relY: -1.16 },
      { relX: 0.58, relY: -0.88 },
      { relX: 0.96, relY: -0.18 },
    ],
    juniorPoints: [
      { relX: -0.84, relY: -0.78 },
      { relX: 0.0, relY: -1.14 },
      { relX: 0.84, relY: -0.78 },
    ],
  },
};

// 20 Unique 4x4 Festive Pixel-Art Stamps (with simplified 4-5 pixel juniorGrid for 6-8 yrs)
export const PIXEL_STAMPS = [
  { id: 'tree', name: 'Ёлочка', grid: [0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'star', name: 'Звезда', grid: [0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1], juniorGrid: [0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'heart', name: 'Сердце', grid: [1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0], juniorGrid: [1, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'snowflake', name: 'Снежинка', grid: [1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1], juniorGrid: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0] },
  { id: 'snowman', name: 'Снеговик', grid: [0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0] },
  { id: 'reindeer', name: 'Олень', grid: [1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0], juniorGrid: [1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'rocket', name: 'Ракета', grid: [0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1], juniorGrid: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0] },
  { id: 'foton', name: 'Фотон', grid: [0, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'virus', name: 'Вирус', grid: [1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0], juniorGrid: [1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0] },
  { id: 'gift', name: 'Подарок', grid: [0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1], juniorGrid: [0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0] },
  { id: 'bell', name: 'Колокольчик', grid: [0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0], juniorGrid: [0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0] },
  { id: 'candle', name: 'Свеча', grid: [0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1], juniorGrid: [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { id: 'candy', name: 'Леденец', grid: [0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0], juniorGrid: [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0] },
  { id: 'comet', name: 'Комета', grid: [0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0], juniorGrid: [0, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'moon', name: 'Луна', grid: [0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0], juniorGrid: [0, 1, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0] },
  { id: 'crystal', name: 'Кристалл', grid: [0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'cat', name: 'Кот', grid: [1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0], juniorGrid: [1, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'mitten', name: 'Варежка', grid: [0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 1, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'crown', name: 'Корона', grid: [1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0], juniorGrid: [1, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'clock', name: 'Часы', grid: [0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0], juniorGrid: [0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0] },
];

export const WIRE_COLORS = [
  { id: 'cyan', hex: '#38e8ff', label: 'Циан' },
  { id: 'gold', hex: '#ffd54f', label: 'Золото' },
  { id: 'magenta', hex: '#f472b6', label: 'Маджента' },
];

export const SPAM_POPUP_TEMPLATES = [
  { title: '⚠ ВИРУС ТУТ!', msg: 'Конвейер заблокирован глитчем!' },
  { title: 'ХА-ХА-ХА!', msg: 'Попробуй закрой все мои окна!' },
  { title: 'СБОЙ ЛЕНТЫ!', msg: 'Питание 1-й линии перехвачено!' },
  { title: 'ПОДАРКИ МОИ!', msg: 'Новый год отменяется… или нет?' },
  { title: 'ОШИБКА 404', msg: 'Дед Мороз не найден в системе!' },
  { title: 'ГЛИТЧ!', msg: 'Кликни, чтобы очистить экран!' },
];
