// Copyright NekrasovLE. All Rights Reserved.
// Geometry cover projection, ambient particles, 2D gift box physics, virus combat VFX & fireworks

import {
  MAX_PHYSICAL_BOXES,
  PATTERN_DEFS,
  RIBBON_COLORS,
  WRAP_COLORS,
  appState,
  dom,
  layout,
  particles,
  resolveBowStyle,
  resolveColor,
  resolvePatternIndex,
  resolveRibbon,
  resolveTopper,
  setFotonPose,
  stripEmojis,
  viewport,
} from './config.js';
import { SoundFX } from './audio.js';
import { assets } from './assets.js';

let giftUid = 1;
let fireworkCooldown = 0;

let uiCallbacks = {
  syncVirusButton: () => {},
  updateBossHpDom: () => {},
  flashBossBar: () => {},
};

export function setPhysicsCallbacks(callbacks = {}) {
  uiCallbacks = { ...uiCallbacks, ...callbacks };
}

// =========================================================================
// 2K PHOTO COVER PROJECTION & STRICT GEOMETRY ALIGNMENT
// =========================================================================
export function getCoverRect(imgW, imgH, cw, ch) {
  const imgAspect = imgW / imgH;
  const canvasAspect = cw / ch;
  let sw;
  let sh;
  let ox;
  let oy;
  if (canvasAspect > imgAspect) {
    sw = cw;
    sh = cw / imgAspect;
    ox = 0;
    oy = (ch - sh) * 0.5;
  } else {
    sh = ch;
    sw = ch * imgAspect;
    ox = (cw - sw) * 0.5;
    oy = 0;
  }
  return { ox, oy, sw, sh };
}

export function ix(u) {
  return viewport.bgRect.ox + u * viewport.bgRect.sw;
}

export function iy(v) {
  return viewport.bgRect.oy + v * viewport.bgRect.sh;
}

export function computeLayout() {
  const { canvas, ctx } = dom;
  const prevCap = layout.capsule.innerWidth > 0 ? { ...layout.capsule } : null;

  viewport.W = window.innerWidth;
  viewport.H = window.innerHeight;
  viewport.DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(viewport.W * viewport.DPR);
  canvas.height = Math.round(viewport.H * viewport.DPR);
  ctx.setTransform(viewport.DPR, 0, 0, viewport.DPR, 0, 0);

  const imgW = assets.bgImage && assets.bgImage.naturalWidth ? assets.bgImage.naturalWidth : 2048;
  const imgH = assets.bgImage && assets.bgImage.naturalHeight ? assets.bgImage.naturalHeight : 1152;
  viewport.bgRect = getCoverRect(imgW, imgH, viewport.W, viewport.H);

  // Inner Glass Energy Capsule bounds: u = 0.408 .. 0.592 (center 0.500), v = 0.228 .. 0.766
  const glassLeft = ix(0.408);
  const glassRight = ix(0.592);
  const glassTop = iy(0.228);
  const glassBottom = iy(0.766);

  // Physics stacking cavity: u = 0.415 .. 0.585, floor v = 0.758
  const innerLeft = ix(0.415);
  const innerRight = ix(0.585);
  const floorY = iy(0.758);

  layout.capsule = {
    cx: ix(0.500),
    glassLeft,
    glassRight,
    glassTop,
    glassBottom,
    glassWidth: glassRight - glassLeft,
    glassHeight: glassBottom - glassTop,
    innerLeft,
    innerRight,
    innerWidth: innerRight - innerLeft,
    floorY,
    portalX: ix(0.500),
    portalY: iy(0.252),
    spawnX: ix(0.500),
    spawnY: iy(0.265),
    scaleX: ix(0.414),
    scaleBotY: iy(0.720),
    scaleTopY: iy(0.280),
  };

  // Left & Right arched window snow clip zones
  layout.leftWin = {
    x: ix(0.010),
    y: iy(0.200),
    w: ix(0.115) - ix(0.010),
    h: iy(0.640) - iy(0.200),
  };
  layout.rightWin = {
    x: ix(0.885),
    y: iy(0.200),
    w: ix(0.990) - ix(0.885),
    h: iy(0.640) - iy(0.200),
  };

  // Left Foton: (0.255, 0.53), height ~0.35 * sh
  layout.foton = {
    cx: ix(0.255),
    cy: iy(0.530),
    height: viewport.bgRect.sh * 0.35,
  };

  // Right Virus emerald portal: (0.76, 0.56), height ~0.38 * sh
  layout.virus = {
    cx: ix(0.760),
    cy: iy(0.560),
    height: viewport.bgRect.sh * 0.38,
  };

  // Keep existing gift boxes aligned cleanly on viewport resize
  const { giftBoxes } = particles;
  if (prevCap && giftBoxes.length > 0 && prevCap.innerWidth > 10) {
    const newCap = layout.capsule;
    const scaleRatio = newCap.innerWidth / prevCap.innerWidth;
    for (let i = 0; i < giftBoxes.length; i++) {
      const b = giftBoxes[i];
      const relX = (b.x - prevCap.innerLeft) / prevCap.innerWidth;
      const relY = (b.y - prevCap.glassTop) / Math.max(1, prevCap.floorY - prevCap.glassTop);
      b.size *= scaleRatio;
      b.radius = b.size * 0.49;
      b.x = newCap.innerLeft + Math.max(0.05, Math.min(0.95, relX)) * newCap.innerWidth;
      b.y = newCap.glassTop + Math.max(0.05, Math.min(0.98, relY)) * (newCap.floorY - newCap.glassTop);
    }
  }
}

