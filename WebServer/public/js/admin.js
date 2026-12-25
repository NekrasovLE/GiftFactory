const PATTERN_NAMES = {
  reindeer: 'Оленёнок',
  gnome: 'Гномик',
  foton: 'Фотон',
  virus: 'Вирус',
  rocket: 'Ракета',
  gingerbread: 'Пряник',
  penguin: 'Пингвин',
  snowflake: 'Снежинка',
  trees: 'Ёлочки',
  kitten: 'Котик',
};

const DIFF_SHORT = {
  junior: 'Младшие (6–8)',
  middle: 'Средние (9–11)',
  senior: 'Старшие (12–15)',
  overdrive: 'Овердрайв (Профи)',
};

let ws = null;
let latestState = null;
let lastPhase = null;
let reconnectTimer = null;
let pendingPayloads = [];
let lastPlayersKey = '';
let lastEventsKey = '';
let authFailedOnce = false;
const PIN_STORAGE_KEY = 'gf_admin_pin';
function getStoredPin() {
  try {
    return sessionStorage.getItem(PIN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}
function setStoredPin(val) {
  try {
    if (val) sessionStorage.setItem(PIN_STORAGE_KEY, val);
    else sessionStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // ignore
  }
}
const classroomUrls = {
  laptopUrl: location.origin,
  entranceUrl: `${location.origin}/entrance`,
  capsuleUrl: `${location.origin}/capsule`,
  adminUrl: `${location.origin}/admin`,
};

// If the teacher opened /admin?pin=XXXX via the QR code, save the PIN into sessionStorage
// and immediately strip ?pin=... from the address bar so it isn't left visible.
(function capturePinFromQuery() {
  try {
    const params = new URLSearchParams(location.search);
    const urlPin = (params.get('pin') || '').trim();
    if (urlPin) {
      setStoredPin(urlPin);
      history.replaceState(null, '', location.pathname);
    }
  } catch {
    // ignore
  }
})();

function copyTextToClipboard(text, btn) {
  const markCopied = () => {
    if (!btn) return;
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.textContent = 'Скопировано!';
    btn.classList.add('copied');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove('copied');
    }, 1800);
  };

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(markCopied).catch(() => fallbackCopy(text, markCopied));
  } else {
    fallbackCopy(text, markCopied);
  }
}

function fallbackCopy(text, onDone) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    if (document.execCommand('copy') && onDone) onDone();
  } catch {
    // ignore
  }
  document.body.removeChild(ta);
}

