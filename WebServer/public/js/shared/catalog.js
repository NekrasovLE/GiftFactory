// Copyright NekrasovLE. All Rights Reserved.
// Single source of truth for wrap colors, patterns, and text sanitizers shared across screens.

export const WRAP_COLORS = [
  { id: 'crimson', hex: '#d92626', light: '#ff6b6b', dark: '#7c1111', name: 'Алый' },
  { id: 'sapphire', hex: '#2563eb', light: '#60a5fa', dark: '#172e7a', name: 'Сапфировый' },
  { id: 'emerald', hex: '#10b981', light: '#6ee7b7', dark: '#065f46', name: 'Изумрудный' },
  { id: 'cyber_purple', hex: '#9333ea', light: '#c084fc', dark: '#4c147c', name: 'Кибер-фиолетовый' },
  { id: 'teal', hex: '#0891b2', light: '#67e8f9', dark: '#0e4d60', name: 'Морской' },
  { id: 'tangerine', hex: '#f97316', light: '#fdba74', dark: '#8c3309', name: 'Мандариновый' },
  { id: 'berry', hex: '#9f1239', light: '#fb7185', dark: '#4c0519', name: 'Ягодный' },
  { id: 'coral', hex: '#f43f5e', light: '#fda4af', dark: '#881337', name: 'Коралловый' },
];

export const WRAP_PATTERNS = [
  { id: 'reindeer', label: 'Оленёнок', src: '/assets/patterns/pattern_01_reindeer.png' },
  { id: 'gnome', label: 'Гномик', src: '/assets/patterns/pattern_02_gnome.png' },
  { id: 'foton', label: 'Фотон', src: '/assets/patterns/pattern_03_foton.png' },
  { id: 'virus', label: 'Вирус', src: '/assets/patterns/pattern_04_virus.png' },
  { id: 'rocket', label: 'Ракета', src: '/assets/patterns/pattern_05_rocket.png' },
  { id: 'gingerbread', label: 'Пряник', src: '/assets/patterns/pattern_06_gingerbread.png' },
  { id: 'penguin', label: 'Пингвин', src: '/assets/patterns/pattern_07_penguin.png' },
  { id: 'snowflake', label: 'Снежинка', src: '/assets/patterns/pattern_08_snowflake.png' },
  { id: 'trees', label: 'Ёлочки', src: '/assets/patterns/pattern_09_trees.png' },
  { id: 'kitten', label: 'Котик', src: '/assets/patterns/pattern_10_kitten.png' },
];

export const PATTERN_NAMES = Object.fromEntries(WRAP_PATTERNS.map((p) => [p.id, p.label]));

export function stripEmojis(text) {
  return String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