// =========================================================================
// AMBIENT PARTICLES: WINDOW SNOW, GOLDEN BOKEH, BUBBLES
// =========================================================================
export function initAmbientScene() {
  const { snowFlakes, bokehLights, energyBubbles } = particles;

  // Gently falling snow for both arched windows
  snowFlakes.length = 0;
  for (let i = 0; i < 70; i++) {
    snowFlakes.push({
      x: Math.random(),
      y: Math.random(),
      r: 1.0 + Math.random() * 2.2,
      vy: 0.045 + Math.random() * 0.085,
      vx: -0.015 + Math.random() * 0.03,
      sway: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.5,
    });
  }

  // Subtle twinkling golden bokeh along top garlands & right Christmas tree
  bokehLights.length = 0;
  const bokehCoords = [
    // Left & top garlands
    { u: 0.06, v: 0.06, r: 0.008 },
    { u: 0.13, v: 0.09, r: 0.010 },
    { u: 0.21, v: 0.07, r: 0.009 },
    { u: 0.29, v: 0.05, r: 0.008 },
    { u: 0.36, v: 0.09, r: 0.009 },
    { u: 0.44, v: 0.06, r: 0.008 },
    { u: 0.56, v: 0.06, r: 0.008 },
    { u: 0.64, v: 0.09, r: 0.010 },
    { u: 0.72, v: 0.06, r: 0.009 },
    { u: 0.80, v: 0.08, r: 0.010 },
    { u: 0.88, v: 0.06, r: 0.009 },
    { u: 0.94, v: 0.09, r: 0.008 },
    // Christmas tree warm golden bokeh (right background)
    { u: 0.81, v: 0.36, r: 0.008 },
    { u: 0.79, v: 0.44, r: 0.009 },
    { u: 0.83, v: 0.48, r: 0.009 },
    { u: 0.78, v: 0.56, r: 0.010 },
    { u: 0.82, v: 0.60, r: 0.008 },
    { u: 0.85, v: 0.65, r: 0.009 },
    { u: 0.77, v: 0.68, r: 0.009 },
    { u: 0.81, v: 0.72, r: 0.010 },
  ];
  const bokehColors = ['#ffd54f', '#ffe599', '#ffbe55', '#fff4cc'];
  for (let i = 0; i < bokehCoords.length; i++) {
    const pt = bokehCoords[i];
    bokehLights.push({
      u: pt.u,
      v: pt.v,
      rNorm: pt.r,
      color: bokehColors[i % bokehColors.length],
      phase: Math.random() * Math.PI * 2,
      speed: 1.2 + Math.random() * 1.9,
    });
  }

  // Rising bubbles inside capsule liquid
  energyBubbles.length = 0;
  for (let i = 0; i < 34; i++) {
    energyBubbles.push({
      nx: 0.06 + Math.random() * 0.88,
      ny: Math.random(),
      r: 1.8 + Math.random() * 4.4,
      vy: 0.06 + Math.random() * 0.14,
      wobble: Math.random() * Math.PI * 2,
      alpha: 0.22 + Math.random() * 0.45,
    });
  }
}

