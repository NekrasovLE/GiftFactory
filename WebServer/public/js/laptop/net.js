// Copyright NekrasovLE. All Rights Reserved.
// WebSocket client (/ws?role=laptop), reconnect, and server protocol handlers

import {
  game,
  getSelectedColor,
  playerId,
  profile,
  readStorage,
  serverState,
  setKnownGroupEpoch,
} from './state.js';

function syncPersonalStatsFromRecord(p) {
  if (!p || typeof p !== 'object') return;
  if (Number.isFinite(Number(p.giftsSent))) {
    game.giftsSent = Math.max(game.giftsSent, Number(p.giftsSent));
  }
  if (Number.isFinite(Number(p.maxCombo))) {
    game.maxCombo = Math.max(game.maxCombo, Number(p.maxCombo));
  }
  if (Number.isFinite(Number(p.virusesFixed))) {
    game.virusesDefeated = Math.max(game.virusesDefeated, Number(p.virusesFixed));
  }
  if (p.currentCombo !== undefined && Number.isFinite(Number(p.currentCombo))) {
    game.combo = Math.max(game.combo, Number(p.currentCombo));
  }
}

let ws = null;
let wsReconnectTimer = null;
let handlers = {};
let lastBootId = '';
let errHooksAttached = false;

function attachClientErrorReporter() {
  if (errHooksAttached) return;
  errHooksAttached = true;
  window.addEventListener('error', (ev) => {
    const err = ev && ev.error;
    wsSend({
      type: 'CLIENT_ERROR',
      message: (ev && ev.message) || (err && err.message) || 'Window error',
      source: (ev && ev.filename) || '',
      line: Number(ev && ev.lineno) || 0,
      col: Number(ev && ev.colno) || 0,
      stack: err && err.stack ? String(err.stack).slice(0, 320) : '',
    });
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev && ev.reason;
    wsSend({
      type: 'CLIENT_ERROR',
      message: reason ? String(reason.message || reason) : 'Unhandled rejection',
      source: 'unhandledrejection',
      line: 0,
      col: 0,
      stack: reason && reason.stack ? String(reason.stack).slice(0, 320) : '',
    });
  });
}
attachClientErrorReporter();

export function setNetHandlers(nextHandlers) {
  handlers = { ...handlers, ...nextHandlers };
}