function updateClassroomLinksUI(info) {
  const ip = (info && (info.ip || (info.lanIps && info.lanIps[0]))) || location.hostname;
  const port = (info && info.port) || location.port || 8080;
  const base = `http://${ip}:${port}`;

  classroomUrls.laptopUrl = (info && info.laptopUrl) || base;
  classroomUrls.entranceUrl = (info && info.entranceUrl) || `${base}/entrance`;
  classroomUrls.capsuleUrl = (info && info.capsuleUrl) || `${base}/capsule`;
  classroomUrls.adminUrl = (info && info.adminUrl) || `${base}/admin`;

  document.getElementById('lanIpPill').textContent = `LAN IP: ${ip}:${port}`;
  document.getElementById('urlLaptop').textContent = classroomUrls.laptopUrl;
  document.getElementById('urlEntrance').textContent = classroomUrls.entranceUrl;
  document.getElementById('urlCapsule').textContent = classroomUrls.capsuleUrl;
  const elUrlAdmin = document.getElementById('urlAdmin');
  if (elUrlAdmin) elUrlAdmin.textContent = classroomUrls.adminUrl;

  document.getElementById('openEntrance').href = classroomUrls.entranceUrl;
  document.getElementById('openCapsule').href = classroomUrls.capsuleUrl;

  const pinBadge = document.getElementById('badgeAdminPin');
  if (pinBadge && info && info.adminPin) {
    pinBadge.textContent = `PIN: ${info.adminPin}`;
    pinBadge.style.display = 'inline-flex';
  }

  // Render offline SVG QR codes pointing to /admin (with ?pin=... embedded only on localhost)
  const adminPin = info && info.adminPin ? String(info.adminPin) : '';
  const qrTargetUrl = adminPin
    ? `${classroomUrls.adminUrl}?pin=${encodeURIComponent(adminPin)}`
    : classroomUrls.adminUrl;

  const qrHint = document.getElementById('adminQrHint');
  if (qrHint) {
    qrHint.textContent = adminPin
      ? `Отсканируйте камерой телефона — PIN (${adminPin}) подставится автоматически`
      : 'Отсканируйте камерой телефона и введите 4-значный PIN с ПК учителя';
  }
  const qrModalUrl = document.getElementById('adminQrModalUrl');
  if (qrModalUrl) qrModalUrl.textContent = classroomUrls.adminUrl;
  const qrModalPin = document.getElementById('adminQrModalPin');
  if (qrModalPin) {
    if (adminPin) {
      qrModalPin.textContent = `PIN: ${adminPin} (подставится сам)`;
      qrModalPin.hidden = false;
    } else {
      qrModalPin.hidden = true;
    }
  }

  if (window.GiftFactoryQR && typeof window.GiftFactoryQR.toSvg === 'function') {
    try {
      const svgMarkup = window.GiftFactoryQR.toSvg(qrTargetUrl, {
        margin: 4,
        dark: '#07111d',
        light: '#ffffff',
      });
      const smallBox = document.getElementById('adminQrSmall');
      const largeBox = document.getElementById('adminQrLarge');
      if (smallBox) smallBox.innerHTML = svgMarkup;
      if (largeBox) largeBox.innerHTML = svgMarkup;
    } catch (err) {
      console.warn('[QR] Failed to generate admin QR code:', err);
    }
  }
}

function openAdminQrModal() {
  const modal = document.getElementById('adminQrModal');
  if (modal) modal.hidden = false;
}

function closeAdminQrModal() {
  const modal = document.getElementById('adminQrModal');
  if (modal) modal.hidden = true;
}

const btnOpenAdminQr = document.getElementById('btnOpenAdminQr');
if (btnOpenAdminQr) btnOpenAdminQr.onclick = openAdminQrModal;
const btnEnlargeAdminQr = document.getElementById('btnEnlargeAdminQr');
if (btnEnlargeAdminQr) btnEnlargeAdminQr.onclick = openAdminQrModal;
const smallQrBtn = document.getElementById('adminQrSmall');
if (smallQrBtn) smallQrBtn.onclick = openAdminQrModal;
const btnCloseAdminQr = document.getElementById('btnCloseAdminQr');
if (btnCloseAdminQr) btnCloseAdminQr.onclick = closeAdminQrModal;
const adminQrModal = document.getElementById('adminQrModal');
if (adminQrModal) {
  adminQrModal.addEventListener('click', (e) => {
    if (e.target === adminQrModal) closeAdminQrModal();
  });
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAdminQrModal();
});
const btnCopyAdmin = document.getElementById('btnCopyAdmin');
if (btnCopyAdmin) {
  btnCopyAdmin.onclick = function () {
    copyTextToClipboard(classroomUrls.adminUrl, this);
  };
}

document.getElementById('btnCopyLaptop').onclick = function () {
  copyTextToClipboard(classroomUrls.laptopUrl, this);
};
document.getElementById('btnCopyEntrance').onclick = function () {
  copyTextToClipboard(classroomUrls.entranceUrl, this);
};
document.getElementById('btnCopyCapsule').onclick = function () {
  copyTextToClipboard(classroomUrls.capsuleUrl, this);
};

fetch('/api/info')
  .then((r) => r.json())
  .then((info) => updateClassroomLinksUI(info))
  .catch(() => updateClassroomLinksUI(null));