// =========================================================================
// 2D PHYSICS ENGINE FOR GIFT BOXES INSIDE THE CAPSULE
// =========================================================================
export function spawnGiftBox(opts = {}) {
  const cap = layout.capsule;
  const { giftBoxes, portalSparks } = particles;
  const baseSize = Math.min(Math.max(cap.innerWidth * 0.225, 42), 68);
  const size = baseSize * (0.93 + Math.random() * 0.14);
  const spawnSpread = Math.max(10, cap.innerWidth * 0.24);
  const x = cap.spawnX + (Math.random() - 0.5) * spawnSpread;
  const y = cap.spawnY;

  const wrap = resolveColor(opts.wrapColor !== undefined ? opts.wrapColor : Math.floor(Math.random() * WRAP_COLORS.length));
  const patternIdx = resolvePatternIndex(opts.wrapPattern !== undefined ? opts.wrapPattern : Math.floor(Math.random() * PATTERN_DEFS.length));
  const ribbon = resolveRibbon(opts.ribbonColor !== undefined ? opts.ribbonColor : Math.floor(Math.random() * RIBBON_COLORS.length));
  const isGold = Boolean(opts.isGold);
  const bowStyle = resolveBowStyle(opts.bowStyle !== undefined ? opts.bowStyle : opts.bow, isGold);
  const topper = resolveTopper(
    opts.topper !== undefined ? opts.topper : opts.sticker,
    opts.innerToy
  );
  const playerName = stripEmojis(opts.playerName || 'Инженер').slice(0, 14) || 'Инженер';

  const box = {
    id: opts.id || 'box_' + giftUid++,
    x,
    y,
    vx: (Math.random() - 0.5) * 90,
    vy: 60 + Math.random() * 55,
    angle: (Math.random() - 0.5) * 0.35,
    vAngle: (Math.random() - 0.5) * 1.6,
    size,
    radius: size * 0.49,
    wrap,
    patternIdx,
    ribbon,
    bowStyle,
    topper,
    isGold,
    playerName,
    spawnAge: 0,
    scale: 0.15,
    beamAlpha: 1.0,
  };

  giftBoxes.push(box);

  // Cap physical boxes for crisp 60fps & clean visual stacking
  if (giftBoxes.length > MAX_PHYSICAL_BOXES) {
    const removed = giftBoxes.shift();
    if (removed) {
      for (let i = 0; i < 8; i++) {
        portalSparks.push({
          x: removed.x,
          y: removed.y,
          vx: (Math.random() - 0.5) * 80,
          vy: -40 - Math.random() * 90,
          life: 0.7 + Math.random() * 0.4,
          maxLife: 1.1,
          color: '#38e8ff',
          r: 2.2 + Math.random() * 2.2,
        });
      }
    }
  }

  // Trigger portal flash & sparks
  appState.portalFlash = 1.0;
  if (isGold) {
    appState.goldPulse = 1.0;
    setFotonPose('fly', 3.4);
    SoundFX.goldFanfare();
  } else {
    if (!appState.victoryActive) setFotonPose('wave', 2.4);
    SoundFX.giftDrop();
  }

  const sparkColor = isGold ? '#ffd54f' : '#38e8ff';
  const sparkCount = isGold ? 28 : 16;
  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 50 + Math.random() * 185;
    portalSparks.push({
      x: cap.portalX + (Math.random() - 0.5) * cap.innerWidth * 0.36,
      y: cap.portalY + Math.random() * 14,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp * 0.65 + 40,
      life: 0.55 + Math.random() * 0.45,
      maxLife: 1.0,
      color: i % 3 === 0 ? '#ffffff' : sparkColor,
      r: 1.8 + Math.random() * 2.8,
    });
  }
}

export function getLiquidSurfaceY() {
  const cap = layout.capsule;
  const fillFrac = Math.max(0.03, Math.min(1, appState.displayCharge));
  // Smoothly rise from bottom of glass up to the 100% scale mark (v = 0.28)
  return cap.glassBottom - (cap.glassBottom - cap.scaleTopY) * fillFrac;
}

