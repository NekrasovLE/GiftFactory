// Copyright NekrasovLE. All Rights Reserved.
// Layered 2.5D Canvas renderer: 2K studio backdrop, atmospheric life, Foton, Virus portal,
// aligned energy capsule with 2D gift boxes, combat VFX, and victory celebration overlay.

import { appState, dom, hexToRgba, layout, particles, viewport } from './config.js';
import { assets } from './assets.js';
import { getLiquidSurfaceY, ix, iy } from './physics.js';

// Offscreen 2.5D gift sprite cache: avoids recomputing ~9 gradients, 3 clips,
// ~14 pattern draws, and 2 shadowBlur passes per box on every animation frame.
const giftSpriteCache = new Map();
const MAX_GIFT_SPRITE_CACHE = 96;

export function clearGiftSpriteCache() {
  giftSpriteCache.clear();
}

export function roundRect(context, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  context.beginPath();
  context.moveTo(x + rr, y);
  context.arcTo(x + w, y, x + w, y + h, rr);
  context.arcTo(x + w, y + h, x, y + h, rr);
  context.arcTo(x, y + h, x, y, rr);
  context.arcTo(x, y, x + w, y, rr);
  context.closePath();
}

// =========================================================================
// DRAWING: 2K STUDIO BACKDROP + SUBTLE ATMOSPHERIC LIFE
// =========================================================================
export function drawStudioBackdrop() {
  const { ctx } = dom;
  const { bgImage } = assets;
  const { bgRect, W, H } = viewport;

  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    ctx.drawImage(bgImage, bgRect.ox, bgRect.oy, bgRect.sw, bgRect.sh);
  } else {
    ctx.fillStyle = '#0b1422';
    ctx.fillRect(0, 0, W, H);
  }
}

