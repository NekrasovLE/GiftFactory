// Copyright NekrasovLE. All Rights Reserved.
// Asset loading: 2K backdrop, white-to-alpha patterns, Foton, Virus & 3D bow/topper icons

import {
  BG_IMAGE_URL,
  BOW_SPRITE_URLS,
  FOTON_SPRITE_URLS,
  PATTERN_DEFS,
  TOPPER_SPRITE_URLS,
  VIRUS_SPRITE_URLS,
  dom,
} from './config.js';

export const assets = {
  version: 0,
  bgImage: null,
  loadedPatterns: new Array(PATTERN_DEFS.length).fill(null),
  fotonSprites: {
    idle: null,
    wave: null,
    point: null,
    fly: null,
  },
  virusSprites: {
    idle: null,
    laugh: null,
    zap: null,
    shock: null,
  },
  bowSprites: {
    classic: null,
    star: null,
    crown: null,
  },
  topperSprites: {
    foton: null,
    candy: null,
    star: null,
  },
};

/**
 * Converts the exterior pure-white background of seamless pattern PNGs to alpha
 * via edge flood-fill once on load, preserving white details inside dark-outlined motifs.
 */
export function processPatternToTransparent(img) {
  const size = 192;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d', { willReadFrequently: true });
  octx.drawImage(img, 0, 0, size, size);

  const imgData = octx.getImageData(0, 0, size, size);
  const data = imgData.data;
  const total = size * size;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  function isNearWhite(idx) {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const a = data[p + 3];
    if (a < 20) return true;
    return r >= 232 && g >= 232 && b >= 232 && Math.abs(r - g) < 16 && Math.abs(g - b) < 16;
  }

  function enqueue(idx) {
    if (!visited[idx] && isNearWhite(idx)) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[qTail++] = idx;
    }
  }

  // Seed flood-fill from all 4 borders
  for (let x = 0; x < size; x++) {
    enqueue(x);
    enqueue((size - 1) * size + x);
  }
  for (let y = 1; y < size - 1; y++) {
    enqueue(y * size);
    enqueue(y * size + (size - 1));
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % size;
    const y = (idx - x) / size;
    if (x > 0) enqueue(idx - 1);
    if (x < size - 1) enqueue(idx + 1);
    if (y > 0) enqueue(idx - size);
    if (y < size - 1) enqueue(idx + size);
  }

  // Clear exterior background and softly feather 1px fringe
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (isBg[i]) {
      data[p + 3] = 0;
    } else {
      const x = i % size;
      const y = (i - x) / size;
      const touchesBg =
        (x > 0 && isBg[i - 1]) ||
        (x < size - 1 && isBg[i + 1]) ||
        (y > 0 && isBg[i - size]) ||
        (y < size - 1 && isBg[i + size]);
      if (touchesBg) {
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = (r + g + b) / 3;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 205 && spread < 28) {
          data[p + 3] = Math.round(data[p + 3] * 0.35);
        }
      }
    }
  }

  octx.putImageData(imgData, 0, 0);
  return off;
}

export function loadAllAssets(onBgLoad) {
  // 2K Studio Background
  const bg = new Image();
  bg.crossOrigin = 'anonymous';
  bg.onload = () => {
    assets.bgImage = bg;
    if (typeof onBgLoad === 'function') onBgLoad();
  };
  bg.src = BG_IMAGE_URL;

  // 10 Wrapping Patterns (white-to-alpha processed)
  PATTERN_DEFS.forEach((def, idx) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const cleanCanvas = processPatternToTransparent(img);
        assets.loadedPatterns[idx] = {
          canvas: cleanCanvas,
          pattern: dom.ctx.createPattern(cleanCanvas, 'repeat'),
        };
      } catch {
        assets.loadedPatterns[idx] = { canvas: img, pattern: null };
      }
      assets.version += 1;
    };
    img.src = def.url;
  });

  // Foton 4 Poses
  Object.keys(FOTON_SPRITE_URLS).forEach((key) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      assets.fotonSprites[key] = img;
    };
    img.src = FOTON_SPRITE_URLS[key];
  });

  // Virus 4 Poses (idle, laugh, zap, shock)
  Object.keys(VIRUS_SPRITE_URLS).forEach((key) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      assets.virusSprites[key] = img;
    };
    img.src = VIRUS_SPRITE_URLS[key];
  });

  // 3D Bows (classic, star, crown)
  Object.keys(BOW_SPRITE_URLS).forEach((key) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      assets.bowSprites[key] = img;
      assets.version += 1;
    };
    img.src = BOW_SPRITE_URLS[key];
  });

  // 3D Toppers (foton, candy, star)
  Object.keys(TOPPER_SPRITE_URLS).forEach((key) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      assets.topperSprites[key] = img;
      assets.version += 1;
    };
    img.src = TOPPER_SPRITE_URLS[key];
  });
}