export function stepGiftPhysics(dt) {
  const cap = layout.capsule;
  const { giftBoxes } = particles;
  const gravity = 760;
  const liquidLevelY = getLiquidSurfaceY();

  for (let i = 0; i < giftBoxes.length; i++) {
    const b = giftBoxes[i];
    b.spawnAge += dt;
    b.scale += (1 - b.scale) * Math.min(1, dt * 11);
    b.beamAlpha = Math.max(0, b.beamAlpha - dt * 1.9);

    const inLiquid = b.y + b.radius > liquidLevelY;
    const effGravity = inLiquid ? gravity * 0.56 : gravity;
    b.vy += effGravity * dt;

    if (inLiquid) {
      const drag = Math.pow(0.28, dt);
      b.vx *= drag;
      b.vy *= Math.pow(0.45, dt);
      b.vAngle *= Math.pow(0.18, dt);
    } else {
      b.vx *= Math.pow(0.86, dt);
      b.vAngle *= Math.pow(0.75, dt);
    }

    // Gently upright boxes as they settle so name tags remain readable
    b.vAngle += -b.angle * 3.2 * dt;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.vAngle * dt;
    if (b.angle > 0.42) b.angle = 0.42;
    if (b.angle < -0.42) b.angle = -0.42;
  }

  // Multi-iteration collision solver (adaptive: fewer passes when pile is settled)
  let maxSpeedSq = 0;
  for (let i = 0; i < giftBoxes.length; i++) {
    const b = giftBoxes[i];
    const spSq = b.vx * b.vx + b.vy * b.vy;
    if (spSq > maxSpeedSq) maxSpeedSq = spSq;
  }
  const iterations = maxSpeedSq > 1600 ? 6 : 3;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < giftBoxes.length; i++) {
      const b = giftBoxes[i];
      const margin = b.size * 0.48;

      // Left & right inner glass walls
      if (b.x - margin < cap.innerLeft) {
        b.x = cap.innerLeft + margin;
        if (b.vx < 0) b.vx = -b.vx * 0.32;
      } else if (b.x + margin > cap.innerRight) {
        b.x = cap.innerRight - margin;
        if (b.vx > 0) b.vx = -b.vx * 0.32;
      }

      // Bottom glass floor (v = 0.758)
      const floorLimit = cap.floorY - b.size * 0.5;
      if (b.y > floorLimit) {
        b.y = floorLimit;
        if (b.vy > 0) {
          if (b.vy > 80) {
            b.vy = -b.vy * 0.24;
          } else {
            b.vy = 0;
          }
        }
        b.vx *= 0.84;
        b.vAngle *= 0.8;
      }

      // Ceiling clamp
      const ceilLimit = cap.glassTop + b.size * 0.48;
      if (b.y < ceilLimit) {
        b.y = ceilLimit;
        if (b.vy < 0) b.vy = 0;
      }
    }

    // Pairwise box-to-box collisions
    for (let i = 0; i < giftBoxes.length; i++) {
      const a = giftBoxes[i];
      for (let j = i + 1; j < giftBoxes.length; j++) {
        const b = giftBoxes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = (a.radius + b.radius) * 0.96;
        const distSq = dx * dx + dy * dy;

        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;

          const corr = overlap * 0.52;
          a.x -= nx * corr;
          a.y -= ny * corr;
          b.x += nx * corr;
          b.y += ny * corr;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.22;
            const jImp = -(1 + restitution) * velAlongNormal * 0.5;
            a.vx -= jImp * nx;
            a.vy -= jImp * ny;
            b.vx += jImp * nx;
            b.vy += jImp * ny;

            a.vAngle -= nx * 0.25;
            b.vAngle += nx * 0.25;
          }
        }
      }
    }
  }
}

// =========================================================================
// FIREWORKS & CONFETTI SPAWNERS
// =========================================================================
export function launchFireworkBurst(x, y, playBoom = false) {
  const palettes = [
    ['#38e8ff', '#a8f8ff', '#ffffff'],
    ['#ffd54f', '#ff9f43', '#fff7cc'],
    ['#ff4d6d', '#ff99ac', '#ffd54f'],
    ['#34d399', '#38e8ff', '#fef08a'],
    ['#c084fc', '#f472b6', '#ffffff'],
  ];
  const pal = palettes[Math.floor(Math.random() * palettes.length)];
  const count = 46 + Math.floor(Math.random() * 24);
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
    const speed = 90 + Math.random() * 240;
    particles.fireworks.push({
      x,
      y,
      px: x,
      py: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: pal[i % pal.length],
      life: 0.9 + Math.random() * 0.7,
      maxLife: 1.6,
      r: 2.0 + Math.random() * 2.2,
    });
  }
  if (playBoom) {
    SoundFX.fireworkBoom();
  }
}

export function spawnConfettiBurst(amount = 45) {
  const colors = ['#ffd54f', '#38e8ff', '#ff4d6d', '#34d399', '#a78bfa', '#ffffff'];
  for (let i = 0; i < amount; i++) {
    particles.confetti.push({
      x: Math.random() * viewport.W,
      y: -20 - Math.random() * viewport.H * 0.3,
      vx: (Math.random() - 0.5) * 90,
      vy: 75 + Math.random() * 140,
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 8,
      sway: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 4.5 + Math.random() * 3.0,
    });
  }
}

// =========================================================================
// BOSS COMBAT VFX: ANTIVIRUS LIGHTNING BOLT, SHOCK RECOIL & TRACTOR BEAM STEAL
// =========================================================================
export function spawnCyanImpactSparks(x, y, count = 18) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 240;
    particles.hitSparks.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 35,
      life: 0.32 + Math.random() * 0.34,
      maxLife: 0.66,
      r: 2.0 + Math.random() * 3.0,
      color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#38e8ff' : '#a8f8ff',
    });
  }
}

export function spawnFloatingText(x, y, text, color = '#38e8ff') {
  particles.floatingTexts.push({
    x: x + (Math.random() - 0.5) * 34,
    y,
    vy: -68 - Math.random() * 22,
    text,
    color,
    life: 0.95,
    maxLife: 0.95,
    scale: 1.28,
  });
}