export function drawWindowSnow(win, t, seedOffset) {
  const { ctx } = dom;
  const { snowFlakes } = particles;
  const { x, y, w, h } = win;
  const archH = Math.min(w * 0.5, h * 0.22);

  ctx.save();
  // Clip to arched window pane
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + archH);
  ctx.ellipse(x + w * 0.5, y + archH, w * 0.5, archH, 0, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.clip();

  for (let i = 0; i < snowFlakes.length; i++) {
    const f = snowFlakes[i];
    const fx = x + (((f.x + seedOffset * 0.31 + Math.sin(t * 0.85 + f.sway) * 0.022) % 1 + 1) % 1) * w;
    const fy = y + ((f.y + seedOffset * 0.17) % 1) * h;
    ctx.fillStyle = `rgba(235, 248, 255, ${(f.alpha * 0.78).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawAtmosphericLife(t) {
  const { ctx } = dom;
  const { bokehLights } = particles;

  // 1. Gently falling snow inside the left & right arched windows
  drawWindowSnow(layout.leftWin, t, 0);
  drawWindowSnow(layout.rightWin, t, 1.9);

  // 2. Subtle twinkling golden bokeh on the garlands & right Christmas tree
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < bokehLights.length; i++) {
    const b = bokehLights[i];
    const bx = ix(b.u);
    const by = iy(b.v);
    const tw = 0.5 + 0.5 * Math.sin(t * b.speed + b.phase);
    const glowR = viewport.bgRect.sh * b.rNorm * (1.3 + tw * 0.9);
    const alpha = 0.14 + tw * 0.24;

    const grad = ctx.createRadialGradient(bx, by, 1, bx, by, glowR);
    grad.addColorStop(0, hexToRgba('#fff9e0', alpha * 1.15));
    grad.addColorStop(0.4, hexToRgba(b.color, alpha * 0.65));
    grad.addColorStop(1, hexToRgba(b.color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, glowR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// =========================================================================
// DRAWING: LIVE 2D FOTON (LEFT)
// =========================================================================
export function drawFoton(t) {
  const { ctx } = dom;
  const { fotonSprites } = assets;
  const f = layout.foton;
  const bob = Math.sin(t * 2.3) * (f.height * 0.032);
  const flyBoost = appState.foton.pose === 'fly' ? -f.height * 0.065 + Math.sin(t * 5.0) * 7 : 0;
  const tilt = Math.sin(t * 1.45) * 0.028 + (appState.foton.pose === 'fly' ? -0.045 : 0);
  const cy = f.cy + bob + flyBoost;

  ctx.save();

  // Soft blue holographic aura glow behind Foton (screen blend over 2K workshop)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const auraPulse = 0.82 + 0.18 * Math.sin(t * 2.9);
  const haloR = f.height * 0.56;
  const haloGrad = ctx.createRadialGradient(f.cx, cy, f.height * 0.06, f.cx, cy, haloR);
  haloGrad.addColorStop(0, `rgba(90, 232, 255, ${(0.32 * auraPulse).toFixed(3)})`);
  haloGrad.addColorStop(0.5, `rgba(37, 130, 245, ${(0.14 * auraPulse).toFixed(3)})`);
  haloGrad.addColorStop(1, 'rgba(37, 130, 245, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(f.cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle hover thruster shimmer beneath Foton
  const jetY = cy + f.height * 0.42;
  const jetFlicker = 0.82 + 0.18 * Math.sin(t * 16);
  const jetGrad = ctx.createRadialGradient(f.cx, jetY, 2, f.cx, jetY + 12, f.height * 0.2 * jetFlicker);
  jetGrad.addColorStop(0, 'rgba(185, 250, 255, 0.72)');
  jetGrad.addColorStop(0.45, 'rgba(56, 232, 255, 0.30)');
  jetGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
  ctx.fillStyle = jetGrad;
  ctx.beginPath();
  ctx.ellipse(f.cx, jetY + 8, f.height * 0.15 * jetFlicker, f.height * 0.19 * jetFlicker, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Draw Foton sprite with smooth pose crossfade & holographic blue rim shadow
  const activeImg = fotonSprites[appState.foton.pose] || fotonSprites.idle;
  const prevImg = fotonSprites[appState.foton.prevPose];

  ctx.translate(f.cx, cy);
  ctx.rotate(tilt);

  if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
    const aspect = activeImg.naturalWidth / activeImg.naturalHeight;
    const drawH = f.height;
    const drawW = drawH * aspect;

    // Cheap radial cyan rim aura behind Foton (replaces heavy shadowBlur pass)
    const auraR = drawH * 0.54;
    const aura = ctx.createRadialGradient(0, 0, auraR * 0.14, 0, 0, auraR);
    aura.addColorStop(0, 'rgba(56, 232, 255, 0.34)');
    aura.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    if (appState.foton.blend < 1 && prevImg && prevImg.complete && prevImg.naturalWidth > 0) {
      const prevAspect = prevImg.naturalWidth / prevImg.naturalHeight;
      const prevW = drawH * prevAspect;
      ctx.globalAlpha = 1 - appState.foton.blend;
      ctx.drawImage(prevImg, -prevW * 0.5, -drawH * 0.5, prevW, drawH);
      ctx.globalAlpha = appState.foton.blend;
    }
    ctx.drawImage(activeImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

// =========================================================================
// DRAWING: TRACTOR BEAM, COMBAT OVERLAYS & EMERALD PORTAL VIRUS (RIGHT)
// =========================================================================
export function drawTractorBeam(t) {
  const beam = appState.virusAnim.tractorBeam;
  if (beam.timer <= 0) return;

  const { ctx } = dom;
  const frac = Math.min(1, beam.timer / beam.duration);
  const alpha = Math.sin(Math.min(1, frac * 1.4) * Math.PI * 0.5) * Math.min(1, beam.timer * 2.5);
  const v = layout.virus;
  const cap = layout.capsule;

  const sx = v.cx - v.height * 0.16;
  const sy = v.cy - v.height * 0.04;
  const tx = cap.cx;
  const ty = cap.glassTop + cap.glassHeight * 0.48;
  const isMega = Number(appState.virusHook.bossPhase) === 2;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Wide translucent emerald (or crimson-magenta for Mega-Virus Phase 2) tractor cone
  const coneGrad = ctx.createLinearGradient(sx, sy, tx, ty);
  if (isMega) {
    coneGrad.addColorStop(0, `rgba(251, 207, 232, ${(0.76 * alpha).toFixed(3)})`);
    coneGrad.addColorStop(0.5, `rgba(244, 63, 94, ${(0.48 * alpha).toFixed(3)})`);
    coneGrad.addColorStop(1, `rgba(168, 85, 247, ${(0.16 * alpha).toFixed(3)})`);
  } else {
    coneGrad.addColorStop(0, `rgba(167, 243, 208, ${(0.72 * alpha).toFixed(3)})`);
    coneGrad.addColorStop(0.5, `rgba(52, 211, 153, ${(0.44 * alpha).toFixed(3)})`);
    coneGrad.addColorStop(1, `rgba(16, 185, 129, ${(0.12 * alpha).toFixed(3)})`);
  }

  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 10);
  ctx.lineTo(tx, ty - cap.glassHeight * 0.24);
  ctx.lineTo(tx, ty + cap.glassHeight * 0.24);
  ctx.lineTo(sx, sy + 10);
  ctx.closePath();
  ctx.fill();

  // Animated pulsing energy rings moving from capsule into Virus portal (double-stroke glow)
  for (let i = 0; i < 5; i++) {
    const p = ((t * 1.8 + i * 0.2) % 1);
    const rx = tx + (sx - tx) * p;
    const ry = ty + (sy - ty) * p;
    const ringR = (1 - p) * (cap.glassWidth * 0.34) + 10;
    ctx.beginPath();
    ctx.ellipse(rx, ry, ringR * 0.35, ringR, -0.15, 0, Math.PI * 2);
    ctx.strokeStyle = isMega
      ? `rgba(217, 70, 239, ${(0.32 * alpha).toFixed(3)})`
      : `rgba(52, 211, 153, ${(0.30 * alpha).toFixed(3)})`;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = isMega
      ? `rgba(249, 168, 212, ${(0.82 * alpha).toFixed(3)})`
      : `rgba(167, 243, 208, ${(0.78 * alpha).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Core beam line
  ctx.strokeStyle = isMega
    ? `rgba(255, 241, 242, ${(0.88 * alpha).toFixed(3)})`
    : `rgba(236, 253, 245, ${(0.85 * alpha).toFixed(3)})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.restore();
}

export function drawCombatOverlays(t) {
  const { ctx } = dom;
  const { stolenBoxes, lightningBolts, hitSparks, floatingTexts } = particles;

  // 1. Stolen gift boxes physically pulled along the tractor beam
  if (stolenBoxes.length > 0) {
    for (let i = 0; i < stolenBoxes.length; i++) {
      const sb = stolenBoxes[i];
      if (sb.delay > 0) continue;
      drawGiftBox(sb, t);
    }
  }

  // 2. Bright cyan antivirus lightning bolts
  if (lightningBolts.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < lightningBolts.length; i++) {
      const bolt = lightningBolts[i];
      const alpha = Math.max(0, bolt.life / bolt.maxLife);

      // Outer cyan electric glow (wide soft stroke instead of shadowBlur)
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      bolt.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.34)';
      ctx.lineWidth = 18 * alpha + 4;
      ctx.stroke();
      ctx.strokeStyle = '#38e8ff';
      ctx.lineWidth = 8.5 * alpha + 2;
      ctx.stroke();

      // Crisp white-cyan lightning core
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * alpha + 1;
      ctx.stroke();

      // Secondary fork branch
      ctx.strokeStyle = '#7ef3ff';
      ctx.lineWidth = 2.4 * alpha + 0.6;
      ctx.beginPath();
      bolt.branch.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Cyan impact sparks on Virus hit (concentric soft circles instead of costly shadowBlur)
  if (hitSparks.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < hitSparks.length; i++) {
      const sp = hitSparks[i];
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.globalAlpha = alpha * 0.35;
      ctx.fillStyle = '#38e8ff';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Floating damage & defeat texts (-1 HP!)
  if (floatingTexts.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < floatingTexts.length; i++) {
      const ft = floatingTexts[i];
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale, ft.scale);
      ctx.globalAlpha = alpha;
      ctx.font = '900 26px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4, 14, 28, 0.85)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}

const megaVirusSpriteCache = new Map();
function getMegaVirusSprite(pose, img) {
  if (megaVirusSpriteCache.has(pose)) return megaVirusSpriteCache.get(pose);
  const maxH = 380;
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const c = document.createElement('canvas');
  c.height = maxH;
  c.width = Math.max(1, Math.round(maxH * aspect));
  const octx = c.getContext('2d');
  if (octx) {
    octx.filter = 'hue-rotate(155deg) saturate(1.85) contrast(1.15)';
    octx.drawImage(img, 0, 0, c.width, c.height);
    octx.filter = 'none';
  }
  megaVirusSpriteCache.set(pose, c);
  return c;
}

export function drawVirusWithPortal(t) {
  const { ctx } = dom;
  const { virusSprites } = assets;
  const { virusSparks } = particles;
  const va = appState.virusAnim;
  const p = va.progress;
  if (p <= 0.004 && virusSparks.length === 0) return;

  const v = layout.virus;
  const isMega = Number(appState.virusHook.bossPhase) === 2;
  const bossScale = isMega ? 1.28 : 1;
  const teamReq = Math.max(1, Number(appState.virusHook.requiredContributors) || 1);
  const teamContrib = Math.max(0, Number(appState.virusHook.contributorsCount) || 0);
  const teamLocked = appState.virusHook.active && appState.virusHook.hp <= 1 && !appState.virusHook.teamReady && teamContrib < teamReq;
  const ease = 1 - Math.pow(1 - p, 3); // smooth cubic ease-out
  const portalScale = Math.min(1, p * 1.45);
  const portalRx = v.height * (isMega ? 0.50 : 0.42) * portalScale;
  const portalRy = v.height * (isMega ? 0.65 : 0.56) * portalScale;
  const pulse = 0.9 + 0.1 * Math.sin(t * (isMega ? 6.0 : 4.2));
  const isShocked = va.shockTimer > 0;

  ctx.save();

  // 1. Dramatic Swirling Glowing Emerald-Green Portal (or Crimson-Magenta Mega Portal in Phase 2)
  if (portalScale > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Wide outer aura glow
    const outerGlow = ctx.createRadialGradient(v.cx, v.cy, portalRx * 0.1, v.cx, v.cy, portalRy * 1.5 * pulse);
    if (isMega) {
      outerGlow.addColorStop(0, `rgba(251, 207, 232, ${(0.76 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(0.32, `rgba(244, 63, 94, ${(0.62 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(0.64, `rgba(168, 85, 247, ${(0.34 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(1, 'rgba(88, 28, 135, 0)');
    } else {
      outerGlow.addColorStop(0, `rgba(209, 250, 229, ${(0.72 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(0.32, `rgba(52, 211, 153, ${(0.58 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(0.64, `rgba(16, 185, 129, ${(0.30 * portalScale).toFixed(3)})`);
      outerGlow.addColorStop(1, 'rgba(6, 95, 70, 0)');
    }
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.ellipse(v.cx, v.cy, portalRx * 1.65 * pulse, portalRy * 1.48 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep vortex core behind Virus for crisp silhouette contrast
    ctx.globalCompositeOperation = 'source-over';
    const coreGrad = ctx.createRadialGradient(v.cx, v.cy, 2, v.cx, v.cy, portalRy * 1.02);
    if (isMega) {
      coreGrad.addColorStop(0, `rgba(38, 6, 30, ${(0.88 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(0.62, `rgba(88, 28, 135, ${(0.62 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(0.88, `rgba(244, 63, 94, ${(0.28 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    } else {
      coreGrad.addColorStop(0, `rgba(3, 28, 20, ${(0.86 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(0.62, `rgba(6, 78, 59, ${(0.62 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(0.88, `rgba(16, 185, 129, ${(0.24 * portalScale).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    }
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.ellipse(v.cx, v.cy, portalRx * 0.98, portalRy * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();

    // Luminous inner rim halo (double-stroke glow instead of shadowBlur)
    ctx.globalCompositeOperation = 'screen';
    ctx.beginPath();
    ctx.ellipse(v.cx, v.cy, portalRx * 0.94, portalRy * 0.94, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isShocked
      ? `rgba(56, 232, 255, ${(0.34 * portalScale).toFixed(3)})`
      : isMega
      ? `rgba(217, 70, 239, ${(0.34 * portalScale).toFixed(3)})`
      : `rgba(52, 211, 153, ${(0.30 * portalScale).toFixed(3)})`;
    ctx.lineWidth = 10 * portalScale;
    ctx.stroke();
    ctx.strokeStyle = isShocked
      ? `rgba(126, 243, 255, ${(0.92 * portalScale).toFixed(3)})`
      : isMega
      ? `rgba(249, 168, 212, ${(0.84 * portalScale).toFixed(3)})`
      : `rgba(167, 243, 208, ${(0.75 * portalScale).toFixed(3)})`;
    ctx.lineWidth = 3.2 * portalScale;
    ctx.stroke();

    // Swirling counter-rotating portal rings (double-stroke glow instead of shadowBlur)
    for (let ring = 0; ring < 4; ring++) {
      const rFrac = 0.44 + ring * 0.19;
      const rot = t * (ring % 2 === 0 ? 2.7 : -3.5) * (isMega ? 1.35 : 1) + ring * 1.5;
      ctx.beginPath();
      for (let seg = 0; seg < 2; seg++) {
        const a0 = rot + seg * Math.PI;
        ctx.ellipse(v.cx, v.cy, portalRx * rFrac, portalRy * rFrac, 0, a0, a0 + Math.PI * 0.72);
      }
      ctx.strokeStyle = isMega ? 'rgba(217, 70, 239, 0.28)' : 'rgba(52, 211, 153, 0.28)';
      ctx.lineWidth = (9 - ring * 1.2) * portalScale;
      ctx.stroke();
      ctx.strokeStyle = isMega
        ? (ring === 0 ? '#fdf2f8' : ring === 1 ? '#f472b6' : ring === 2 ? '#d946ef' : '#f43f5e')
        : (ring === 0 ? '#ecfdf5' : ring === 1 ? '#6ee7b7' : ring === 2 ? '#34d399' : '#10b981');
      ctx.lineWidth = (3.4 - ring * 0.5) * portalScale;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1b. Glowing tractor beam (during VIRUS_STEAL)
  drawTractorBeam(t);

  // 2. Active 4-Pose Virus Sprite emerging cleanly at (0.76, 0.56)
  const activeVirusSprite = virusSprites[va.pose] || virusSprites.idle;
  if (p > 0.04 && activeVirusSprite && activeVirusSprite.complete && activeVirusSprite.naturalWidth > 0) {
    const aspect = activeVirusSprite.naturalWidth / activeVirusSprite.naturalHeight;
    const drawH = v.height * bossScale * (0.48 + 0.52 * ease);
    const drawW = drawH * aspect;

    // Smoothly emerge from right side of portal to settle cleanly at (0.76, 0.56)
    const slideX = (1 - ease) * (v.height * 0.22);
    const bobY = Math.sin(t * (isMega ? 3.8 : 3.1)) * (v.height * 0.024);
    const shockShakeX = isShocked ? (Math.random() - 0.5) * 14 : 0;
    const shockShakeY = isShocked ? (Math.random() - 0.5) * 10 : 0;
    const tilt = Math.sin(t * 2.1) * 0.032 + (isShocked ? 0.09 : 0);
    const gx = va.glitchOffsetX + va.recoilX + shockShakeX;
    const gy = va.glitchOffsetY + va.recoilY + shockShakeY;

    const drawCx = v.cx + slideX + gx;
    const drawCy = v.cy + bobY + gy;

    ctx.save();
    ctx.translate(drawCx, drawCy);
    ctx.rotate(tilt);

    const spriteToDraw = isMega ? getMegaVirusSprite(va.pose, activeVirusSprite) : activeVirusSprite;

    // Cheap radial rim aura behind Virus (replaces two heavy full-sprite shadowBlur passes)
    ctx.save();
    const auraR = drawH * 0.58;
    const aura = ctx.createRadialGradient(0, 0, auraR * 0.12, 0, 0, auraR);
    if (isShocked) {
      aura.addColorStop(0, 'rgba(56, 232, 255, 0.55)');
      aura.addColorStop(1, 'rgba(56, 232, 255, 0)');
    } else if (isMega) {
      aura.addColorStop(0, 'rgba(217, 70, 239, 0.48)');
      aura.addColorStop(1, 'rgba(244, 63, 94, 0)');
    } else {
      aura.addColorStop(0, 'rgba(52, 211, 153, 0.45)');
      aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
    }
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle glitch ghost echo during glitch bursts or shock
    if (va.glitchBurst > 0 || isShocked) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (isShocked ? 0.65 : 0.48) * ease;
      ctx.drawImage(spriteToDraw, -drawW * 0.5 + (isShocked ? -8 : gx * 1.5), -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }

    ctx.globalAlpha = Math.min(1, ease * 1.15);
    ctx.drawImage(spriteToDraw, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

    // Occasional horizontal glitch scanline slash across Virus
    if (va.glitchBurst > 0.04 || isShocked) {
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = isShocked ? 'rgba(126, 243, 255, 0.55)' : isMega ? 'rgba(249, 168, 212, 0.48)' : 'rgba(167, 243, 208, 0.42)';
      const sy = (Math.random() - 0.5) * drawH * 0.65;
      ctx.fillRect(-drawW * 0.48, sy, drawW * 0.96, 3 + Math.random() * 4);
    }

    // Rotating segmented Omega Shield Ring in Phase 2 (double-stroke glow, no shadowBlur)
    if (isMega) {
      ctx.save();
      ctx.rotate(-tilt);
      ctx.globalCompositeOperation = 'screen';
      const omegaR = drawH * 0.54;
      for (let i = 0; i < 6; i++) {
        const a0 = t * 1.9 + (i * Math.PI * 2) / 6;
        ctx.beginPath();
        ctx.arc(0, 0, omegaR, a0, a0 + 0.62);
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(217, 70, 239, 0.32)';
        ctx.stroke();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#f43f5e';
        ctx.stroke();
      }
      ctx.strokeStyle = '#f9a8d4';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 3; i++) {
        const a0 = -t * 2.4 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, omegaR * 0.88, a0, a0 + 1.05);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pulsing golden-cyan hexagonal Teamwork Lock Barrier when locked at 1 HP (no shadowBlur)
    if (teamLocked) {
      ctx.save();
      ctx.rotate(-tilt);
      const hexR = drawH * (isMega ? 0.60 : 0.56) * (0.97 + 0.04 * Math.sin(t * 7));
      ctx.fillStyle = 'rgba(255, 213, 79, 0.08)';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i - Math.PI / 2 + t * 0.35;
        const hx = Math.cos(ang) * hexR;
        const hy = Math.sin(ang) * hexR;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 213, 79, 0.36)';
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = Math.sin(t * 8) > 0 ? '#ffd54f' : '#38e8ff';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // 3. Rising & orbiting sparks (no per-spark shadowBlur)
  if (virusSparks.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < virusSparks.length; i++) {
      const sp = virusSparks[i];
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = isMega ? '#d946ef' : '#34d399';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = isMega ? (i % 2 === 0 ? '#f9a8d4' : '#f43f5e') : sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

// =========================================================================
// DRAWING: ALIGNED INNER GLASS CAPSULE, PORTAL, LIQUID, GIFTS & SPECULAR
// =========================================================================
export function drawCapsuleContents(t) {
  const { ctx } = dom;
  const { giftBoxes, portalSparks } = particles;
  const cap = layout.capsule;

  ctx.save();
  // Clip strictly to the 2K photo's inner glass cylinder (u=0.408..0.592, v=0.228..0.766)
  roundRect(ctx, cap.glassLeft, cap.glassTop, cap.glassWidth, cap.glassHeight, Math.max(6, cap.glassWidth * 0.025));
  ctx.clip();

  // 1. Top Portal Vortex: animated rotating electric-blue rings & sparkles at (0.500, 0.252)
  drawTopVortexPortal(t);

  // 2. Soft Translucent Energy Liquid + Rising Bubbles (brick wall behind empty glass stays visible!)
  drawEnergyLiquid(t);

  // 3. Real 2D Physics Gift Boxes inside the capsule
  for (let i = 0; i < giftBoxes.length; i++) {
    drawGiftBox(giftBoxes[i], t);
  }

  // 4. Floating holographic name pills above gift boxes
  for (let i = 0; i < giftBoxes.length; i++) {
    drawGiftNamePill(giftBoxes[i]);
  }

  // 5. Portal teleport sparks inside capsule (no per-spark shadowBlur)
  if (portalSparks.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < portalSparks.length; i++) {
      const sp = portalSparks[i];
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = alpha * 0.32;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Luminous Scale Ticks (25%, 50%, 75%, 100%) along left inner glass edge (u = 0.414, v = 0.72..0.28)
  drawScaleTicks();

  // 7. Specular Glass Reflection Overlay ON TOP of liquid and gifts
  drawSpecularGlassOverlay(cap.glassLeft, cap.glassTop, cap.glassWidth, cap.glassHeight);

  ctx.restore();
}

export function drawTopVortexPortal(t) {
  const { ctx } = dom;
  const cap = layout.capsule;
  const vx = cap.portalX;
  const vy = cap.portalY;
  const rx = cap.glassWidth * 0.39;
  const ry = Math.max(10, cap.glassHeight * 0.032);
  const flash = appState.portalFlash;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Downward teleport beam flare when a gift enters
  if (flash > 0.02) {
    const beamGrad = ctx.createLinearGradient(vx, vy, vx, cap.glassTop + cap.glassHeight * 0.56);
    const col = appState.goldPulse > 0.2 ? '255, 213, 79' : '56, 232, 255';
    beamGrad.addColorStop(0, `rgba(${col}, ${(0.52 * flash).toFixed(3)})`);
    beamGrad.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = beamGrad;
    ctx.fillRect(vx - rx * 0.72, vy, rx * 1.44, cap.glassHeight * 0.56);
  }

  // Soft electric-blue plasma glow layered over the photo's portal glow
  const vGlow = ctx.createRadialGradient(vx, vy, 3, vx, vy, rx * 1.25);
  vGlow.addColorStop(0, `rgba(180, 250, 255, ${(0.55 + flash * 0.32).toFixed(3)})`);
  vGlow.addColorStop(0.45, `rgba(14, 165, 233, ${(0.28 + flash * 0.32).toFixed(3)})`);
  vGlow.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = vGlow;
  ctx.beginPath();
  ctx.ellipse(vx, vy, rx * 1.25, ry * 2.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated counter-rotating electric-blue energy rings (double-stroke glow)
  for (let ring = 0; ring < 3; ring++) {
    const rScale = 0.44 + ring * 0.28;
    const rot = t * (ring % 2 === 0 ? 2.5 : -3.2) + ring * 1.3;
    ctx.beginPath();
    for (let seg = 0; seg < 2; seg++) {
      const startA = rot + seg * Math.PI;
      ctx.ellipse(vx, vy, rx * rScale, ry * rScale, 0, startA, startA + Math.PI * 0.68);
    }
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.28)';
    ctx.lineWidth = 6.2 - ring * 0.9;
    ctx.stroke();
    ctx.strokeStyle = ring === 0 ? '#e0fbff' : ring === 1 ? '#38e8ff' : '#3b82f6';
    ctx.lineWidth = 2.4 - ring * 0.45;
    ctx.stroke();
  }

  // Orbiting subtle portal sparkles (concentric soft circle)
  for (let i = 0; i < 6; i++) {
    const a = t * (1.8 + (i % 3) * 0.55) + (i * Math.PI) / 3;
    const sx = vx + Math.cos(a) * rx * (0.55 + (i % 2) * 0.32);
    const sy = vy + Math.sin(a) * ry * (0.65 + (i % 2) * 0.35);
    const alpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 5 + i * 2));
    const sr = 1.5 + (i % 2) * 0.9;
    ctx.fillStyle = `rgba(56, 232, 255, ${(alpha * 0.32).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(215, 252, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawEnergyLiquid(t) {
  const { ctx } = dom;
  const { energyBubbles } = particles;
  const cap = layout.capsule;
  const surfaceY = getLiquidSurfaceY();
  const x0 = cap.glassLeft;
  const x1 = cap.glassRight;
  const w = cap.glassWidth;

  ctx.save();
  // Use 'screen' blend mode with soft translucent cyan so the photo's brick wall stays visible!
  ctx.globalCompositeOperation = 'screen';

  // Back wave layer
  ctx.beginPath();
  ctx.moveTo(x0, cap.glassBottom + 8);
  for (let px = x0; px <= x1; px += 8) {
    const nx = (px - x0) / w;
    const wy = surfaceY + Math.sin(nx * Math.PI * 3 - t * 2.2) * 4.5 - 2;
    ctx.lineTo(px, wy);
  }
  ctx.lineTo(x1, cap.glassBottom + 8);
  ctx.closePath();
  ctx.fillStyle = appState.victoryActive
    ? 'rgba(255, 213, 79, 0.16)'
    : 'rgba(14, 165, 233, 0.18)';
  ctx.fill();

  // Front soft luminescent cyan energy liquid body
  ctx.beginPath();
  ctx.moveTo(x0, cap.glassBottom + 8);
  for (let px = x0; px <= x1; px += 6) {
    const nx = (px - x0) / w;
    const wy =
      surfaceY +
      Math.sin(nx * Math.PI * 2.4 + t * 2.8) * 5.5 +
      Math.cos(nx * Math.PI * 5.0 - t * 1.9) * 2.0;
    ctx.lineTo(px, wy);
  }
  ctx.lineTo(x1, cap.glassBottom + 8);
  ctx.closePath();

  const liqGrad = ctx.createLinearGradient(cap.cx, surfaceY, cap.cx, cap.glassBottom);
  if (appState.victoryActive) {
    liqGrad.addColorStop(0, 'rgba(255, 236, 138, 0.36)');
    liqGrad.addColorStop(0.4, 'rgba(56, 232, 255, 0.24)');
    liqGrad.addColorStop(1, 'rgba(14, 116, 144, 0.34)');
  } else {
    liqGrad.addColorStop(0, 'rgba(92, 242, 255, 0.34)');
    liqGrad.addColorStop(0.4, 'rgba(14, 185, 233, 0.22)');
    liqGrad.addColorStop(1, 'rgba(8, 108, 168, 0.34)');
  }
  ctx.fillStyle = liqGrad;
  ctx.fill();

  // Luminous meniscus crest line
  ctx.beginPath();
  for (let px = x0; px <= x1; px += 6) {
    const nx = (px - x0) / w;
    const wy =
      surfaceY +
      Math.sin(nx * Math.PI * 2.4 + t * 2.8) * 5.5 +
      Math.cos(nx * Math.PI * 5.0 - t * 1.9) * 2.0;
    if (px === x0) ctx.moveTo(px, wy);
    else ctx.lineTo(px, wy);
  }
  ctx.strokeStyle = appState.victoryActive ? 'rgba(255, 213, 79, 0.28)' : 'rgba(56, 232, 255, 0.28)';
  ctx.lineWidth = 6.5;
  ctx.stroke();
  ctx.strokeStyle = appState.victoryActive ? 'rgba(255, 245, 180, 0.82)' : 'rgba(165, 250, 255, 0.78)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Rising energy bubbles inside the liquid
  const liqH = Math.max(8, cap.glassBottom - surfaceY);
  for (let i = 0; i < energyBubbles.length; i++) {
    const b = energyBubbles[i];
    const bx = cap.innerLeft + b.nx * cap.innerWidth + Math.sin(t * 2 + b.wobble) * 3.5;
    const by = cap.glassBottom - b.ny * liqH;
    if (by < surfaceY + 4) continue;

    ctx.strokeStyle = `rgba(180, 252, 255, ${(b.alpha * 0.85).toFixed(2)})`;
    ctx.fillStyle = `rgba(120, 240, 255, ${(b.alpha * 0.25).toFixed(2)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(bx, by, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function renderGiftBoxToCanvas(ctx, box, s) {
  const { loadedPatterns, bowSprites, topperSprites } = assets;
  const half = s * 0.5;
  const cornerR = Math.max(4, s * 0.085);

  // Proportions for 2.5D overhanging lid + box body
  const lidTopY = -half;
  const lidBevelH = s * 0.12;
  const lidBandH = Math.max(6, s * 0.14);
  const lidOverhang = Math.max(2.5, s * 0.06);
  const lidBottomY = lidTopY + lidBevelH + lidBandH;
  const bodyTop = lidBottomY - 1.5;
  const bodyH = half - bodyTop;

  const ribW = Math.max(6, s * 0.165);
  const rib = box.isGold
    ? { hex: '#ffd54f', dark: '#b8860b', light: '#fff3b0' }
    : box.ribbon;

  // Soft grounded contact shadow
  ctx.fillStyle = 'rgba(2, 10, 22, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, half + 2.5, half * 0.9, Math.max(4, s * 0.09), 0, 0, Math.PI * 2);
  ctx.fill();

  // -----------------------------------------------------------------------
  // 1. MAIN BOX BODY (Player's real wrapColor + pattern + gold frame if isGold)
  // -----------------------------------------------------------------------
  const bodyGrad = ctx.createLinearGradient(-half, bodyTop, half, half);
  bodyGrad.addColorStop(0, box.wrap.light);
  bodyGrad.addColorStop(0.42, box.wrap.hex);
  bodyGrad.addColorStop(1, box.wrap.dark);

  ctx.save();
  roundRect(ctx, -half, bodyTop, s, bodyH, cornerR);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.clip();

  // Properly tiled smaller-scale real pattern (pattern_01..10) cleanly clipped to body
  const patObj = loadedPatterns[box.patternIdx];
  if (patObj && patObj.canvas) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = box.isGold ? 0.84 : 0.90;
    const tile = Math.max(20, s * 0.44);
    const cols = Math.ceil(s / tile) + 1;
    const rows = Math.ceil(bodyH / tile) + 1;
    const startX = -((cols * tile) * 0.5) + tile * 0.15;
    const startY = bodyTop + 2;
    for (let r = 0; r < rows; r++) {
      const rowShift = (r % 2) * (tile * 0.5);
      for (let c = -1; c <= cols; c++) {
        ctx.drawImage(patObj.canvas, startX + c * tile + rowShift, startY + r * tile, tile, tile);
      }
    }
    ctx.restore();
  }

  // Subtle glossy satin gradient & cylindrical 3D side bevel shading
  const satinGrad = ctx.createLinearGradient(-half, bodyTop, half, half);
  satinGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  satinGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.05)');
  satinGrad.addColorStop(0.62, 'rgba(0, 0, 0, 0.04)');
  satinGrad.addColorStop(1, 'rgba(0, 0, 0, 0.30)');
  ctx.fillStyle = satinGrad;
  ctx.fillRect(-half, bodyTop, s, bodyH);

  const sideBevel = ctx.createLinearGradient(-half, 0, half, 0);
  sideBevel.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  sideBevel.addColorStop(0.11, 'rgba(255, 255, 255, 0.02)');
  sideBevel.addColorStop(0.84, 'rgba(0, 0, 0, 0.03)');
  sideBevel.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = sideBevel;
  ctx.fillRect(-half, bodyTop, s, bodyH);

  // Crisp 3D-shaded Ribbon Cross (with soft drop shadow underneath)
  const hRibY = bodyTop + bodyH * 0.48 - ribW * 0.5;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(-half, hRibY + 1.5, s, ribW + 1.5);
  ctx.fillRect(-ribW * 0.5 + 1.5, bodyTop, ribW + 1.2, bodyH);

  // Horizontal satin ribbon
  const hRibGrad = ctx.createLinearGradient(0, hRibY, 0, hRibY + ribW);
  hRibGrad.addColorStop(0, rib.dark);
  hRibGrad.addColorStop(0.22, rib.hex);
  hRibGrad.addColorStop(0.42, rib.light);
  hRibGrad.addColorStop(0.72, rib.hex);
  hRibGrad.addColorStop(1, rib.dark);
  ctx.fillStyle = hRibGrad;
  ctx.fillRect(-half, hRibY, s, ribW);

  // Subtle satin sheen edges on horizontal ribbon
  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fillRect(-half, hRibY + 1, s, 1);

  // Vertical satin ribbon (layered cleanly on top of horizontal)
  const vRibGrad = ctx.createLinearGradient(-ribW * 0.5, 0, ribW * 0.5, 0);
  vRibGrad.addColorStop(0, rib.dark);
  vRibGrad.addColorStop(0.22, rib.hex);
  vRibGrad.addColorStop(0.42, rib.light);
  vRibGrad.addColorStop(0.72, rib.hex);
  vRibGrad.addColorStop(1, rib.dark);
  ctx.fillStyle = vRibGrad;
  ctx.fillRect(-ribW * 0.5, bodyTop, ribW, bodyH);

  // Vertical satin specular piping
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.fillRect(-ribW * 0.5 + 1.2, bodyTop, 1.1, bodyH);

  // Clean dark shadow lip cast directly underneath the overhanging lid
  const lipShadowH = Math.max(5.5, s * 0.115);
  const lipShadow = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + lipShadowH);
  lipShadow.addColorStop(0, 'rgba(4, 10, 22, 0.56)');
  lipShadow.addColorStop(0.45, 'rgba(4, 10, 22, 0.22)');
  lipShadow.addColorStop(1, 'rgba(4, 10, 22, 0)');
  ctx.fillStyle = lipShadow;
  ctx.fillRect(-half, bodyTop, s, lipShadowH);

  ctx.restore(); // end body clip

  // Specular edge highlight & crisp body outline (golden rim for gold gifts)
  roundRect(ctx, -half, bodyTop, s, bodyH, cornerR);
  ctx.strokeStyle = box.isGold ? 'rgba(255, 224, 102, 0.95)' : 'rgba(255, 255, 255, 0.26)';
  ctx.lineWidth = box.isGold ? 2.4 : 1.05;
  ctx.stroke();

  // -----------------------------------------------------------------------
  // 2. SLIGHTLY OVERHANGING 2.5D LID (Top Bevel + Front Band + Specular Rim)
  // -----------------------------------------------------------------------
  const lidW = s + lidOverhang * 2;
  const lidLeft = -half - lidOverhang;
  const lidRight = half + lidOverhang;
  const lidFrontTop = lidTopY + lidBevelH;

  // 2a. Top bevel plane (brighter top-lit facet in player's wrapColor)
  const topPlaneGrad = ctx.createLinearGradient(lidLeft, lidTopY, lidRight, lidFrontTop);
  topPlaneGrad.addColorStop(0, box.wrap.light);
  topPlaneGrad.addColorStop(0.6, box.wrap.hex);
  topPlaneGrad.addColorStop(1, box.wrap.dark);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-half + s * 0.06, lidTopY);
  ctx.lineTo(half - s * 0.06, lidTopY);
  ctx.lineTo(lidRight, lidFrontTop);
  ctx.lineTo(lidLeft, lidFrontTop);
  ctx.closePath();
  ctx.fillStyle = topPlaneGrad;
  ctx.fill();
  ctx.clip();

  // Ribbon across top bevel plane (subtle lighter top-lit satin)
  const topRibGrad = ctx.createLinearGradient(-ribW * 0.5, 0, ribW * 0.5, 0);
  topRibGrad.addColorStop(0, rib.hex);
  topRibGrad.addColorStop(0.45, rib.light);
  topRibGrad.addColorStop(1, rib.dark);
  ctx.fillStyle = topRibGrad;
  ctx.fillRect(-ribW * 0.5, lidTopY - 1, ribW, lidBevelH + 2);
  ctx.restore();

  // 2b. Front vertical lid band (overhanging with crisp 3D satin gradient in player's wrapColor)
  const bandGrad = ctx.createLinearGradient(lidLeft, lidFrontTop, lidRight, lidBottomY);
  bandGrad.addColorStop(0, box.wrap.light);
  bandGrad.addColorStop(0.45, box.wrap.hex);
  bandGrad.addColorStop(1, box.wrap.dark);

  ctx.save();
  roundRect(ctx, lidLeft, lidFrontTop - 1, lidW, lidBandH + 1, 3.5);
  ctx.fillStyle = bandGrad;
  ctx.fill();
  ctx.clip();

  // Satin vertical sheen on front lid band
  const bandSheen = ctx.createLinearGradient(0, lidFrontTop, 0, lidBottomY);
  bandSheen.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  bandSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.03)');
  bandSheen.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
  ctx.fillStyle = bandSheen;
  ctx.fillRect(lidLeft, lidFrontTop - 1, lidW, lidBandH + 1);

  // 3D-shaded ribbon wrapping down front lid band
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(-ribW * 0.5 + 1.4, lidFrontTop - 1, ribW + 1.2, lidBandH + 2);

  const lidRibGrad = ctx.createLinearGradient(-ribW * 0.5, 0, ribW * 0.5, 0);
  lidRibGrad.addColorStop(0, rib.dark);
  lidRibGrad.addColorStop(0.24, rib.hex);
  lidRibGrad.addColorStop(0.44, rib.light);
  lidRibGrad.addColorStop(0.74, rib.hex);
  lidRibGrad.addColorStop(1, rib.dark);
  ctx.fillStyle = lidRibGrad;
  ctx.fillRect(-ribW * 0.5, lidFrontTop - 1, ribW, lidBandH + 2);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fillRect(-ribW * 0.5 + 1.1, lidFrontTop, 1.1, lidBandH);
  ctx.restore();

  // Crisp specular ridge highlight along front lid top edge & subtle dark bottom lip
  ctx.strokeStyle = box.isGold ? 'rgba(255, 252, 220, 0.85)' : 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(lidLeft + 2, lidFrontTop);
  ctx.lineTo(lidRight - 2, lidFrontTop);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(4, 10, 22, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(lidLeft + 1.5, lidBottomY);
  ctx.lineTo(lidRight - 1.5, lidBottomY);
  ctx.stroke();

  // -----------------------------------------------------------------------
  // 3. 3D STUDIO BOW PNG + 3D TOPPER PNG ON TOP OF THE LID
  // -----------------------------------------------------------------------
  const bowY = lidTopY + lidBevelH * 0.35;
  const bowImg = bowSprites[box.bowStyle] || bowSprites.classic;
  const topperImg = topperSprites[box.topper];

  if (bowImg && bowImg.complete && bowImg.naturalWidth > 0) {
    const bowW = s * 0.72;
    const bowH = bowW * (bowImg.naturalHeight / bowImg.naturalWidth);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bowImg, -bowW * 0.5, bowY - bowH * 0.78, bowW, bowH);
    ctx.restore();
  } else {
    // Fallback vector satin bow while PNG loads
    const bowScale = Math.max(0.78, s / 54);
    ctx.save();
    ctx.translate(0, bowY);
    ctx.scale(bowScale, bowScale);

    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dir * 2, 1);
      ctx.bezierCurveTo(dir * 7, 5, dir * 13, 4, dir * 16.5, 9.5);
      ctx.lineTo(dir * 13.2, 8.8);
      ctx.lineTo(dir * 12.2, 11.6);
      ctx.bezierCurveTo(dir * 9.5, 6.8, dir * 5.2, 6.5, dir * 1, 3.2);
      ctx.closePath();
      const tailGrad = ctx.createLinearGradient(0, 1, dir * 16, 10);
      tailGrad.addColorStop(0, rib.dark);
      tailGrad.addColorStop(0.5, rib.hex);
      tailGrad.addColorStop(1, rib.light);
      ctx.fillStyle = tailGrad;
      ctx.fill();
      ctx.restore();
    }

    function drawBowPetal(dir, rx, ry, cx, cy, rot, isBack) {
      ctx.save();
      ctx.translate(dir * cx, cy);
      ctx.rotate(dir * rot);
      const pGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
      pGrad.addColorStop(0, isBack ? rib.dark : rib.light);
      pGrad.addColorStop(0.5, rib.hex);
      pGrad.addColorStop(1, rib.dark);
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawBowPetal(-1, 10.5, 6.2, 9.5, -5.2, -0.32, true);
    drawBowPetal(1, 10.5, 6.2, 9.5, -5.2, -0.32, true);
    drawBowPetal(-1, 9.4, 5.4, 8.2, -2.6, -0.18, false);
    drawBowPetal(1, 9.4, 5.4, 8.2, -2.6, -0.18, false);
    ctx.fillStyle = rib.light;
    ctx.beginPath();
    ctx.ellipse(0, -1.4, 4.1, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3D Topper PNG perched cleanly above the bow
  if (topperImg && topperImg.complete && topperImg.naturalWidth > 0) {
    const topH = s * 0.44;
    const topW = topH * (topperImg.naturalWidth / topperImg.naturalHeight);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(topperImg, -topW * 0.5, bowY - s * 0.62, topW, topH);
    ctx.restore();
  }
}

function getOrBuildGiftSprite(box) {
  const bucketSize = Math.max(36, Math.round(box.size / 4) * 4);
  const key = `${bucketSize}_${box.wrap.id}_${box.patternIdx}_${box.ribbon.hex}_${box.bowStyle}_${box.topper}_${box.isGold ? 1 : 0}_${assets.version}`;
  let entry = giftSpriteCache.get(key);
  if (entry) {
    return entry;
  }

  const dpr = Math.min(viewport.DPR || 1, 1.5);
  const w = Math.ceil(bucketSize * 1.4);
  const h = Math.ceil(bucketSize * 2.0);
  const ox = w * 0.5;
  const oy = h * 0.66;

  const off = document.createElement('canvas');
  off.width = Math.ceil(w * dpr);
  off.height = Math.ceil(h * dpr);
  const octx = off.getContext('2d');
  octx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
  renderGiftBoxToCanvas(octx, box, bucketSize);

  entry = { canvas: off, w, h, ox, oy, baseSize: bucketSize };
  if (giftSpriteCache.size >= MAX_GIFT_SPRITE_CACHE) {
    const oldestKey = giftSpriteCache.keys().next().value;
    if (oldestKey !== undefined) giftSpriteCache.delete(oldestKey);
  }
  giftSpriteCache.set(key, entry);
  return entry;
}

export function drawGiftBox(box, t) {
  const { ctx } = dom;
  const s = box.size * box.scale;
  const sprite = getOrBuildGiftSprite(box);
  const ratio = s / sprite.baseSize;

  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.rotate(box.angle);

  // Cheap golden aura glow (no gradient allocation per frame)
  if (box.isGold) {
    const pulse = 0.82 + 0.18 * Math.sin(t * 5 + box.x);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = 'rgba(255, 212, 72, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.86 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 232, 138, 0.26)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.58 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.drawImage(
    sprite.canvas,
    -sprite.ox * ratio,
    -sprite.oy * ratio,
    sprite.w * ratio,
    sprite.h * ratio
  );

  ctx.restore();
}

export function drawGiftNamePill(box) {
  if (!box.playerName) return;
  const { ctx } = dom;
  const y = box.y - box.size * 0.80 * box.scale;
  const x = box.x;

  ctx.save();
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  if (typeof box._nameWidth !== 'number') {
    box._nameWidth = ctx.measureText(box.playerName).width;
  }
  const pillW = box._nameWidth + 14;
  const pillH = 18;

  ctx.fillStyle = box.isGold ? 'rgba(54, 38, 6, 0.86)' : 'rgba(7, 22, 38, 0.84)';
  ctx.strokeStyle = box.isGold ? 'rgba(255, 213, 79, 0.88)' : 'rgba(56, 232, 255, 0.68)';
  ctx.lineWidth = 1;
  roundRect(ctx, x - pillW * 0.5, y - pillH * 0.5, pillW, pillH, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = box.isGold ? '#ffe894' : '#dff7ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(box.playerName, x, y + 0.5);
  ctx.restore();
}

export function drawScaleTicks() {
  const { ctx } = dom;
  const cap = layout.capsule;
  const leftX = cap.scaleX;
  const ySpan = cap.scaleBotY - cap.scaleTopY;
  const levels = [0.25, 0.5, 0.75, 1.0];

  ctx.save();
  // Minor ticks every 5% from v = 0.72 up to v = 0.28
  for (let pct = 5; pct <= 100; pct += 5) {
    const frac = pct / 100;
    const ty = cap.scaleBotY - ySpan * frac;
    const isMajor = pct % 25 === 0;
    const reached = appState.displayCharge >= frac - 0.005;

    ctx.strokeStyle = reached
      ? appState.victoryActive
        ? 'rgba(255, 213, 79, 0.94)'
        : 'rgba(56, 232, 255, 0.94)'
      : 'rgba(175, 225, 255, 0.42)';
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(leftX, ty);
    ctx.lineTo(leftX + (isMajor ? 15 : 7), ty);
    ctx.stroke();
  }

  // Luminous labels: 25%, 50%, 75%, 100%
  ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(4, 14, 28, 0.85)';
  for (let i = 0; i < levels.length; i++) {
    const frac = levels[i];
    const ty = cap.scaleBotY - ySpan * frac;
    const reached = appState.displayCharge >= frac - 0.005;
    const lbl = `${Math.round(frac * 100)}%`;
    ctx.strokeText(lbl, leftX + 19, ty);
    ctx.fillStyle = reached
      ? appState.victoryActive
        ? '#ffd54f'
        : '#8bf5ff'
      : 'rgba(195, 234, 255, 0.68)';
    ctx.fillText(lbl, leftX + 19, ty);
  }
  ctx.restore();
}

export function drawSpecularGlassOverlay(x, y, w, h) {
  const { ctx } = dom;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Left curved specular glass highlight
  const leftSpec = ctx.createLinearGradient(x, y, x + w * 0.24, y);
  leftSpec.addColorStop(0, 'rgba(180, 245, 255, 0.22)');
  leftSpec.addColorStop(0.28, 'rgba(220, 250, 255, 0.11)');
  leftSpec.addColorStop(0.55, 'rgba(255, 255, 255, 0.03)');
  leftSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = leftSpec;
  ctx.fillRect(x, y, w * 0.24, h);

  // Crisp vertical specular ribbon on left curve
  const leftStrip = ctx.createLinearGradient(x + w * 0.055, y, x + w * 0.105, y);
  leftStrip.addColorStop(0, 'rgba(255, 255, 255, 0)');
  leftStrip.addColorStop(0.5, 'rgba(230, 252, 255, 0.22)');
  leftStrip.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = leftStrip;
  ctx.fillRect(x + w * 0.055, y + 10, w * 0.05, h - 20);

  // Right subtle Fresnel rim reflection
  const rightSpec = ctx.createLinearGradient(x + w * 0.78, y, x + w, y);
  rightSpec.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rightSpec.addColorStop(0.75, 'rgba(110, 232, 255, 0.10)');
  rightSpec.addColorStop(1, 'rgba(180, 245, 255, 0.22)');
  ctx.fillStyle = rightSpec;
  ctx.fillRect(x + w * 0.78, y, w * 0.22, h);

  // Subtle diagonal glass reflection streak
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y);
  ctx.lineTo(x + w * 0.30, y);
  ctx.lineTo(x + w * 0.08, y + h * 0.55);
  ctx.lineTo(x, y + h * 0.36);
  ctx.closePath();
  ctx.fill();

  // Inner rim shimmer along left & right vertical glass walls
  ctx.strokeStyle = 'rgba(150, 240, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 1, y);
  ctx.lineTo(x + 1, y + h);
  ctx.moveTo(x + w - 1, y);
  ctx.lineTo(x + w - 1, y + h);
  ctx.stroke();

  ctx.restore();
}

// =========================================================================
// DRAWING: FIREWORKS & CONFETTI OVERLAY
// =========================================================================
export function drawCelebrationEffects() {
  const { ctx } = dom;
  const { fireworks, confetti } = particles;
  if (fireworks.length === 0 && confetti.length === 0) return;

  ctx.save();
  for (let i = 0; i < fireworks.length; i++) {
    const p = fireworks[i];
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = p.r;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.px, p.py);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  for (let i = 0; i < confetti.length; i++) {
    const c = confetti[i];
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = Math.min(1, c.life * 0.8);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
    ctx.restore();
  }
  ctx.restore();
}

export function renderFrame(t) {
  drawStudioBackdrop();
  drawAtmosphericLife(t);
  drawCapsuleContents(t);
  drawFoton(t);
  drawVirusWithPortal(t);
  drawCombatOverlays(t);
  drawCelebrationEffects();
}