function showAdminPinModal(showError = false) {
  const modal = document.getElementById('adminPinModal');
  const errEl = document.getElementById('adminPinError');
  const inp = document.getElementById('inpAdminPin');
  if (!modal) return;
  modal.hidden = false;
  if (errEl) errEl.hidden = !showError;
  if (inp) {
    inp.value = '';
    setTimeout(() => inp.focus(), 50);
  }
}

function hideAdminPinModal() {
  const modal = document.getElementById('adminPinModal');
  if (modal) modal.hidden = true;
}

function submitAdminPin() {
  const inp = document.getElementById('inpAdminPin');
  const pin = (inp && inp.value ? inp.value : '').trim();
  if (!pin) return;
  authFailedOnce = true;
  setStoredPin(pin);
  if (ws) {
    try { ws.close(); } catch {}
    ws = null;
  }
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  connect();
}

const btnSubmitPin = document.getElementById('btnSubmitAdminPin');
if (btnSubmitPin) btnSubmitPin.onclick = submitAdminPin;
const inpAdminPin = document.getElementById('inpAdminPin');
if (inpAdminPin) {
  inpAdminPin.onkeydown = (e) => {
    if (e.key === 'Enter') submitAdminPin();
  };
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const pin = getStoredPin();
  const pinQuery = pin ? `&pin=${encodeURIComponent(pin)}` : '';
  try {
    ws = new WebSocket(`${proto}//${location.host}/ws?role=admin${pinQuery}`);
  } catch {
    scheduleReconnect();
    return;
  }
  ws.onopen = () => {
    // Flush clicks made during the brief reconnect window.
    const queued = pendingPayloads;
    pendingPayloads = [];
    queued.forEach((payload) => {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore
      }
    });
  };
  ws.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'ADMIN_AUTH_REQUIRED') {
      showAdminPinModal(authFailedOnce);
      return;
    }
    if (msg.state) {
      authFailedOnce = false;
      hideAdminPinModal();
      renderState(msg.state);
    }
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch {
      // ignore
    }
  };
  ws.onclose = () => {
    scheduleReconnect();
  };
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, 1500);
}

function send(payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  // Queue the click for the next reconnect (keep the queue short so stale
  // commands are not replayed much later).
  pendingPayloads.push(payload);
  if (pendingPayloads.length > 10) pendingPayloads.shift();
  return false;
}