export function spawnAntivirusLightning(fromX, fromY, toX, toY) {
  const segments = 9;
  const pts = [];
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const jitter = i === 0 || i === segments ? 0 : (Math.random() - 0.5) * Math.min(54, len * 0.14);
    pts.push({
      x: fromX + dx * f + nx * jitter,
      y: fromY + dy * f + ny * jitter,
    });
  }
  // Optional secondary fork branch
  const midIdx = Math.floor(segments * 0.55);
  const branch = [
    { x: pts[midIdx].x, y: pts[midIdx].y },
    {
      x: pts[midIdx].x + dx * 0.18 + (Math.random() - 0.5) * 45,
      y: pts[midIdx].y + dy * 0.18 + (Math.random() - 0.5) * 45,
    },
    {
      x: toX + (Math.random() - 0.5) * 28,
      y: toY + (Math.random() - 0.5) * 28,
    },
  ];
  particles.lightningBolts.push({
    pts,
    branch,
    life: 0.28,
    maxLife: 0.28,
  });
}

export function setVirusState(active, hp = 0, maxHp = 0, reason = 'none', forceClear = false, meta = null) {
  const nextActive = Boolean(active);
  const prevActive = appState.virusHook.active;
  const prevHp = appState.virusHook.hp;
  const prevPhase = Number(appState.virusHook.bossPhase) || 0;
  const changed = nextActive !== prevActive;

  appState.virusHook.active = nextActive;
  appState.virusHook.hp = hp;
  appState.virusHook.maxHp = maxHp;
  appState.virusHook.reason = reason;
  if (nextActive) {
    if (meta && meta.bossPhase !== undefined) {
      appState.virusHook.bossPhase = Number(meta.bossPhase) === 2 ? 2 : 1;
    } else if (!appState.virusHook.bossPhase) {
      appState.virusHook.bossPhase = 1;
    }
    if (meta && meta.contributorsCount !== undefined) {
      appState.virusHook.contributorsCount = Math.max(0, Number(meta.contributorsCount) || 0);
    }
    if (meta && meta.requiredContributors !== undefined) {
      appState.virusHook.requiredContributors = Math.max(1, Number(meta.requiredContributors) || 1);
    }
    if (meta && meta.teamReady !== undefined) {
      appState.virusHook.teamReady = Boolean(meta.teamReady);
    }
  } else {
    appState.virusHook.bossPhase = 0;
    appState.virusHook.contributorsCount = 0;
    appState.virusHook.requiredContributors = 1;
    appState.virusHook.teamReady = false;
  }

  if (!nextActive && (forceClear || prevActive)) {
    // Only cancel leftover steal/beam/zap timers on an explicit reset/clear
    // or when transitioning out of an active Boss attack — never on routine
    // STATE_SYNC ticks arriving right after a VIRUS_STEAL animation starts!
    appState.virusAnim.tempShowTimer = 0;
    appState.virusAnim.zapTimer = 0;
    appState.virusAnim.tractorBeam.timer = 0;
  }
  uiCallbacks.syncVirusButton();
  uiCallbacks.updateBossHpDom();

  const phaseTransformed = nextActive && prevPhase === 1 && appState.virusHook.bossPhase === 2;
  if ((changed && nextActive && !appState.victoryActive) || (phaseTransformed && !appState.victoryActive)) {
    appState.virusAnim.defeatRetreatTimer = 0;
    setFotonPose('point', 2.8);
    SoundFX.bossAlarm();
    if (phaseTransformed) {
      spawnCyanImpactSparks(layout.virus.cx, layout.virus.cy, 30);
      spawnFloatingText(layout.virus.cx, layout.virus.cy - layout.virus.height * 0.42, 'ТРАНСФОРМАЦИЯ! ФАЗА 2!', '#f472b6');
    }
  } else if (prevActive && !nextActive && prevHp > 0 && hp <= 0) {
    // Boss HP just hit 0 from server sync — flash shock pose before retreating!
    appState.virusAnim.shockTimer = Math.max(appState.virusAnim.shockTimer, 0.65);
    appState.virusAnim.defeatRetreatTimer = 0.65;
    appState.virusAnim.recoilX = 24;
    appState.virusAnim.recoilY = -10;
    spawnCyanImpactSparks(layout.virus.cx, layout.virus.cy, 28);
    spawnFloatingText(layout.virus.cx, layout.virus.cy - layout.virus.height * 0.38, 'ВИРУС ПОВЕРЖЕН!', '#38e8ff');
    SoundFX.virusDefeat();
    if (!appState.victoryActive) {
      setFotonPose('fly', 2.8);
    }
  }
}

