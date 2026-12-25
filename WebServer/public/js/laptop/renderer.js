// Copyright NekrasovLE. All Rights Reserved.
// 2.5D Workshop Canvas renderer, CRT perspective Foton, beams, portal, snow & FX

import {
  fotonImages,
  getBowImage,
  getBoxImage,
  getTopperImage,
  iconImages,
  imgReady,
  patternCanvases,
  virusImages,
  workshopBgImage,
} from './assets.js';
import { SCENE_UV, STATIONS } from './config.js';
import { drawGiftBox25D, roundRectPath } from './gift_render.js';
import { el, game, getSelectedColor, profile, serverState } from './state.js';

let canvasW = 1280;
let canvasH = 580;
let canvasDpr = 1;
let bgCacheCanvas = null;
let bgCacheKey = '';

export function getCanvasSize() {
  return { canvasW, canvasH };
}

export function resizeWorkshopCanvas() {
  const rect = el.workshopCanvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  canvasDpr = dpr;
  canvasW = Math.max(640, rect.width);
  canvasH = Math.max(320, rect.height);
  el.workshopCanvas.width = Math.round(canvasW * dpr);
  el.workshopCanvas.height = Math.round(canvasH * dpr);
  const ctx = el.workshopCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bgCacheKey = '';

  if (el.victoryConfettiCanvas) {
    el.victoryConfettiCanvas.width = window.innerWidth;
    el.victoryConfettiCanvas.height = window.innerHeight;
  }
}

export function getCoverRect(imgW, imgH, cw, ch) {
  const imgAspect = imgW / imgH;
  const deckReserve = Math.min(82, Math.max(46, ch * 0.075));
  const visH = Math.max(240, ch - deckReserve);
  const canvasAspect = cw / visH;
  let sw;
  let sh;
  let ox;
  let oy;

  if (canvasAspect > imgAspect) {
    sw = cw;
    sh = cw / imgAspect;
    ox = 0;
    oy = (visH - sh) * 0.72;
  } else {
    sh = visH;
    sw = visH * imgAspect;
    ox = (cw - sw) * 0.5;
    oy = 0;
  }

  return { ox, oy, sw, sh };
}

export function getSceneMapper() {
  const imgW = imgReady(workshopBgImage) ? workshopBgImage.naturalWidth : 1920;
  const imgH = imgReady(workshopBgImage) ? workshopBgImage.naturalHeight : 1080;
  const rect = getCoverRect(imgW, imgH, canvasW, canvasH);
  return {
    ...rect,
    ix: (u) => rect.ox + u * rect.sw,
    iy: (v) => rect.oy + v * rect.sh,
  };
}

export function beltToCanvas(u, v = SCENE_UV.belt.v) {
  const map = getSceneMapper();
  return {
    x: map.ix(u),
    y: map.iy(v),
  };
}

export function spawnParticles(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 60 + Math.random() * 210;
    game.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 65,
      r: 2 + Math.random() * 3.5,
      color: Math.random() < 0.3 ? '#ffffff' : color,
      life: 0.45 + Math.random() * 0.45,
      maxLife: 0.9,
    });
  }
}

export function spawnCallout(x, y, text, color) {
  game.callouts.push({
    x,
    y,
    text,
    color,
    life: 0.95,
    maxLife: 0.95,
  });
}

