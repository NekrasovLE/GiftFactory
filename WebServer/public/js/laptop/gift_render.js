// Copyright NekrasovLE. All Rights Reserved.
// Studio isometric 2.5D gift box, pattern tiling, bow/topper & pixel-stamp renderer

import { getBowImage, getTopperImage, imgReady } from './assets.js';

export function shadeHex(hex, amount) {
  const clean = (hex || '#ffd54f').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.max(0, Math.min(255, ((num >> 16) & 0xff) + Math.round(255 * amount)));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + Math.round(255 * amount)));
  const b = Math.max(0, Math.min(255, (num & 0xff) + Math.round(255 * amount)));
  return `rgb(${r}, ${g}, ${b})`;
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function tilePatternInLocalSpace(ctx, patternCanvas, w, h, tileSize, offsetX = 0, offsetY = 0, alpha = 0.94) {
  if (!patternCanvas) return;
  const t = Math.max(18, tileSize);
  const startX = ((offsetX % t) + t) % t - t;
  const startY = ((offsetY % t) + t) % t - t;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let y = startY; y < h + t; y += t) {
    for (let x = startX; x < w + t; x += t) {
      ctx.drawImage(patternCanvas, x, y, t, t);
    }
  }
  ctx.restore();
}

export function drawPixelStampSeal(ctx, cx, cy, size, grid = null, time = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size * 0.48;
  const pulse = 0.85 + 0.15 * Math.sin(time * 5);

  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 1.15);
  glow.addColorStop(0, `rgba(255, 224, 130, ${0.72 * pulse})`);
  glow.addColorStop(1, 'rgba(255, 213, 79, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(12, 26, 42, 0.92)';
  ctx.strokeStyle = '#ffd54f';
  ctx.lineWidth = 2;
  roundRectPath(ctx, -s * 0.68, -s * 0.68, s * 1.36, s * 1.36, 7);
  ctx.fill();
  ctx.stroke();

  if (grid && grid.length === 16) {
    const pad = s * 0.48;
    const cell = (pad * 2) / 4;
    for (let i = 0; i < 16; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      ctx.fillStyle = grid[i] ? '#ffd54f' : 'rgba(56, 232, 255, 0.14)';
      ctx.fillRect(-pad + col * cell + 1, -pad + row * cell + 1, cell - 2, cell - 2);
    }
  } else {
    ctx.fillStyle = '#ffd54f';
    ctx.font = `900 ${Math.max(10, Math.round(s * 0.56))}px Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★×2', 0, 1);
  }
  ctx.restore();
}

export function drawSingleBoxGeometry(ctx, shape, size, colorObj, patternCanvas, ribbonColor, isGold, patScale = 0.34) {
  // Larger patTile so motifs read clearly as 2–3 recognizable characters per face
  const patTile = Math.max(22, size * patScale);
  let lidCenterY = -size * 0.28;

  if (shape === 'cube') {
    const dx = size * 0.48;
    const dy = size * 0.245;
    const slope = dy / dx;
    const bodyH = size * 0.50;
    const lidScale = 1.085;
    const ldx = dx * lidScale;
    const ldy = dy * lidScale;
    const lidH = size * 0.165;
    const lidTopY = -size * 0.40;
    const bodyTopY = lidTopY + lidH * 0.88;
    lidCenterY = lidTopY + ldy * 0.92;

    // Lower body: left face
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-dx, bodyTopY + dy);
    ctx.lineTo(0, bodyTopY + dy * 2);
    ctx.lineTo(0, bodyTopY + dy * 2 + bodyH);
    ctx.lineTo(-dx, bodyTopY + dy + bodyH);
    ctx.closePath();
    const leftGrad = ctx.createLinearGradient(-dx, bodyTopY + dy, 0, bodyTopY + dy * 2 + bodyH);
    leftGrad.addColorStop(0, colorObj.light);
    leftGrad.addColorStop(0.28, colorObj.hex);
    leftGrad.addColorStop(1, colorObj.dark);
    ctx.fillStyle = leftGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-dx, bodyTopY + dy);
    ctx.transform(1, slope, 0, 1, 0, 0);
    tilePatternInLocalSpace(ctx, patternCanvas, dx, bodyH, patTile, patTile * 0.18, patTile * 0.1, 0.95);
    ctx.restore();
    const leftSheen = ctx.createLinearGradient(-dx, bodyTopY + dy, 0, bodyTopY + dy + bodyH);
    leftSheen.addColorStop(0, 'rgba(255,255,255,0.12)');
    leftSheen.addColorStop(0.55, 'rgba(255,255,255,0.0)');
    leftSheen.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = leftSheen;
    ctx.fillRect(-dx, bodyTopY, dx, bodyH + dy * 2);
    const lipShadowL = ctx.createLinearGradient(0, bodyTopY + dy, 0, bodyTopY + dy + size * 0.12);
    lipShadowL.addColorStop(0, 'rgba(0,0,0,0.42)');
    lipShadowL.addColorStop(0.65, 'rgba(0,0,0,0.12)');
    lipShadowL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lipShadowL;
    ctx.beginPath();
    ctx.moveTo(-dx, bodyTopY + dy);
    ctx.lineTo(0, bodyTopY + dy * 2);
    ctx.lineTo(0, bodyTopY + dy * 2 + size * 0.11);
    ctx.lineTo(-dx, bodyTopY + dy + size * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Lower body: right face
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, bodyTopY + dy * 2);
    ctx.lineTo(dx, bodyTopY + dy);
    ctx.lineTo(dx, bodyTopY + dy + bodyH);
    ctx.lineTo(0, bodyTopY + dy * 2 + bodyH);
    ctx.closePath();
    const rightGrad = ctx.createLinearGradient(0, bodyTopY + dy * 2, dx, bodyTopY + dy + bodyH);
    rightGrad.addColorStop(0, colorObj.hex);
    rightGrad.addColorStop(0.45, colorObj.dark);
    rightGrad.addColorStop(1, shadeHex(colorObj.dark, -0.14));
    ctx.fillStyle = rightGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(0, bodyTopY + dy * 2);
    ctx.transform(1, -slope, 0, 1, 0, 0);
    tilePatternInLocalSpace(ctx, patternCanvas, dx, bodyH, patTile, patTile * 0.14, patTile * 0.1, 0.9);
    ctx.restore();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(0, bodyTopY, dx, bodyH + dy * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, bodyTopY + dy * 2);
    ctx.lineTo(dx, bodyTopY + dy);
    ctx.lineTo(dx, bodyTopY + dy + size * 0.095);
    ctx.lineTo(0, bodyTopY + dy * 2 + size * 0.095);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Body ribbon bands
    const rw = size * 0.12;
    if (ribbonColor) {
      ctx.fillStyle = shadeHex(ribbonColor, 0.08);
      ctx.beginPath();
      ctx.moveTo(-dx * 0.5 - rw * 0.5, bodyTopY + dy * 1.5 - rw * 0.5 * slope);
      ctx.lineTo(-dx * 0.5 + rw * 0.5, bodyTopY + dy * 1.5 + rw * 0.5 * slope);
      ctx.lineTo(-dx * 0.5 + rw * 0.5, bodyTopY + dy * 1.5 + bodyH + rw * 0.5 * slope);
      ctx.lineTo(-dx * 0.5 - rw * 0.5, bodyTopY + dy * 1.5 + bodyH - rw * 0.5 * slope);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = shadeHex(ribbonColor, -0.22);
      ctx.beginPath();
      ctx.moveTo(dx * 0.5 - rw * 0.5, bodyTopY + dy * 1.5 + rw * 0.5 * slope);
      ctx.lineTo(dx * 0.5 + rw * 0.5, bodyTopY + dy * 1.5 - rw * 0.5 * slope);
      ctx.lineTo(dx * 0.5 + rw * 0.5, bodyTopY + dy * 1.5 + bodyH - rw * 0.5 * slope);
      ctx.lineTo(dx * 0.5 - rw * 0.5, bodyTopY + dy * 1.5 + bodyH + rw * 0.5 * slope);
      ctx.closePath();
      ctx.fill();
    }

    // Overhanging lid left rim
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-ldx, lidTopY + ldy);
    ctx.lineTo(0, lidTopY + ldy * 2);
    ctx.lineTo(0, lidTopY + ldy * 2 + lidH);
    ctx.lineTo(-ldx, lidTopY + ldy + lidH);
    ctx.closePath();
    const lidLGrad = ctx.createLinearGradient(-ldx, lidTopY + ldy, 0, lidTopY + ldy * 2 + lidH);
    lidLGrad.addColorStop(0, colorObj.light);
    lidLGrad.addColorStop(0.5, colorObj.hex);
    lidLGrad.addColorStop(1, colorObj.dark);
    ctx.fillStyle = lidLGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-ldx, lidTopY + ldy);
    ctx.transform(1, slope, 0, 1, 0, 0);
    tilePatternInLocalSpace(ctx, patternCanvas, ldx, lidH, patTile, patTile * 0.12, 0, 0.9);
    ctx.restore();
    ctx.restore();

    // Overhanging lid right rim
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, lidTopY + ldy * 2);
    ctx.lineTo(ldx, lidTopY + ldy);
    ctx.lineTo(ldx, lidTopY + ldy + lidH);
    ctx.lineTo(0, lidTopY + ldy * 2 + lidH);
    ctx.closePath();
    ctx.fillStyle = colorObj.dark;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(0, lidTopY + ldy * 2);
    ctx.transform(1, -slope, 0, 1, 0, 0);
    tilePatternInLocalSpace(ctx, patternCanvas, ldx, lidH, patTile, patTile * 0.12, 0, 0.84);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, lidTopY, ldx, lidH + ldy * 2);
    ctx.restore();

    // Top diamond
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, lidTopY);
    ctx.lineTo(ldx, lidTopY + ldy);
    ctx.lineTo(0, lidTopY + ldy * 2);
    ctx.lineTo(-ldx, lidTopY + ldy);
    ctx.closePath();
    const topGrad = ctx.createLinearGradient(-ldx, lidTopY, ldx, lidTopY + ldy * 2);
    topGrad.addColorStop(0, shadeHex(colorObj.light, 0.14));
    topGrad.addColorStop(0.55, colorObj.light);
    topGrad.addColorStop(1, colorObj.hex);
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(0, lidTopY);
    ctx.transform(1, slope, -1, slope, 0, 0);
    tilePatternInLocalSpace(ctx, patternCanvas, ldx, ldx, patTile * 0.96, patTile * 0.12, patTile * 0.12, 0.92);
    ctx.restore();
    const topSheen = ctx.createLinearGradient(0, lidTopY, 0, lidTopY + ldy * 2);
    topSheen.addColorStop(0, 'rgba(255,255,255,0.22)');
    topSheen.addColorStop(0.6, 'rgba(255,255,255,0.04)');
    topSheen.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = topSheen;
    ctx.fillRect(-ldx, lidTopY, ldx * 2, ldy * 2);
    ctx.restore();

    ctx.strokeStyle = isGold ? 'rgba(255, 229, 127, 0.92)' : 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = isGold ? 1.8 : 1.15;
    ctx.beginPath();
    ctx.moveTo(0, lidTopY);
    ctx.lineTo(ldx, lidTopY + ldy);
    ctx.lineTo(0, lidTopY + ldy * 2);
    ctx.lineTo(-ldx, lidTopY + ldy);
    ctx.closePath();
    ctx.stroke();

    if (ribbonColor) {
      ctx.fillStyle = shadeHex(ribbonColor, 0.16);
      ctx.beginPath();
      ctx.moveTo(-ldx * 0.5 - rw * 0.45, lidTopY + ldy * 0.5 + rw * 0.45 * slope);
      ctx.lineTo(-ldx * 0.5 + rw * 0.45, lidTopY + ldy * 0.5 - rw * 0.45 * slope);
      ctx.lineTo(ldx * 0.5 + rw * 0.45, lidTopY + ldy * 1.5 - rw * 0.45 * slope);
      ctx.lineTo(ldx * 0.5 - rw * 0.45, lidTopY + ldy * 1.5 + rw * 0.45 * slope);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(ldx * 0.5 - rw * 0.45, lidTopY + ldy * 0.5 - rw * 0.45 * slope);
      ctx.lineTo(ldx * 0.5 + rw * 0.45, lidTopY + ldy * 0.5 + rw * 0.45 * slope);
      ctx.lineTo(-ldx * 0.5 + rw * 0.45, lidTopY + ldy * 1.5 + rw * 0.45 * slope);
      ctx.lineTo(-ldx * 0.5 - rw * 0.45, lidTopY + ldy * 1.5 - rw * 0.45 * slope);
      ctx.closePath();
      ctx.fill();
    }
  } else if (shape === 'cylinder') {
    const rx = size * 0.45;
    const ry = size * 0.19;
    const bodyH = size * 0.52;
    const lrx = rx * 1.08;
    const lry = ry * 1.08;
    const lidH = size * 0.16;
    const lidTopY = -size * 0.28;
    const bodyTopY = lidTopY + lidH * 0.85;
    lidCenterY = lidTopY;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-rx, bodyTopY);
    ctx.lineTo(-rx, bodyTopY + bodyH);
    ctx.ellipse(0, bodyTopY + bodyH, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(rx, bodyTopY);
    ctx.ellipse(0, bodyTopY, rx, ry, 0, 0, Math.PI, false);
    ctx.closePath();

    const bodyGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    bodyGrad.addColorStop(0, colorObj.dark);
    bodyGrad.addColorStop(0.28, colorObj.light);
    bodyGrad.addColorStop(0.62, colorObj.hex);
    bodyGrad.addColorStop(1, colorObj.dark);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-rx, bodyTopY);
    tilePatternInLocalSpace(ctx, patternCanvas, rx * 2, bodyH + ry, patTile, patTile * 0.16, 0, 0.94);
    ctx.restore();
    const shade = ctx.createLinearGradient(-rx, 0, rx, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0.3)');
    shade.addColorStop(0.28, 'rgba(255,255,255,0.16)');
    shade.addColorStop(0.7, 'rgba(0,0,0,0.06)');
    shade.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = shade;
    ctx.fillRect(-rx, bodyTopY, rx * 2, bodyH + ry * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.fillRect(-rx, bodyTopY, rx * 2, size * 0.085);
    ctx.restore();

    if (ribbonColor) {
      ctx.fillStyle = ribbonColor;
      ctx.fillRect(-size * 0.075, bodyTopY + ry * 0.2, size * 0.15, bodyH + ry * 0.72);
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-lrx, lidTopY);
    ctx.lineTo(-lrx, lidTopY + lidH);
    ctx.ellipse(0, lidTopY + lidH, lrx, lry, 0, Math.PI, 0, true);
    ctx.lineTo(lrx, lidTopY);
    ctx.ellipse(0, lidTopY, lrx, lry, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-lrx, lidTopY);
    tilePatternInLocalSpace(ctx, patternCanvas, lrx * 2, lidH + lry, patTile, 0, 0, 0.88);
    ctx.restore();
    ctx.fillStyle = shade;
    ctx.fillRect(-lrx, lidTopY, lrx * 2, lidH + lry * 2);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, lidTopY, lrx, lry, 0, 0, Math.PI * 2);
    ctx.fillStyle = colorObj.light;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-lrx, lidTopY - lry);
    ctx.scale(1, lry / lrx);
    tilePatternInLocalSpace(ctx, patternCanvas, lrx * 2, lrx * 2, patTile, patTile * 0.2, patTile * 0.2, 0.9);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-lrx, lidTopY - lry, lrx * 2, lry * 2);
    ctx.restore();

    ctx.strokeStyle = isGold ? 'rgba(255, 229, 127, 0.9)' : 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = isGold ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.ellipse(0, lidTopY, lrx, lry, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (ribbonColor) {
      ctx.fillStyle = shadeHex(ribbonColor, 0.14);
      ctx.fillRect(-size * 0.08, lidTopY, size * 0.16, lidH + lry * 0.92);
      ctx.fillRect(-lrx * 0.94, lidTopY - size * 0.038, lrx * 1.88, size * 0.076);
    }
  } else if (shape === 'hex') {
    const rx = size * 0.49;
    const ry = size * 0.205;
    const bodyH = size * 0.50;
    const lrx = rx * 1.08;
    const lry = ry * 1.08;
    const lidH = size * 0.16;
    const lidTopY = -size * 0.28;
    const bodyTopY = lidTopY + lidH * 0.86;
    lidCenterY = lidTopY;

    const makeHexPts = (rX, rY, yBase) => {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        pts.push({ x: Math.cos(a) * rX, y: yBase + Math.sin(a) * rY });
      }
      return pts;
    };

    const bodyPts = makeHexPts(rx, ry, bodyTopY);
    const lidPts = makeHexPts(lrx, lry, lidTopY);
    const facets = [
      { a: 0, b: 1, shade: 'rgba(0,0,0,0.3)', fill: colorObj.dark },
      { a: 1, b: 2, shade: 'rgba(255,255,255,0.06)', fill: colorObj.hex },
      { a: 2, b: 3, shade: 'rgba(0,0,0,0.14)', fill: colorObj.hex },
    ];

    facets.forEach((f) => {
      const p1 = bodyPts[f.a];
      const p2 = bodyPts[f.b];
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p2.x, p2.y + bodyH);
      ctx.lineTo(p1.x, p1.y + bodyH);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.clip();
      ctx.save();
      ctx.translate(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y));
      tilePatternInLocalSpace(ctx, patternCanvas, Math.abs(p2.x - p1.x) + 12, bodyH + ry, patTile, 0, 0, 0.92);
      ctx.restore();
      ctx.fillStyle = f.shade;
      ctx.fillRect(-rx, bodyTopY - ry, rx * 2, bodyH + ry * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(-rx, Math.min(p1.y, p2.y), rx * 2, size * 0.085);
      ctx.restore();
    });

    if (ribbonColor) {
      ctx.fillStyle = ribbonColor;
      ctx.fillRect(-size * 0.075, bodyTopY + ry * 0.45, size * 0.15, bodyH + ry * 0.5);
    }

    facets.forEach((f) => {
      const p1 = lidPts[f.a];
      const p2 = lidPts[f.b];
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p2.x, p2.y + lidH);
      ctx.lineTo(p1.x, p1.y + lidH);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = f.shade;
      ctx.fillRect(-lrx, lidTopY - lry, lrx * 2, lidH + lry * 2);
      ctx.restore();
    });

    ctx.save();
    ctx.beginPath();
    lidPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.fillStyle = colorObj.light;
    ctx.fill();
    ctx.clip();
    ctx.save();
    ctx.translate(-lrx, lidTopY - lry);
    ctx.scale(1, lry / lrx);
    tilePatternInLocalSpace(ctx, patternCanvas, lrx * 2, lrx * 2, patTile, patTile * 0.15, patTile * 0.15, 0.9);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-lrx, lidTopY - lry, lrx * 2, lry * 2);
    ctx.restore();

    ctx.strokeStyle = isGold ? 'rgba(255, 229, 127, 0.9)' : 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = isGold ? 1.8 : 1.2;
    ctx.beginPath();
    lidPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.stroke();

    if (ribbonColor) {
      ctx.fillStyle = shadeHex(ribbonColor, 0.14);
      ctx.fillRect(-size * 0.08, lidTopY + lry * 0.35, size * 0.16, lidH + lry * 0.55);
    }
  }

  return lidCenterY;
}

function drawLaserScanLine(ctx, scanY, halfW) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const scanGlow = ctx.createLinearGradient(0, scanY - 12, 0, scanY + 12);
  scanGlow.addColorStop(0, 'rgba(56, 232, 255, 0)');
  scanGlow.addColorStop(0.5, 'rgba(103, 232, 249, 0.95)');
  scanGlow.addColorStop(1, 'rgba(56, 232, 255, 0)');
  ctx.fillStyle = scanGlow;
  ctx.fillRect(-halfW, scanY - 12, halfW * 2, 24);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-halfW * 0.95, scanY);
  ctx.lineTo(halfW * 0.95, scanY);
  ctx.stroke();
  ctx.restore();
}

export function drawBow25D(ctx, bowShape, size, lidCenterY, topAnchorScale, bowAnim) {
  if (!bowShape) return;
  const bowImg = getBowImage(bowShape);
  if (!imgReady(bowImg)) return;
  const bowS = size * 0.52 * topAnchorScale * (1 + bowAnim * 0.22);
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.drawImage(bowImg, -bowS * 0.5, lidCenterY - bowS * 0.58, bowS, bowS);
  ctx.restore();
}

export function drawTopper25D(ctx, topper, size, lidCenterY, topAnchorScale, topperDrop) {
  if (!topper) return;
  const topImg = getTopperImage(topper);
  if (!imgReady(topImg)) return;
  const topS = size * 0.42 * topAnchorScale;
  const dropY = -topperDrop * size * 1.35;
  const landBounce = topperDrop < 0.15 ? Math.sin((1 - topperDrop / 0.15) * Math.PI) * 4 : 0;
  const topY = lidCenterY - size * 0.68 * topAnchorScale + dropY - landBounce;

  if (topperDrop > 0.04) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamG = ctx.createLinearGradient(0, topY - size * 1.0, 0, topY + topS * 0.5);
    beamG.addColorStop(0, 'rgba(56, 232, 255, 0.65)');
    beamG.addColorStop(1, 'rgba(255, 213, 79, 0.25)');
    ctx.fillStyle = beamG;
    ctx.beginPath();
    ctx.moveTo(-size * 0.12, topY - size * 1.0);
    ctx.lineTo(size * 0.12, topY - size * 1.0);
    ctx.lineTo(size * 0.30, topY + topS * 0.45);
    ctx.lineTo(-size * 0.30, topY + topS * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(56, 232, 255, 0.55)';
  ctx.shadowBlur = 10;
  ctx.drawImage(topImg, -topS * 0.5, topY, topS, topS);
  ctx.restore();
}

export function drawGiftBox25D(ctx, opts) {
  const {
    cx,
    cy,
    size,
    shape,
    tier2Shape = null,
    tier2ScanProg = 1,
    colorObj,
    patternCanvas,
    bowShape = null,
    topper = null,
    pixelStamp = null,
    pixelBadge = false,
    bowAnim = 0,
    topperDrop = 0,
    scanProg = 1,
    squashAnim = 0,
    isDefective = false,
    isGold = false,
    patScale = 0.34,
    time = 0,
  } = opts;

  ctx.save();
  ctx.translate(cx, cy);

  if (squashAnim > 0.01) {
    const wave = Math.sin(squashAnim * Math.PI);
    ctx.scale(1 + wave * 0.12, 1 - wave * 0.1);
  }

  // Soft contact shadow on surface
  ctx.fillStyle = 'rgba(2, 8, 16, 0.48)';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.56, size * 0.72, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden aura if gold gift
  if (isGold && shape) {
    const aura = ctx.createRadialGradient(
      0,
      tier2Shape ? -size * 0.16 : 0,
      size * 0.2,
      0,
      tier2Shape ? -size * 0.16 : 0,
      size * (tier2Shape ? 1.32 : 1.15)
    );
    aura.addColorStop(0, 'rgba(255, 213, 79, 0.44)');
    aura.addColorStop(0.6, 'rgba(255, 180, 40, 0.16)');
    aura.addColorStop(1, 'rgba(255, 213, 79, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, tier2Shape ? -size * 0.16 : 0, size * (tier2Shape ? 1.32 : 1.15), 0, Math.PI * 2);
    ctx.fill();
  }

  // Raw holographic blueprint tray before Step 1 (ФОРМА)
  if (!shape) {
    const hw = size * 0.56;
    const hh = size * 0.22;
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.85)';
    ctx.fillStyle = 'rgba(14, 65, 92, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -hh + size * 0.28);
    ctx.lineTo(hw, size * 0.28);
    ctx.lineTo(0, hh + size * 0.28);
    ctx.lineTo(-hw, size * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = `rgba(103, 232, 249, ${0.45 + 0.25 * Math.sin(time * 5)})`;
    ctx.strokeRect(-size * 0.36, -size * 0.32, size * 0.72, size * 0.62);
    ctx.restore();

    ctx.restore();
    return;
  }

  const ribbonColor = bowShape ? '#ffd54f' : null;

  // Tier 1: Laser-scan 3D printer vertical clip (bottom-to-top materialization!)
  const isScanning = scanProg < 0.99;
  const bottomClipY = size * 0.68;
  const topClipY = -size * 0.75;
  const scanY = bottomClipY + (topClipY - bottomClipY) * Math.max(0, Math.min(1, scanProg));

  ctx.save();
  if (isScanning) {
    ctx.beginPath();
    ctx.rect(-size * 1.1, scanY, size * 2.2, bottomClipY - scanY + 10);
    ctx.clip();
  }
  let lidCenterY = drawSingleBoxGeometry(ctx, shape, size, colorObj, patternCanvas, ribbonColor, isGold, patScale);
  ctx.restore();

  if (isScanning) {
    drawLaserScanLine(ctx, scanY, size * 0.65);
  }

  // Tier 2: Distinctly narrower stepped cake silhouette (0.58 scale) with crisp dark contact shadow + golden collar trim!
  let topAnchorScale = 1;
  if (tier2Shape) {
    const t2Size = size * 0.58;
    const t2OriginY = lidCenterY - t2Size * 0.52;

    // 1. Crisp dark contact shadow directly beneath Tier 2 on Tier 1's overhanging lid
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 14, 0.56)';
    ctx.beginPath();
    ctx.ellipse(0, lidCenterY + size * 0.025, t2Size * 0.62, t2Size * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle bright golden/cream collar trim ring along Tier 2's bottom edge
    ctx.strokeStyle = 'rgba(255, 240, 179, 0.88)';
    ctx.lineWidth = Math.max(2, size * 0.026);
    ctx.beginPath();
    ctx.ellipse(0, lidCenterY + size * 0.008, t2Size * 0.54, t2Size * 0.17, 0, 0.06, Math.PI - 0.06);
    ctx.stroke();
    ctx.restore();

    const isScanningT2 = tier2ScanProg < 0.99;
    const t2BotY = t2Size * 0.68;
    const t2TopY = -t2Size * 0.75;
    const t2ScanY = t2BotY + (t2TopY - t2BotY) * Math.max(0, Math.min(1, tier2ScanProg));

    let t2LidY = -t2Size * 0.28;
    ctx.save();
    ctx.translate(0, t2OriginY);
    ctx.save();
    if (isScanningT2) {
      ctx.beginPath();
      ctx.rect(-t2Size * 1.1, t2ScanY, t2Size * 2.2, t2BotY - t2ScanY + 10);
      ctx.clip();
    }
    t2LidY = drawSingleBoxGeometry(ctx, tier2Shape, t2Size, colorObj, patternCanvas, ribbonColor, isGold, patScale);
    ctx.restore();

    if (isScanningT2) {
      drawLaserScanLine(ctx, t2ScanY, t2Size * 0.68);
    }
    ctx.restore();

    lidCenterY = t2OriginY + t2LidY;
    topAnchorScale = 0.78;
  }

  // Real 3D Bow & Topper PNGs
  drawBow25D(ctx, bowShape, size, lidCenterY, topAnchorScale, bowAnim);
  drawTopper25D(ctx, topper, size, lidCenterY, topAnchorScale, topperDrop);

  // Stamped Pixel-Art Emblem or Golden Pixel-Art Order Hologram Badge
  if (pixelStamp && pixelStamp.grid) {
    drawPixelStampSeal(ctx, 0, lidCenterY - size * 0.52, size * 0.78, pixelStamp.grid, time);
  } else if (pixelBadge) {
    drawPixelStampSeal(ctx, 0, lidCenterY - size * 0.56, size * 0.80, null, time);
  }

  // Pulsing red "≠ БРАК" badge over defective gift
  if (isDefective) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 10);
    const bw = size * 0.96;
    const bh = 24;
    const by = lidCenterY - size * 0.88;
    ctx.save();
    ctx.fillStyle = `rgba(185, 28, 28, ${0.88 * pulse})`;
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -bw * 0.5, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('≠ БРАК', 0, by + bh * 0.52);
    ctx.restore();
  }

  ctx.restore();
}