export function triggerVirusHit(damage = 1, hitterName = '', applyLocalDamage = false) {
  const va = appState.virusAnim;
  const v = layout.virus;
  const f = layout.foton;
  const cap = layout.capsule;

  va.lastHitAt = performance.now();
  va.shockTimer = 0.35;
  va.recoilX = 16 + Math.random() * 8;
  va.recoilY = -6 + (Math.random() - 0.5) * 8;
  va.glitchBurst = 0.22;

  // Shoot bright cyan antivirus lightning bolt from Foton / capsule into Virus
  const originFromFoton = Math.random() < 0.65;
  const startX = originFromFoton ? f.cx + f.height * 0.18 : cap.glassRight;
  const startY = originFromFoton ? f.cy - f.height * 0.08 : cap.cx ? cap.glassTop + cap.glassHeight * 0.35 : v.cy;
  const targetX = v.cx + (Math.random() - 0.5) * v.height * 0.14;
  const targetY = v.cy + (Math.random() - 0.5) * v.height * 0.16;

  spawnAntivirusLightning(startX, startY, targetX, targetY);
  spawnCyanImpactSparks(targetX, targetY, 20);
  spawnFloatingText(targetX, targetY - v.height * 0.26, `-${damage} HP!`, '#67f3ff');
  uiCallbacks.flashBossBar();
  SoundFX.lightningZap();

  if (!appState.victoryActive) {
    setFotonPose('point', 1.4);
  }

  if (applyLocalDamage && appState.virusHook.active && appState.virusHook.maxHp > 0) {
    appState.virusHook.hp = Math.max(0, appState.virusHook.hp - damage);
    uiCallbacks.updateBossHpDom();
    if (appState.virusHook.hp <= 0) {
      va.shockTimer = 0.65;
      va.defeatRetreatTimer = 0.65;
      va.recoilX = 26;
      va.recoilY = -10;
      appState.virusHook.active = false;
      uiCallbacks.syncVirusButton();
      uiCallbacks.updateBossHpDom();
      spawnCyanImpactSparks(v.cx, v.cy, 34);
      spawnFloatingText(v.cx, v.cy - v.height * 0.38, 'ВИРУС ПОВЕРЖЕН!', '#ffd54f');
      SoundFX.virusDefeat();
      if (!appState.victoryActive) {
        setFotonPose('fly', 2.8);
      }
    }
  }
}

export function triggerVirusSteal(amount = 2) {
  const va = appState.virusAnim;
  const v = layout.virus;
  const cap = layout.capsule;
  const { giftBoxes, stolenBoxes, virusSparks } = particles;

  va.lastStealAt = performance.now();
  va.zapTimer = 2.15;
  va.tractorBeam.timer = va.tractorBeam.duration;
  if (!appState.virusHook.active) {
    va.tempShowTimer = 2.75;
  }

  SoundFX.stealBeam();
  if (!appState.victoryActive) {
    setFotonPose('point', 2.6);
  }

  // Physically pull 1-2 top gift boxes upward and sideways into Virus's emerald portal
  const stealCount = Math.min(2, Math.max(1, giftBoxes.length));
  for (let k = 0; k < stealCount; k++) {
    if (giftBoxes.length === 0) break;
    // Pick the topmost box (smallest y)
    let topIdx = 0;
    for (let i = 1; i < giftBoxes.length; i++) {
      if (giftBoxes[i].y < giftBoxes[topIdx].y) topIdx = i;
    }
    const [box] = giftBoxes.splice(topIdx, 1);
    if (box) {
      stolenBoxes.push({
        ...box,
        startX: box.x,
        startY: box.y,
        midX: cap.cx + cap.glassWidth * 0.16,
        midY: Math.max(cap.glassTop + 26, box.y - cap.glassHeight * 0.24 - k * 24),
        endX: v.cx,
        endY: v.cy,
        t: 0,
        delay: k * 0.22,
        duration: 1.35,
        spinDir: k % 2 === 0 ? 1 : -1,
      });
    }
  }

  // Emit emerald siphon sparks inside capsule
  for (let i = 0; i < 18; i++) {
    virusSparks.push({
      x: cap.cx + (Math.random() - 0.5) * cap.innerWidth * 0.6,
      y: cap.glassTop + cap.glassHeight * (0.35 + Math.random() * 0.35),
      vx: (v.cx - cap.cx) * (0.45 + Math.random() * 0.45),
      vy: -30 + (Math.random() - 0.5) * 70,
      life: 0.55 + Math.random() * 0.45,
      maxLife: 1.0,
      r: 2.0 + Math.random() * 2.5,
      color: i % 3 === 0 ? '#d1fae5' : '#34d399',
    });
  }
}