function drawWorkshopPhotoAndSnow(ctx, timeSec, map) {
  const { ox, oy, sw, sh, ix, iy } = map;

  if (imgReady(workshopBgImage)) {
    const cacheKey = `${canvasW}x${canvasH}@${canvasDpr}|${Math.round(ox)},${Math.round(oy)},${Math.round(sw)}x${Math.round(sh)}|${workshopBgImage.naturalWidth}`;
    if (!bgCacheCanvas || bgCacheKey !== cacheKey) {
      if (!bgCacheCanvas) bgCacheCanvas = document.createElement('canvas');
      bgCacheCanvas.width = Math.max(1, Math.round(canvasW * canvasDpr));
      bgCacheCanvas.height = Math.max(1, Math.round(canvasH * canvasDpr));
      const bctx = bgCacheCanvas.getContext('2d');
      if (bctx) {
        bctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
        bctx.clearRect(0, 0, canvasW, canvasH);
        bctx.drawImage(workshopBgImage, ox, oy, sw, sh);
        bgCacheKey = cacheKey;
      }
    }
    ctx.drawImage(bgCacheCanvas, 0, 0, canvasW, canvasH);
  } else {
    const fallback = ctx.createLinearGradient(0, 0, 0, canvasH);
    fallback.addColorStop(0, '#091b2e');
    fallback.addColorStop(1, '#1a1412');
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  const win = SCENE_UV.window;
  const wx0 = ix(win.u0);
  const wx1 = ix(win.u1);
  const wy0 = iy(win.v0);
  const wy1 = iy(win.v1);
  const winW = wx1 - wx0;
  const winH = wy1 - wy0;
  const archSpringY = wy0 + winH * 0.34;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(wx0, wy1);
  ctx.lineTo(wx0, archSpringY);
  ctx.quadraticCurveTo(wx0, wy0, wx0 + winW * 0.5, wy0);
  ctx.quadraticCurveTo(wx1, wy0, wx1, archSpringY);
  ctx.lineTo(wx1, wy1);
  ctx.closePath();
  ctx.clip();

  const snowScale = Math.max(0.75, sh / 900);
  ctx.fillStyle = 'rgba(235, 248, 255, 0.52)';
  ctx.beginPath();
  for (let i = 0; i < game.snowflakes.length; i++) {
    const sf = game.snowflakes[i];
    const sx = wx0 + ((sf.x + Math.sin(timeSec * 0.85 + sf.phase) * 0.022 + 1) % 1) * winW;
    const sy = wy0 + sf.y * winH;
    const rad = sf.r * snowScale;
    ctx.moveTo(sx + rad, sy);
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
  }
  ctx.fill();

  const isStorm = serverState.phase === 'FINAL_STORM';
  const virusAlpha = isStorm ? 0.92 : Math.min(1, game.virusPeek * 0.85);
  const winVirusImg = isStorm ? virusImages.laugh : virusImages.idle;
  if (virusAlpha > 0.02 && imgReady(winVirusImg)) {
    const vH = winH * (isStorm ? 0.44 : 0.36);
    const vW = (winVirusImg.naturalWidth / winVirusImg.naturalHeight) * vH;
    const vx = wx0 + winW * 0.76 - vW * 0.5 + Math.sin(timeSec * 2.2) * (winW * 0.03);
    const vy = wy0 + winH * 0.24 + Math.cos(timeSec * 3.1) * (winH * 0.025);

    ctx.save();
    ctx.globalAlpha = virusAlpha;
    const vGlow = ctx.createRadialGradient(vx + vW * 0.5, vy + vH * 0.5, 4, vx + vW * 0.5, vy + vH * 0.5, vH * 0.72);
    vGlow.addColorStop(0, 'rgba(74, 222, 128, 0.42)');
    vGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = vGlow;
    ctx.beginPath();
    ctx.arc(vx + vW * 0.5, vy + vH * 0.5, vH * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(winVirusImg, vx, vy, vW, vH);
    ctx.restore();
  }

  ctx.restore();
}

function drawConveyorOverlay(ctx, timeSec, map, getSelectedGift) {
  const { sw, sh, ix, iy } = map;
  const beltLeft = ix(SCENE_UV.belt.uStart);
  const beltRight = ix(SCENE_UV.belt.uEnd);
  const beltY = iy(SCENE_UV.belt.v);
  const beltH = Math.max(24, sh * 0.044);
  const topY = beltY - beltH * 0.5;

  ctx.save();
  roundRectPath(ctx, beltLeft, topY, beltRight - beltLeft, beltH, beltH * 0.32);
  ctx.clip();

  const spacing = Math.max(32, sw * 0.028);
  const offset = (((game.beltOffset * spacing) % spacing) + spacing) % spacing;
  const chevH = beltH * 0.34;
  const chevW = beltH * 0.28;
  const chevDir = game.beltReversing || game.beltDriveMode === 'reverse' ? -1 : 1;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = Math.max(1.8, sh * 0.0024);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let x = beltLeft - spacing + offset; x < beltRight + spacing; x += spacing) {
    const idx = Math.floor((x - offset) / spacing);
    const isGoldTick = ((idx % 4) + 4) % 4 === 0;
    ctx.strokeStyle =
      game.beltReversing || game.beltDriveMode === 'reverse'
        ? 'rgba(251, 191, 36, 0.58)'
        : game.beltDriveMode === 'stop'
          ? 'rgba(148, 163, 184, 0.28)'
          : isGoldTick
            ? 'rgba(255, 213, 79, 0.32)'
            : 'rgba(56, 232, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(x - chevW * chevDir, beltY - chevH);
    ctx.lineTo(x + chevW * 0.65 * chevDir, beltY);
    ctx.lineTo(x - chevW * chevDir, beltY + chevH);
    ctx.stroke();
  }
  ctx.restore();

  // Active station glowing dock pad (for selected gift)
  const selGift = game.started ? getSelectedGift() : null;
  if (selGift && selGift.step < STATIONS.length && selGift.state === 'moving') {
    const activeSt = STATIONS[selGift.step];
    const zoneCenter = ix(activeSt.beltU);
    const zoneW = sw * 0.092;
    const pulse = 0.68 + 0.32 * Math.sin(timeSec * 4.8);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const padGrad = ctx.createRadialGradient(zoneCenter, beltY, 4, zoneCenter, beltY, zoneW * 0.58);
    padGrad.addColorStop(
      0,
      selGift.isDefective ? `rgba(248, 113, 113, ${0.52 * pulse})` : `rgba(255, 224, 130, ${0.42 * pulse})`
    );
    padGrad.addColorStop(
      0.55,
      selGift.isDefective ? 'rgba(239, 68, 68, 0.2)' : `rgba(56, 232, 255, ${0.26 * pulse})`
    );
    padGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.ellipse(zoneCenter, beltY, zoneW * 0.56, beltH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = selGift.isDefective
      ? `rgba(248, 113, 113, ${0.85 * pulse})`
      : `rgba(255, 213, 79, ${0.8 * pulse})`;
    ctx.lineWidth = Math.max(1.6, sh * 0.002);
    ctx.beginPath();
    ctx.ellipse(zoneCenter, beltY, zoneW * 0.44, beltH * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const anyDefective = game.gifts.some((g) => g.isDefective && g.state === 'moving');
  if (game.shredderFlare > 0.05 || anyDefective) {
    const sx = ix(SCENE_UV.belt.shredU);
    const warnAlpha = Math.max(game.shredderFlare, anyDefective ? 0.5 + 0.35 * Math.sin(timeSec * 10) : 0);
    const rGrad = ctx.createRadialGradient(sx, beltY, 4, sx, beltY, sw * 0.055);
    rGrad.addColorStop(0, `rgba(248, 113, 113, ${0.65 * warnAlpha})`);
    rGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = rGrad;
    ctx.fillRect(sx - sw * 0.06, topY, sw * 0.12, beltH);
  }

  ctx.restore();
}

/**
 * Tilted CRT monitor with recessed glass depth:
 * 1. Dark-blue curved backing + perspective holo-grid ellipse under Foton's feet
 * 2. Perspective-skewed animated Foton (or Virus hijack)
 * 3. Horizontal scanlines + moving soft scan bar
 * 4. Soft dark inner bezel shadow (vignette) on all 4 edges
 * 5. Crisp semi-transparent diagonal glass reflection sheen ON TOP
 */
function buildRoundedQuadPath(ctx, pts, radius) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = prev.x - curr.x;
    const dy1 = prev.y - curr.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const l1 = Math.hypot(dx1, dy1) || 1;
    const l2 = Math.hypot(dx2, dy2) || 1;
    const r = Math.min(radius, l1 * 0.35, l2 * 0.35);
    const p1x = curr.x + (dx1 / l1) * r;
    const p1y = curr.y + (dy1 / l1) * r;
    const p2x = curr.x + (dx2 / l2) * r;
    const p2y = curr.y + (dy2 / l2) * r;
    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

function drawFotonInCRT(ctx, timeSec, map) {
  const { ix, iy } = map;
  const crt = SCENE_UV.crt;
  const x0 = ix(crt.u0);
  const y0 = iy(crt.v0);
  const x1 = ix(crt.u1);
  const y1 = iy(crt.v1);
  const scrW = x1 - x0;
  const scrH = y1 - y0;
  const rad = Math.min(scrW, scrH) * 0.14;
  const virusHijacked = game.beltVirus.active || game.stationHack.active || game.bossStorm.active;

  // Slightly tilted perspective quad matching the left retro CRT bezel angle
  const skewX = scrW * 0.045;
  const skewY = scrH * 0.04;
  const quad = [
    { x: x0 + skewX * 0.35, y: y0 + skewY * 0.1 },   // top-left
    { x: x1 + skewX * 0.25, y: y0 + skewY * 0.95 },  // top-right (slopes slightly down-right)
    { x: x1 - skewX * 0.35, y: y1 - skewY * 0.1 },   // bottom-right
    { x: x0 - skewX * 0.25, y: y1 - skewY * 0.85 },  // bottom-left
  ];

  ctx.save();
  buildRoundedQuadPath(ctx, quad, rad);
  ctx.clip();

  // 1. Deep dark-blue curved screen backing gradient
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const scrGrad = ctx.createRadialGradient(cx, cy - scrH * 0.04, scrW * 0.05, cx, cy, scrW * 0.8);
  if (virusHijacked) {
    scrGrad.addColorStop(0, 'rgba(18, 128, 62, 0.9)');
    scrGrad.addColorStop(0.58, 'rgba(6, 50, 28, 0.95)');
    scrGrad.addColorStop(1, 'rgba(2, 16, 9, 0.99)');
  } else {
    scrGrad.addColorStop(0, 'rgba(16, 76, 122, 0.92)');
    scrGrad.addColorStop(0.55, 'rgba(6, 30, 56, 0.96)');
    scrGrad.addColorStop(1, 'rgba(2, 11, 24, 0.99)');
  }
  ctx.fillStyle = scrGrad;
  ctx.fillRect(x0 - skewX, y0 - skewY, scrW + skewX * 2, scrH + skewY * 2);

  // Subtle perspective holo-grid ellipse under Foton's feet
  ctx.save();
  const gridY = y1 - scrH * 0.17;
  const accentRGB = virusHijacked ? '74, 222, 128' : '56, 232, 255';
  ctx.strokeStyle = `rgba(${accentRGB}, 0.26)`;
  ctx.lineWidth = 1.1;
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.ellipse(cx, gridY, scrW * (0.14 * r), scrH * (0.032 * r), 0.04, 0, Math.PI * 2);
    ctx.stroke();
  }
  const padGlow = ctx.createRadialGradient(cx, gridY, 2, cx, gridY, scrW * 0.36);
  padGlow.addColorStop(0, `rgba(${accentRGB}, 0.34)`);
  padGlow.addColorStop(1, `rgba(${accentRGB}, 0)`);
  ctx.fillStyle = padGlow;
  ctx.beginPath();
  ctx.ellipse(cx, gridY, scrW * 0.38, scrH * 0.09, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Animated 2D Foton (or Virus hijack) with subtle perspective skew matching monitor tilt
  ctx.save();
  ctx.translate(cx, cy);
  ctx.transform(0.96, 0.055, -0.025, 0.98, 0, 0);
  if (virusHijacked) {
    const isShocked =
      (game.beltVirus.active && game.beltVirus.hitFlash > 0.1) ||
      (game.bossStorm.active && game.bossStorm.hurtFlash > 0.1) ||
      (game.stationHack.active && performance.now() < game.stationHack.shockUntil);
    const vPose = isShocked ? virusImages.shock : game.stationHack.active ? virusImages.zap : virusImages.laugh;

    if (imgReady(vPose)) {
      const laughJitter = Math.sin(timeSec * 28) * (scrH * 0.022);
      const drawH = scrH * 0.84;
      const drawW = (vPose.naturalWidth / vPose.naturalHeight) * drawH;
      ctx.drawImage(
        vPose,
        -drawW * 0.5 + Math.sin(timeSec * 19) * 2.5,
        -drawH * 0.46 + laughJitter,
        drawW,
        drawH
      );
    }
    for (let i = 0; i < 6; i++) {
      const gy = -scrH * 0.5 + (Math.sin(timeSec * 17 + i * 2.3) * 0.5 + 0.5) * scrH;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(74, 222, 128, 0.3)' : 'rgba(248, 113, 113, 0.2)';
      ctx.fillRect(-scrW * 0.6, gy, scrW * 1.2, 2.2);
    }
  } else {
    const sprite = fotonImages[game.fotonMood] || fotonImages.idle;
    if (imgReady(sprite)) {
      const bob = Math.sin(timeSec * 3.1) * (scrH * 0.024);
      const popScale = 1 + game.fotonPop * 0.09;
      const drawH = scrH * 0.84 * popScale;
      const drawW = (sprite.naturalWidth / sprite.naturalHeight) * drawH;
      ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.47 + bob, drawW, drawH);
    }
  }
  ctx.restore();

  // 3. Horizontal scanlines + slow moving soft scan bar
  ctx.fillStyle = virusHijacked ? 'rgba(74, 222, 128, 0.14)' : 'rgba(56, 232, 255, 0.08)';
  const step = Math.max(4, scrH / 20);
  for (let y = y0; y < y1; y += step) {
    ctx.fillRect(x0 - skewX, y, scrW + skewX * 2, 1.05);
  }
  const scanProg = (timeSec * 0.24) % 1;
  const scanBarY = y0 - scrH * 0.14 + scanProg * (scrH * 1.28);
  const scanGrad = ctx.createLinearGradient(0, scanBarY - scrH * 0.12, 0, scanBarY + scrH * 0.12);
  scanGrad.addColorStop(0, `rgba(${accentRGB}, 0)`);
  scanGrad.addColorStop(0.5, `rgba(${accentRGB}, 0.14)`);
  scanGrad.addColorStop(1, `rgba(${accentRGB}, 0)`);
  ctx.fillStyle = scanGrad;
  ctx.fillRect(x0 - skewX, scanBarY - scrH * 0.12, scrW + skewX * 2, scrH * 0.24);

  // 4. Soft dark inner bezel shadow (vignette) so Foton sits recessed inside the cabinet
  const vig = ctx.createRadialGradient(cx, cy, scrW * 0.26, cx, cy, scrW * 0.68);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.75, 'rgba(2, 10, 20, 0.36)');
  vig.addColorStop(1, 'rgba(1, 6, 14, 0.84)');
  ctx.fillStyle = vig;
  ctx.fillRect(x0 - skewX, y0 - skewY, scrW + skewX * 2, scrH + skewY * 2);

  // Top & left recessed bezel lip shadow
  const topLip = ctx.createLinearGradient(0, y0, 0, y0 + scrH * 0.18);
  topLip.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  topLip.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topLip;
  ctx.fillRect(x0 - skewX, y0 - skewY, scrW + skewX * 2, scrH * 0.22);

  // 5. Crisp semi-transparent diagonal glass reflection sheen ON TOP of Foton!
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const sheenGrad = ctx.createLinearGradient(x0, y0, x1, y1);
  sheenGrad.addColorStop(0, 'rgba(210, 245, 255, 0.18)');
  sheenGrad.addColorStop(0.28, 'rgba(210, 245, 255, 0.04)');
  sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(x0 - skewX, y0 - skewY, scrW + skewX * 2, scrH + skewY * 2);

  ctx.fillStyle = 'rgba(224, 247, 255, 0.14)';
  ctx.beginPath();
  ctx.moveTo(x0 + scrW * 0.08, y0);
  ctx.lineTo(x0 + scrW * 0.30, y0);
  ctx.lineTo(x0 + scrW * 0.06, y0 + scrH * 0.72);
  ctx.lineTo(x0 - scrW * 0.05, y0 + scrH * 0.52);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(224, 247, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(x0 + scrW * 0.36, y0);
  ctx.lineTo(x0 + scrW * 0.43, y0);
  ctx.lineTo(x0 + scrW * 0.16, y0 + scrH * 0.85);
  ctx.lineTo(x0 + scrW * 0.11, y0 + scrH * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Inner glass rim stroke
  ctx.strokeStyle = virusHijacked ? 'rgba(74, 222, 128, 0.78)' : 'rgba(56, 232, 255, 0.46)';
  ctx.lineWidth = 2;
  buildRoundedQuadPath(ctx, quad, rad);
  ctx.stroke();

  ctx.restore();
}

function drawPortalOverlay(ctx, timeSec, map) {
  const { sh, ix, iy } = map;
  const cx = ix(SCENE_UV.portal.u);
  const cy = iy(SCENE_UV.portal.v);
  const rx = Math.max(22, sh * 0.036);
  const ry = Math.max(54, sh * 0.105);
  const flare = game.portalFlare;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';

  const pulse = 0.78 + 0.22 * Math.sin(timeSec * 3.8);
  const glowR = ry * (1.28 + flare * 0.55);
  const outerGlow = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, glowR);
  outerGlow.addColorStop(0, `rgba(210, 250, 255, ${0.42 * pulse + flare * 0.48})`);
  outerGlow.addColorStop(0.42, `rgba(56, 232, 255, ${0.28 * pulse + flare * 0.36})`);
  outerGlow.addColorStop(0.76, `rgba(37, 99, 235, ${0.14 + flare * 0.2})`);
  outerGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * (2.3 + flare * 0.7), ry * (1.35 + flare * 0.35), 0, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const startA = timeSec * (2.4 + i * 0.85) * dir + i * 1.55;
    const arcLen = Math.PI * (0.95 + flare * 0.4);
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(103, 232, 249, ${0.62 + flare * 0.35})`
        : `rgba(147, 197, 253, ${0.48 + flare * 0.35})`;
    ctx.lineWidth = Math.max(1.6, (3.2 - i * 0.5) * (1 + flare * 0.5));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * (1.02 - i * 0.19), ry * (0.96 - i * 0.17), 0, startA, startA + arcLen);
    ctx.stroke();
  }

  for (let i = 0; i < 7; i++) {
    const a = timeSec * (1.8 + (i % 3) * 0.55) + (i * Math.PI * 2) / 7;
    const sx = Math.cos(a) * rx * (0.75 + (i % 2) * 0.45);
    const sy = Math.sin(a) * ry * (0.7 + (i % 3) * 0.16);
    const sa = 0.4 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 5 + i * 1.3));
    ctx.fillStyle = i % 3 === 0 ? `rgba(255, 245, 196, ${sa})` : `rgba(165, 243, 252, ${sa})`;
    ctx.beginPath();
    ctx.arc(sx, sy, (1.8 + (i % 2) * 1.1) * (1 + flare * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawHoloEmitterBeams(ctx, timeSec, map, getSelectedGift) {
  const { sw, sh, ix, iy } = map;
  const beltY = iy(SCENE_UV.belt.v);
  const selGift = game.started ? getSelectedGift() : null;

  STATIONS.forEach((st, idx) => {
    const nx = ix(st.nozzleU);
    const ny = iy(st.nozzleV);
    const anim = game.stationsAnim[idx];
    const isActive = Boolean(selGift && idx === selGift.step && selGift.state === 'moving');
    const isDone = Boolean(selGift && idx < selGift.step && !selGift.isDefective);
    const accent = isDone ? '#34d399' : isActive ? '#ffd54f' : '#38e8ff';

    ctx.save();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const nozzleGlowR = Math.max(14, sh * (isActive || anim.beam > 0.05 ? 0.026 : 0.015));
    const nGlow = ctx.createRadialGradient(nx, ny, 2, nx, ny, nozzleGlowR);
    nGlow.addColorStop(
      0,
      isDone ? 'rgba(110, 231, 183, 0.85)' : isActive ? 'rgba(255, 230, 138, 0.92)' : 'rgba(103, 232, 249, 0.55)'
    );
    nGlow.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = nGlow;
    ctx.beginPath();
    ctx.arc(nx, ny, nozzleGlowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (isActive && anim.beam <= 0.05) {
      const pulse = 0.24 + 0.18 * Math.sin(timeSec * 4.8);
      const guideGrad = ctx.createLinearGradient(0, ny, 0, beltY);
      guideGrad.addColorStop(0, `rgba(255, 213, 79, ${pulse * 1.1})`);
      guideGrad.addColorStop(0.6, `rgba(56, 232, 255, ${pulse * 0.65})`);
      guideGrad.addColorStop(1, `rgba(255, 213, 79, ${pulse * 0.9})`);

      ctx.strokeStyle = guideGrad;
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = Math.max(1.5, sh * 0.0018);
      ctx.beginPath();
      ctx.moveTo(nx, ny + 4);
      ctx.lineTo(nx, beltY - sh * 0.025);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (anim.beam > 0.02) {
      const bA = anim.beam;
      const prog = 1 - bA;
      const topHalfW = Math.max(8, sw * 0.007);
      const botHalfW = Math.max(36, sw * 0.032);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const coneGrad = ctx.createLinearGradient(0, ny, 0, beltY);
      coneGrad.addColorStop(0, `rgba(103, 232, 249, ${0.88 * bA})`);
      coneGrad.addColorStop(0.5, `rgba(56, 232, 255, ${0.46 * bA})`);
      coneGrad.addColorStop(0.88, `rgba(255, 213, 79, ${0.52 * bA})`);
      coneGrad.addColorStop(1, `rgba(255, 213, 79, ${0.08 * bA})`);
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(nx - topHalfW, ny);
      ctx.lineTo(nx + topHalfW, ny);
      ctx.lineTo(nx + botHalfW, beltY + 4);
      ctx.lineTo(nx - botHalfW, beltY + 4);
      ctx.closePath();
      ctx.fill();

      const coreGrad = ctx.createLinearGradient(0, ny, 0, beltY);
      coreGrad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * bA})`);
      coreGrad.addColorStop(0.7, `rgba(165, 243, 252, ${0.78 * bA})`);
      coreGrad.addColorStop(1, `rgba(255, 230, 138, ${0.4 * bA})`);
      ctx.strokeStyle = coreGrad;
      ctx.lineWidth = Math.max(3, sw * 0.0032 * bA);
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(nx, beltY);
      ctx.stroke();

      for (let r = 0; r < 3; r++) {
        const ringT = (prog * 1.45 + r * 0.32) % 1;
        const ryPos = ny + (beltY - ny) * ringT;
        const ringRx = topHalfW + (botHalfW * 1.15 - topHalfW) * ringT;
        const ringRy = ringRx * 0.28;
        ctx.strokeStyle =
          r === 2
            ? `rgba(255, 213, 79, ${(1 - ringT * 0.7) * bA * 0.9})`
            : `rgba(103, 232, 249, ${(1 - ringT * 0.7) * bA * 0.85})`;
        ctx.lineWidth = Math.max(1.8, 3 * bA);
        ctx.beginPath();
        ctx.ellipse(nx, ryPos, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    const labelText =
      idx === 2 && selGift && selGift.order && selGift.order.isCreative ? '3 · АРТ ×2' : `${idx + 1} · ${st.shortTitle}`;
    const pillW = Math.max(78, sw * 0.058);
    const pillH = Math.max(20, sh * 0.023);
    const pillY = ny - pillH - Math.max(10, sh * 0.014);
    ctx.fillStyle = 'rgba(5, 20, 34, 0.76)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = isActive ? 1.8 : 1.1;
    roundRectPath(ctx, nx - pillW * 0.5, pillY, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDone ? '#a7f3d0' : isActive ? '#fef08a' : '#d6f5ff';
    ctx.font = `800 ${Math.max(9.5, Math.round(sh * 0.011))}px Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, nx, pillY + pillH * 0.52);

    ctx.restore();
  });
}

function drawMiniNextStepBubble(ctx, x, y, gift, timeSec) {
  const bob = Math.sin(timeSec * 3.8 + gift.id * 1.7) * 3;
  const by = y + bob;
  const r = 20;

  ctx.save();
  ctx.translate(x, by);

  ctx.fillStyle = gift.isDefective ? 'rgba(153, 27, 27, 0.92)' : 'rgba(7, 26, 44, 0.9)';
  ctx.strokeStyle = gift.isDefective
    ? '#f87171'
    : gift.order.isCreative && gift.step === 2
      ? '#ffd54f'
      : 'rgba(56, 232, 255, 0.78)';
  ctx.lineWidth = 1.8;

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-5, r - 1);
  ctx.lineTo(0, r + 6);
  ctx.lineTo(5, r - 1);
  ctx.closePath();
  ctx.fill();

  if (gift.isDefective) {
    if (imgReady(iconImages.shredder)) {
      ctx.drawImage(iconImages.shredder, -13, -13, 26, 26);
    } else {
      ctx.fillStyle = '#fecaca';
      ctx.font = '900 14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('≠', 0, 1);
    }
  } else if (gift.step === 0) {
    const img = getBoxImage(gift.order.boxShape);
    if (imgReady(img)) ctx.drawImage(img, -14, -14, 28, 28);
  } else if (gift.step === 1) {
    const img = getBowImage(gift.order.bowShape);
    if (imgReady(img)) ctx.drawImage(img, -14, -14, 28, 28);
  } else if (gift.step === 2) {
    if (gift.order.isCreative) {
      ctx.fillStyle = '#ffd54f';
      ctx.font = '900 12px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★×2', 0, 1);
    } else {
      const img = getTopperImage(gift.order.topper);
      if (imgReady(img)) ctx.drawImage(img, -14, -14, 28, 28);
    }
  }

  ctx.restore();
}

function drawJamIndicator(ctx, x, y, timeSec) {
  const pulse = 0.78 + 0.22 * Math.sin(timeSec * 10);
  const bw = 78;
  const bh = 22;

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = `rgba(180, 83, 9, ${0.9 * pulse})`;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 11);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fffbeb';
  ctx.font = '900 11px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('📯 ЗАТОР!', 0, 0.5);
  ctx.restore();
}

function drawGiftsOnBelt(ctx, timeSec, map, getSelectedGift) {
  if (!game.gifts.length) return;
  const selGift = getSelectedGift();
  const selId = selGift ? selGift.id : null;
  const baseSize = Math.min(118, Math.max(64, map.sh * 0.118));

  const ordered = game.gifts.slice().sort((a, b) => a.x - b.x);

  ordered.forEach((b) => {
    if (b.alpha <= 0.01) return;

    const isSelected = b.id === selId && b.state === 'moving';
    const px = map.ix(b.x);
    const py = map.iy(b.v);
    const wobbleX = b.wobble > 0.01 ? Math.sin(timeSec * 48) * 6 * b.wobble : 0;
    const bounceX = b.jamBounce > 0.01 ? -Math.sin(b.jamBounce * Math.PI) * 7 : 0;
    const boxSize = baseSize * b.scale;
    const centerX = px + wobbleX + bounceX;
    const centerY = py - boxSize * 0.44 + b.yDrop;

    if (isSelected) {
      const pulse = 0.78 + 0.22 * Math.sin(timeSec * 5.2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ringGrad = ctx.createRadialGradient(centerX, py + 4, 6, centerX, py + 4, boxSize * 0.78);
      ringGrad.addColorStop(0, `rgba(255, 213, 79, ${0.42 * pulse})`);
      ringGrad.addColorStop(0.55, `rgba(56, 232, 255, ${0.34 * pulse})`);
      ringGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.ellipse(centerX, py + 4, boxSize * 0.78, boxSize * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = b.isDefective
        ? `rgba(248, 113, 113, ${0.95 * pulse})`
        : `rgba(56, 232, 255, ${0.95 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(centerX, py + 4, boxSize * 0.62, boxSize * 0.21, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 224, 130, ${0.9 * pulse})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(centerX, py + 4, boxSize * 0.52, boxSize * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = b.alpha;
    if (b.rotation !== 0) {
      ctx.translate(centerX, centerY);
      ctx.rotate(b.rotation);
      ctx.translate(-centerX, -centerY);
    }

    drawGiftBox25D(ctx, {
      cx: centerX,
      cy: centerY,
      size: boxSize,
      shape: b.boxShape,
      colorObj: getSelectedColor(),
      patternCanvas: patternCanvases.get(profile.wrapPatternId) || null,
      tier2Shape: b.tier2Shape,
      tier2ScanProg: b.tier2ScanProg,
      bowShape: b.bowShape,
      topper: b.topper,
      pixelStamp: b.pixelStamp,
      pixelBadge: Boolean(b.order && b.order.isCreative),
      bowAnim: b.bowAnim,
      topperDrop: b.topperDrop,
      scanProg: b.scanProg,
      squashAnim: b.squashAnim,
      isDefective: b.isDefective,
      isGold: b.isGold,
      patScale: 0.34,
      time: timeSec,
    });

    ctx.restore();

    if (b.isJammed && b.state === 'moving') {
      drawJamIndicator(ctx, centerX, centerY - boxSize * 0.92, timeSec);
    }

    if (!isSelected && b.state === 'moving' && b.step < STATIONS.length) {
      const bubbleY = b.isJammed ? centerY - boxSize * 1.24 : centerY - boxSize * 0.94;
      drawMiniNextStepBubble(ctx, centerX, bubbleY, b, timeSec);
    }
  });
}

function drawBowConnectDotsOverlay(ctx, timeSec, map, updateBowDotsScreenCoords) {
  const bd = game.bowDots;
  if (!bd.active) return;

  updateBowDotsScreenCoords(map);
  if (!bd.active || !bd.dots.length) return;

  ctx.save();

  let minY = Infinity;
  let sumX = 0;
  bd.dots.forEach((d) => {
    if (d.y < minY) minY = d.y;
    sumX += d.x;
  });
  const avgX = sumX / bd.dots.length;
  const bannerY = Math.max(76, minY - 40);

  const bannerText = `ОБВЕДИ УЗОР: ${bd.patternName}`;
  ctx.save();
  ctx.font = '900 13px Segoe UI, sans-serif';
  const textW = ctx.measureText(bannerText).width;
  const pillW = textW + 28;
  const pillH = 28;
  ctx.fillStyle = 'rgba(5, 20, 36, 0.92)';
  ctx.strokeStyle = bd.ribbonColor;
  ctx.lineWidth = 2;
  roundRectPath(ctx, avgX - pillW * 0.5, bannerY - pillH * 0.5, pillW, pillH, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bannerText, avgX, bannerY + 0.5);
  ctx.restore();

  for (let i = 0; i < bd.dots.length - 1; i++) {
    const a = bd.dots[i];
    const b = bd.dots[i + 1];
    const isCompletedSeg = i < bd.nextIndex - 1;
    if (isCompletedSeg) continue;
    const isActiveSeg = i === bd.nextIndex - 1 || (bd.nextIndex === 0 && i === 0);

    ctx.save();
    ctx.setLineDash(isActiveSeg ? [8, 6] : [5, 7]);
    ctx.lineDashOffset = isActiveSeg ? -timeSec * 36 : 0;
    ctx.strokeStyle = isActiveSeg ? bd.guideColor : 'rgba(148, 224, 245, 0.34)';
    ctx.lineWidth = isActiveSeg ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (isActiveSeg) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.setLineDash([]);
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.fillStyle = bd.ribbonColor;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -6);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  if (bd.nextIndex > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bd.dots[0].x, bd.dots[0].y);
    for (let i = 1; i < bd.nextIndex; i++) {
      ctx.lineTo(bd.dots[i].x, bd.dots[i].y);
    }
    if (bd.dragging && bd.nextIndex < bd.count) {
      ctx.lineTo(bd.pointerX, bd.pointerY);
    }
    ctx.strokeStyle = bd.glowColor;
    ctx.lineWidth = 15;
    ctx.stroke();

    ctx.strokeStyle = bd.ribbonColor;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    ctx.strokeStyle = bd.coreColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  bd.dots.forEach((d, idx) => {
    const isNext = idx === bd.nextIndex;
    const isHit = d.hit;
    const pulse = isNext ? 1 + 0.15 * Math.sin(timeSec * 8.5) : 1;
    const r = (isNext ? 21 : 16.5) * pulse;

    ctx.save();
    if (isNext) {
      const halo = ctx.createRadialGradient(d.x, d.y, 4, d.x, d.y, r * 2.1);
      halo.addColorStop(0, bd.glowColor);
      halo.addColorStop(1, 'rgba(255, 213, 79, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(d.x, d.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = bd.ribbonColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(timeSec * 7);
      ctx.beginPath();
      ctx.arc(d.x, d.y, r + 6 + Math.sin(timeSec * 7) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = isHit ? '#22c55e' : isNext ? bd.ribbonColor : 'rgba(8, 28, 48, 0.92)';
    ctx.strokeStyle = isHit ? '#bbf7d0' : isNext ? '#ffffff' : 'rgba(56, 232, 255, 0.78)';
    ctx.lineWidth = isNext ? 3 : 2;
    ctx.beginPath();
    ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isNext && bd.patternKey === 'classic' ? '#1f1302' : '#ffffff';
    ctx.font = `900 ${isNext ? 16 : 13.5}px Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isHit ? '✓' : String(idx + 1), d.x, d.y + 1);
    ctx.restore();
  });

  ctx.restore();
}

function drawBeltVirus(ctx, timeSec, map) {
  const bv = game.beltVirus;
  if (!bv.active) return;

  const px = map.ix(bv.x);
  const py = map.iy(bv.v) - 36 + bv.yDrop;
  const s = Math.min(92, Math.max(54, map.sh * 0.095)) * (bv.shredding ? Math.max(0.2, bv.shredTimer / 0.55) : 1);
  const jitterX = Math.sin(timeSec * 36) * 2.6;
  const jitterY = Math.cos(timeSec * 29) * 2.0;

  ctx.save();
  ctx.translate(px + jitterX, py + jitterY);

  const aura = ctx.createRadialGradient(0, 0, s * 0.15, 0, 0, s * 0.95);
  aura.addColorStop(0, bv.hitFlash > 0.1 ? 'rgba(56, 232, 255, 0.78)' : 'rgba(74, 222, 128, 0.56)');
  aura.addColorStop(0.6, 'rgba(34, 197, 94, 0.2)');
  aura.addColorStop(1, 'rgba(34, 197, 94, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.95, 0, Math.PI * 2);
  ctx.fill();

  if (imgReady(iconImages.virus_cube)) {
    ctx.save();
    ctx.drawImage(iconImages.virus_cube, -s * 0.56, -s * 0.56, s * 1.12, s * 1.12);
    if (bv.hitFlash > 0.1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(56, 232, 255, ${(Math.min(0.65, bv.hitFlash * 0.65)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (!bv.shredding) {
    ctx.save();
    ctx.rotate(timeSec * 2.4);
    const retR = s * 0.68;
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, retR, 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.strokeStyle = '#38e8ff';
    ctx.beginPath();
    ctx.arc(0, 0, retR, Math.PI + 0.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.restore();

    const pipR = 5.5;
    const pipGap = 16;
    const pipY = -s * 0.66;
    for (let i = 0; i < bv.maxHp; i++) {
      const pipX = (i - (bv.maxHp - 1) / 2) * pipGap;
      ctx.fillStyle = i < bv.hp ? '#4ade80' : 'rgba(15, 23, 42, 0.75)';
      ctx.strokeStyle = i < bv.hp ? '#bbf7d0' : 'rgba(248, 113, 113, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pipX, pipY, pipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawStationHackSparks(ctx, timeSec, map) {
  if (!game.stationHack.active) return;
  const nx = map.ix(STATIONS[1].nozzleU);
  const ny = map.iy(STATIONS[1].nozzleV);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const ang = timeSec * 7 + i * 1.6;
    const len = 24 + (i % 2) * 18;
    ctx.strokeStyle = i % 2 === 0 ? '#4ade80' : '#f87171';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + Math.cos(ang) * len * 0.5, ny + Math.sin(ang) * len * 0.5 + 8);
    ctx.lineTo(nx + Math.cos(ang + 0.35) * len, ny + Math.sin(ang + 0.35) * len + 16);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossStorm(ctx, timeSec) {
  const bs = game.bossStorm;
  if (!bs.active) return;

  const bossImg = bs.hurtFlash > 0.08 ? virusImages.shock : virusImages.laugh;
  if (imgReady(bossImg)) {
    const bossH = Math.min(canvasH * 0.48, 310);
    const bossW = (bossImg.naturalWidth / bossImg.naturalHeight) * bossH;
    const shakeX = bs.hurtFlash > 0.08 ? Math.sin(timeSec * 65) * 10 : Math.sin(timeSec * 3.2) * 12;
    const bx = canvasW * 0.5 - bossW * 0.5 + shakeX;
    const by = canvasH * 0.15 + Math.cos(timeSec * 4.4) * 10;

    ctx.save();
    const halo = ctx.createRadialGradient(
      bx + bossW * 0.5,
      by + bossH * 0.5,
      bossH * 0.1,
      bx + bossW * 0.5,
      by + bossH * 0.5,
      bossH * 0.78
    );
    halo.addColorStop(0, bs.hurtFlash > 0.08 ? 'rgba(56, 232, 255, 0.6)' : 'rgba(74, 222, 128, 0.38)');
    halo.addColorStop(0.55, 'rgba(239, 68, 68, 0.2)');
    halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(bx + bossW * 0.5, by + bossH * 0.5, bossH * 0.78, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = bs.hurtFlash > 0.08 ? 0.9 : 0.48 + 0.08 * Math.sin(timeSec * 8);
    ctx.drawImage(bossImg, bx, by, bossW, bossH);

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#4ade80';
    for (let y = by; y < by + bossH; y += 6) {
      ctx.fillRect(bx, y, bossW, 1.5);
    }
    ctx.restore();
  }

  bs.drones.forEach((d, idx) => {
    if (d.respawnTimer > 0) return;
    ctx.save();
    ctx.translate(d.x, d.y);

    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, d.radius * 1.45);
    g.addColorStop(0, 'rgba(134, 239, 172, 0.8)');
    g.addColorStop(0.45, 'rgba(34, 197, 94, 0.4)');
    g.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, d.radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    if (imgReady(iconImages.virus_cube)) {
      const sz = d.radius * 1.75;
      ctx.drawImage(iconImages.virus_cube, -sz * 0.5, -sz * 0.5, sz, sz);
    }

    ctx.save();
    ctx.rotate(timeSec * (idx % 2 === 0 ? 2.6 : -2.6));
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 2.4;
    const ret = d.radius * 1.08;
    for (let k = 0; k < 4; k++) {
      const a0 = k * (Math.PI / 2) + 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, ret, a0, a0 + 0.85);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  });
}

function drawZapBolts(ctx) {
  const bolts = game.bossStorm.bolts;
  if (!bolts.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  bolts.forEach((bolt) => {
    const a = Math.max(0, bolt.life / bolt.maxLife);
    const segments = 6;
    ctx.beginPath();
    ctx.moveTo(bolt.x1, bolt.y1);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jx = (Math.random() - 0.5) * 28;
      const jy = (Math.random() - 0.5) * 28;
      ctx.lineTo(bolt.x1 + (bolt.x2 - bolt.x1) * t + jx, bolt.y1 + (bolt.y2 - bolt.y1) * t + jy);
    }
    ctx.lineTo(bolt.x2, bolt.y2);

    ctx.strokeStyle = `rgba(56, 232, 255, ${a * 0.9})`;
    ctx.lineWidth = 7 * a;
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
    ctx.lineWidth = 2.4 * a;
    ctx.stroke();
  });
  ctx.restore();
}

function drawFXOverlay(ctx) {
  drawZapBolts(ctx);

  if (game.shieldWave > 0.01) {
    const prog = 1 - game.shieldWave;
    ctx.save();
    ctx.strokeStyle = `rgba(90, 247, 208, ${game.shieldWave * 0.7})`;
    ctx.lineWidth = 6 * game.shieldWave;
    ctx.beginPath();
    ctx.arc(canvasW * 0.5, canvasH * 0.55, prog * canvasW * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  game.particles.forEach((p) => {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * a), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  game.callouts.forEach((c) => {
    const a = Math.min(1, (c.life / c.maxLife) * 1.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 18px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const halfW = ctx.measureText(c.text).width * 0.5;
    const drawX = Math.max(halfW + 16, Math.min(canvasW - halfW - 16, c.x));
    const drawY = Math.max(32, Math.min(canvasH - 32, c.y));
    ctx.fillStyle = 'rgba(4, 14, 26, 0.82)';
    ctx.fillText(c.text, drawX + 1.5, drawY + 1.5);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, drawX, drawY);
    ctx.restore();
  });
}

/**
 * Enlarged (~1.45×) crisp registration preview with gentle pop pulse on color/pattern switch
 * and large patScale (0.42) so characters read clearly at 2–3 motifs per face.
 */
export function renderRegistrationPreview(timeSec) {
  const canvas = el.regPreviewCanvas;
  if (!canvas || el.regOverlay.classList.contains('is-hidden')) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bobY = Math.sin(timeSec * 2.4) * 5;
  const swayX = Math.sin(timeSec * 1.4) * 3.5;
  const pop = game.previewPulse > 0.01 ? Math.sin(game.previewPulse * Math.PI) : 0;
  const colorObj = getSelectedColor();
  const patCanvas = patternCanvases.get(profile.wrapPatternId) || null;

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.56, 18, w * 0.5, h * 0.56, w * 0.44);
  glow.addColorStop(0, 'rgba(56, 232, 255, 0.30)');
  glow.addColorStop(0.6, 'rgba(56, 232, 255, 0.07)');
  glow.addColorStop(1, 'rgba(56, 232, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5 + swayX, h * 0.58 + bobY);
  const pulseScale = 1 + pop * 0.09;
  const pulseRot = pop * 0.045 * Math.sin(timeSec * 14);
  ctx.scale(pulseScale, pulseScale);
  ctx.rotate(pulseRot);

  // ~1.45× larger preview box (was 108 -> now ~156 scaled to canvas height)
  const previewSize = Math.min(162, h * 0.62);
  drawGiftBox25D(ctx, {
    cx: 0,
    cy: 0,
    size: previewSize,
    shape: 'cube',
    colorObj,
    patternCanvas: patCanvas,
    bowShape: 'classic',
    isGold: false,
    patScale: 0.42,
    time: timeSec,
  });
  ctx.restore();

  for (let i = 0; i < 6; i++) {
    const a = timeSec * 0.9 + (i * Math.PI * 2) / 6;
    const sx = w * 0.5 + Math.cos(a) * (w * 0.38);
    const sy = h * 0.48 + Math.sin(a * 1.3) * (h * 0.30);
    const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 3.5 + i));
    ctx.fillStyle = `rgba(255, 224, 130, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderVictoryConfetti(dt) {
  if (el.victoryOverlay.hidden || !el.victoryConfettiCanvas) return;
  const c = el.victoryConfettiCanvas;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  game.victoryConfetti.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;
    if (p.y > c.height + 20) {
      p.y = -20;
      p.x = Math.random() * c.width;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
    ctx.restore();
  });
}

export function renderWorkshopFrame(timeSec, dt, { getSelectedGift, updateBowDotsScreenCoords }) {
  const ctx = el.workshopCanvas.getContext('2d');
  const map = getSceneMapper();
  ctx.clearRect(0, 0, canvasW, canvasH);

  drawWorkshopPhotoAndSnow(ctx, timeSec, map);
  drawConveyorOverlay(ctx, timeSec, map, getSelectedGift);
  drawFotonInCRT(ctx, timeSec, map);
  drawPortalOverlay(ctx, timeSec, map);
  if (game.started) {
    drawGiftsOnBelt(ctx, timeSec, map, getSelectedGift);
    drawBowConnectDotsOverlay(ctx, timeSec, map, updateBowDotsScreenCoords);
    drawBeltVirus(ctx, timeSec, map);
  }
  drawHoloEmitterBeams(ctx, timeSec, map, getSelectedGift);
  drawStationHackSparks(ctx, timeSec, map);
  drawBossStorm(ctx, timeSec);
  drawFXOverlay(ctx);

  renderRegistrationPreview(timeSec);
  renderVictoryConfetti(dt);
}