function formatTime(sec) {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderState(s) {
  latestState = s;
  document.body.classList.toggle('virus-mode', Boolean(s.virusAttack && s.virusAttack.active));

  // Auto-collapse pre-game settings when entering PLAYING or FINAL_STORM,
  // and auto-open when returning to LOBBY (user can still toggle manually anytime)
  const preGameEl = document.getElementById('preGameSettings');
  if (s.phase !== lastPhase) {
    if (s.phase === 'PLAYING' || s.phase === 'FINAL_STORM') {
      preGameEl.open = false;
    } else if (s.phase === 'LOBBY') {
      preGameEl.open = true;
    }
    lastPhase = s.phase;
  }

  const durMin = Number(s.durationMinutes || 10);
  document.getElementById('settingsSummaryMeta').textContent =
    `${durMin} мин • ${DIFF_SHORT[s.globalDifficulty] || s.globalDifficulty} • Цель: ${s.targetCount}`;

  const phaseLabels = {
    LOBBY: '⏳ Ожидание старта (подключение детей)',
    PLAYING: s.paused ? '⏸ Пауза' : s.overtimeActive ? '⏱ Овертайм (+2 мин)' : '🚀 Идёт смена',
    FINAL_STORM: s.paused ? '⏸ Пауза (финальный штурм)' : '⚠️ Финальный штурм (75%–99%)',
    VICTORY: '🏆 Победа (100% — Номинации)',
  };
  const phaseTone = s.phase === 'LOBBY' ? 'cal' : s.phase === 'PLAYING' && !s.paused ? 'ok' : 'warn';
  const bp = document.getElementById('badgePhase');
  bp.textContent = phaseLabels[s.phase] || s.phase;
  bp.className = 'badge lg ' + phaseTone;

  const timeStr = `⏱ ${formatTime(s.remainingSeconds ?? s.durationSeconds ?? 600)}`;
  const timerTone = s.overtimeActive ? 'special' : (s.phase === 'PLAYING' || s.phase === 'FINAL_STORM') && !s.paused ? 'ok' : '';
  const bTimer = document.getElementById('badgeTimer');
  bTimer.textContent = timeStr;
  bTimer.className = 'timer-pill ' + timerTone;

  const bSpec = document.getElementById('badgeSpecialOrder');
  if (s.specialOrderActive) {
    bSpec.style.display = 'inline-flex';
    bSpec.textContent = `🎅 Спецзаказ: ${s.specialOrderRemainingSeconds || 0}с`;
  } else {
    bSpec.style.display = 'none';
  }

  // Sync Mobile Sticky Top HUD
  const mbp = document.getElementById('mBadgePhase');
  if (mbp) {
    mbp.textContent = phaseLabels[s.phase] || s.phase;
    mbp.className = 'badge ' + phaseTone;
  }
  const mTimer = document.getElementById('mBadgeTimer');
  if (mTimer) {
    mTimer.textContent = timeStr;
    mTimer.className = 'timer-pill ' + timerTone;
  }
  const mSpec = document.getElementById('mBadgeSpecialOrder');
  if (mSpec) {
    if (s.specialOrderActive) {
      mSpec.style.display = 'inline-flex';
      mSpec.textContent = `🎅 ${s.specialOrderRemainingSeconds || 0}с`;
    } else {
      mSpec.style.display = 'none';
    }
  }

  document.querySelectorAll('.dur-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.dur) === durMin);
  });
  const inpCustomDur = document.getElementById('inpCustomDur');
  if (document.activeElement !== inpCustomDur) {
    inpCustomDur.value = durMin;
  }

  document.getElementById('badgeLaptops').textContent = `💻 Ноутбуков: ${s.onlineRoles.laptops}`;
  const bMain = document.getElementById('badgeUEMain');
  bMain.textContent = `🧪 Колба: ${s.onlineRoles.ueMain}`;
  bMain.className = 'badge ' + (s.onlineRoles.ueMain > 0 ? 'ok' : '');

  const bEnt = document.getElementById('badgeUEEntrance');
  bEnt.textContent = `🚪 Вход: ${s.onlineRoles.ueEntrance}`;
  bEnt.className = 'badge ' + (s.onlineRoles.ueEntrance > 0 ? 'ok' : '');

  const countStr = `${s.sessionCount} / ${s.targetCount} (${s.progressPct}%)`;
  const fillWidth = `${Math.max(2, s.progressPct)}%`;
  document.getElementById('lblCount').textContent = countStr;
  const lblStormHint = document.getElementById('lblStormHint');
  if (lblStormHint) {
    const baseHint = s.globalDifficulty === 'overdrive' ? 'Босс на 45% и 80%' : 'Штурм на 75%';
    const adaptHint =
      s.autoBalance && s.energyAdapted && Number.isFinite(Number(s.effectiveTarget))
        ? ` • адапт. ~${Math.round(Number(s.effectiveTarget))}`
        : '';
    lblStormHint.textContent = `(${baseHint}${adaptHint})`;
  }
  document.getElementById('lblDaily').textContent = s.dailyTotal;
  document.getElementById('barFill').style.width = fillWidth;

  const mLblCount = document.getElementById('mLblCount');
  if (mLblCount) mLblCount.textContent = countStr;
  const mLblDaily = document.getElementById('mLblDaily');
  if (mLblDaily) mLblDaily.textContent = s.dailyTotal;
  const mBarFill = document.getElementById('mBarFill');
  if (mBarFill) mBarFill.style.width = fillWidth;

  document.getElementById('btnPause').textContent = s.paused ? '▶️ Продолжить' : '⏸ Пауза';

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.diff === s.globalDifficulty);
  });

  const inpTarget = document.getElementById('inpTarget');
  if (document.activeElement !== inpTarget) {
    inpTarget.value = s.targetCount;
  }
  document.getElementById('chkAutoTarget').checked = s.autoTarget;
  const chkAutoBalance = document.getElementById('chkAutoBalance');
  if (chkAutoBalance) chkAutoBalance.checked = s.autoBalance !== false;
  const badgeDirector = document.getElementById('badgeDirector');
  if (badgeDirector) {
    const d = s.director || { mode: 'normal', intensity: 1, paceLead: 0, label: 'В темпе' };
    const leadPct = Math.round((Number(d.paceLead) || 0) * 100);
    const leadText = s.phase === 'PLAYING' || s.phase === 'FINAL_STORM'
      ? ` (${leadPct >= 0 ? '+' : ''}${leadPct}%)`
      : '';
    badgeDirector.textContent = `🎛 ${d.label || 'В темпе'}${leadText}`;
    badgeDirector.className = 'badge lg ' + (
      d.mode === 'overclock' ? 'warn'
        : d.mode === 'heat' ? 'cal'
          : d.mode === 'boost' ? 'special'
            : ''
    );
  }
  document.getElementById('chkVirus').checked = s.virusEnabled;
  document.getElementById('chkUrgent').checked = s.urgentOrdersEnabled;

  // Render Players Table (only when data changed and the teacher is not
  // currently choosing in a difficulty dropdown, so the open <select> is
  // not destroyed by the 1-second STATE_SYNC).
  const tbody = document.getElementById('playersBody');
  const activeEl = document.activeElement;
  const playersKey = JSON.stringify(s.leaderboard || []);
  if (playersKey !== lastPlayersKey && !(activeEl && tbody.contains(activeEl) && activeEl.tagName === 'SELECT')) {
    lastPlayersKey = playersKey;
    if (!s.leaderboard || s.leaderboard.length === 0) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="8" style="color:var(--text-muted); text-align:center; padding:22px;">Пока никто не подключился — откройте игру на ноутбуках</td></tr>';
    } else {
      tbody.innerHTML = s.leaderboard
        .map((p) => {
          const statusHtml = !p.online
            ? '<span style="color:#94a3b8;">● Офлайн</span>'
            : p.broken
            ? '<span style="color:#a3e635; font-weight:700;">👾 Чинит Вируса!</span>'
            : '<span style="color:#4ade80;">● Работает</span>';
          const isUE5 = p.clientType === 'UE5';
          const clientHtml = isUE5
            ? '<span class="client-pill ue5">UE5</span>'
            : '<span class="client-pill web">Web</span>';
          const swatch = /^#[0-9a-fA-F]{3,8}$/.test(String(p.wrapColor || '')) ? p.wrapColor : '#38bdf8';
          const patternLabel = PATTERN_NAMES[p.wrapPattern] || p.wrapPattern || '';
          const pid = String(p.id || '');
          return `
          <tr class="kid-row">
            <td class="col-rank" data-label="#"><strong>#${Number(p.rank) || 0}</strong></td>
            <td class="col-name" data-label="Инженер">
              <span class="swatch-dot" style="background:${escapeHtml(swatch)};"></span>
              <strong>${escapeHtml(p.name)}</strong>
              <span class="kid-pattern" style="color:var(--text-muted); font-size:12px; margin-left:6px;">${escapeHtml(patternLabel)}</span>
            </td>
            <td class="col-client" data-label="Клиент">${clientHtml}</td>
            <td class="col-status" data-label="Статус">${statusHtml}</td>
            <td class="col-gifts" data-label="Подарков"><strong style="font-size:16px;">${Number(p.giftsSent) || 0}</strong> 🎁</td>
            <td class="col-gold" data-label="Золотых / Комбо">✨ ${Number(p.goldGifts) || 0} &nbsp;/&nbsp; x${Number(p.maxCombo) || 0}</td>
            <td class="col-fixes" data-label="Починок / Щитов">🔧 ${Number(p.virusesFixed) || 0} &nbsp;/&nbsp; 🛡 ${Number(p.assists) || 0}</td>
            <td class="col-diff" data-label="Личная сложность">
              <select class="diff-select" data-player-id="${escapeHtml(pid)}">
                <option value="junior" ${p.difficulty === 'junior' ? 'selected' : ''}>🐣 Младшие (6–8)</option>
                <option value="middle" ${p.difficulty === 'middle' ? 'selected' : ''}>🔧 Средние (9–11)</option>
                <option value="senior" ${p.difficulty === 'senior' ? 'selected' : ''}>⚡ Старшие (12–15)</option>
                <option value="overdrive" ${p.difficulty === 'overdrive' ? 'selected' : ''}>🔥 Овердрайв (Профи)</option>
              </select>
            </td>
          </tr>`;
        })
        .join('');
    }
  }

  // Render Events (skip unchanged DOM churn)
  const evBox = document.getElementById('eventsList');
  const eventsKey = JSON.stringify(s.recentEvents || []);
  if (eventsKey !== lastEventsKey) {
    lastEventsKey = eventsKey;
    evBox.innerHTML = (s.recentEvents || [])
      .map((e) => `<div><span style="color:var(--text-muted); font-family:monospace;">[${escapeHtml(e.time)}]</span> ${escapeHtml(e.text)}</div>`)
      .join('');
  }
}

