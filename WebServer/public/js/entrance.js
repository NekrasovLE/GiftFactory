(function () {
  'use strict';

  // =========================================================================
  // EMOJI-FREE SANITIZER
  // =========================================================================
  function stripEmojis(text) {
    return String(text || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // =========================================================================
  // LIVE NEW YEAR COUNTDOWN (Jan 1 of next year relative to current date)
  // =========================================================================
  const elDays = document.getElementById('cdDays');
  const elHours = document.getElementById('cdHours');
  const elMins = document.getElementById('cdMins');
  const elSecs = document.getElementById('cdSecs');

  function updateCountdown() {
    const now = new Date();
    const target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
    const diff = Math.max(0, target - now);
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);

    elDays.textContent = String(d).padStart(2, '0');
    elHours.textContent = String(h).padStart(2, '0');
    elMins.textContent = String(m).padStart(2, '0');
    elSecs.textContent = String(s).padStart(2, '0');
  }
  setInterval(updateCountdown, 1000);
  updateCountdown();

  // =========================================================================
  // ANIMATED ROLLING ODOMETER COUNTER
  // =========================================================================
  const elOdoWheels = document.getElementById('odometerWheels');
  let currentOdoDigits = 0;

  function ensureOdometerSlots(count) {
    if (currentOdoDigits === count) return;
    currentOdoDigits = count;
    elOdoWheels.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const slot = document.createElement('div');
      slot.className = 'odo-slot';
      const reel = document.createElement('div');
      reel.className = 'odo-reel';
      for (let d = 0; d <= 9; d++) {
        const cell = document.createElement('div');
        cell.className = 'odo-digit';
        cell.textContent = String(d);
        reel.appendChild(cell);
      }
      slot.appendChild(reel);
      elOdoWheels.appendChild(slot);
    }
  }

  function setOdometerValue(val) {
    const safe = Math.max(0, Math.floor(Number(val) || 0));
    const str = String(safe).padStart(Math.max(4, String(safe).length), '0');
    ensureOdometerSlots(str.length);

    const slots = elOdoWheels.querySelectorAll('.odo-slot');
    for (let i = 0; i < str.length; i++) {
      const digit = Number(str[i]);
      const reel = slots[i].querySelector('.odo-reel');
      if (reel) {
        reel.style.transform = `translateY(-${digit * 10}%)`;
      }
    }
  }
  setOdometerValue(0);

  // =========================================================================
  // NOMINATION CARDS RENDERER
  // =========================================================================
  const NOM_DEFAULTS = {
    trophy: { sub: 'Больше всех подарков' },
    shield: { sub: 'Защита конвейера' },
    combo: { sub: 'Золотые серии' },
    team: { sub: 'Помощь и скорость' },
  };

  function resolveNomSlot(nom) {
    if (!nom) return null;
    if (nom.key && NOM_DEFAULTS[nom.key]) return nom.key;
    const t = String(nom.title || '').toLowerCase();
    if (t.includes('инженер')) return 'trophy';
    if (t.includes('вирус')) return 'shield';
    if (t.includes('комбо') || t.includes('золот')) return 'combo';
    if (t.includes('команд') || t.includes('турбо') || t.includes('скор')) return 'team';
    return null;
  }

  function renderNominations(nominations) {
    const mapped = { trophy: null, shield: null, combo: null, team: null };
    const list = Array.isArray(nominations) ? nominations : [];

    for (const nom of list) {
      const slot = resolveNomSlot(nom);
      if (slot && !mapped[slot]) {
        mapped[slot] = nom;
      }
    }

    for (const key of Object.keys(NOM_DEFAULTS)) {
      const card = document.getElementById(`nomCard-${key}`);
      const elWinner = document.getElementById(`nomWinner-${key}`);
      const elScore = document.getElementById(`nomScore-${key}`);
      const entry = mapped[key];

      if (entry && entry.playerName) {
        card.classList.add('has-winner');
        elWinner.classList.remove('placeholder');
        elWinner.textContent = stripEmojis(entry.playerName);
        elScore.textContent = stripEmojis(entry.value || NOM_DEFAULTS[key].sub);
      } else {
        card.classList.remove('has-winner');
        elWinner.classList.add('placeholder');
        elWinner.textContent = 'Ожидаем смену...';
        elScore.textContent = NOM_DEFAULTS[key].sub;
      }
    }
  }

  // =========================================================================
  // CANVAS SCENE: 2K BACKDROP + WINDOW SNOW + GARLAND/TREE BOKEH + KIOSK FOTON
  // =========================================================================
  const canvas = document.getElementById('entranceCanvas');
  const ctx = canvas.getContext('2d');
  let W = window.innerWidth;
  let H = window.innerHeight;
  let dpr = Math.min(2, window.devicePixelRatio || 1);

  const bgImg = new Image();
  let bgLoaded = false;
  bgImg.onload = () => {
    bgLoaded = true;
  };
  bgImg.src = '/assets/bg/bg_entrance.jpg';

  const fotonSprites = {
    idle: null,
    wave: null,
    fly: null,
  };
  const FOTON_URLS = {
    idle: '/assets/foton/foton_idle.png',
    wave: '/assets/foton/foton_wave.png',
    fly: '/assets/foton/foton_fly.png',
  };
  for (const [key, url] of Object.entries(FOTON_URLS)) {
    const img = new Image();
    img.onload = () => {
      fotonSprites[key] = img;
    };
    img.src = url;
  }

  const fotonState = {
    pose: 'wave',
    prevPose: 'idle',
    blend: 1,
    poseTimer: 4.0,
    pulse: 0,
    phase: 'LOBBY',
  };

  function setFotonPose(pose, durationSec) {
    if (!FOTON_URLS[pose]) return;
    if (fotonState.pose !== pose) {
      fotonState.prevPose = fotonState.pose;
      fotonState.pose = pose;
      fotonState.blend = 0;
    }
    fotonState.poseTimer = durationSec;
  }

  function resizeCanvas() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // Exact cover-fit rect matching CSS object-fit: cover
  function getCoverRect(imgW, imgH, viewW, viewH) {
    const imgAspect = imgW / imgH;
    const viewAspect = viewW / viewH;
    let drawW, drawH, offsetX, offsetY;
    if (viewAspect > imgAspect) {
      drawW = viewW;
      drawH = viewW / imgAspect;
      offsetX = 0;
      offsetY = (viewH - drawH) * 0.5;
    } else {
      drawH = viewH;
      drawW = viewH * imgAspect;
      offsetX = (viewW - drawW) * 0.5;
      offsetY = 0;
    }
    return { x: offsetX, y: offsetY, w: drawW, h: drawH };
  }

  // Snowflakes inside left & right arched windows
  const snowFlakes = [];
  for (let i = 0; i < 95; i++) {
    snowFlakes.push({
      win: i % 2, // 0 = left window, 1 = right window
      nx: Math.random(),
      ny: Math.random(),
      r: 1.2 + Math.random() * 2.4,
      vy: 0.08 + Math.random() * 0.14,
      vx: (Math.random() - 0.5) * 0.04,
      swayAmp: 0.015 + Math.random() * 0.025,
      swayFreq: 0.8 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + Math.random() * 0.5,
    });
  }

  // Warm bokeh lights along top garlands and Christmas tree
  const bokehLights = [
    // Upper garland bulbs
    { u: 0.08, v: 0.09, r: 10, phase: 0.2, speed: 1.5, color: '#ffe58f' },
    { u: 0.15, v: 0.14, r: 9, phase: 1.4, speed: 1.8, color: '#ffd54f' },
    { u: 0.22, v: 0.23, r: 8, phase: 2.3, speed: 1.3, color: '#ffe58f' },
    { u: 0.30, v: 0.27, r: 9, phase: 0.7, speed: 1.7, color: '#ffca28' },
    { u: 0.39, v: 0.24, r: 8, phase: 3.1, speed: 1.4, color: '#ffe58f' },
    { u: 0.50, v: 0.21, r: 10, phase: 1.9, speed: 1.6, color: '#ffd54f' },
    { u: 0.61, v: 0.24, r: 8, phase: 4.1, speed: 1.5, color: '#ffe58f' },
    { u: 0.70, v: 0.26, r: 9, phase: 0.5, speed: 1.9, color: '#ffca28' },
    { u: 0.79, v: 0.21, r: 9, phase: 2.8, speed: 1.4, color: '#ffe58f' },
    { u: 0.86, v: 0.14, r: 10, phase: 1.1, speed: 1.7, color: '#ffd54f' },
    { u: 0.93, v: 0.09, r: 9, phase: 3.6, speed: 1.3, color: '#ffe58f' },
    // Christmas tree warm star & fairy bokeh (right side)
    { u: 0.706, v: 0.362, r: 16, phase: 0.0, speed: 1.2, color: '#fff3b0' },
    { u: 0.695, v: 0.44, r: 8, phase: 1.3, speed: 2.1, color: '#ffd54f' },
    { u: 0.720, v: 0.49, r: 7, phase: 2.7, speed: 1.8, color: '#ff9f43' },
    { u: 0.682, v: 0.54, r: 9, phase: 0.9, speed: 2.3, color: '#ffe58f' },
    { u: 0.732, v: 0.57, r: 8, phase: 3.4, speed: 1.7, color: '#ffd54f' },
    { u: 0.675, v: 0.63, r: 9, phase: 2.0, speed: 1.9, color: '#ffca28' },
    { u: 0.715, v: 0.65, r: 8, phase: 4.5, speed: 2.2, color: '#ffe58f' },
    { u: 0.748, v: 0.67, r: 7, phase: 1.6, speed: 1.6, color: '#ffd54f' },
  ];

  function traceArchedWindow(x, y, w, h) {
    const archH = h * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + archH);
    ctx.quadraticCurveTo(x + w * 0.5, y - archH * 0.35, x + w, y + archH);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function drawWindowSnow(cover, t) {
    const windows = [
      { u0: 0.01, u1: 0.115, v0: 0.20, v1: 0.64 },
      { u0: 0.885, u1: 0.99, v0: 0.20, v1: 0.64 },
    ];

    for (let wi = 0; wi < windows.length; wi++) {
      const win = windows[wi];
      const wx = cover.x + cover.w * win.u0;
      const wy = cover.y + cover.h * win.v0;
      const ww = cover.w * (win.u1 - win.u0);
      const wh = cover.h * (win.v1 - win.v0);

      ctx.save();
      traceArchedWindow(wx, wy, ww, wh);
      ctx.clip();

      for (let i = 0; i < snowFlakes.length; i++) {
        const f = snowFlakes[i];
        if (f.win !== wi) continue;
        const sway = Math.sin(t * f.swayFreq + f.phase) * f.swayAmp;
        const fx = wx + ((f.nx + sway + 1) % 1) * ww;
        const fy = wy + f.ny * wh;

        ctx.beginPath();
        ctx.arc(fx, fy, f.r * (cover.w / 1920), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(226, 244, 255, ${f.alpha.toFixed(2)})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawBokeh(cover, t) {
    const scale = cover.w / 1920;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < bokehLights.length; i++) {
      const b = bokehLights[i];
      const bx = cover.x + cover.w * b.u;
      const by = cover.y + cover.h * b.v;
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * b.speed + b.phase));
      const rad = b.r * scale * (0.85 + 0.25 * twinkle);

      const grad = ctx.createRadialGradient(bx, by, 0, bx, by, rad * 2.2);
      grad.addColorStop(0, `rgba(255, 248, 210, ${(0.55 * twinkle).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(255, 206, 86, ${(0.30 * twinkle).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 190, 50, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, rad * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Trace a 4-corner quadrilateral with subtly rounded corners to hug the inner glass bezel
  function traceRoundedQuad(tl, tr, br, bl, radiusPx) {
    const pts = [tl, tr, br, bl];
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const prev = pts[(i + 3) % 4];
      const curr = pts[i];
      const next = pts[(i + 1) % 4];

      const dx1 = prev.x - curr.x;
      const dy1 = prev.y - curr.y;
      const len1 = Math.hypot(dx1, dy1) || 1;
      const r1 = Math.min(radiusPx, len1 * 0.25);

      const dx2 = next.x - curr.x;
      const dy2 = next.y - curr.y;
      const len2 = Math.hypot(dx2, dy2) || 1;
      const r2 = Math.min(radiusPx, len2 * 0.25);

      const sx = curr.x + (dx1 / len1) * r1;
      const sy = curr.y + (dy1 / len1) * r1;
      const ex = curr.x + (dx2 / len2) * r2;
      const ey = curr.y + (dy2 / len2) * r2;

      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      ctx.quadraticCurveTo(curr.x, curr.y, ex, ey);
    }
    ctx.closePath();
  }

  function drawKioskFoton(cover, t) {
    // Exact 4 corners of the left kiosk's inner dark glass screen in bg_entrance.jpg (1344x756)
    const tl = { x: cover.x + cover.w * 0.173, y: cover.y + cover.h * 0.442 };
    const tr = { x: cover.x + cover.w * 0.238, y: cover.y + cover.h * 0.449 };
    const br = { x: cover.x + cover.w * 0.255, y: cover.y + cover.h * 0.675 };
    const bl = { x: cover.x + cover.w * 0.186, y: cover.y + cover.h * 0.679 };

    // Local basis vectors aligned with the tilted screen plane
    const cx = (tl.x + tr.x + br.x + bl.x) * 0.25;
    const cy = (tl.y + tr.y + br.y + bl.y) * 0.25;
    const ux = (tr.x - tl.x + br.x - bl.x) * 0.5;
    const uy = (tr.y - tl.y + br.y - bl.y) * 0.5;
    const vx = (bl.x - tl.x + br.x - tr.x) * 0.5;
    const vy = (bl.y - tl.y + br.y - tr.y) * 0.5;
    const kw = Math.hypot(ux, uy) || 1;
    const kh = Math.hypot(vx, vy) || 1;
    const e1x = ux / kw;
    const e1y = uy / kw;
    const e2x = vx / kh;
    const e2y = vy / kh;

    const halfW = kw * 0.5;
    const halfH = kh * 0.5;
    const padX = kw * 0.22;
    const padY = kh * 0.14;
    const cornerRadius = Math.max(4, kw * 0.085);

    ctx.save();
    // Clip strictly to the 4-corner tilted quadrilateral of the inner glass
    traceRoundedQuad(tl, tr, br, bl, cornerRadius);
    ctx.clip();

    // Apply 2D perspective skew/rotation transform so everything tilts naturally WITH the glass
    ctx.save();
    ctx.transform(e1x, e1y, e2x, e2y, cx, cy);

    // -------------------------------------------------------------------------
    // LAYER 1: Deep dark-blue inner screen backing gradient + perspective holo-grid floor ellipse
    // -------------------------------------------------------------------------
    const bgGrad = ctx.createRadialGradient(0, -kh * 0.06, kw * 0.06, 0, kh * 0.04, kh * 0.72);
    bgGrad.addColorStop(0, `rgba(14, 68, 108, ${(0.72 + fotonState.pulse * 0.22).toFixed(3)})`);
    bgGrad.addColorStop(0.55, 'rgba(6, 26, 48, 0.88)');
    bgGrad.addColorStop(1, 'rgba(2, 10, 22, 0.96)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-halfW - padX, -halfH - padY, kw + padX * 2, kh + padY * 2);

    // Soft cyan hologram aura behind Foton
    const auraGrad = ctx.createRadialGradient(0, kh * 0.02, 2, 0, kh * 0.02, kw * 0.72);
    auraGrad.addColorStop(0, `rgba(56, 232, 255, ${(0.34 + fotonState.pulse * 0.32).toFixed(3)})`);
    auraGrad.addColorStop(0.55, 'rgba(56, 232, 255, 0.10)');
    auraGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, kh * 0.02, kw * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Subtle perspective holo-grid floor ellipse under Foton's feet
    const floorY = kh * 0.315;
    const gridRx = kw * 0.38;
    const gridRy = kw * 0.115;

    ctx.save();
    ctx.translate(0, floorY);

    // Glowing floor disc
    const floorGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, gridRx * 1.1);
    floorGlow.addColorStop(0, `rgba(56, 232, 255, ${(0.30 + fotonState.pulse * 0.25).toFixed(3)})`);
    floorGlow.addColorStop(0.6, 'rgba(20, 150, 210, 0.12)');
    floorGlow.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(0, 0, gridRx * 1.15, gridRy * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Concentric holo-rings
    const ringLineW = Math.max(0.85, cover.w / 1500);
    ctx.lineWidth = ringLineW;
    const ringScales = [0.35, 0.68, 1.0];
    for (let i = 0; i < ringScales.length; i++) {
      const s = ringScales[i];
      const alpha = i === 2 ? 0.50 : 0.26;
      ctx.strokeStyle = `rgba(80, 236, 255, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, gridRx * s, gridRy * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Radial perspective spokes clipped to the outer floor ellipse
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, gridRx, gridRy, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(80, 236, 255, 0.22)';
    ctx.lineWidth = ringLineW * 0.85;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2 + t * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * gridRx, Math.sin(ang) * gridRy);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();

    // -------------------------------------------------------------------------
    // LAYER 2: Animated 2D Foton sprite (tilted & skewed with the glass)
    // -------------------------------------------------------------------------
    const bobY = Math.sin(t * 2.4) * (kh * 0.024);
    const drawSprite = (sprite, alpha) => {
      if (!sprite || alpha <= 0.01) return;
      const aspect = sprite.naturalWidth / Math.max(1, sprite.naturalHeight);
      const drawH = kh * 0.72;
      const drawW = drawH * aspect;
      ctx.save();
      // Slight horizontal perspective squash to reinforce glass depth angle
      ctx.scale(0.94, 1);
      ctx.globalAlpha = alpha;
      const auraR = drawH * 0.54;
      const aura = ctx.createRadialGradient(0, bobY - kh * 0.02, auraR * 0.14, 0, bobY - kh * 0.02, auraR);
      aura.addColorStop(0, 'rgba(56, 232, 255, 0.36)');
      aura.addColorStop(1, 'rgba(56, 232, 255, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, bobY - kh * 0.02, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.5 + bobY - kh * 0.02, drawW, drawH);
      ctx.restore();
    };

    if (fotonState.blend < 1) {
      drawSprite(fotonSprites[fotonState.prevPose], (1 - fotonState.blend) * 0.90);
    }
    drawSprite(fotonSprites[fotonState.pose] || fotonSprites.idle, fotonState.blend * 0.90);

    // -------------------------------------------------------------------------
    // LAYER 3: Subtle horizontal scanlines + moving scan beam (aligned to screen)
    // -------------------------------------------------------------------------
    const scanStep = Math.max(2.4, (cover.h / 1080) * 3.0);
    ctx.fillStyle = 'rgba(4, 18, 32, 0.24)';
    for (let y = -halfH - padY; y < halfH + padY; y += scanStep) {
      ctx.fillRect(-halfW - padX, y, kw + padX * 2, Math.max(1, scanStep * 0.34));
    }

    const sweepNorm = (t * 0.26) % 1;
    const sweepY = -halfH + sweepNorm * kh;
    const sweepGrad = ctx.createLinearGradient(0, sweepY - 12, 0, sweepY + 12);
    sweepGrad.addColorStop(0, 'rgba(56, 232, 255, 0)');
    sweepGrad.addColorStop(0.5, 'rgba(130, 245, 255, 0.16)');
    sweepGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(-halfW - padX, sweepY - 12, kw + padX * 2, 24);

    // -------------------------------------------------------------------------
    // LAYER 4: Soft dark inner bezel shadow (vignette) along all 4 glass edges
    // -------------------------------------------------------------------------
    const shadowX = kw * 0.20;
    const shadowY = kh * 0.11;

    // Top inner bezel shadow
    const topVig = ctx.createLinearGradient(0, -halfH, 0, -halfH + shadowY);
    topVig.addColorStop(0, 'rgba(1, 5, 12, 0.72)');
    topVig.addColorStop(1, 'rgba(1, 5, 12, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(-halfW - padX, -halfH - padY, kw + padX * 2, shadowY + padY);

    // Bottom inner bezel shadow
    const botVig = ctx.createLinearGradient(0, halfH, 0, halfH - shadowY);
    botVig.addColorStop(0, 'rgba(1, 5, 12, 0.70)');
    botVig.addColorStop(1, 'rgba(1, 5, 12, 0)');
    ctx.fillStyle = botVig;
    ctx.fillRect(-halfW - padX, halfH - shadowY, kw + padX * 2, shadowY + padY);

    // Left inner bezel shadow
    const leftVig = ctx.createLinearGradient(-halfW, 0, -halfW + shadowX, 0);
    leftVig.addColorStop(0, 'rgba(1, 5, 12, 0.76)');
    leftVig.addColorStop(1, 'rgba(1, 5, 12, 0)');
    ctx.fillStyle = leftVig;
    ctx.fillRect(-halfW - padX, -halfH - padY, shadowX + padX, kh + padY * 2);

    // Right inner bezel shadow
    const rightVig = ctx.createLinearGradient(halfW, 0, halfW - shadowX, 0);
    rightVig.addColorStop(0, 'rgba(1, 5, 12, 0.64)');
    rightVig.addColorStop(1, 'rgba(1, 5, 12, 0)');
    ctx.fillStyle = rightVig;
    ctx.fillRect(halfW - shadowX, -halfH - padY, shadowX + padX, kh + padY * 2);

    // -------------------------------------------------------------------------
    // LAYER 5: Crisp semi-transparent diagonal glass reflection sheen ON TOP of Foton
    // -------------------------------------------------------------------------
    const glassBase = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
    glassBase.addColorStop(0, 'rgba(220, 246, 255, 0.16)');
    glassBase.addColorStop(0.28, 'rgba(200, 238, 255, 0.04)');
    glassBase.addColorStop(0.62, 'rgba(56, 232, 255, 0)');
    glassBase.addColorStop(1, 'rgba(56, 232, 255, 0.09)');
    ctx.fillStyle = glassBase;
    ctx.fillRect(-halfW - padX, -halfH - padY, kw + padX * 2, kh + padY * 2);

    // Primary diagonal specular streak across the glass pane
    ctx.save();
    ctx.rotate(-0.42);
    const streak1 = ctx.createLinearGradient(-kw * 0.55, 0, -kw * 0.12, 0);
    streak1.addColorStop(0, 'rgba(255, 255, 255, 0)');
    streak1.addColorStop(0.45, 'rgba(225, 248, 255, 0.15)');
    streak1.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
    streak1.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = streak1;
    ctx.fillRect(-kw * 0.55, -kh * 0.9, kw * 0.43, kh * 1.8);

    // Thin crisp secondary reflection line
    const streak2 = ctx.createLinearGradient(-kw * 0.02, 0, kw * 0.10, 0);
    streak2.addColorStop(0, 'rgba(255, 255, 255, 0)');
    streak2.addColorStop(0.5, 'rgba(210, 245, 255, 0.12)');
    streak2.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = streak2;
    ctx.fillRect(-kw * 0.02, -kh * 0.9, kw * 0.12, kh * 1.8);
    ctx.restore();

    ctx.restore(); // End transformed local space

    // Crisp recessed inner bezel stroke directly on the 4-corner clip edge
    traceRoundedQuad(tl, tr, br, bl, cornerRadius);
    ctx.strokeStyle = 'rgba(0, 6, 14, 0.80)';
    ctx.lineWidth = Math.max(2.5, cover.w / 420);
    ctx.stroke();

    ctx.restore(); // End quad clip
  }

  // =========================================================================
  // ANIMATION LOOP (60 FPS)
  // =========================================================================
  let lastTime = performance.now();

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const t = now * 0.001;

    // Update snow
    for (let i = 0; i < snowFlakes.length; i++) {
      const f = snowFlakes[i];
      f.ny += f.vy * dt;
      f.nx += f.vx * dt;
      if (f.ny > 1) {
        f.ny -= 1;
        f.nx = Math.random();
      }
      if (f.nx < 0) f.nx += 1;
      if (f.nx > 1) f.nx -= 1;
    }

    // Update Foton kiosk animation
    if (fotonState.blend < 1) {
      fotonState.blend = Math.min(1, fotonState.blend + dt * 3.5);
    }
    fotonState.pulse = Math.max(0, fotonState.pulse - dt * 1.4);
    fotonState.poseTimer -= dt;
    if (fotonState.poseTimer <= 0) {
      if (fotonState.phase === 'VICTORY') {
        setFotonPose(fotonState.pose === 'fly' ? 'wave' : 'fly', 3.5);
      } else {
        const cycle = ['idle', 'wave', 'fly'];
        const next = cycle[(cycle.indexOf(fotonState.pose) + 1) % cycle.length];
        setFotonPose(next, next === 'idle' ? 4.5 : 3.2);
      }
    }

    // Draw 2K studio background
    ctx.clearRect(0, 0, W, H);
    if (bgLoaded) {
      const cover = getCoverRect(bgImg.naturalWidth, bgImg.naturalHeight, W, H);
      ctx.drawImage(bgImg, cover.x, cover.y, cover.w, cover.h);
      drawWindowSnow(cover, t);
      drawBokeh(cover, t);
      drawKioskFoton(cover, t);
    } else {
      ctx.fillStyle = '#07111d';
      ctx.fillRect(0, 0, W, H);
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // =========================================================================
  // WEBSOCKET LIVE SYNC (/ws?role=entrance)
  // =========================================================================
  const elWsDot = document.getElementById('wsStatusDot');
  const elShiftSub = document.getElementById('shiftStatusSub');

  let wsReconnectTimer = null;

  function applyState(s) {
    if (!s) return;
    const prevPhase = fotonState.phase;
    fotonState.phase = s.phase || 'LOBBY';
    setOdometerValue(s.dailyTotal || 0);
    renderNominations(s.nominations);

    const phaseText = {
      LOBBY: 'ОЖИДАЕМ СТАРТ СМЕНЫ',
      PLAYING: `ИДЁТ СМЕНА // ЗАРЯД КОЛБЫ: ${s.progressPct || 0}%`,
      FINAL_STORM: `ФИНАЛЬНЫЙ ШТУРМ // ЗАРЯД КОЛБЫ: ${s.progressPct || 0}%`,
      VICTORY: `СМЕНА ЗАВЕРШЕНА // СОБРАНО ${s.sessionCount || 0} ПОДАРКОВ`,
    };
    elShiftSub.textContent = phaseText[s.phase] || 'ФАБРИКА В РАБОТЕ';

    // Trigger the celebration pose once on entering VICTORY, not on every
    // STATE_SYNC (which would keep resetting the pose timer).
    if (s.phase === 'VICTORY' && prevPhase !== 'VICTORY') {
      setFotonPose('fly', 5.0);
    }
  }

  let activeWs = null;
  let lastBootId = '';

  function sendClientError(payload) {
    if (!activeWs || activeWs.readyState !== 1) return;
    try {
      activeWs.send(JSON.stringify({ type: 'CLIENT_ERROR', ...payload }));
    } catch {
      // ignore
    }
  }
  window.addEventListener('error', (ev) => {
    const err = ev && ev.error;
    sendClientError({
      message: (ev && ev.message) || (err && err.message) || 'Window error',
      source: (ev && ev.filename) || '',
      line: Number(ev && ev.lineno) || 0,
      col: Number(ev && ev.colno) || 0,
      stack: err && err.stack ? String(err.stack).slice(0, 320) : '',
    });
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev && ev.reason;
    sendClientError({
      message: reason ? String(reason.message || reason) : 'Unhandled rejection',
      source: 'unhandledrejection',
      line: 0,
      col: 0,
      stack: reason && reason.stack ? String(reason.stack).slice(0, 320) : '',
    });
  });

  function scheduleReconnect() {
    if (wsReconnectTimer) return;
    wsReconnectTimer = setTimeout(() => {
      wsReconnectTimer = null;
      connectWS();
    }, 2000);
  }

  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws;
    try {
      ws = new WebSocket(`${proto}//${location.host}/ws?role=entrance`);
    } catch {
      elWsDot.classList.remove('online');
      scheduleReconnect();
      return;
    }
    activeWs = ws;

    ws.addEventListener('open', () => {
      elWsDot.classList.add('online');
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === 'FORCE_RELOAD') {
        location.reload();
        return;
      }

      if (msg.type === 'WELCOME' && msg.state && msg.state.serverBootId) {
        const incomingBoot = String(msg.state.serverBootId);
        if (lastBootId && lastBootId !== incomingBoot && msg.state.phase === 'LOBBY') {
          location.reload();
          return;
        }
        lastBootId = incomingBoot;
      }

      if (msg.type === 'GIFT_SPAWNED') {
        if (typeof msg.dailyTotal === 'number') {
          setOdometerValue(msg.dailyTotal);
        }
        fotonState.pulse = 1.0;
        setFotonPose(msg.gift && msg.gift.isGold ? 'fly' : 'wave', 2.8);
      }

      if (msg.type === 'VICTORY_EVENT') {
        if (typeof msg.dailyTotal === 'number') setOdometerValue(msg.dailyTotal);
        if (Array.isArray(msg.nominations)) renderNominations(msg.nominations);
        fotonState.pulse = 1.0;
        setFotonPose('fly', 6.0);
      }

      if (msg.state) {
        applyState(msg.state);
      }
    });

    ws.addEventListener('close', () => {
      elWsDot.classList.remove('online');
      scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    });
  }

  connectWS();
})();