export function wsSend(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

export function sendRegister() {
  const color = getSelectedColor();
  const displayName = (profile.name || 'Макс').trim() || 'Макс';
  wsSend({
    type: 'REGISTER',
    playerId,
    name: displayName,
    wrapColor: color.hex,
    wrapPattern: profile.wrapPatternId,
    clientType: 'Web',
  });
}

export function scheduleReconnect() {
  if (wsReconnectTimer) return;
  wsReconnectTimer = setTimeout(() => {
    wsReconnectTimer = null;
    connectWS();
  }, 2500);
}

export function applyServerState(s, skipEpochCheck = false) {
  if (!s) return;
  if (!skipEpochCheck && s.groupEpoch) {
    if (serverState.groupEpoch && serverState.groupEpoch !== s.groupEpoch) {
      setKnownGroupEpoch(s.groupEpoch);
      handlers.onGroupEpochChanged?.();
      return;
    }
    if (!serverState.groupEpoch) {
      setKnownGroupEpoch(s.groupEpoch);
    }
  }
  serverState.phase = s.phase || 'LOBBY';
  serverState.paused = Boolean(s.paused);
  serverState.progressPct = Number(s.progressPct || 0);
  serverState.sessionCount = Number(s.sessionCount || 0);
  serverState.targetCount = Number(s.targetCount || 60);
  serverState.durationMinutes = Number(s.durationMinutes || 10);
  serverState.onlineLaptops = Math.max(1, Number((s.onlineRoles && s.onlineRoles.laptops) || 1));
  serverState.remainingSeconds = Number(s.remainingSeconds ?? 600);
  serverState.virusEnabled = s.virusEnabled !== false;
  serverState.urgentOrdersEnabled = s.urgentOrdersEnabled !== false;
  serverState.specialOrderActive = Boolean(s.specialOrderActive);
  serverState.specialOrderRemainingSeconds = Number(s.specialOrderRemainingSeconds || 0);
  if (s.director) {
    serverState.directorIntensity = Number(s.director.intensity || 1.0);
    serverState.directorMode = s.director.mode || 'normal';
  }
  serverState.teamChallenge = s.teamChallenge && s.teamChallenge.active ? s.teamChallenge : null;

  if (Array.isArray(s.leaderboard)) {
    const me = s.leaderboard.find((p) => p.id === playerId);
    if (me) {
      if (me.difficulty) serverState.difficulty = me.difficulty;
      syncPersonalStatsFromRecord(me);
    } else if (s.globalDifficulty) {
      serverState.difficulty = s.globalDifficulty;
    }
  } else if (s.globalDifficulty) {
    serverState.difficulty = s.globalDifficulty;
  }

  if (s.virusAttack) {
    serverState.virusAttack = {
      active: Boolean(s.virusAttack.active),
      hp: Number(s.virusAttack.hp || 0),
      maxHp: Number(s.virusAttack.maxHp || 12),
      reason: s.virusAttack.reason || 'none',
      bossPhase: Number(s.virusAttack.bossPhase || 0),
      contributorsCount: Number(s.virusAttack.contributorsCount || 0),
      requiredContributors: Math.max(1, Number(s.virusAttack.requiredContributors || 1)),
      teamReady: Boolean(s.virusAttack.teamReady),
    };
    handlers.onVirusAttackState?.();
  }

  handlers.onServerStateApplied?.();
}

export function connectWS() {
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${proto}://${location.host}/ws?role=laptop`;
  let socket;
  try {
    socket = new WebSocket(url);
  } catch {
    scheduleReconnect();
    return;
  }
  ws = socket;

  socket.addEventListener('open', () => {
    if (ws !== socket) return;
    serverState.connected = true;
    handlers.onWsStatusChange?.();
  });

  socket.addEventListener('message', (ev) => {
    if (ws !== socket) return;
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'FORCE_RELOAD') {
      location.reload();
      return;
    }

    if (msg.type === 'WELCOME') {
      const incomingBoot = msg.state && msg.state.serverBootId ? String(msg.state.serverBootId) : '';
      if (incomingBoot) {
        if (lastBootId && lastBootId !== incomingBoot && msg.state.phase === 'LOBBY') {
          location.reload();
          return;
        }
        lastBootId = incomingBoot;
      }
      const incomingEpoch = msg.state && msg.state.groupEpoch ? String(msg.state.groupEpoch) : '';
      const prevEpoch = serverState.groupEpoch;
      if (incomingEpoch) {
        if (prevEpoch && prevEpoch !== incomingEpoch) {
          setKnownGroupEpoch(incomingEpoch);
          applyServerState(msg.state, true);
          handlers.onGroupEpochChanged?.();
          return;
        }
        setKnownGroupEpoch(incomingEpoch);
      }
      if (msg.state) applyServerState(msg.state, true);
      if (profile.registered) {
        sendRegister();
      } else if (readStorage(sessionStorage, 'gf_registered') === '1' && profile.name && profile.name.trim()) {
        handlers.onAutoResumeShift?.();
      }
      return;
    }

    if (msg.type === 'PLAYER_REGISTERED' && msg.player) {
      if (msg.player.difficulty) serverState.difficulty = msg.player.difficulty;
      syncPersonalStatsFromRecord(msg.player);
    }

    if (msg.type === 'SESSION_RESET') {
      if (msg.groupEpoch) setKnownGroupEpoch(msg.groupEpoch);
      if (msg.state) applyServerState(msg.state, true);
      handlers.onSessionReset?.(msg);
      return;
    }

    if (msg.state) {
      applyServerState(msg.state);
    }

    if (msg.type === 'VIRUS_SABOTAGE') {
      handlers.onVirusSabotage?.(msg);
    }

    if (msg.type === 'VIRUS_HIT_FX') {
      handlers.onVirusHitFx?.(msg);
    }

    if (msg.type === 'VIRUS_CLEARED') {
      handlers.onVirusCleared?.(msg);
    }

    if (msg.type === 'VIRUS_STEAL') {
      handlers.onVirusSteal?.(msg);
    }

    if (msg.type === 'VICTORY_EVENT') {
      handlers.onVictoryEvent?.(msg);
    }
  });

  socket.addEventListener('close', () => {
    if (ws !== socket) return;
    serverState.connected = false;
    handlers.onWsStatusChange?.();
    ws = null;
    scheduleReconnect();
  });

  socket.addEventListener('error', () => {
    if (ws !== socket) return;
    serverState.connected = false;
    handlers.onWsStatusChange?.();
  });
}