function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Event delegation for per-player difficulty (no inline JS in table markup)
document.getElementById('playersBody').addEventListener('change', (e) => {
  const sel = e.target.closest('.diff-select');
  if (!sel) return;
  send({ type: 'ADMIN_SET_PLAYER_DIFFICULTY', playerId: sel.dataset.playerId, difficulty: sel.value });
  lastPlayersKey = ''; // force table refresh on next state
});

const isShiftRunning = () => {
  const phase = latestState && latestState.phase;
  return phase === 'PLAYING' || phase === 'FINAL_STORM';
};

// Live Controls
document.getElementById('btnStart').onclick = () => {
  const phase = latestState && latestState.phase;
  if (phase !== 'LOBBY' && phase !== 'VICTORY') return;
  if (phase === 'VICTORY' && !confirm('Начать новую смену? Счёт и статистика прошлой смены будут сброшены.')) return;
  send({ type: 'ADMIN_START' });
};
document.getElementById('btnPause').onclick = () => {
  if (isShiftRunning()) send({ type: 'ADMIN_TOGGLE_PAUSE' });
};
document.getElementById('btnVirus').onclick = () => {
  if (isShiftRunning()) send({ type: 'ADMIN_TRIGGER_VIRUS' });
};
document.getElementById('btnMegaVirus').onclick = () => {
  if (isShiftRunning()) send({ type: 'ADMIN_TRIGGER_VIRUS', bossPhase: 2 });
};
document.getElementById('btnVictory').onclick = () => {
  if (confirm('Завершить смену и показать номинации?')) send({ type: 'ADMIN_TRIGGER_VICTORY' });
};
document.getElementById('btnSpecialOrder').onclick = () => send({ type: 'ADMIN_SPECIAL_ORDER', durationSeconds: 30 });
document.getElementById('btnOvertime').onclick = () => {
  const phase = latestState && latestState.phase;
  if (phase === 'PLAYING' || phase === 'FINAL_STORM' || phase === 'VICTORY') {
    send({ type: 'ADMIN_OVERTIME', addedSeconds: 120 });
  }
};
const btnReloadClients = document.getElementById('btnReloadClients');
if (btnReloadClients) {
  btnReloadClients.onclick = () => {
    if (confirm('Перезагрузить браузеры на всех ноутбуках и экранах класса?')) {
      send({ type: 'ADMIN_RELOAD_CLIENTS' });
    }
  };
}

