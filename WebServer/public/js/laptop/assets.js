// Copyright NekrasovLE. All Rights Reserved.
// Image asset loader & edge BFS flood-fill alpha processor

import { WRAP_PATTERNS } from './config.js';

export const patternCanvases = new Map(); // id -> HTMLCanvasElement (transparent bg)

export const workshopBgImage = new Image();
workshopBgImage.src = '/assets/bg/bg_workshop.jpg';

export const fotonImages = {
  idle: new Image(),
  point: new Image(),
  wave: new Image(),
  fly: new Image(),
};
fotonImages.idle.src = '/assets/foton/foton_idle.png';
fotonImages.point.src = '/assets/foton/foton_point.png';
fotonImages.wave.src = '/assets/foton/foton_wave.png';
fotonImages.fly.src = '/assets/foton/foton_fly.png';

export const virusImages = {
  idle: new Image(),
  laugh: new Image(),
  zap: new Image(),
  shock: new Image(),
};
virusImages.idle.src = '/assets/virus/virus_idle.png';
virusImages.laugh.src = '/assets/virus/virus_laugh.png';
virusImages.zap.src = '/assets/virus/virus_zap.png';
virusImages.shock.src = '/assets/virus/virus_shock.png';

export const iconImages = {
  box_cube: new Image(),
  box_cylinder: new Image(),
  box_hex: new Image(),
  bow_classic: new Image(),
  bow_star: new Image(),
  bow_crown: new Image(),
  topper_foton: new Image(),
  topper_candy: new Image(),
  topper_star: new Image(),
  virus_cube: new Image(),
  shredder: new Image(),
};
iconImages.box_cube.src = '/assets/icons/icon_box_cube.png';
iconImages.box_cylinder.src = '/assets/icons/icon_box_cylinder.png';
iconImages.box_hex.src = '/assets/icons/icon_box_hex.png';
iconImages.bow_classic.src = '/assets/icons/icon_bow_classic.png';
iconImages.bow_star.src = '/assets/icons/icon_bow_star.png';
iconImages.bow_crown.src = '/assets/icons/icon_bow_crown.png';
iconImages.topper_foton.src = '/assets/icons/icon_topper_foton.png';
iconImages.topper_candy.src = '/assets/icons/icon_topper_candy.png';
iconImages.topper_star.src = '/assets/icons/icon_topper_star.png';
iconImages.virus_cube.src = '/assets/icons/icon_virus_cube.png';
iconImages.shredder.src = '/assets/icons/icon_shredder.png';

export function getBoxImage(boxShape) {
  if (boxShape === 'cylinder') return iconImages.box_cylinder;
  if (boxShape === 'hex') return iconImages.box_hex;
  return iconImages.box_cube;
}

export function getBowImage(bowShape) {
  if (bowShape === 'star') return iconImages.bow_star;
  if (bowShape === 'crown') return iconImages.bow_crown;
  return iconImages.bow_classic;
}

export function getTopperImage(topperId) {
  if (topperId === 'candy') return iconImages.topper_candy;
  if (topperId === 'star') return iconImages.topper_star;
  return iconImages.topper_foton;
}

export function imgReady(img) {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

/**
 * Converts outer near-white background to alpha via edge BFS flood-fill.
 * Preserves cream/white faces, scarves, eyes, and snow inside dark outlines.
 */
export function stripWhiteBgFloodFill(img, size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  const total = size * size;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isNearWhite = (idx) => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const a = data[p + 3];
    if (a < 20) return true;
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return minC >= 224 && maxC - minC <= 32;
  };

  const enqueue = (idx) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isNearWhite(idx)) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < size; x++) {
    enqueue(x);
    enqueue((size - 1) * size + x);
  }
  for (let y = 0; y < size; y++) {
    enqueue(y * size);
    enqueue(y * size + (size - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % size;
    const y = (idx - x) / size;
    if (x > 0) enqueue(idx - 1);
    if (x < size - 1) enqueue(idx + 1);
    if (y > 0) enqueue(idx - size);
    if (y < size - 1) enqueue(idx + size);
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      if (bgMask[idx]) continue;
      if (bgMask[idx - 1] || bgMask[idx + 1] || bgMask[idx - size] || bgMask[idx + size]) {
        const p = idx * 4;
        const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
        if (lum > 210) {
          data[p + 3] = Math.round(data[p + 3] * Math.max(0.15, (255 - lum) / 55));
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

export function loadAllPatterns(onUpdate) {
  WRAP_PATTERNS.forEach((pat) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        patternCanvases.set(pat.id, stripWhiteBgFloodFill(img, 256));
      } catch {
        const fallback = document.createElement('canvas');
        fallback.width = 256;
        fallback.height = 256;
        fallback.getContext('2d').drawImage(img, 0, 0, 256, 256);
        patternCanvases.set(pat.id, fallback);
      }
      if (onUpdate) onUpdate();
    };
    img.src = pat.src;
  });
}