export function resolveActiveVirusPose() {
  const va = appState.virusAnim;
  if (va.shockTimer > 0) return 'shock';
  if (va.zapTimer > 0) return 'zap';
  if (appState.virusHook.active && (appState.virusHook.reason === 'storm' || appState.phase === 'FINAL_STORM' || appState.virusHook.maxHp > 0)) {
    return 'laugh';
  }
  return 'idle';
}

export function updateVirusAnimation(dt) {
  const va = appState.virusAnim;
  const { virusSparks, hitSparks, lightningBolts, floatingTexts, stolenBoxes } = particles;

  if (va.shockTimer > 0) va.shockTimer = Math.max(0, va.shockTimer - dt);
  if (va.zapTimer > 0) va.zapTimer = Math.max(0, va.zapTimer - dt);
  if (va.tempShowTimer > 0) va.tempShowTimer = Math.max(0, va.tempShowTimer - dt);
  if (va.defeatRetreatTimer > 0) va.defeatRetreatTimer = Math.max(0, va.defeatRetreatTimer - dt);
  if (va.tractorBeam.timer > 0) va.tractorBeam.timer = Math.max(0, va.tractorBeam.timer - dt);

  // Smoothly decay shock recoil
  va.recoilX *= Math.pow(0.015, dt);
  va.recoilY *= Math.pow(0.015, dt);
  if (Math.abs(va.recoilX) < 0.2) va.recoilX = 0;
  if (Math.abs(va.recoilY) < 0.2) va.recoilY = 0;

  const shouldShow = appState.virusHook.active || va.tempShowTimer > 0 || va.defeatRetreatTimer > 0;
  const target = shouldShow ? 1 : 0;
  const speed = target > va.progress ? 3.2 : 3.6;
  va.progress += (target - va.progress) * Math.min(1, dt * speed);
  if (Math.abs(target - va.progress) < 0.002) va.progress = target;

  va.pose = resolveActiveVirusPose();

  // Periodic subtle glitch jitter while Virus is visible
  if (va.progress > 0.15) {
    va.glitchCooldown -= dt;
    if (va.glitchCooldown <= 0) {
      va.glitchCooldown = 0.9 + Math.random() * 2.1;
      va.glitchBurst = 0.12 + Math.random() * 0.14;
    }
    if (va.glitchBurst > 0) {
      va.glitchBurst = Math.max(0, va.glitchBurst - dt);
      va.glitchOffsetX = (Math.random() - 0.5) * 10;
      va.glitchOffsetY = (Math.random() - 0.5) * 4;
    } else {
      va.glitchOffsetX = 0;
      va.glitchOffsetY = 0;
    }

    // Emit emerald sparks around the portal
    va.sparkAccum += dt * (14 * va.progress);
    while (va.sparkAccum >= 1) {
      va.sparkAccum -= 1;
      const v = layout.virus;
      const angle = Math.random() * Math.PI * 2;
      const rx = v.height * 0.34;
      const ry = v.height * 0.48;
      virusSparks.push({
        x: v.cx + Math.cos(angle) * rx * (0.65 + Math.random() * 0.4),
        y: v.cy + Math.sin(angle) * ry * (0.65 + Math.random() * 0.4),
        vx: (Math.random() - 0.5) * 45 + Math.cos(angle) * 28,
        vy: -25 - Math.random() * 60,
        life: 0.45 + Math.random() * 0.5,
        maxLife: 0.95,
        r: 1.5 + Math.random() * 2.6,
        color: Math.random() < 0.35 ? '#d1fae5' : '#34d399',
      });
    }
  } else {
    va.glitchBurst = 0;
    va.glitchOffsetX = 0;
    va.glitchOffsetY = 0;
  }

  // Update emerald portal sparks
  for (let i = virusSparks.length - 1; i >= 0; i--) {
    const sp = virusSparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.life -= dt;
    if (sp.life <= 0) virusSparks.splice(i, 1);
  }

  // Update cyan impact sparks
  for (let i = hitSparks.length - 1; i >= 0; i--) {
    const sp = hitSparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 180 * dt;
    sp.life -= dt;
    if (sp.life <= 0) hitSparks.splice(i, 1);
  }

  // Update lightning bolts
  for (let i = lightningBolts.length - 1; i >= 0; i--) {
    lightningBolts[i].life -= dt;
    if (lightningBolts[i].life <= 0) lightningBolts.splice(i, 1);
  }

  // Update floating combat texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.vy *= Math.pow(0.35, dt);
    ft.scale += (1 - ft.scale) * Math.min(1, dt * 10);
    ft.life -= dt;
    if (ft.life <= 0) floatingTexts.splice(i, 1);
  }

  // Update stolen boxes flying out of capsule into Virus's emerald portal
  for (let i = stolenBoxes.length - 1; i >= 0; i--) {
    const sb = stolenBoxes[i];
    if (sb.delay > 0) {
      sb.delay -= dt;
      continue;
    }
    sb.t += dt / sb.duration;
    if (sb.t >= 1) {
      // Sucked into the emerald portal!
      for (let s = 0; s < 10; s++) {
        const a = Math.random() * Math.PI * 2;
        virusSparks.push({
          x: sb.endX,
          y: sb.endY,
          vx: Math.cos(a) * (40 + Math.random() * 90),
          vy: Math.sin(a) * (40 + Math.random() * 90),
          life: 0.4 + Math.random() * 0.35,
          maxLife: 0.75,
          r: 2 + Math.random() * 2.5,
          color: '#6ee7b7',
        });
      }
      stolenBoxes.splice(i, 1);
      continue;
    }
    // Quadratic Bezier: lift upward first, then pull sideways into Virus portal
    const u = sb.t * sb.t * (3 - 2 * sb.t);
    const inv = 1 - u;
    sb.x = inv * inv * sb.startX + 2 * inv * u * sb.midX + u * u * sb.endX;
    sb.y = inv * inv * sb.startY + 2 * inv * u * sb.midY + u * u * sb.endY;
    sb.angle += sb.spinDir * 5.2 * dt;
    sb.scale = Math.max(0.12, 1 - u * 0.82);
  }
}