// Charge Balance Director Buttons
document.getElementById('btnChargePlus').onclick = () => {
  if (isShiftRunning()) send({ type: 'ADMIN_ADJUST_CHARGE', deltaPct: 10 });
};
document.getElementById('btnChargeMinus').onclick = () => {
  if (isShiftRunning()) send({ type: 'ADMIN_ADJUST_CHARGE', deltaPct: -10 });
};

// Pre-Game Settings: Duration
document.querySelectorAll('.dur-btn').forEach((btn) => {
  btn.onclick = () => send({ type: 'ADMIN_SET_SETTINGS', durationMinutes: Number(btn.dataset.dur) });
});
const applyCustomDuration = () => {
  const val = Math.round(Number(document.getElementById('inpCustomDur').value));
  if (Number.isFinite(val) && val >= 1 && val <= 60) {
    send({ type: 'ADMIN_SET_SETTINGS', durationMinutes: val });
  }
};
document.getElementById('btnApplyDur').onclick = applyCustomDuration;
document.getElementById('inpCustomDur').onkeydown = (e) => {
  if (e.key === 'Enter') applyCustomDuration();
};

// Pre-Game Settings: Difficulty, Target, Toggles & Resets
document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.onclick = () => {
    send({
      type: 'ADMIN_SET_GLOBAL_DIFFICULTY',
      difficulty: btn.dataset.diff,
      overrideAll: document.getElementById('chkOverrideAll').checked,
    });
  };
});