export function isPointOverVirus(clientX, clientY) {
  if (appState.virusAnim.progress < 0.22) return false;
  const v = layout.virus;
  const hitRx = v.height * 0.34;
  const hitRy = v.height * 0.46;
  const dx = clientX - v.cx;
  const dy = clientY - v.cy;
  return (dx * dx) / (hitRx * hitRx) + (dy * dy) / (hitRy * hitRy) <= 1;
}

// =========================================================================
// PER-FRAME AMBIENT & CELEBRATION PARTICLE STEP
// =========================================================================
export function updateParticlesAndCelebration(dt, t) {
  const { snowFlakes, energyBubbles, portalSparks, fireworks, confetti } = particles;

  // Window snow & capsule liquid bubbles
  for (let i = 0; i < snowFlakes.length; i++) {
    const f = snowFlakes[i];
    f.y += f.vy * dt;
    f.x += f.vx * dt;
    if (f.y > 1) {
      f.y -= 1;
      f.x = Math.random();
    }
  }

  for (let i = 0; i < energyBubbles.length; i++) {
    const b = energyBubbles[i];
    b.ny += b.vy * dt;
    if (b.ny > 1) {
      b.ny = 0;
      b.nx = 0.06 + Math.random() * 0.88;
    }
  }

  // Portal sparks
  for (let i = portalSparks.length - 1; i >= 0; i--) {
    const sp = portalSparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 120 * dt;
    sp.life -= dt;
    if (sp.life <= 0) portalSparks.splice(i, 1);
  }

  // Fireworks & Confetti during Victory
  if (appState.victoryActive) {
    fireworkCooldown -= dt;
    if (fireworkCooldown <= 0) {
      fireworkCooldown = 0.65 + Math.random() * 0.85;
      launchFireworkBurst(
        viewport.W * (0.14 + Math.random() * 0.72),
        viewport.H * (0.14 + Math.random() * 0.34),
        Math.random() < 0.55
      );
      if (confetti.length < 110) {
        spawnConfettiBurst(16);
      }
    }
  }

  for (let i = fireworks.length - 1; i >= 0; i--) {
    const p = fireworks[i];
    p.px = p.x;
    p.py = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.28, dt);
    p.vy = p.vy * Math.pow(0.32, dt) + 150 * dt;
    p.life -= dt;
    if (p.life <= 0) fireworks.splice(i, 1);
  }

  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i];
    c.x += (c.vx + Math.sin(t * 2.5 + c.sway) * 35) * dt;
    c.y += c.vy * dt;
    c.rot += c.vRot * dt;
    c.life -= dt;
    if (c.y > viewport.H + 30 || c.life <= 0) confetti.splice(i, 1);
  }

  // Hard particle caps so rapid 500-gift bursts never bloat memory or frame times
  if (particles.portalSparks.length > 120) {
    particles.portalSparks.splice(0, particles.portalSparks.length - 120);
  }
  if (particles.virusSparks.length > 90) {
    particles.virusSparks.splice(0, particles.virusSparks.length - 90);
  }
  if (particles.hitSparks.length > 90) {
    particles.hitSparks.splice(0, particles.hitSparks.length - 90);
  }
  if (fireworks.length > 260) {
    fireworks.splice(0, fireworks.length - 260);
  }
  if (confetti.length > 120) {
    confetti.splice(0, confetti.length - 120);
  }
}