document.getElementById('btnApplyTarget').onclick = () => {
  const val = Math.round(Number(document.getElementById('inpTarget').value));
  if (Number.isFinite(val) && val >= 5 && val <= 100000) {
    send({ type: 'ADMIN_SET_SETTINGS', targetCount: val, autoTarget: false });
  }
};
document.getElementById('chkAutoTarget').onchange = (e) => send({ type: 'ADMIN_SET_SETTINGS', autoTarget: e.target.checked });
const chkAutoBalanceEl = document.getElementById('chkAutoBalance');
if (chkAutoBalanceEl) {
  chkAutoBalanceEl.onchange = (e) => send({ type: 'ADMIN_SET_SETTINGS', autoBalance: e.target.checked });
}
document.getElementById('chkVirus').onchange = (e) => send({ type: 'ADMIN_SET_SETTINGS', virusEnabled: e.target.checked });
document.getElementById('chkUrgent').onchange = (e) => send({ type: 'ADMIN_SET_SETTINGS', urgentOrdersEnabled: e.target.checked });

document.getElementById('btnResetKeep').onclick = () => {
  if (confirm('Обнулить колбу текущей смены, оставив подключённых детей?')) {
    send({ type: 'ADMIN_RESET_SESSION', kickPlayers: false });
  }
};
document.getElementById('btnResetKick').onclick = () => {
  if (confirm('Очистить список игроков для следующей группы? (Общий дневной счётчик сохранится)')) {
    send({ type: 'ADMIN_RESET_SESSION', kickPlayers: true });
  }
};
document.getElementById('btnResetDaily').onclick = () => {
  if (confirm('Обнулить накопительный счётчик за весь день?')) {
    send({ type: 'ADMIN_RESET_DAILY' });
  }
};

window.addEventListener('error', (ev) => {
  const err = ev && ev.error;
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify({
        type: 'CLIENT_ERROR',
        message: (ev && ev.message) || (err && err.message) || 'Window error',
        source: (ev && ev.filename) || '',
        line: Number(ev && ev.lineno) || 0,
        col: Number(ev && ev.colno) || 0,
        stack: err && err.stack ? String(err.stack).slice(0, 320) : '',
      }));
    } catch {
      // ignore
    }
  }
});
window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev && ev.reason;
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify({
        type: 'CLIENT_ERROR',
        message: reason ? String(reason.message || reason) : 'Unhandled rejection',
        source: 'unhandledrejection',
        line: 0,
        col: 0,
        stack: reason && reason.stack ? String(reason.stack).slice(0, 320) : '',
      }));
    } catch {
      // ignore
    }
  }
});

connect();
